// The generation pipeline: read scans -> plan (blueprint) -> guide, answers, predictions, trainer, videos -> website.
// Every finished step is saved, so a stopped or failed run resumes where it left off.
import { db, allOut, putOut, getSettings } from './db.js';
import * as P from './prompts.js';
import { call, callJSON, price, addUsage, StepError, friendly, parseJSON } from './llm.js';
import { pageImage, youtubeIds, closePdf } from './extract.js';
import { buildSite } from './build.js';
import Anthropic from '../lib/anthropic.mjs';

export const ROLES = {
  auto: 'Let Claude decide', syllabus: 'Syllabus', notes: 'Class notes', slides: 'Slides', paper: 'Past exam paper',
  reading: 'Article or reading', other: 'Other', ignore: 'Ignore this file',
};
const ROLE_DOC = { auto: 'not marked', syllabus: 'syllabus', notes: 'class notes', slides: 'class slides', paper: 'past exam paper', reading: 'article or reading set by the teacher', other: 'other' };
const CONC = 3;
const costOf = (settings, u) => (u && typeof u.cost === 'number' ? u.cost : price(settings.model, u || {}));
const xmlAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export const usable = f => f.role !== 'ignore' && !f.error && f.pages && f.pages.length;

export function corpusOf(files) {
  let s = '<documents>\n', i = 0;
  for (const f of files.filter(usable)) {
    i++;
    s += `<document index="${i}" name="${xmlAttr(f.name)}" type="${ROLE_DOC[f.role] || 'not marked'}" pages="${f.pages.length}">\n`;
    for (const p of f.pages) {
      const t = (p.text || '').trim();
      if (!t) continue;
      s += (f.pages.length > 1 ? `[page ${p.n}]\n` : '') + t + '\n';
    }
    s += '</document>\n';
  }
  return s + '</documents>';
}
export const estTokens = s => Math.ceil((s || '').length / 3.6);
export function docListOf(files) {
  return files.filter(usable).map((f, i) => `${i + 1}. ${f.name} (${ROLE_DOC[f.role] || 'not marked'}, ${f.pages.length} page${f.pages.length > 1 ? 's' : ''})`).join('\n');
}
export function pagesToRead(files) {
  let n = 0;
  for (const f of files.filter(usable)) for (const p of f.pages) if (p.ocr && !p.ocrDone) n++;
  return n;
}

// ------------------------------------------------------------------ cost estimate (before generating)
export function estimate(files, settings, model) {
  model = model || settings.model;
  const corpus = corpusOf(files);
  const C = estTokens(corpus) + 1500;
  const ocr = pagesToRead(files);
  const T = Math.max(20, Math.min(60, Math.round(C / 2500)));
  const U = Math.max(3, Math.min(6, Math.round(T / 9)));
  const nPapers = Math.max(1, files.filter(f => usable(f) && f.role === 'paper').length || 2);
  const calls = 1 + U + nPapers + 2 + U + (settings.webVideos ? U : 0);
  const outTok = 9000 + T * 1100 + nPapers * 9000 + 5000 + 12000 + T * 450 + (settings.webVideos ? U * 1500 : 0);
  const u = {
    input_tokens: calls * 3500 + U * 9000 + ocr * 1700 + (settings.webVideos ? T * 4000 : 0),
    cache_creation_input_tokens: C, cache_read_input_tokens: C * (calls - 1),
    output_tokens: Math.round(outTok * 1.35) + ocr * 900,
    server_tool_use: { web_search_requests: settings.webVideos ? T + U * 2 : 0 },
  };
  const mid = price(model, u, C > 100000);
  return { low: mid * 0.6, high: mid * 1.6, tokens: C, ocr, topics: T };
}

