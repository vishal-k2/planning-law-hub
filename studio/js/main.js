// Study Site Maker: the app screens. Subjects are separate projects; documents and results stay in this browser.
import { db, uid, getSettings, setSettings, allOut, getOut, putOut } from './db.js';
import { extract, kindOf } from './extract.js';
import { MODELS, testKey, friendly } from './llm.js';
import { Runner, planSteps, dependents, estimate, corpusOf, estTokens, pagesToRead, usable, ROLES, assemble, otherSubjects } from './pipeline.js';
import { buildSite, slugify, esc } from './build.js';
import { initPreview, putPreview, previewBase, downloadZip, ghPublish, saveBlob } from './publish.js';
import { daysUntil, isoDate } from './plan.js';

const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const runners = new Map();
const money = x => (x < 0.01 && x > 0 ? '<$0.01' : '$' + x.toFixed(2));
const KIND = { pdf: 'PDF', pptx: 'PowerPoint', ppt: 'PowerPoint (old)', docx: 'Word', image: 'Photo', text: 'Text', html: 'Web page', heic: 'HEIC photo', doc: 'Word (old)', other: 'Other' };
let toastT = 0;
function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }

// ------------------------------------------------------------------ routing
window.addEventListener('hashchange', render);
render();
async function render() {
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b, c] = h.split('/');
  document.querySelectorAll('[data-nav]').forEach(x => x.removeAttribute('aria-current'));
  try {
    if (a === 'settings') { mark('settings'); return viewSettings(); }
    if (a === 'help') { mark('help'); return viewHelp(); }
    if (a === 'p' && b) {
      const p = await db.get('projects', b);
      if (!p) { location.hash = '#/'; return; }
      return viewProject(p, c || 'docs');
    }
    mark('home'); return viewHome();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="banner err"><b>Something went wrong.</b> ${esc(e.message || e)}</div>`;
  }
}
function mark(n) { const a = $(`[data-nav="${n}"]`); if (a) a.setAttribute('aria-current', 'page'); }
// Save changes to a subject without overwriting fields another screen saved meanwhile.
async function patchProject(p, patch) {
  const cur = (await db.get('projects', p.id)) || p;
  const fresh = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), updated: Date.now() };
  await db.put('projects', fresh);
  Object.assign(p, fresh);
  return fresh;
}
const spentOf = (p, outs) => (p.spentBefore || 0) + Object.values(outs).reduce((s, o) => s + (o.cost || 0), 0);

// ------------------------------------------------------------------ home
async function viewHome() {
  const s = getSettings();
  const ps = (await db.all('projects')).sort((x, y) => (y.updated || 0) - (x.updated || 0));
  const cards = [];
  for (const p of ps) {
    const files = await db.byPid('files', p.id);
    const outs = await allOut(p.id);
    const r = runners.get(p.id);
    const site = outs.site && outs.site.status === 'done' ? outs.site.data : null;
    const status = r && r.active ? '<span class="spin"></span> Generating…' : site ? `<span class="ok">Website ready</span> · ${site.stats.topics} topics` : files.length ? `${files.length} document${files.length > 1 ? 's' : ''}` : 'No documents yet';
    cards.push(`<a class="card subj" href="#/p/${p.id}/${site ? 'site' : files.length ? 'gen' : 'docs'}"><b>${esc(p.name)}</b><span class="note">${status}</span><span class="note">${money(spentOf(p, outs))} spent · folder <code>${esc(p.slug)}</code></span></a>`);
  }
  view.innerHTML = `
    <h1>Your subjects</h1>
    <p class="sub">Each subject is its own project, so notes never mix. Upload a subject's notes, slides, syllabus and past papers, press Generate, and get a full study website: study guide, solved papers, predicted questions, recall trainer with a timed mock, YouTube lessons by topic, a revision plan and Ask a doubt.</p>
    ${s.apiKey || s.baseURL ? '' : `<div class="banner" style="margin-bottom:14px"><b>First, add your Claude API key.</b> Generating notes needs Claude, paid from your own Anthropic account (a subject costs a few dollars). <a href="#/settings">Open Settings</a> for the two-minute setup.</div>`}
    <div class="grid">${cards.join('')}<button type="button" class="card new" id="newp">+ New subject</button></div>
    <form class="card stack" id="newf" hidden style="margin-top:14px;max-width:560px">
      <label class="f">Subject name <small>For example "Planning for Regions" or "Data Communication and Networking"</small><input type="text" id="newn" required maxlength="80" autocomplete="off"></label>
      <div class="row"><button class="pri" type="submit">Create subject</button><button type="button" id="newc">Cancel</button></div>
    </form>
    <p class="note" style="margin-top:22px">Everything you upload stays in this browser on this device. Your documents go only to Claude (Anthropic) to write the notes. To move your subjects to another device, use Settings &gt; Backup.</p>`;
  $('#newp').onclick = () => { $('#newf').hidden = false; $('#newn').focus(); };
  $('#newc').onclick = () => { $('#newf').hidden = true; };
  $('#newf').onsubmit = async e => {
    e.preventDefault();
    const name = $('#newn').value.trim(); if (!name) return;
    const all = await db.all('projects');
    let slug = slugify(name), k = 2;
    while (all.some(p => p.slug === slug)) slug = slugify(name) + '-' + k++;
    const p = { id: uid('p'), name, slug, created: Date.now(), updated: Date.now(), notes: '', planDays: 14, planStart: isoDate(new Date()), examDate: '', filesVersion: 0, linkOthers: false, spentBefore: 0 };
    await db.put('projects', p);
    location.hash = `#/p/${p.id}/docs`;
  };
}

