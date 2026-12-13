// Builds the study website (same pages and look as the hand-made subject sites) from the generated parts.
import { Marked } from '../lib/marked.esm.js';
import { makePlan, roman } from './plan.js';

const TPL = {};
export async function loadTemplates() {
  for (const n of ['hub.html', 'videos.html', 'trainer.html', 'ask.html', 'site.css', 'icon.svg']) {
    if (!TPL[n]) {
      const r = await fetch(new URL(`../templates/${n}`, import.meta.url));
      if (!r.ok) throw new Error('Template missing: ' + n);
      TPL[n] = await r.text();
    }
  }
  return TPL;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'subject';
const jsonInScript = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
function must(s, a, b, n = 1) {
  const c = s.split(a).length - 1;
  if (c !== n) throw new Error(`template: expected ${n} of ${a.slice(0, 40)}, found ${c}`);
  return s.split(a).join(b);
}
const fill = (s, map) => s.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in map ? esc(map[k]) : m));

// ------------------------------------------------------------------ markdown -> pandoc-like HTML (section-divs)
const marked = new Marked({ gfm: true });
marked.use({
  renderer: {
    heading(tok) {
      let raw = this.parser.parseInline(tok.tokens);
      let id = '';
      const m = /\s*\{#([A-Za-z0-9_-]+)\}\s*$/.exec(raw);
      if (m) { id = m[1]; raw = raw.slice(0, m.index); }
      else id = slugify(raw.replace(/<[^>]+>/g, ''));
      return `<h${tok.depth} id="${id}">${raw}</h${tok.depth}>\n`;
    },
  },
});
function sanitize(root) {
  root.querySelectorAll('script,style,iframe,object,embed,form,input,button,link,meta,base').forEach(e => e.remove());
  for (const el of root.querySelectorAll('*')) {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      else if ((a.name === 'href' || a.name === 'src') && /^\s*(javascript|data|vbscript):/i.test(a.value)) el.removeAttribute(a.name);
    }
  }
}
export function mdToHtml(md) {
  const html = marked.parse(md);
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const src = doc.getElementById('root');
  sanitize(src);
  const out = doc.createElement('div');
  const stack = [{ level: 1, el: out }];
  for (const node of [...src.childNodes]) {
    const m = node.nodeType === 1 && /^H([2-4])$/.exec(node.tagName);
    if (m) {
      const lv = +m[1];
      while (stack[stack.length - 1].level >= lv) stack.pop();
      const sec = doc.createElement('section');
      sec.className = 'level' + lv;
      if (node.id) { sec.id = node.id; node.removeAttribute('id'); }
      sec.appendChild(node);
      stack[stack.length - 1].el.appendChild(sec);
      stack.push({ level: lv, el: sec });
    } else stack[stack.length - 1].el.appendChild(node);
  }
  for (const t of out.querySelectorAll('table')) {
    const w = doc.createElement('div'); w.className = 'tw';
    t.parentNode.insertBefore(w, t); w.appendChild(t);
  }
  for (const a of out.querySelectorAll('a[href^="http"]')) { a.target = '_blank'; a.rel = 'noopener'; }
  return out.innerHTML.replace(/Beyond notes:?/g, '<span class="bn">Beyond notes</span>');
}
function tocOf(html, short) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const toc = [];
  for (const s2 of doc.querySelectorAll('div > section.level2')) {
    const h = s2.querySelector('h2');
    const kids = [...s2.querySelectorAll(':scope > section.level3')].map(s3 => [s3.id, (short || (x => x))(clean(s3.querySelector('h3').textContent))]);
    toc.push([s2.id, clean(h.textContent), kids]);
  }
  return '<ol class="t1">' + toc.map(([id, name, kids]) => `<li><a href="#${esc(id)}"><b>${esc(name)}</b></a><ol class="t2">` +
    kids.map(([i, x]) => `<li><a href="#${esc(i)}">${esc(x)}</a></li>`).join('') + '</ol></li>').join('') + '</ol>';
}
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 2).replace(/\s+\S*$/, '') + '…');