// ------------------------------------------------------------------ blueprint normalisation
const pad2 = n => String(n).padStart(2, '0');
const letter = i => String.fromCharCode(97 + i);
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 2).replace(/\s+\S*$/, '') + '…');
function shortPaperName(name) {
  return String(name).replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, m => m.slice(0, 3)).replace(/\s+/g, ' ').trim();
}
export function normBlueprint(raw, corpus) {
  const bp = JSON.parse(JSON.stringify(raw));
  bp.subject = bp.subject || {};
  bp.exam = bp.exam || {};
  bp.exam.pattern = (bp.exam.pattern || []).filter(r => r && r.part);
  bp.exam.minutes = +bp.exam.minutes || 180;
  bp.exam.total_marks = +bp.exam.total_marks || 100;
  bp.exam.answer_frame = bp.exam.answer_frame || 'Introduction, main points with a diagram or table, example, conclusion';
  // units 1..n
  bp.units = (bp.units || []).filter(u => u && u.name);
  if (!bp.units.length) bp.units = [{ n: 1, name: bp.subject.name || 'Whole syllabus', short: 'Unit I' }];
  const uMap = {};
  bp.units.forEach((u, i) => { uMap[u.n] = i + 1; u.n = i + 1; u.short = u.short || `Unit ${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][i] || i + 1}`; });
  // topics T01..
  const tMap = {};
  bp.topics = (bp.topics || []).filter(t => t && t.title);
  if (!bp.topics.length) throw new StepError('Claude found no topics in the documents. Check that the files have text (or pictures Claude can read) and press Redo.');
  bp.topics.forEach((t, i) => {
    const id = 'T' + pad2(i + 1);
    tMap[String(t.id).toUpperCase()] = id; t.id = id;
    t.unit = uMap[t.unit] || Math.min(bp.units.length, Math.max(1, +t.unit || 1));
    t.short = t.short || t.title.split(/[;:(]/)[0].trim();
    t.keywords = (t.keywords || []).filter(Boolean);
  });
  // keep topics grouped by unit, in order
  bp.topics.sort((a, b) => a.unit - b.unit);
  const reMap = {};
  bp.topics.forEach((t, i) => { const nid = 'T' + pad2(i + 1); reMap[t.id] = nid; t.id = nid; });
  const mapT = x => reMap[tMap[String(x).toUpperCase()]] || null;
  // papers: ids, anchors, answer items
  const used = new Set();
  bp.papers = (bp.papers || []).filter(p => p && p.sections && p.sections.length);
  bp.answerItems = [];
  for (const p of bp.papers) {
    let id = String(p.id || p.name || 'paper').toLowerCase().replace(/[^a-z0-9]+/g, '') || 'paper';
    if (/^\d/.test(id)) id = 'y' + id;
    while (used.has(id)) id += 'b';
    used.add(id); p.id = id; p.anchor = id;
    p.minutes = +p.minutes || bp.exam.minutes; p.total_marks = +p.total_marks || bp.exam.total_marks;
    p.short = shortPaperName(p.name || id);
    const anchors = new Set();
    p.sections.forEach((s, si) => {
      s.questions = (s.questions || []).filter(q => q && q.parts && q.parts.length);
      s.pick = Math.max(1, Math.min(+s.pick || s.questions.length, s.questions.length || 1));
      s.questions.forEach((q, qi) => {
        q.label = q.label || `Q${qi + 1}`;
        let qs = q.label.toLowerCase().replace(/[^a-z0-9]+/g, '') || `s${si}q${qi}`;
        for (const pt of q.parts) { pt.marks = +pt.marks || 0; pt.topics = (pt.topics || []).map(mapT).filter(Boolean); }
        const tiny = q.parts.length >= 6 && q.parts.every(pt => pt.marks <= 2);
        const mk = a => { let x = `${id}-${a}`; while (anchors.has(x)) x += 'x'; anchors.add(x); return x; };
        if (tiny) {
          const anchor = mk(qs);
          const topics = [...new Set(q.parts.flatMap(pt => pt.topics))];
          q.parts.forEach(pt => { pt.anchor = anchor; });
          bp.answerItems.push({ paper: id, paperName: p.name, paperShort: p.short, anchor, short: `${p.short} ${q.label}`, heading: `${q.label}. ${q.parts.length} short items (${q.parts.reduce((a, x) => a + x.marks, 0)} marks)`, text: q.parts.map((pt, i) => `${i + 1}. ${pt.text}`).join('\n'), marks: q.parts.reduce((a, x) => a + x.marks, 0), topics });
        } else {
          q.parts.forEach((pt, i) => {
            const lab = q.parts.length > 1 ? `${q.label}(${letter(i)})` : q.label;
            const anchor = mk(qs + (q.parts.length > 1 ? letter(i) : ''));
            pt.anchor = anchor;
            bp.answerItems.push({ paper: id, paperName: p.name, paperShort: p.short, anchor, short: `${p.short} ${lab}`, heading: `${lab}. ${cut(pt.text.replace(/\s+/g, ' '), 170)}`, text: pt.text, marks: pt.marks, topics: pt.topics });
          });
        }
      });
    });
  }
  // YouTube links in the documents
  const docIds = youtubeIds(corpus || '');
  const vids = [];
  const seen = new Set();
  for (const v of bp.videos_in_documents || []) {
    const id = youtubeIds(v.url || '')[0];
    if (!id || seen.has(id)) continue;
    seen.add(id); vids.push({ id, title: v.title || '', topic: mapT(v.topic) || '' });
  }
  for (const id of docIds) if (!seen.has(id)) { seen.add(id); vids.push({ id, title: '', topic: '' }); }
  bp.docVideos = vids;
  return bp;
}

// which past-paper questions asked each topic: { T05: ['Dec 2024 Q2(a)', ...] }
function askedMap(bp) {
  const m = {};
  for (const it of bp.answerItems) for (const t of it.topics) (m[t] = m[t] || []).push(it.short);
  return m;
}

// ------------------------------------------------------------------ the step list
export function planSteps(outs, settings) {
  const bpo = outs.blueprint;
  const bp = bpo && bpo.status === 'done' ? bpo.data : null;
  const steps = [{ key: 'read', label: 'Read scanned pages and photos', deps: [] },
    { key: 'blueprint', label: 'Plan units, topics, exam pattern and past papers', deps: ['read'] }];
  if (!bp) {
    steps.push({ key: 'guide:*', label: 'Study guide, unit by unit', placeholder: true },
      { key: 'answers:*', label: 'Model answers to every past paper', placeholder: true },
      { key: 'predict:*', label: 'Predicted questions and a mock paper', placeholder: true },
      { key: 'trainer:*', label: 'Flashcards and fill-in-the-blanks', placeholder: true });
    if (settings.webVideos) steps.push({ key: 'videos:*', label: 'YouTube lessons for each topic', placeholder: true });
    steps.push({ key: 'site:*', label: 'Build the website', placeholder: true });
    return steps;
  }
  for (const u of bp.units) steps.push({ key: `guide:${u.n}`, label: `Study guide: ${u.short} (${bp.topics.filter(t => t.unit === u.n).length} topics)`, deps: ['blueprint'] });
  for (const p of bp.papers) steps.push({ key: `answers:${p.id}`, label: `Model answers: ${p.name} paper`, deps: ['blueprint'] });
  steps.push({ key: 'predict', label: 'Predicted questions and a mock paper', deps: ['blueprint'] });
  steps.push({ key: 'predans', label: 'Answers to the predicted questions', deps: ['predict'] });
  for (const u of bp.units) steps.push({ key: `trainer:${u.n}`, label: `Flashcards and blanks: ${u.short}`, deps: [`guide:${u.n}`] });
  if (settings.webVideos) for (const u of bp.units) steps.push({ key: `videos:${u.n}`, label: `YouTube lessons: ${u.short}`, deps: ['blueprint'] });
  steps.push({ key: 'site', label: 'Build the website', deps: steps.map(s => s.key) });
  return steps;
}
// all steps that depend (directly or not) on key
export function dependents(outs, settings, key) {
  const steps = planSteps(outs, settings);
  const out = new Set([key]);
  let grew = true;
  while (grew) { grew = false; for (const s of steps) if (!out.has(s.key) && (s.deps || []).some(d => out.has(d))) { out.add(s.key); grew = true; } }
  if (key === 'blueprint') for (const k of Object.keys(outs)) if (k !== 'read') out.add(k);
  return [...out];
}

// ------------------------------------------------------------------ runner
export class Runner {
  constructor(project, onChange) {
    this.project = project; this.onChange = onChange || (() => {});
    this.live = {};            // key -> { status, text, started, note }
    this.active = false;
  }
  emit() { this.onChange(this); }
  stop() { if (this.ac) this.ac.abort(); }

  async run() {
    if (this.active) return;
    const settings = getSettings();
    if (!settings.apiKey && !settings.baseURL) throw new StepError('Add your Claude API key in Settings first.');
    this.active = true; this.ac = new AbortController(); this.fatal = null; this.failed = new Set();
    this.project = (await db.get('projects', this.project.id)) || this.project;
    this.files = await db.byPid('files', this.project.id);
    this.corpus = corpusOf(this.files);
    if (estTokens(this.corpus) > 850000) { this.active = false; throw new StepError('There is too much text for one subject (more than about 850,000 tokens). Mark big files that are not needed as Ignore and try again.'); }
    if (pagesToRead(this.files)) { const o = (await allOut(this.project.id)).read; if (o && o.status === 'done') await putOut(this.project.id, 'read', o.data, { ...o, status: 'pending' }); }
    const running = new Map();
    this.emit();
    try {
      for (;;) {
        const outs = await allOut(this.project.id);
        const steps = planSteps(outs, settings);
        const done = k => outs[k] && outs[k].status === 'done';
        if (this.fatal || this.ac.signal.aborted) { if (!running.size) break; }
        else {
          const ready = steps.filter(s => !s.placeholder && !done(s.key) && !running.has(s.key) && !this.failed.has(s.key) && (s.deps || []).every(done));
          // blueprint and the first steps after it must not race the prompt cache: start one, then the rest
          while (ready.length && running.size < CONC) {
            const s = ready.shift();
            running.set(s.key, this.runStep(s, settings, outs).finally(() => running.delete(s.key)));
          }
        }
        if (!running.size) break;
        await Promise.race(running.values());
      }
    } finally {
      this.active = false;
      if (this.pdfCache) { for (const pdf of this.pdfCache.values()) closePdf(pdf); this.pdfCache = null; }
      this.emit();
    }
    if (this.fatal) throw this.fatal;
    if (this.ac.signal.aborted) throw new StepError('Stopped. Press Generate to carry on from here.');
  }

  async runStep(step, settings, outs) {
    const live = this.live[step.key] = { status: 'running', text: '', started: Date.now(), note: '' };
    this.emit();
    let usage = {};
    try {
      const fn = STEP_FNS[step.key.split(':')[0]];
      const r = await fn.call(this, step, settings, outs, live);
      usage = r.usage || {};
      const prev = step.key === 'read' && outs.read ? outs.read.cost || 0 : 0;
      await putOut(this.project.id, step.key, r.data, { status: 'done', usage, cost: prev + costOf(settings, usage), model: settings.model, note: r.note || '', ms: Date.now() - live.started });
      live.status = 'done';
    } catch (e) {
      live.status = 'error';
      const msg = friendly(e);
      const u = e.usage || {};
      await putOut(this.project.id, step.key, null, { status: 'error', error: msg, usage: u, cost: costOf(settings, u), model: settings.model });
      this.failed.add(step.key);
      const fatal = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.RateLimitError
        || e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message || ''))
        || e instanceof Anthropic.APIUserAbortError || (e && e.name === 'AbortError');
      if (fatal && !this.fatal) { this.fatal = new StepError(msg); this.ac.abort(); }
    }
    this.emit();
  }

  ctx(settings, live, extra = {}) {
    return {
      rules: P.rules(this.project), docs: this.corpus, signal: this.ac.signal,
      onText: t => { live.text = (live.text + t).slice(-600); live.chars = (live.chars || 0) + t.length; this.tick(); },
      ...extra,
    };
  }
  tick() { const now = Date.now(); if (!this._t || now - this._t > 250) { this._t = now; this.emit(); } }
  async bp() { const o = (await allOut(this.project.id)).blueprint; return o && o.data; }
}