// ------------------------------------------------------------------ project shell
async function viewProject(p, tab) {
  const outs = await allOut(p.id);
  const built = outs.site && outs.site.status === 'done';
  view.innerHTML = `
    <p style="margin:0"><a href="#/">← All subjects</a></p>
    <div class="row"><h1 id="pname">${esc(p.name)}</h1><button type="button" class="small" id="ren">Rename</button><span class="spacer"></span><button type="button" class="small danger" id="delp">Delete subject</button></div>
    <div id="delask" class="banner err" hidden><b>Delete ${esc(p.name)}?</b> Its documents, notes and website are removed from this browser. A site you published on GitHub stays online. <div class="row" style="margin-top:8px"><button type="button" class="danger" id="dely">Yes, delete</button><button type="button" id="deln">Keep it</button></div></div>
    <nav class="tabs" aria-label="Steps">
      <a href="#/p/${p.id}/docs"${tab === 'docs' ? ' aria-current="page"' : ''}><i>1</i>Documents</a>
      <a href="#/p/${p.id}/gen"${tab === 'gen' ? ' aria-current="page"' : ''}><i>2</i>Generate</a>
      <a href="#/p/${p.id}/site"${tab === 'site' ? ' aria-current="page"' : ''}><i>3</i>Website${built ? ' ✓' : ''}</a>
    </nav>
    <section id="tab"></section>`;
  $('#ren').onclick = async () => {
    const h = $('#pname');
    h.contentEditable = 'true'; h.focus();
    document.getSelection().selectAllChildren(h);
    const done = async () => { h.contentEditable = 'false'; const n = h.textContent.trim(); if (n && n !== p.name) { await patchProject(p, { name: n }); toast('Renamed.'); } else h.textContent = p.name; };
    h.onblur = done; h.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); h.blur(); } };
  };
  $('#delp').onclick = () => { $('#delask').hidden = false; };
  $('#deln').onclick = () => { $('#delask').hidden = true; };
  $('#dely').onclick = async () => {
    const r = runners.get(p.id);
    if (r && r.active) { r.stop(); for (let i = 0; i < 100 && r.active; i++) await new Promise(res => setTimeout(res, 100)); }
    runners.delete(p.id);
    await db.delPid('files', p.id); await db.delPid('outputs', p.id); await db.del('projects', p.id);
    location.hash = '#/';
  };
  const box = $('#tab');
  if (tab === 'gen') return tabGen(p, box);
  if (tab === 'site') return tabSite(p, box);
  return tabDocs(p, box);
}