// text lines of a section, for the Ask a doubt knowledge base (port of lines_of)
function linesOf(node) {
  const out = [];
  for (const el of node.childNodes) {
    if (el.nodeType === 3) { const s = clean(el.textContent); if (s) out.push(s); continue; }
    if (el.nodeType !== 1) continue;
    const n = el.tagName.toLowerCase();
    if (n === 'h2' || n === 'h3') continue;
    if (n === 'h4') { out.push(clean(el.textContent) + ':'); continue; }
    if (n === 'section') { out.push(...linesOf(el)); continue; }
    if ((n === 'div' && el.classList.contains('tw')) || n === 'table') {
      for (const tr of el.querySelectorAll('tr')) {
        const cells = [...tr.querySelectorAll('th,td')].map(c => clean(c.textContent)).filter(Boolean);
        if (cells.length) out.push(cells.join(' | '));
      }
      continue;
    }
    if (n === 'ul' || n === 'ol') { for (const li of el.querySelectorAll(':scope > li')) out.push('• ' + clean(li.textContent)); continue; }
    if (n === 'pre') { out.push(el.textContent.replace(/[ \t]+$/gm, '').trim()); continue; }
    const s = clean(el.textContent); if (s) out.push(s);
  }
  return out;
}

// ------------------------------------------------------------------ chrome shared by every page
const PAGES = [['', 'Hub'], ['guide.html', 'Study guide'], ['papers.html', 'Solved papers'], ['trainer.html', 'Trainer'], ['videos/', 'Videos'], ['ask.html', 'Ask a doubt']];
function makeBar(meta) {
  return (active, root) => {
    let links = PAGES.map(([h, t]) => `<a href="${root}${h || './'}"${h === active ? ' aria-current="page"' : ''}>${t}</a>`).join('');
    for (const o of meta.others || []) links += `<a href="${root}../${esc(o.slug)}/">${esc(o.name)}</a>`;
    const logo = esc(meta.logo);
    return `<nav class="plbar" aria-label="Site"><a class="plbrand" href="${root || './'}"><b${meta.logo.length > 3 ? ' style="width:auto;padding:0 6px"' : ''}>${logo}</b><span>${esc(meta.brand)}</span></a><div class="pllinks">${links}</div></nav>`;
  };
}
const headExtra = aroot => '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
  + '<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:ital,wght@0,400;0,500;0,600;1,400&display=swap" rel="stylesheet">'
  + `<link rel="stylesheet" href="${aroot}assets/site.css"><link rel="icon" href="${aroot}assets/icon.svg" type="image/svg+xml"><meta name="theme-color" content="#ffd23f">`;