// ------------------------------------------------------------------ step functions
const STEP_FNS = {
  async read(step, settings, outs, live) {
    const todo = [];
    for (const f of this.files.filter(usable)) for (const p of f.pages) if (p.ocr && !p.ocrDone) todo.push([f, p]);
    if (!todo.length) return { data: { pages: 0 }, usage: {} };
    this.pdfCache = this.pdfCache || new Map();
    let usage = {}, n = 0, next = 0, failed = 0;
    const saving = new Map();
    const save = f => { const prev = saving.get(f.id) || Promise.resolve(); const p = prev.then(() => db.put('files', f)); saving.set(f.id, p); return p; };
    const worker = async () => {
      while (next < todo.length) {
        if (this.ac.signal.aborted) return;
        const [f, p] = todo[next++];
        try {
          const b64 = await pageImage(f, p, this.pdfCache);
          const r = await call(settings, {
            rules: P.OCR_RULES, maxTokens: 8000, effort: 'low', signal: this.ac.signal,
            messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: P.ocrPrompt(f.name, p.n) }] }],
          });
          usage = addUsage(usage, r.usage);
          const t = r.text.trim();
          p.text = /^\[blank page\]$/i.test(t) ? '' : t;
          p.ocrDone = true;
          await save(f);
        } catch (e) {
          if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.RateLimitError || e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.APIUserAbortError || (e instanceof Anthropic.BadRequestError && /credit/i.test(e.message || ''))) { e.usage = usage; throw e; }
          failed++; p.ocrDone = true; p.ocrError = friendly(e); await save(f);
        }
        n++;
        live.text = `Read ${n} of ${todo.length} pages${failed ? ` (${failed} could not be read)` : ''}`;
        this.tick();
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, todo.length) }, worker));
    await Promise.all(saving.values());
    if (this.ac.signal.aborted) { const e = new StepError('Stopped.'); e.usage = usage; throw e; }
    this.files = await db.byPid('files', this.project.id);
    this.corpus = corpusOf(this.files);
    return { data: { pages: todo.length, failed }, usage, note: failed ? `${failed} page${failed > 1 ? 's' : ''} could not be read` : '' };
  },

  async blueprint(step, settings, outs, live) {
    const r = await callJSON(settings, this.ctx(settings, live, {
      messages: [{ role: 'user', content: P.blueprintPrompt(this.project, docListOf(this.files)) }],
      schema: P.BLUEPRINT_SCHEMA, maxTokens: 64000, effort: 'high',
    }));
    const bp = normBlueprint(r.data, this.corpus);
    bp.filesVersion = this.project.filesVersion || 0;
    return { data: bp, usage: r.usage, note: `${bp.units.length} units, ${bp.topics.length} topics, ${bp.papers.length} past paper${bp.papers.length === 1 ? '' : 's'}` };
  },

  async guide(step, settings, outs, live) {
    const bp = outs.blueprint.data;
    const n = +step.key.split(':')[1];
    const unit = bp.units.find(u => u.n === n);
    const topics = bp.topics.filter(t => t.unit === n);
    const asked = askedMap(bp);
    let r = await call(settings, this.ctx(settings, live, { messages: [{ role: 'user', content: P.guidePrompt(bp, unit, topics, asked) }], maxTokens: 64000 }));
    let usage = r.usage;
    let md = fixGuide(r.text, topics);
    let missing = topics.filter(t => !new RegExp(`^### ${t.id}\\. .*\\{#${t.id.toLowerCase()}\\}\\s*$`, 'm').test(md));
    if (missing.length) {
      live.text = `Writing ${missing.length} missed topic${missing.length > 1 ? 's' : ''}…`;
      r = await call(settings, this.ctx(settings, live, { messages: [{ role: 'user', content: P.guidePrompt(bp, unit, missing, asked) }], maxTokens: 64000 }));
      usage = addUsage(usage, r.usage);
      md = mergeTopics(md, fixGuide(r.text, missing), topics);
      missing = topics.filter(t => !md.includes(`{#${t.id.toLowerCase()}}`));
    }
    return { data: md, usage, note: missing.length ? `Missing: ${missing.map(t => t.id).join(', ')}` : '' };
  },

  async answers(step, settings, outs, live) {
    const bp = outs.blueprint.data;
    const pid = step.key.split(':')[1];
    const paper = bp.papers.find(p => p.id === pid);
    const items = bp.answerItems.filter(x => x.paper === pid);
    return answerItems.call(this, settings, live, bp, paper, items);
  },

  async predict(step, settings, outs, live) {
    const bp = outs.blueprint.data;
    const asked = askedMap(bp);
    const freq = bp.topics.map(t => `${t.id} ${t.title}: ${asked[t.id] ? asked[t.id].join(', ') : 'never asked'}`).join('\n');
    const r = await callJSON(settings, this.ctx(settings, live, {
      messages: [{ role: 'user', content: P.predictPrompt(bp, freq) }], schema: P.PREDICT_SCHEMA, maxTokens: 32000, effort: 'high',
    }));
    const d = r.data;
    d.predicted = (d.predicted || []).filter(p => p && p.question).map((p, i) => ({ ...p, id: 'P' + (i + 1), marks: +p.marks || 0, topics: (p.topics || []).map(x => String(x).toUpperCase()).filter(x => bp.topics.some(t => t.id === x)) }));
    const ids = new Set(d.predicted.map(p => p.id.toLowerCase()));
    const past = new Set(bp.answerItems.map(x => x.anchor));
    if (d.mock && d.mock.sections) {
      d.mock.minutes = +d.mock.minutes || bp.exam.minutes; d.mock.total_marks = +d.mock.total_marks || bp.exam.total_marks;
      for (const s of d.mock.sections) {
        s.questions = (s.questions || []).filter(q => q && q.parts && q.parts.length);
        s.pick = Math.max(1, Math.min(+s.pick || s.questions.length, s.questions.length || 1));
        for (const q of s.questions) for (const pt of q.parts) { pt.marks = +pt.marks || 0; const ref = String(pt.ref || '').toLowerCase(); pt.ref = ids.has(ref) || past.has(ref) ? ref : ''; }
      }
    } else d.mock = null;
    return { data: d, usage: r.usage, note: `${d.predicted.length} predicted questions` };
  },

  async predans(step, settings, outs, live) {
    const bp = outs.blueprint.data;
    const pr = outs.predict.data;
    const items = (pr.predicted || []).map(p => ({ anchor: p.id.toLowerCase(), heading: `${p.id}. ${cut(p.question.replace(/\s+/g, ' '), 170)}`, text: p.question, marks: p.marks, topics: p.topics || [] }));
    if (!items.length) return { data: '', usage: {} };
    return answerItems.call(this, settings, live, bp, null, items);
  },

  async trainer(step, settings, outs, live) {
    const bp = outs.blueprint.data;
    const n = +step.key.split(':')[1];
    const unit = bp.units.find(u => u.n === n);
    const topics = bp.topics.filter(t => t.unit === n);
    const r = await callJSON(settings, this.ctx(settings, live, {
      messages: [{ role: 'user', content: P.trainerPrompt(unit, topics, outs[`guide:${n}`].data) }], schema: P.TRAINER_SCHEMA, maxTokens: 32000,
    }));
    const d = r.data;
    const ok = new Set(topics.map(t => t.id));
    d.cards = (d.cards || []).filter(c => c && c.front && c.back).map(c => ({ ...c, topic: ok.has(String(c.topic).toUpperCase()) ? String(c.topic).toUpperCase() : '' }));
    d.blanks = (d.blanks || []).filter(b => b && b.text && b.answer).map(b => ({ ...b, text: b.text.replace(/_{3,}/g, '____'), topic: ok.has(String(b.topic).toUpperCase()) ? String(b.topic).toUpperCase() : '' })).filter(b => b.text.split('____').length === 2);
    return { data: d, usage: r.usage, note: `${d.cards.length} cards, ${d.blanks.length} blanks` };
  },

  async videos(step, settings, outs, live) {
    const bp = outs.blueprint.data;
    const n = +step.key.split(':')[1];
    const unit = bp.units.find(u => u.n === n);
    const topics = bp.topics.filter(t => t.unit === n);
    let r;
    try {
      r = await call(settings, this.ctx(settings, live, {
        docs: null, rules: 'You find good YouTube lessons for a university student. Reply with JSON only when you finish.',
        messages: [{ role: 'user', content: P.videosPrompt(bp, unit, topics) }], maxTokens: 16000, effort: 'low',
        tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: topics.length + 4, allowed_domains: ['youtube.com'] }],
      }));
    } catch (e) {
      if (e instanceof Anthropic.BadRequestError && /web search|web_search/i.test(e.message || '')) {
        return { data: {}, usage: {}, note: 'Web search is turned off for your Anthropic account, so topics get YouTube search buttons instead.' };
      }
      const fatal = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.RateLimitError || e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.APIUserAbortError || (e && e.name === 'AbortError') || (e instanceof Anthropic.BadRequestError && /credit/i.test(e.message || ''));
      if (fatal) throw e;
      return { data: {}, usage: e.usage || {}, note: 'No videos found (' + friendly(e) + '); topics get YouTube search buttons instead.' };
    }
    // only accept videos whose links came back from the search itself
    const found = new Map();
    for (const b of r.content) {
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) {
        for (const x of b.content) { const id = youtubeIds(x.url || '')[0]; if (id && !found.has(id)) found.set(id, (x.title || '').replace(/\s*-\s*YouTube\s*$/i, '')); }
      }
    }
    let parsed;
    try { parsed = parseJSON(r.text); } catch (e) { parsed = { topics: [] }; }
    const data = {};
    const ok = new Set(topics.map(t => t.id));
    for (const t of parsed.topics || []) {
      const tid = String(t.topic || '').toUpperCase();
      if (!ok.has(tid)) continue;
      for (const v of t.videos || []) {
        const id = youtubeIds(v.url || '')[0];
        if (!id || !found.has(id)) continue;
        (data[tid] = data[tid] || []).push([id, v.title || found.get(id) || 'YouTube lesson', v.channel || '', 0]);
      }
    }
    const nv = Object.values(data).reduce((a, x) => a + x.length, 0);
    return { data, usage: r.usage, note: `${nv} video${nv === 1 ? '' : 's'} for ${Object.keys(data).length} of ${topics.length} topics` };
  },

  async site(step, settings, outs, live) {
    live.text = 'Putting the pages together…'; this.tick();
    const parts = await assemble(this.project, outs);
    const others = await otherSubjects(this.project);
    const { files, stats } = await buildSite(this.project, parts, others);
    return { data: { files, stats, builtAt: Date.now() }, usage: {}, note: `${Object.keys(files).length} files` };
  },
};