// ------------------------------------------------------------------ 1. documents
function guessRole(name) {
  const n = name.toLowerCase();
  if (/syllab|curricul|course ?outline|scheme/.test(n)) return 'syllabus';
  if (/(end.?sem|end.?term|mid.?term|mid.?sem|question.?paper|exam|pyq|paper.?20\d\d|20\d\d.?paper)/.test(n)) return 'paper';
  if (/(lecture|notes|unit|module)/.test(n) && /\.(pdf|docx?)$/.test(n)) return 'notes';
  if (/\.(pptx?)$/.test(n)) return 'slides';
  return 'auto';
}
async function tabDocs(p, box) {
  const files = (await db.byPid('files', p.id)).sort((a, b) => a.added - b.added);
  const s = getSettings();
  const outs = await allOut(p.id);
  const bp = outs.blueprint && outs.blueprint.status === 'done' ? outs.blueprint.data : null;
  const stale = bp && (bp.filesVersion || 0) !== (p.filesVersion || 0);
  const rows = files.map(f => {
    const nText = f.pages.filter(x => !x.ocr && x.text).length, nScan = f.pages.filter(x => x.ocr).length, nRead = f.pages.filter(x => x.ocr && x.ocrDone).length;
    const text = f.error ? `<span class="bad">${esc(f.error)}</span>` : [nText ? `${nText} with text` : '', nScan ? `${nScan} scanned${nRead ? ` (${nRead} read)` : ''}` : ''].filter(Boolean).join(', ') || 'no text';
    return `<tr data-id="${f.id}"><td class="nm">${esc(f.name)}<div class="note">${text}</div></td><td class="hide-s">${KIND[f.kind] || f.kind}</td><td class="hide-s">${f.pages.length || ''}</td>
      <td><select data-role aria-label="What is this file?">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}"${f.role === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><button type="button" class="small" data-del aria-label="Remove ${esc(f.name)}">✕</button></td></tr>`;
  }).join('');
  const est = files.some(usable) ? estimate(files, s) : null;
  const tokens = estTokens(corpusOf(files));
  box.innerHTML = `
    <div class="stack">
      ${stale ? `<div class="banner"><b>Your documents changed after the notes were planned.</b> To include the changes, open Generate and press <b>Start again</b>.</div>` : ''}
      <label class="drop" id="drop" tabindex="0">
        <b>Drop this subject's files here, or tap to choose</b>
        <span class="note">PDF notes and readings, PPT and PPTX slides, Word files, the syllabus, past papers (PDF or photos), photos of handwritten notes. Several at once is fine.</span>
        <input type="file" id="fi" multiple hidden accept=".pdf,.ppt,.pptx,.docx,.doc,.txt,.md,.csv,.html,.htm,.jpg,.jpeg,.png,.webp,.gif,.bmp,.heic,image/*,application/pdf">
      </label>
      <div id="upl" class="note" aria-live="polite"></div>
      ${files.length ? `<div class="card" style="padding:8px 14px"><table class="files"><thead><tr><th>File</th><th class="hide-s">Type</th><th class="hide-s">Pages</th><th>What is it?</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        <p class="note">Marking the syllabus and past papers helps, but "Let Claude decide" works too. Scanned pages and photos are read by Claude when you generate. Mark files that are not for this subject as Ignore.</p></div>` : ''}
      <form class="card stack" id="det">
        <h2>About the exam</h2>
        <div class="two">
          <label class="f">Exam date <small>Optional. The revision plan ends the day before.</small><input type="date" id="exam" value="${esc(p.examDate || '')}"></label>
          <label class="f">Revision plan starts<input type="date" id="pstart" value="${esc(p.planStart || '')}"></label>
          <label class="f">Plan length in days <small>5 to 30; the site lets you move the start date later.</small><input type="number" id="pdays" min="5" max="30" value="${p.planDays || 14}"></label>
          <label class="f">Website folder name <small>Small letters and dashes; the site's address ends in /${esc(p.slug)}/</small><input type="text" id="slug" value="${esc(p.slug)}" pattern="[a-z0-9][a-z0-9-]*" maxlength="40"></label>
        </div>
        <label class="f">Notes for Claude <small>Optional. For example: "Questions come only from what the teacher taught. The SS articles are the teacher's own; Unit 5 was not taught."</small><textarea id="notes" maxlength="3000">${esc(p.notes || '')}</textarea></label>
        <label class="check"><input type="checkbox" id="others"${p.linkOthers ? ' checked' : ''}><span>Link my other subjects in the site's menu (use this when you publish all subjects to the same GitHub repository)</span></label>
      </form>
      ${est ? `<div class="card"><div class="row"><div><div class="big">${money(est.low)} to ${money(est.high)}</div><div class="note">Estimated cost with ${MODELS[s.model].name}: about ${Math.round(tokens / 1000)}k tokens of text${est.ocr ? `, ${est.ocr} scanned page${est.ocr > 1 ? 's' : ''} to read` : ''}. With ${Object.entries(MODELS).filter(([k]) => k !== s.model).map(([k, m]) => `${m.name} about ${money(estimate(files, s, k).high)} at most`).join('; ')}.</div></div><span class="spacer"></span><a class="btn pri" href="#/p/${p.id}/gen">Next: Generate →</a></div>
        ${tokens < 1500 ? '<p class="bad" style="margin-bottom:0">Very little text so far. Add the notes, slides and past papers for this subject.</p>' : ''}</div>` : ''}
    </div>`;
  const fi = $('#fi'), drop = $('#drop');
  drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } });
  fi.onchange = () => addFiles(p, [...fi.files]);
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles(p, [...e.dataTransfer.files]); });
  box.querySelectorAll('[data-role]').forEach(sel => sel.onchange = async () => {
    const f = await db.get('files', sel.closest('tr').dataset.id); f.role = sel.value; await db.put('files', f);
    await patchProject(p, cur => ({ filesVersion: (cur.filesVersion || 0) + 1 }));
    tabDocs(p, box);
  });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    await db.del('files', b.closest('tr').dataset.id);
    await patchProject(p, cur => ({ filesVersion: (cur.filesVersion || 0) + 1 }));
    tabDocs(p, box);
  });
  const save = async () => {
    const ch = { notes: $('#notes').value, linkOthers: $('#others').checked };
    const exam = $('#exam').value;
    if (exam !== (p.examDate || '')) {
      ch.examDate = exam;
      const d = daysUntil(exam);
      if (d > 0) { ch.planDays = Math.max(5, Math.min(30, d)); ch.planStart = isoDate(new Date(Date.parse(exam + 'T00:00:00') - ch.planDays * 864e5)); $('#pdays').value = ch.planDays; $('#pstart').value = ch.planStart; }
    } else {
      ch.planDays = Math.max(5, Math.min(30, +$('#pdays').value || 14));
      ch.planStart = $('#pstart').value || p.planStart;
    }
    const sl = slugify($('#slug').value);
    if (sl !== p.slug) {
      const all = await db.all('projects');
      if (!sl || all.some(x => x.id !== p.id && x.slug === sl)) { toast('Another subject already uses that folder name.'); $('#slug').value = p.slug; }
      else { ch.slug = sl; $('#slug').value = sl; }
    }
    await patchProject(p, ch);
    toast('Saved.', 1500);
  };
  $('#det').addEventListener('change', save);
  $('#det').addEventListener('submit', e => e.preventDefault());
}