const DOC_CSS = '<style>.dbody pre{overflow-x:auto;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:10px 12px;font-size:13.5px;line-height:1.35;margin:10px 0 14px}.dbody pre code{background:none;padding:0;font-size:inherit}.dbody .wl{font-size:14.5px}.dbody .pr{font-size:15px;color:var(--mute)}</style>';
const DOC_JS = `(()=>{const q=document.getElementById("dq"),n=document.getElementById("dn"),toc=document.getElementById("toc"),secs=[...document.querySelectorAll("article section.level3")];
const txt=new Map(secs.map(s=>[s,s.textContent.toLowerCase()]));
function run(){const v=q.value.trim().toLowerCase();let c=0;
 for(const s of secs){const m=!v||txt.get(s).includes(v);s.hidden=!m;const kids=[...s.querySelectorAll("section.level4")];const mk=v&&m?kids.filter(k=>k.textContent.toLowerCase().includes(v)):[];
  for(const k of kids)k.hidden=mk.length?!mk.includes(k):false;if(m&&v)c+=mk.length||1}
 for(const s of document.querySelectorAll("article section.level2")){const any=!v||[...s.querySelectorAll("section.level3")].some(x=>!x.hidden)||(!s.querySelector("section.level3")&&s.textContent.toLowerCase().includes(v));s.hidden=!any}
 for(const a of toc.querySelectorAll("a[href^='#']")){const t=document.getElementById(a.getAttribute("href").slice(1));const li=a.closest("li");if(li&&t)li.hidden=!!t.closest("[hidden]")}
 n.textContent=v?(c?c+" section"+(c>1?"s":"")+" match":"No match. Try a shorter word."):"";}
q.addEventListener("input",run);
const det=document.getElementById("tocd");const mq=matchMedia("(min-width:1000px)");const sync=()=>{det.open=mq.matches};sync();mq.addEventListener("change",sync);
toc.addEventListener("click",e=>{if(e.target.closest("a")&&!mq.matches)det.open=false});
if(location.hash){const t=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t)setTimeout(()=>t.scrollIntoView(),0)}
const links=[...toc.querySelectorAll("a[href^='#']")];const byId=new Map(links.map(a=>[a.getAttribute("href").slice(1),a]));
const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){const a=byId.get(e.target.id);if(a){links.forEach(x=>x.removeAttribute("aria-current"));a.setAttribute("aria-current","true")}}},{rootMargin:"0px 0px -70% 0px"});
for(const id of byId.keys()){const t=document.getElementById(id);if(t)io.observe(t)}
const tt=document.getElementById("totop");addEventListener("scroll",()=>{tt.hidden=scrollY<900},{passive:true});tt.addEventListener("click",()=>scrollTo({top:0,behavior:"smooth"}));
})();`;
function docPage(meta, bar, { title, sub, toc, body, active }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(meta.logo)}</title>
<meta name="description" content="${esc(sub)}">
${headExtra('')}
${DOC_CSS}
</head>
<body class="doc">
${bar(active, '')}
<header class="dhead"><div class="dwrap"><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></header>
<div class="dwrap dgrid">
<aside class="dside"><details id="tocd" open><summary>Contents</summary>
<div class="dfind"><input id="dq" type="search" placeholder="Search this page" aria-label="Search this page"><p id="dn" aria-live="polite"></p></div>
<nav id="toc" aria-label="Contents">${toc}</nav></details></aside>
<article class="dbody">
${body}
</article>
</div>
<button id="totop" class="totop" hidden aria-label="Back to top">Top</button>
<footer class="dfoot"><div class="dwrap"><p>${esc(meta.name)}. Study notes written for exam revision from the class material, syllabus and past papers. Back to the <a href="./">study hub</a>.</p></div></footer>
<script>${DOC_JS}</script>
</body>
</html>`;
}

// ------------------------------------------------------------------ the build
// parts = { bp, guide: {unitN: md}, answers: {paperId: md}, predict, predans, trainer: {unitN: {cards, blanks}}, videos: {topicId: [[id,title,channel,fromDocs]]}, docVideos: [[id,title]] }
export async function buildSite(project, parts, others = []) {
  const T = await loadTemplates();
  const bp = parts.bp;
  const subj = bp.subject;
  const key = project.slug;
  const logo = (subj.short || project.name || 'S').slice(0, 8);
  const meta = { name: subj.name || project.name, logo, brand: cut(subj.name || project.name, 28), others };
  const bar = makeBar(meta);
  const units = bp.units.map(u => { const sh = u.short || `Unit ${roman(u.n)}`; return { n: u.n, name: /^unit\b/i.test(u.name) ? u.name : `${sh}: ${u.name}`, short: sh, raw: u.name.replace(/^unit\s+[ivx\d]+\s*[:.-]\s*/i, '') }; });
  const unitOf = Object.fromEntries(units.map(u => [u.n, u]));
  const topics = bp.topics;
  const TOP = Object.fromEntries(topics.map(t => [t.id, t]));
  const files = {};

  // ---- answer anchors and labels
  const ANS = {};             // anchor -> label
  const ansByTopic = {};      // topic -> [anchor]
  const askedBy = {};         // topic -> Set(paper name)
  const LBL = {};
  for (const it of parts.answerItems) {
    ANS[it.anchor] = `${it.short} ${cut(it.text.replace(/\s+/g, ' '), 90)}`;
    LBL[it.anchor] = it.short;
    for (const t of it.topics) { (ansByTopic[t] = ansByTopic[t] || []).push(it.anchor); if (it.paperName) (askedBy[t] = askedBy[t] || new Set()).add(it.paperShort); }
  }
  const pred = (parts.predict && parts.predict.predicted) || [];
  for (const p of pred) {
    const a = p.id.toLowerCase();
    ANS[a] = `${p.id.toUpperCase()} ${cut(p.question.replace(/\s+/g, ' '), 90)}`;
    LBL[a] = `Predicted ${p.id.toUpperCase()}`;
    for (const t of p.topics || []) (ansByTopic[t] = ansByTopic[t] || []).push(a);
  }

  // ---- study guide
  let gmd = `## Start here {#start}\n\n### How this guide works {#start-how}\n\nThis guide covers ${esc(meta.name)} in **${topics.length} topics across ${units.length} unit${units.length > 1 ? 's' : ''}**, written from your class material, syllabus and past papers.\n\nEvery topic has the same parts, so you always know where to look: **In one line** (the first sentence of your answer), **Key points** (what earns the marks), **Draw this** (the diagram to practise by hand), tables, an **Example**, a **Memory hook**, an **Exam tip**, and **Asked in** (which past papers asked it; topics asked in two or more papers are marked **Hot**).\n\nTopics marked <span class="bn">Beyond notes</span> are named in the syllabus or a past paper but not taught in the material you uploaded; their notes are kept short.\n\n`;
  gmd += `### The paper {#start-paper}\n\n| Part | What you get | Marks |\n|---|---|---|\n` + bp.exam.pattern.map(r => `| ${mdCell(r.part)} | ${mdCell(r.what)} | ${mdCell(r.marks)} |`).join('\n') + '\n\n';
  if (bp.exam.time_plan) gmd += `**Time plan:** ${bp.exam.time_plan}\n\n`;
  gmd += `### How to write an answer {#start-frame}\n\n**Answer frame:** ${bp.exam.answer_frame}\n\n${bp.exam.word_guide ? '**Length:** ' + bp.exam.word_guide + '\n\n' : ''}${bp.gaps ? '**Note:** ' + bp.gaps + '\n\n' : ''}`;
  const vidCount = t => (parts.videos[t] || []).length;
  for (const u of units) {
    gmd += `## ${u.name} {#unit-${u.n}}\n\n`;
    let md = parts.guide[u.n] || '';
    const chunks = md.split(/^(?=### )/m);
    for (const ch of chunks) {
      const m = /^### (T\d+)\./.exec(ch);
      gmd += ch.replace(/\s+$/, '') + '\n\n';
      if (m && TOP[m[1]]) {
        const t = m[1], a = ansByTopic[t] || [], nv = vidCount(t);
        gmd += `<p class="wl">Model answers: ${a.length ? [...new Set(a)].map(x => `<a href="papers.html#${x}">${esc(LBL[x] || x.toUpperCase())}</a>`).join(', ') : 'see the points above'} · <a href="videos/#${t.toLowerCase()}">${nv ? nv + ' YouTube lesson' + (nv > 1 ? 's' : '') : 'YouTube search'}</a> · <a href="./#${t.toLowerCase()}">Open in the hub</a></p>\n\n`;
      }
    }
  }
  const gbody = mdToHtml(gmd);
  files['guide.html'] = docPage(meta, bar, {
    title: `${logo}: Exam Study Guide`,
    sub: `All ${topics.length} topics in ${units.length} unit${units.length > 1 ? 's' : ''}: one-line definitions, key points, the diagram to draw, tables, examples, memory hooks and where each topic was asked. Search the page or jump from Contents.`,
    toc: tocOf(gbody, x => x.replace(/^(T\d+)\. /, '$1 ')), body: gbody, active: 'guide.html',
  });

  // ---- solved papers
  let pmd = '';
  const papers = bp.papers || [];
  if (pred.length || (parts.predict && parts.predict.advice)) {
    pmd += `## Predicted questions {#pred}\n\n### How the predictions were made {#pred-how}\n\n${parts.predict.advice || ''}\n\n| Topic | Asked in | Times |\n|---|---|---|\n`;
    const rows = topics.map(t => [t, askedBy[t.id] ? [...askedBy[t.id]] : []]).filter(r => r[1].length).sort((a, b) => b[1].length - a[1].length).slice(0, 20);
    pmd += rows.map(([t, ps]) => `| [${t.id}](guide.html#${t.id.toLowerCase()}) ${mdCell(t.title)} | ${mdCell(ps.join(', '))} | ${ps.length} |`).join('\n') + '\n\n';
    if (pred.length) {
      pmd += `### Predicted questions {#pred-list}\n\n| No. | Question | Marks | Why |\n|---|---|---|---|\n` + pred.map(p => `| [${p.id.toUpperCase()}](#${p.id.toLowerCase()}) | ${mdCell(p.question)} | ${p.marks} | ${mdCell(p.why)} |`).join('\n') + '\n\n';
    }
  }
  for (const p of papers) {
    pmd += `## ${p.name} {#${p.anchor}}\n\n<p class="pr">${esc(paperRule(p))}</p>\n\n` + (parts.answers[p.id] || '_The answers to this paper were not generated._') + '\n\n';
  }
  const mock = parts.predict && parts.predict.mock;
  if (mock) {
    pmd += `## Mock paper {#mock-paper}\n\n### The mock paper {#mock-paper-q}\n\n<p class="pr">${esc(paperRule(mock))} Sit it in the <a href="trainer.html#mock">trainer</a> against the clock.</p>\n\n`;
    for (const s of mock.sections) {
      pmd += `**${s.title}.** ${s.rule}\n\n`;
      for (const q of s.questions) {
        pmd += q.parts.map((pt, i) => `- ${q.parts.length > 1 ? `${q.label}(${String.fromCharCode(97 + i)})` : q.label}. ${pt.text} [${pt.marks}]${pt.ref && ANS[pt.ref] ? ` ([answer](#${pt.ref}))` : ''}`).join('\n') + '\n';
      }
      pmd += '\n';
    }
  }
  if (parts.predans) pmd += `## Predicted questions answered {#pred-ans}\n\n${parts.predans}\n\n`;
  const pbody = mdToHtml(pmd || '## Papers {#none}\n\nNo past papers were found in your documents.');
  files['papers.html'] = docPage(meta, bar, {
    title: `${logo}: Solved Papers and Predicted Questions`,
    sub: `${papers.length ? `Model answers to every question of ${papers.length} past paper${papers.length > 1 ? 's' : ''} (${papers.map(p => p.name).join(', ')})` : 'Model answers'}${pred.length ? `, ${pred.length} predicted questions answered` : ''}${mock ? ' and a mock paper in the latest pattern' : ''}.`,
    toc: tocOf(pbody, x => cut(x, 66)), body: pbody, active: 'papers.html',
  });

  // ---- revision plan
  const answersByUnit = {};
  for (const u of units) {
    const ts = topics.filter(t => t.unit === u.n).sort((a, b) => (askedBy[b.id] ? askedBy[b.id].size : 0) - (askedBy[a.id] ? askedBy[a.id].size : 0));
    const seen = new Set(), list = [];
    for (const t of ts) for (const a of ansByTopic[t.id] || []) if (!seen.has(a)) { seen.add(a); list.push(a); }
    answersByUnit[u.n] = list;
  }
  const mockNames = [mock ? 'the Mock paper' : '', papers[0] ? `the ${papers[0].name} paper` : ''].filter(Boolean);
  const days = makePlan({ topics: topics.map(t => ({ id: t.id, u: t.unit, short: t.short })), units, answersByUnit, nDays: project.planDays || 14, mockNames });
  const DAYOF = {};
  for (const d of days) {
    for (const x of d.topics) DAYOF[x] = d.day;
    const us = [...new Set(d.topics.map(x => TOP[x].unit))].sort((a, b) => a - b);
    if (d.topics.length) { d.u = us[0]; d.short = `${unitOf[us[0]] ? 'U' + us[0] : ''} · ${d.topics[0]}${d.topics.length > 1 ? '-' + d.topics[d.topics.length - 1].slice(1) : ''}`; }
    else if (d.answers.length) { const t = topics.find(t => (ansByTopic[t.id] || []).includes(d.answers[0])); d.u = t ? t.unit : 0; d.short = `U${d.u} answers`; }
    else { d.u = 0; d.short = d.kind === 'full' ? 'Full mock' : 'Revise'; }
  }

  // ---- topic rows for hub and videos page
  const short = t => clean(t.short || t.title.split(/[;:(]/)[0]);
  const hubTopics = topics.map(t => {
    const ps = askedBy[t.id] ? [...askedBy[t.id]] : [];
    const yt = parts.videos[t.id] || [];
    return {
      id: t.id, u: t.unit, title: t.title, short: short(t), asked: ps.join(', '), pri: ps.length >= 2 ? 'Hot' : ps.length ? 'High' : '',
      num: !!t.numerical, beyond: !!t.beyond_documents, day: DAYOF[t.id] || days.length,
      ans: (ansByTopic[t.id] || []).map(a => [a, ANS[a]]), yt,
      keys: (t.keywords || []).join(' ') + ' ' + yt.map(y => y[1] + ' ' + y[2]).join(' '),
      yq: `${short(t)} ${subj.short && subj.short.length > 1 ? '' : ''}${subj.name ? subj.name.split(/[(:]/)[0].trim() : ''} lecture`.replace(/\s+/g, ' ').trim(),
    };
  });
  const hot = hubTopics.filter(t => t.pri === 'Hot').sort((a, b) => b.asked.split(',').length - a.asked.split(',').length).slice(0, 14).map(t => t.id);
  const nVid = hubTopics.reduce((a, t) => a + t.yt.length, 0);
  const nDocVid = new Set(hubTopics.flatMap(t => t.yt.filter(y => y[3]).map(y => y[0]))).size;

  // ---- trainer
  const cards = [], blanks = [];
  for (const u of units) {
    const tr = parts.trainer[u.n]; if (!tr) continue;
    for (const c of tr.cards || []) if (c.front && c.back) cards.push({ u: u.n, f: c.front, b: c.back, t: c.topic || '' });
    for (const b of tr.blanks || []) if (b.text && b.answer && b.text.includes('____')) blanks.push({ u: u.n, q: b.text, a: b.answer, s: b.topic || '' });
  }
  const PAPERS = {};
  const conv = (p, isMock) => ({
    name: p.name, note: isMock ? (p.note || 'Predicted paper in the latest pattern') : `${p.name} paper`, minutes: p.minutes || bp.exam.minutes || 180,
    total: p.total_marks || bp.exam.total_marks || 100,
    sections: p.sections.map(s => ({
      title: s.title, rule: s.rule, pick: Math.max(1, Math.min(s.pick || s.questions.length, s.questions.length)),
      items: s.questions.map(q => ({ label: q.label, parts: q.parts.map(pt => ({ t: pt.text, m: +pt.marks || 0, ref: isMock ? (ANS[pt.ref] ? pt.ref : '') : (pt.anchor || '') })) })),
    })),
  });
  if (mock) PAPERS.mock = conv(mock, true);
  for (const p of papers) PAPERS[p.id] = conv(p, false);
  let tr = T['trainer.html'];
  tr = fill(tr, { SHORT: logo, LEAD: `${meta.name}. Clear your due flashcards, fire through fill-in-the-blanks, and sit ${Object.keys(PAPERS).length ? 'the papers' : 'a paper'} against the clock. Progress is saved on this device.` });
  tr = must(tr, '__CARDS__', jsonInScript(cards));
  tr = must(tr, '__BLANKS__', jsonInScript(blanks));
  tr = must(tr, '__PAPERS__', jsonInScript(Object.keys(PAPERS).length ? PAPERS : { none: { name: 'No paper', note: 'No past paper was uploaded', minutes: bp.exam.minutes || 180, total: 0, sections: [] } }));
  tr = must(tr, '__ANSWERS__', 'papers.html');
  tr = must(tr, '__META__', jsonInScript({ key, units: units.map(u => u.short) }));
  tr = must(tr, '<title>Recall Trainer · ' + esc(logo) + '</title>', '<title>Recall Trainer · ' + esc(logo) + '</title>' + headExtra(''));
  tr = must(tr, '<body>', '<body>\n' + bar('trainer.html', ''));
  files['trainer.html'] = tr;

  // ---- videos page
  const vd = {
    units, topics: hubTopics, others: parts.docVideos || [],
    lead: nVid ? `${nVid} YouTube lessons sorted into the ${topics.length} topics${nDocVid ? `, including ${nDocVid} linked in your documents` : ''}. Tap a video to play it here. Every topic also has a YouTube search button.` : `A YouTube search for each of the ${topics.length} topics. Tap one to see the lessons on YouTube.`,
    foot: 'Web picks were found by searching the web for each topic and have not been watched: check the first minute to see that it suits you. Videos marked From your documents are the links in the material you uploaded.',
  };
  let v = fill(T['videos.html'], { SHORT: logo, DESC: `YouTube lessons for ${meta.name}, sorted by unit and topic.` });
  v = must(v, '<!--HEAD-->', headExtra('../'));
  v = must(v, '<!--SITEBAR-->', bar('videos/', '../'));
  v = must(v, '/*__DATA__*/{}', jsonInScript(vd));
  files['videos/index.html'] = v;

  // ---- hub
  const nAns = Object.keys(ANS).length;
  const resCards = [
    { kind: 'Read', t: 'Study guide', d: `${topics.length} topics in ${units.length} units: definitions, key points, the diagram to draw, tables, examples and where each was asked`, url: 'guide.html' },
    { kind: 'Practise', t: 'Solved papers and predictions', d: `${papers.length} past paper${papers.length === 1 ? '' : 's'} answered${pred.length ? `, ${pred.length} predicted questions` : ''}${mock ? ' and a mock paper' : ''}: ${nAns} model answers in all`, url: 'papers.html' },
    { kind: 'Recall', t: 'Recall trainer', d: `${cards.length} flashcards with spaced repetition, ${blanks.length} quick-fire blanks, and a timed exam simulator for ${Object.keys(PAPERS).length} paper${Object.keys(PAPERS).length === 1 ? '' : 's'}`, url: 'trainer.html' },
    { kind: 'Watch', t: 'Videos', d: nVid ? `${nVid} YouTube lessons by topic; they play on the page` : 'A YouTube search for every topic', url: 'videos/' },
    { kind: 'Ask', t: 'Ask a doubt', d: 'Type any question: the answer is written from these notes first, then from the internet', url: 'ask.html' },
    { kind: 'Track', t: 'Revision tracker (spreadsheet)', d: `${topics.length} topics by plan day with priority, past papers, model answers and tick columns; opens in Excel or Google Sheets`, url: `${key}-revision-tracker.csv`, dl: 1 },
  ];
  for (const o of others) resCards.push({ kind: 'Other subject', t: o.name, d: 'Another subject on this website', url: `../${o.slug}/` });
  const durationText = (m => m >= 60 ? `${Math.floor(m / 60)} hour${m >= 120 ? 's' : ''}${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`)(bp.exam.minutes || 180);
  const start = project.planStart || new Date().toISOString().slice(0, 10);
  const hub = {
    key, short: logo, start, days, topics: hubTopics, units, ans: ANS, hot, cards: resCards,
    kick: `${esc(meta.name)}${subj.code ? ` · <b>${esc(subj.code)}</b>` : ''} · end-term exam`,
    h1: `${logo} study hub`,
    lead: `Everything for the ${meta.name} exam in one place: today's plan, every resource, and all ${topics.length} topics with their YouTube lessons, notes, model answers and past-paper questions.`,
    searchHint: `Search topics, e.g. ${hubTopics.slice(0, 3).map(t => t.short).join(', ')}`,
    hotsub: 'If time is short, start here. Each of these was asked in two or more past papers. Tap one to open it below.',
    paper: [...bp.exam.pattern.map(r => [r.part, esc(`${r.what}${r.marks ? ' (' + r.marks + ')' : ''}`)]),
      ...(bp.exam.time_plan ? [['Time plan', esc(bp.exam.time_plan)]] : []), ['Long answer', esc(bp.exam.answer_frame)]],
    routine: [['Morning', "Watch the day's topic lessons (Watch buttons below), then read the topics in the study guide"],
      ['Afternoon', 'Write one answer by hand; on answer days write the listed model answers from memory'],
      ['5:00 pm', 'Answer days: 55-minute mini-mock (one long answer and two short ones)'],
      ['8:00 pm', 'Trainer: clear the due flashcards (20 min)'],
      ['Last days', `10:00 am full mock in the trainer: ${esc(durationText)}, by hand, then tick the rubric`]],
    plannote: `Dashed days have a mock. Tap a day to see its plan. Change the start date if your exam is earlier or later; the plan and the calendar file follow it. Reminders: flashcards 8:00 pm every day, mini-mocks 5:00 pm on answer days, full mocks 10:00 am on the last days.`,
    foot: [bp.gaps, nVid ? 'Videos marked From your documents come from the links in your material; Web pick marks a lesson found by a web search.' : ''].filter(Boolean).join(' '),
    minutes: bp.exam.minutes || 180, durationText,
  };
  let h = fill(T['hub.html'], { SHORT: logo, DESC: `Free study hub for ${meta.name}: ${days.length}-day plan, notes for all ${topics.length} topics, solved past papers, predicted questions, YouTube lessons and a recall trainer.` });
  h = must(h, '<!--HEAD-->', headExtra(''));
  h = must(h, '<!--SITEBAR-->', bar('', ''));
  h = must(h, '/*__DATA__*/{}', jsonInScript(hub));
  files['index.html'] = h;

  // ---- tracker spreadsheet
  const csvCell = s => /[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s);
  const dateOf = d => { const t = new Date(Date.parse(start + 'T00:00:00Z') + (d - 1) * 864e5); return t.toISOString().slice(0, 10); };
  const rows = [['ID', 'Topic', 'Unit', 'Priority', 'Asked in', 'Plan day', 'Date', 'Study guide', 'Model answers', 'Watch', 'Watched', 'Read', 'Flashcards', 'Answer written']];
  for (const t of hubTopics) rows.push([t.id, t.title, (unitOf[t.u] || {}).short || t.u, t.pri, t.asked, t.day, dateOf(t.day), `guide.html#${t.id.toLowerCase()}`, t.ans.map(a => a[0].toUpperCase()).join(' '), t.yt[0] ? `https://www.youtube.com/watch?v=${t.yt[0][0]}` : '', 'No', 'No', 'No', 'No']);
  files[`${key}-revision-tracker.csv`] = '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

  // ---- Ask a doubt
  const examples = (pred.length ? pred.map(p => p.question) : topics.map(t => `What is ${t.short}?`)).map(q => cut(q.replace(/\s+/g, ' '), 70)).slice(0, 8);
  const SYN = {};
  for (const t of topics) for (const k of t.keywords || []) {
    if (/^[A-Z][A-Z0-9&-]{1,7}$/.test(k) && !SYN[k.toLowerCase()]) SYN[k.toLowerCase()] = t.title.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const sname = (subj.name || project.name).split(/[(:]/)[0].trim();
  let a = fill(T['ask.html'], {
    SHORT: logo, KEY: key, EXAM_LABEL: 'Exam answer',
    ASK_DESC: `Ask any ${meta.name} doubt. Answers come from the study notes first, then from the internet.`,
    ASK_INTRO: `Type any question from ${meta.name}. The answer is written from the study notes first. If the notes don't cover it, it comes from the internet, with one-tap web searches.`,
    ASK_PH: `For example: ${examples[0] || 'Explain the first topic'}`,
  });
  a = must(a, '__ASK_SYS__', jsonInScript(`You help a ${subj.programme ? subj.programme + ' ' : 'university '}student revise ${meta.name}${subj.code ? ' (' + subj.code + ')' : ''} for the end-term exam. Answer the student's doubt from the NOTES first: they are the study notes made from the class material, and they are the authority.`));
  a = must(a, '__ASK_FMT__', jsonInScript(`Format: an exam answer of about 300 words with short bold headings that follow this answer frame: ${bp.exam.answer_frame}. Use bullets, or a small markdown table for a difference question, and end with a one-line conclusion.`));
  a = must(a, '__ASK_EX__', jsonInScript(examples));
  a = must(a, '__ASK_SYN__', jsonInScript(SYN));
  a = must(a, '__ASK_WEB__', jsonInScript([['Google', 'the whole web', `{q} ${sname}`], ['Lecture notes', 'PDF notes from universities', `{q} ${sname} notes filetype:pdf`], ['NPTEL', 'IIT and IISc courses', 'site:nptel.ac.in {q}']]));
  a = must(a, '<!--HEAD-->', headExtra(''));
  a = must(a, '<!--SITEBAR-->', bar('ask.html', ''));
  files['ask.html'] = a;

  // ---- knowledge base for Ask a doubt (from our own notes only)
  const docs = [];
  const unitName = {};
  for (const u of units) unitName['unit-' + u.n] = `Unit ${u.n}: ${u.raw}`;
  const gd = new DOMParser().parseFromString(`<div>${gbody}</div>`, 'text/html');
  for (const sec of gd.querySelectorAll('section.level3')) {
    const tab = sec.closest('section.level2');
    docs.push({ k: 'g', t: clean(sec.querySelector('h3').textContent), s: 'Study guide · ' + (unitName[tab && tab.id] || 'Start here'), u: 'guide.html#' + sec.id, x: linesOf(sec).join('\n') });
  }
  const pd = new DOMParser().parseFromString(`<div>${pbody}</div>`, 'text/html');
  const unitOfAns = {};
  for (const t of topics) for (const x of ansByTopic[t.id] || []) if (!unitOfAns[x]) unitOfAns[x] = t.unit;
  for (const sec of pd.querySelectorAll('section.level3')) {
    const tab = sec.closest('section.level2'); const h3 = sec.querySelector('h3');
    const ht = clean(h3.textContent); h3.remove();
    docs.push({ k: 'p', t: ht, s: clean(tab.querySelector('h2').textContent) + (unitOfAns[sec.id] ? ` · Unit ${unitOfAns[sec.id]}` : ''), u: 'papers.html#' + sec.id, x: linesOf(sec).join('\n') });
  }
  files['assets/kb.json'] = JSON.stringify({ docs, cards: cards.map(c => [c.u, c.f, c.b]), blanks: blanks.map(b => [b.u, b.q, b.a, b.s]) });
  files['assets/site.css'] = T['site.css'];
  files['assets/icon.svg'] = T['icon.svg'];
  return { files, stats: { topics: topics.length, units: units.length, cards: cards.length, blanks: blanks.length, answers: nAns, videos: nVid, papers: papers.length, days: days.length } };
}

const mdCell = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');
function paperRule(p) {
  const m = p.minutes || 0;
  const dur = m ? (m >= 60 ? `${Math.floor(m / 60)} hour${m >= 120 ? 's' : ''}${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`) : '';
  return [dur && p.total_marks ? `${dur}, ${p.total_marks} marks.` : '', ...p.sections.map(s => s.rule)].filter(Boolean).join(' ');
}