async function answerItems(settings, live, bp, paper, items) {
  let usage = {}, md = '';
  const chunks = [];
  for (let i = 0; i < items.length; i += 24) chunks.push(items.slice(i, i + 24));
  for (const ch of chunks) {
    const r = await call(settings, this.ctx(settings, live, { messages: [{ role: 'user', content: P.answersPrompt(bp, paper, ch) }], maxTokens: 64000 }));
    usage = addUsage(usage, r.usage);
    md += fixAnswers(r.text, ch) + '\n\n';
  }
  let missing = items.filter(x => !md.includes(`{#${x.anchor}}`));
  if (missing.length) {
    live.text = `Writing ${missing.length} missed answer${missing.length > 1 ? 's' : ''}…`;
    const r = await call(settings, this.ctx(settings, live, { messages: [{ role: 'user', content: P.answersPrompt(bp, paper, missing) }], maxTokens: 64000 }));
    usage = addUsage(usage, r.usage);
    md = mergeAnswers(md, fixAnswers(r.text, missing), items);
    missing = items.filter(x => !md.includes(`{#${x.anchor}}`));
  }
  return { data: md.trim(), usage, note: missing.length ? `Missing: ${missing.map(x => x.anchor).join(', ')}` : `${items.length} answers` };
}

// ------------------------------------------------------------------ markdown repair
function fixGuide(md, topics) {
  let s = String(md || '').replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i, '$1');
  // headings: any level, with or without the anchor -> "### T05. Title {#t05}"
  s = s.replace(/^#{1,6}\s*\**(T\d+)\**[.:)]?\s*(.*?)\s*(\{#[^}]*\})?\s*$/gm, (m, id, title) => {
    const t = topics.find(x => x.id === id.toUpperCase() || +x.id.slice(1) === +id.slice(1));
    if (!t) return m;
    return `### ${t.id}. ${title.replace(/\*+/g, '').trim() || t.title} {#${t.id.toLowerCase()}}`;
  });
  // drop any other headings above level 3 that would break the page structure
  s = s.replace(/^#{1,2}\s+(.*)$/gm, '**$1**');
  // keep only from the first topic heading
  const i = s.search(/^### T\d+\. /m);
  return i > 0 ? s.slice(i) : s;
}
function splitByHeading(md, re) {
  const out = {};
  const parts = md.split(/^(?=### )/m);
  for (const p of parts) { const m = re.exec(p); if (m) out[m[1]] = p.trim(); }
  return out;
}
function mergeTopics(md, extra, topics) {
  const a = splitByHeading(md, /\{#(t\d+)\}/), b = splitByHeading(extra, /\{#(t\d+)\}/);
  return topics.map(t => a[t.id.toLowerCase()] || b[t.id.toLowerCase()] || '').filter(Boolean).join('\n\n');
}
function fixAnswers(md, items) {
  let s = String(md || '').replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i, '$1');
  s = s.replace(/^#{1,2}\s+(.*)$/gm, '**$1**');
  // a heading that lost its anchor but matches an item's heading text: put the anchor back
  s = s.replace(/^#{3,4}\s+(.*?)\s*$/gm, (m, h) => {
    if (/\{#[^}]+\}\s*$/.test(h)) return '### ' + h;
    const plain = h.replace(/\*+/g, '').trim();
    const it = items.find(x => plain.startsWith(x.heading.split('. ')[0] + '.') || x.heading === plain);
    return it ? `### ${plain} {#${it.anchor}}` : `#### ${plain}`;
  });
  s = s.replace(/^(Question|Topics):.*$/gm, '');
  const i = s.search(/^### /m);
  return i > 0 ? s.slice(i) : s;
}
function mergeAnswers(md, extra, items) {
  const re = /\{#([a-z0-9-]+)\}/;
  const a = splitByHeading(md, re), b = splitByHeading(extra, re);
  return items.map(x => a[x.anchor] || b[x.anchor] || '').filter(Boolean).join('\n\n');
}

// ------------------------------------------------------------------ gather everything for the builder
export async function assemble(project, outs) {
  const bp = outs.blueprint.data;
  const get = k => (outs[k] && outs[k].status === 'done' ? outs[k].data : null);
  const guide = {}, trainer = {}, answers = {};
  for (const u of bp.units) { guide[u.n] = get(`guide:${u.n}`) || ''; trainer[u.n] = get(`trainer:${u.n}`) || { cards: [], blanks: [] }; }
  for (const p of bp.papers) answers[p.id] = get(`answers:${p.id}`) || '';
  const videos = {};
  const need = bp.docVideos.filter(v => !v.title && !v.looked).map(v => v.id);
  if (need.length) {
    const found = await videoTitles(need);
    for (const v of bp.docVideos) if (need.includes(v.id)) { v.looked = true; if (found[v.id]) { v.title = found[v.id]; v.channel = found['@' + v.id] || ''; } }
    if (outs.blueprint) await db.put('outputs', outs.blueprint);   // remember the titles (or that none came) for later rebuilds
  }
  const others = [];
  for (const v of bp.docVideos) {
    const title = v.title || 'YouTube lesson from your documents';
    if (v.topic) (videos[v.topic] = videos[v.topic] || []).push([v.id, title, v.channel || '', 1]);
    else others.push([v.id, title, v.channel || '', 1]);
  }
  for (const u of bp.units) {
    const vd = get(`videos:${u.n}`) || {};
    for (const [t, list] of Object.entries(vd)) for (const y of list) {
      const have = videos[t] = videos[t] || [];
      if (!have.some(x => x[0] === y[0]) && have.length < 4) have.push(y);
    }
  }
  return { bp, guide, answers, trainer, videos, docVideos: others, answerItems: bp.answerItems, predict: get('predict'), predans: get('predans') };
}
// best-effort titles for document links (YouTube oEmbed; skipped quietly if blocked)
async function videoTitles(ids) {
  const out = {};
  await Promise.all(ids.slice(0, 80).map(async id => {
    try {
      const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 4000);
      const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: ac.signal });
      clearTimeout(t);
      if (r.ok) { const j = await r.json(); out[id] = j.title || ''; out['@' + id] = j.author_name || ''; }
    } catch (e) { /* offline or blocked */ }
  }));
  return out;
}
export async function otherSubjects(project) {
  if (!project.linkOthers) return [];
  const all = await db.all('projects');
  const out = [];
  for (const p of all) {
    if (p.id === project.id) continue;
    const o = await db.get('outputs', [p.id, 'site']);
    if (!o || o.status !== 'done') continue;
    const b = await db.get('outputs', [p.id, 'blueprint']);
    const sj = b && b.data && b.data.subject;
    out.push({ name: (sj && (sj.short || sj.name)) || p.name, full: p.name, slug: p.slug });
  }
  // two subjects with the same short label: use their full names
  const mine = await db.get('outputs', [project.id, 'blueprint']);
  const own = mine && mine.data && mine.data.subject && mine.data.subject.short;
  for (const o of out) if (o.name === own || out.filter(x => x.name === o.name).length > 1) o.name = o.full;
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