async function addFiles(p, list) {
  if (!list.length) return;
  const have = await db.byPid('files', p.id);
  const upl = $('#upl');
  let n = 0, added = 0;
  for (const file of list) {
    n++;
    if (have.some(f => f.name === file.name && f.size === file.size)) { toast(`${file.name} is already here.`); continue; }
    if (upl) upl.innerHTML = `<span class="spin"></span> Reading ${esc(file.name)} (${n} of ${list.length})…`;
    const rec = { id: uid('f'), pid: p.id, name: file.name, size: file.size, type: file.type, kind: kindOf(file.name, file.type), blob: file, role: guessRole(file.name), pages: [], added: Date.now() + n, error: '' };
    try {
      const r = await extract(file);
      rec.pages = r.pages || []; rec.kind = r.kind; rec.error = r.error || '';
    } catch (e) {
      console.error(e);
      rec.error = 'Could not read this file. If it is protected or damaged, save it again as PDF and upload that.';
    }
    await db.put('files', rec);
    added++;
  }
  if (added) await patchProject(p, cur => ({ filesVersion: (cur.filesVersion || 0) + added }));
  if (location.hash.startsWith(`#/p/${p.id}/docs`)) tabDocs(p, $('#tab'));
}

// ------------------------------------------------------------------ 2. generate
async function tabGen(p, box) {
  const s = getSettings();
  const files = await db.byPid('files', p.id);
  let outs = await allOut(p.id);
  const runner = runners.get(p.id) || new Runner(p, null);
  if (!runner.active) runner.project = p;
  runners.set(p.id, runner);
  const est = files.some(usable) ? estimate(files, s) : null;
  const noKey = !s.apiKey && !s.baseURL;
  box.innerHTML = `
    <div class="stack">
      ${noKey ? `<div class="banner"><b>Add your Claude API key first.</b> <a href="#/settings">Open Settings</a>.</div>` : ''}
      ${!files.some(usable) ? `<div class="banner"><b>No documents yet.</b> <a href="#/p/${p.id}/docs">Upload this subject's files</a> first.</div>` : ''}
      <div class="card">
        <div class="row">
          <div><div class="note">Model: <b>${MODELS[s.model].name}</b> (<a href="#/settings">change</a>)${s.webVideos ? ' · YouTube lessons by web search' : ''}</div>
          <div class="note">${est ? `Estimate: ${money(est.low)} to ${money(est.high)}. ` : ''}Spent on this subject so far: <b id="spent">${money(spentOf(p, outs))}</b></div></div>
          <span class="spacer"></span>
          <button type="button" class="pri" id="go"${noKey || !files.some(usable) ? ' disabled' : ''}>Generate the study site</button>
          <button type="button" id="stop" hidden>Stop</button>
        </div>
        <p class="note" style="margin:10px 0 0">Keep this tab open while it works (about 5 to 20 minutes). Finished steps are saved: if you close the tab or something fails, press Generate again and it carries on from where it stopped.</p>
      </div>
      <div id="msg"></div>
      <ol class="steps" id="steps"></ol>
      <div class="row"><span class="spacer"></span><button type="button" class="small" id="again">Start again from scratch</button></div>
      <div id="againask" class="banner" hidden><b>Throw away everything generated for this subject and plan it again?</b> Scanned pages already read are kept. <div class="row" style="margin-top:8px"><button type="button" class="danger" id="againy">Yes, start again</button><button type="button" id="againn">Cancel</button></div></div>
    </div>`;
  let lastSig = '';
  const draw = async (force) => {
    if (!box.isConnected || !$('#steps') || !location.hash.startsWith(`#/p/${p.id}/gen`)) return;
    const sig = Object.entries(runner.live).map(([k, v]) => k + v.status).join() + runner.active;
    if (force || sig !== lastSig) { outs = await allOut(p.id); lastSig = sig; }
    const steps = planSteps(outs, s);
    $('#steps').innerHTML = steps.map(st => {
      const o = outs[st.key], live = runner.live[st.key];
      let cls = 'wait', ic = '○', meta = '';
      if (live && live.status === 'running' && runner.active) { cls = 'run'; ic = '<span class="spin"></span>'; meta = `Working… ${Math.round((Date.now() - live.started) / 1000)} s`; }
      else if (o && o.status === 'done') { cls = 'done'; ic = '✓'; meta = [o.note, money(o.cost || 0)].filter(Boolean).join(' · '); }
      else if (o && o.status === 'error') { cls = 'error'; ic = '✕'; meta = o.error; }
      const tail = cls === 'run' && live.text ? `<div class="tail">${esc(live.text.slice(-240))}</div>` : '';
      const redo = !st.placeholder && o && (o.status === 'done' || o.status === 'error') && !runner.active ? `<button type="button" class="small" data-redo="${esc(st.key)}">Redo</button>` : '';
      return `<li class="${cls}"><span class="ic">${ic}</span><div><div class="lbl">${esc(st.label)}</div><div class="meta">${esc(meta)}</div>${tail}</div><div>${redo}</div></li>`;
    }).join('');
    $('#spent').textContent = money(spentOf(p, outs));
    $('#go').hidden = runner.active; $('#stop').hidden = !runner.active;
    const site = outs.site && outs.site.status === 'done';
    if (site && !runner.active && !$('#msg').dataset.err) $('#msg').innerHTML = `<div class="banner good"><b>Your study website is ready.</b> <a href="#/p/${p.id}/site">Open the Website tab</a> to look at it, download it or publish it.</div>`;
    box.querySelectorAll('[data-redo]').forEach(b => b.onclick = () => askRedo(b.dataset.redo, b));
  };
  runner.onChange = () => draw(false);
  const timer = setInterval(() => { if (!document.body.contains(box)) clearInterval(timer); else if (runner.active) draw(false); }, 1000);
  const setMsg = (html, err) => { const m = box.isConnected && $('#msg'); if (!m) return; m.innerHTML = html; if (err) m.dataset.err = 1; else delete m.dataset.err; };
  const start = async () => {
    setMsg('');
    try {
      await runner.run();
      await draw(true);
      const o = await allOut(p.id);
      const errs = Object.values(o).filter(x => x.status === 'error');
      if (errs.length) setMsg(`<div class="banner err"><b>${errs.length} step${errs.length > 1 ? 's' : ''} did not finish.</b> ${esc(errs[0].error || '')}${/Generate/.test(errs[0].error || '') ? '' : ' Press Generate to try those again.'}</div>`, true);
      else if (o.site && o.site.status === 'done') { await patchProject(p, {}); toast('Your study website is ready.'); }
    } catch (e) {
      setMsg(`<div class="banner err">${esc(friendly(e))}</div>`, true);
      draw(true);
    }
  };
  $('#go').onclick = start;
  $('#stop').onclick = () => runner.stop();
  $('#again').onclick = () => { $('#againask').hidden = false; };
  $('#againn').onclick = () => { $('#againask').hidden = true; };
  $('#againy').onclick = async () => {
    const o = await allOut(p.id);
    const fresh = await patchProject(p, {});
    const spent = spentOf(fresh, o);
    await db.delPid('outputs', p.id);
    await patchProject(p, { spentBefore: spent });
    tabGen(p, box);
  };
  async function askRedo(key, btn) {
    const o = await allOut(p.id);
    const deps = dependents(o, s, key).filter(k => o[k]);
    const li = btn.closest('li');
    const ask = document.createElement('div');
    ask.className = 'row'; ask.style.marginTop = '6px';
    ask.innerHTML = `<span class="note">${deps.length > 1 ? `This also redoes ${deps.length - 1} step${deps.length > 2 ? 's' : ''} that use it.` : 'Write this step again?'}</span><button type="button" class="small pri">Redo</button><button type="button" class="small">Cancel</button>`;
    li.children[1].appendChild(ask);
    btn.disabled = true;
    ask.children[2].onclick = () => { ask.remove(); btn.disabled = false; };
    ask.children[1].onclick = async () => {
      let spent = 0;
      for (const k of deps) { if (o[k]) spent += o[k].cost || 0; await db.del('outputs', [p.id, k]); }
      await patchProject(p, cur => ({ spentBefore: (cur.spentBefore || 0) + spent }));
      start();
    };
  }
  await draw(true);
  if (runner.active) setMsg('');
}

// ------------------------------------------------------------------ 3. website
async function tabSite(p, box) {
  const s = getSettings();
  const outs = await allOut(p.id);
  const site = outs.site && outs.site.status === 'done' ? outs.site.data : null;
  if (!site) {
    box.innerHTML = `<div class="banner">The website is not built yet. <a href="#/p/${p.id}/gen">Generate it first</a>.</div>`;
    return;
  }
  const st = site.stats;
  const pages = [['', 'Hub'], ['guide.html', 'Study guide'], ['papers.html', 'Solved papers'], ['trainer.html', 'Trainer'], ['videos/', 'Videos'], ['ask.html', 'Ask a doubt']];
  box.innerHTML = `
    <div class="stack">
      <div class="card">
        <p style="margin-top:0"><b>${st.topics} topics</b> in ${st.units} units · ${st.answers} model answers from ${st.papers} past paper${st.papers === 1 ? '' : 's'} and predictions · ${st.cards} flashcards and ${st.blanks} blanks · ${st.videos} YouTube lessons · ${st.days}-day plan</p>
        <div class="row">
          <a class="btn pri" id="open" target="_blank" rel="noopener">Open in a new tab</a>
          <button type="button" id="zip">Download the website (.zip)</button>
          <button type="button" id="gh">Publish on GitHub Pages</button>
          <button type="button" id="rebuild" title="Rebuild the pages from the saved notes, for example after changing the plan dates. Free: no Claude calls.">Rebuild pages (free)</button>
        </div>
        <div id="pubmsg" class="note" style="margin-top:10px" aria-live="polite">${p.publishedUrl ? `Published at <a href="${esc(p.publishedUrl)}" target="_blank" rel="noopener">${esc(p.publishedUrl)}</a>` : ''}</div>
      </div>
      <div class="row"><div class="seg" id="pg">${pages.map(([u, t], i) => `<button type="button" data-u="${u}" aria-pressed="${i === 0}">${t}</button>`).join('')}</div></div>
      <div id="pv"></div>
    </div>`;
  const ok = await initPreview();
  let base = '';
  if (ok) {
    base = await putPreview(p.slug, site.files);
    if (p.linkOthers) for (const o of await otherSubjects(p)) { const x = (await db.all('projects')).find(q => q.slug === o.slug); const so = x && await getOut(x.id, 'site'); if (so && so.data) await putPreview(o.slug, so.data.files); }
    if (!box.isConnected || !$('#pv')) return;
    $('#pv').innerHTML = `<iframe class="frame" id="frame" title="Website preview" src="${base}"></iframe>`;
    $('#open').href = base;
  } else {
    if (!box.isConnected || !$('#pv')) return;
    $('#pv').innerHTML = `<div class="banner">This browser cannot show the preview here. Download the .zip and open index.html, or publish it.</div>`;
    $('#open').hidden = true;
  }
  $('#pg').onclick = e => {
    const b = e.target.closest('button'); if (!b || !base) return;
    for (const x of $('#pg').children) x.setAttribute('aria-pressed', x === b);
    $('#frame').src = base + b.dataset.u;
  };
  $('#zip').onclick = () => downloadZip(p.name, p.slug, site.files);
  $('#rebuild').onclick = async () => {
    const b = $('#rebuild'); b.disabled = true; b.textContent = 'Rebuilding…';
    try {
      const o = await allOut(p.id);
      const parts = await assemble(p, o);
      const r = await buildSite(p, parts, await otherSubjects(p));
      const prev = o.site || {};
      await putOut(p.id, 'site', { files: r.files, stats: r.stats, builtAt: Date.now() }, { status: 'done', usage: prev.usage || {}, cost: prev.cost || 0, model: prev.model || '', note: prev.note || '' });
      toast('Pages rebuilt.');
      if (box.isConnected) tabSite(p, box);
    } catch (e) { toast('Rebuild failed: ' + (e.message || e), 6000); b.disabled = false; b.textContent = 'Rebuild pages (free)'; }
  };
  $('#gh').onclick = async () => {
    const msg = $('#pubmsg');
    if (!s.ghToken || !s.ghRepo) { msg.innerHTML = 'Add a GitHub token and repository in <a href="#/settings">Settings &gt; GitHub publishing</a> first. Or download the .zip and drag the folder onto <a href="https://app.netlify.com/drop" target="_blank" rel="noopener">Netlify Drop</a>.'; return; }
    const b = $('#gh'); b.disabled = true;
    try {
      const r = await ghPublish({ token: s.ghToken, repo: s.ghRepo, branch: s.ghBranch || 'main', folder: p.slug, files: site.files, message: `Publish ${p.name} study site`, onProgress: t => { msg.textContent = t; } });
      await patchProject(p, { publishedUrl: r.url });
      msg.innerHTML = `${r.changed ? 'Published.' : 'Already up to date.'} Your site: <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a> (GitHub Pages needs about a minute to update; if it says 404, check that Pages is on in the repository's Settings &gt; Pages).`;
    } catch (e) { msg.innerHTML = `<span class="bad">${esc(e.message || e)}</span>`; }
    b.disabled = false;
  };
}

// ------------------------------------------------------------------ settings
function viewSettings() {
  const s = getSettings();
  view.innerHTML = `
    <h1>Settings</h1>
    <p class="sub">Saved only in this browser.</p>
    <div class="stack">
      <form class="card stack" id="kf">
        <h2>Claude API key</h2>
        <ol class="how">
          <li>Open <a href="https://platform.claude.com/" target="_blank" rel="noopener">platform.claude.com</a> and sign up (this is Anthropic's developer console, separate from a Claude chat plan).</li>
          <li>Go to <b>Billing</b> and buy credit (the minimum is small; one subject usually costs a few dollars with Claude Opus 5.5, much less with Haiku).</li>
          <li>Go to <b>API keys</b>, press <b>Create key</b>, copy it and paste it here.</li>
        </ol>
        <label class="f">API key<input type="password" id="key" autocomplete="off" placeholder="sk-ant-…" value="${esc(s.apiKey)}"></label>
        <div class="row"><button class="pri" type="submit">Save key</button><button type="button" id="test">Check the key</button><button type="button" id="delkey">Remove key</button><span id="kmsg" class="note" aria-live="polite"></span></div>
        <p class="note" style="margin:0">The key is stored in this browser only and is sent only to api.anthropic.com. Anyone who uses this browser profile can use it, so don't save it on a shared computer. You can set a monthly spend limit in the console under Limits.</p>
      </form>
      <form class="card stack" id="mf">
        <h2>Model and quality</h2>
        ${Object.entries(MODELS).map(([k, m]) => `<label class="check"><input type="radio" name="model" value="${k}"${s.model === k ? ' checked' : ''}><span><b>${m.name}</b>: ${m.note}. $${m.inp} per million input tokens, $${m.out} per million output tokens.</span></label>`).join('')}
        <label class="f">How hard Claude thinks<select id="effort"><option value="medium"${s.effort === 'medium' ? ' selected' : ''}>Standard (recommended)</option><option value="high"${s.effort === 'high' ? ' selected' : ''}>Thorough: better answers, costs more</option><option value="low"${s.effort === 'low' ? ' selected' : ''}>Quick: cheapest</option></select></label>
        <label class="check"><input type="checkbox" id="web"${s.webVideos ? ' checked' : ''}><span><b>Find YouTube lessons by web search.</b> Claude searches YouTube for each topic (about $0.01 per search, under $1 per subject). Off: every topic gets a YouTube search button instead. Links found in your documents are always used.</span></label>
      </form>
      <form class="card stack" id="gf">
        <h2>GitHub publishing (optional)</h2>
        <p class="note" style="margin:0">To put a subject's website online with one button. Without this, download the .zip and upload it anywhere.</p>
        <ol class="how">
          <li>On GitHub open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Settings &gt; Developer settings &gt; Fine-grained tokens &gt; Generate new token</a>.</li>
          <li>Repository access: <b>Only select repositories</b>, and pick the repository for your sites (for example your existing study site repository).</li>
          <li>Permissions: <b>Contents: Read and write</b> (and <b>Pages: Read</b> if you like). Generate, copy, paste below.</li>
          <li>In that repository, Settings &gt; Pages should be set to deploy from the <b>main</b> branch. Each subject goes in its own folder, so they never overwrite each other or your existing pages.</li>
        </ol>
        <div class="two">
          <label class="f">Repository <small>your-name/repository</small><input type="text" id="repo" value="${esc(s.ghRepo)}" placeholder="your-name/study-sites" autocomplete="off"></label>
          <label class="f">Branch<input type="text" id="branch" value="${esc(s.ghBranch || 'main')}" autocomplete="off"></label>
        </div>
        <label class="f">Token<input type="password" id="ght" value="${esc(s.ghToken)}" placeholder="github_pat_…" autocomplete="off"></label>
        <div class="row"><button class="pri" type="submit">Save</button><span id="gmsg" class="note"></span></div>
      </form>
      <div class="card stack">
        <h2>Backup</h2>
        <p class="note" style="margin:0">Your subjects live in this browser. Clearing the browser's site data deletes them. Save a backup file now and then, or to move to another device.</p>
        <div class="row"><button type="button" id="exp">Save a backup (.zip)</button><label class="btn">Restore from a backup<input type="file" id="imp" accept=".zip" hidden></label><span id="bmsg" class="note"></span></div>
      </div>
      <details class="card"><summary>Advanced</summary>
        <label class="f" style="margin-top:8px">API address <small>Leave empty. Only for testing with a stand-in server.</small><input type="text" id="base" value="${esc(s.baseURL)}" autocomplete="off"></label>
      </details>
    </div>`;
  $('#kf').onsubmit = e => { e.preventDefault(); setSettings({ apiKey: $('#key').value.trim() }); $('#kmsg').textContent = 'Saved.'; };
  $('#delkey').onclick = () => { setSettings({ apiKey: '' }); $('#key').value = ''; $('#kmsg').textContent = 'Key removed.'; };
  $('#test').onclick = async () => {
    setSettings({ apiKey: $('#key').value.trim() });
    $('#kmsg').innerHTML = '<span class="spin"></span> Checking…';
    try { const ids = await testKey(getSettings()); const m = getSettings().model; $('#kmsg').innerHTML = `<span class="ok">The key works.</span> ${ids.includes(m) || !ids.length ? '' : `${esc(MODELS[m].name)} is not in your account's model list; pick another model below.`}`; }
    catch (e) { $('#kmsg').innerHTML = `<span class="bad">${esc(friendly(e))}</span>`; }
  };
  $('#mf').addEventListener('change', () => { setSettings({ model: (document.querySelector('input[name=model]:checked') || {}).value || 'claude-opus-5-5', effort: $('#effort').value, webVideos: $('#web').checked }); toast('Saved.', 1500); });
  $('#gf').onsubmit = e => { e.preventDefault(); setSettings({ ghRepo: $('#repo').value.trim(), ghBranch: $('#branch').value.trim() || 'main', ghToken: $('#ght').value.trim() }); $('#gmsg').textContent = 'Saved.'; };
  $('#base').onchange = () => { setSettings({ baseURL: $('#base').value.trim() }); toast('Saved.', 1500); };
  $('#exp').onclick = async () => { $('#bmsg').textContent = 'Packing…'; try { await exportAll(); $('#bmsg').textContent = 'Backup saved.'; } catch (e) { $('#bmsg').textContent = 'Backup failed: ' + e.message; } };
  $('#imp').onchange = async () => { const f = $('#imp').files[0]; if (!f) return; $('#bmsg').textContent = 'Restoring…'; try { const n = await importAll(f); $('#bmsg').textContent = `Restored ${n} subject${n === 1 ? '' : 's'}.`; } catch (e) { $('#bmsg').textContent = 'Restore failed: ' + e.message; } };
}

async function exportAll() {
  const zip = new window.JSZip();
  const projects = await db.all('projects');
  const files = await db.all('files');
  const outputs = await db.all('outputs');
  zip.file('data.json', JSON.stringify({ app: 'study-site-maker', version: 1, projects, files: files.map(f => ({ ...f, blob: undefined })), outputs }));
  for (const f of files) if (f.blob) zip.file(`blobs/${f.id}`, f.blob);
  saveBlob(await zip.generateAsync({ type: 'blob' }), `study-site-maker-backup-${isoDate(new Date())}.zip`);
}
async function importAll(file) {
  const zip = await window.JSZip.loadAsync(file);
  const d = JSON.parse(await zip.file('data.json').async('string'));
  if (d.app !== 'study-site-maker') throw new Error('This is not a Study Site Maker backup.');
  for (const p of d.projects) await db.put('projects', p);
  for (const f of d.files) { const b = zip.file(`blobs/${f.id}`); f.blob = b ? new Blob([await b.async('arraybuffer')], { type: f.type || '' }) : null; await db.put('files', f); }
  for (const o of d.outputs) await db.put('outputs', o);
  return d.projects.length;
}

// ------------------------------------------------------------------ help
function viewHelp() {
  view.innerHTML = `
    <h1>How it works</h1>
    <div class="stack">
      <div class="card">
        <ol class="how">
          <li><b>Make one subject per course.</b> Each subject keeps its own documents and website, so nothing mixes.</li>
          <li><b>Upload everything for that subject:</b> class notes, slides (PPT or PPTX), the teacher's readings, the syllabus, and past papers (PDF or phone photos). Scanned pages and handwriting are read by Claude.</li>
          <li><b>Press Generate.</b> Claude plans the units and topics from the syllabus and past papers, then writes the study guide unit by unit, model answers to every past-paper question, predicted questions with a mock paper, flashcards and fill-in-the-blanks, and finds YouTube lessons for each topic.</li>
          <li><b>Look at the website, download it, or publish it.</b> It has the same pages as your other study sites: hub with a day-by-day revision plan and calendar reminders, study guide, solved papers, recall trainer with a timed mock, videos, Ask a doubt, and a tracker spreadsheet.</li>
        </ol>
      </div>
      <div class="card">
        <h2>What it costs</h2>
        <p>The app and the website hosting are free. Writing the notes uses Claude on your own Anthropic account: you pay Anthropic for what you use. A typical subject (a few hundred pages of notes and slides, three past papers) costs roughly $3 to $10 with Claude Opus 5.5, about half that with Sonnet 5.5, and well under $1 with Haiku 5.5. The Documents tab shows an estimate before you start, and the Generate tab shows what each step cost.</p>
      </div>
      <div class="card">
        <h2>Privacy</h2>
        <p>Your files and the generated notes are kept in this browser (IndexedDB) on this device. Documents are sent only to Anthropic's API to write the notes. A published website contains only the generated notes, answers, flashcards and video links, never your original files. Ask a doubt on the published site uses a free AI service (or the reader's own Gemini key) and sends only the question and matching notes.</p>
      </div>
      <div class="card">
        <h2>Good to know</h2>
        <ul>
          <li>Check facts that matter (section numbers, cases, dates, formulas) against your class notes. The notes are written from your documents, but AI can still slip.</li>
          <li>YouTube picks come from a web search and have not been watched. The links in your documents (for example a syllabus list) are always used first.</li>
          <li>If a step fails, press Generate again: finished steps are kept. Use Redo on a step to rewrite only that part.</li>
        </ul>
      </div>
    </div>`;
}
