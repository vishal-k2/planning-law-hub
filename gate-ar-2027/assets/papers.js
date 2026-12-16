/* Past papers: all Part A and B questions 2007–2026 with filters, answers for 2024 and 2025. */
(function () {
  const D = window.G, Q = window.GQ, X = window.GX, esc = X.esc;
  const box = document.getElementById('pp');
  if (!Q) { box.innerHTML = '<p>The questions could not load. Check your connection and reload the page.</p>'; return; }
  const LES = {}; D.lessons.forEach(l => LES[l.id] = l);
  const SEC = {}; D.sections.forEach(s => SEC[s.c] = s);
  const u = new URLSearchParams(location.search);
  const S = {scope: u.get('scope') || '', sec: u.get('s') || '', year: u.get('y') || '', type: u.get('t') || '', q: u.get('q') || '', num: false, key: false, lesson: u.get('l') || '', id: u.get('id') || '', n: 30};
  if (S.year && !S.scope && !S.sec) S.scope = 'all';
  if (S.lesson && LES[S.lesson]) { const p = X.part(LES[S.lesson].s); if (p === 'B1' || p === 'B2') X.setTrack(p); }
  const years = D.years.slice().reverse();
  box.innerHTML = `
  <div class="chips" id="scope" role="group" aria-label="Which questions"></div>
  <div class="filt">
    <label>Section<select id="fSec"><option value="">Any section</option>${D.sections.filter(s => s.c !== 'GA').map(s => `<option value="${s.c}">${esc(s.c + ' ' + s.n)}</option>`).join('')}</select></label>
    <label>Year<select id="fYear"><option value="">All years</option>${years.map(y => `<option>${y}</option>`).join('')}</select></label>
    <label>Type<select id="fType"><option value="">All types</option><option value="MCQ">MCQ (one answer)</option><option value="MSQ">MSQ (one or more)</option><option value="NAT">NAT (type a number)</option></select></label>
    <label>Search<input type="search" id="fQ" placeholder="e.g. Greenshields, Sabine, Howard" autocomplete="off"></label>
  </div>
  <div class="chips"><button class="chip" id="fNum" aria-pressed="false">Numericals only</button><button class="chip" id="fKey" aria-pressed="false">With answer</button>
   <a class="chip" href="papers.html?y=2025">GATE 2025, solved</a><a class="chip" href="papers.html?y=2024">GATE 2024, with key</a><a class="chip" href="papers.html?y=2026">GATE 2026</a></div>
  <p class="small" style="margin-top:10px">Answers: 2024 from the KP Classes preliminary key, 2025 from KP Classes answers and explanations. Other years have no key here; check the official GATE answer keys. Questions with a figure or table need your PDF.</p>
  <div id="fLes"></div><p class="count" id="cnt" aria-live="polite"></p><div id="list"></div>`;
  const $ = id => document.getElementById(id);
  $('fSec').value = S.sec; $('fYear').value = S.year; $('fType').value = S.type; $('fQ').value = S.q;
  function scopeChips() {
    const t = X.track();
    const opts = [['', `My paper (A + ${t})`], ['A', 'Part A'], ['B1', 'Part B1'], ['B2', 'Part B2'], ['all', 'All parts']];
    $('scope').innerHTML = opts.map(([k, n]) => `<button class="chip" data-sc="${k}" aria-pressed="${S.scope === k && !S.sec}">${esc(n)}</button>`).join('');
  }
  $('scope').onclick = e => { const b = e.target.closest('[data-sc]'); if (!b) return; S.scope = b.dataset.sc; S.sec = ''; $('fSec').value = ''; S.n = 30; run(); };
  const upd = () => { S.sec = $('fSec').value; S.year = $('fYear').value; S.type = $('fType').value; S.q = $('fQ').value.trim(); S.n = 30; S.id = ''; run(); };
  ['fSec', 'fYear', 'fType'].forEach(i => $(i).onchange = upd);
  let tm; $('fQ').oninput = () => { clearTimeout(tm); tm = setTimeout(upd, 200); };
  $('fNum').onclick = () => { S.num = !S.num; $('fNum').setAttribute('aria-pressed', S.num); S.n = 30; run(); };
  $('fKey').onclick = () => { S.key = !S.key; $('fKey').setAttribute('aria-pressed', S.key); S.n = 30; run(); };

  function split(t) {
    const parts = (' ' + t).split(/\s?\(([A-D])\)\s/);
    if (parts.length < 9) return [t, null];
    const o = {}; for (let i = 1; i < parts.length - 1; i += 2) o[parts[i]] = parts[i + 1].trim();
    if (Object.keys(o).join('') !== 'ABCD') return [t, null];
    o.D = o.D.replace(/\s*Page\s*\|.*$/, '');
    return [parts[0].trim(), o];
  }
  function hi(s, terms) {
    let h = esc(s);
    terms.forEach(t => { if (t.length > 1) h = h.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>'); });
    return h;
  }
  function card(r, terms) {
    const [y, qn, mk, ty, num, sec, lid, text, ans, ex] = r;
    const [stem, o] = split(text);
    const right = ans && /^[A-D](,\s*[A-D])*$/.test(ans) ? ans.split(/,\s*/) : [];
    const op = o ? `<ol class="op">${Object.entries(o).map(([k, v]) => `<li data-k="${k}"${right.length ? ` data-right="${right.includes(k)}"` : ''}><i>${k}</i><span>${hi(v, terms)}</span></li>`).join('')}</ol>` : '';
    const l = LES[lid];
    const src = y === 2024 ? 'KP Classes preliminary key' : 'KP Classes answers and explanations';
    return `<article class="pq" id="q${y}-${esc(qn)}"><div class="m"><b>GATE ${y}</b><span>Q${esc(qn)}</span><span>${mk} mark${mk === 1 ? '' : 's'}</span><span>${esc(ty)}${ty === 'MCQ' ? ' · −' + (mk === 1 ? '⅓' : '⅔') + ' if wrong' : ''}</span><span><i class="sw-c" style="background:${X.col(sec)};width:10px;height:10px"></i>${esc(sec)}</span>${l ? `<a href="guide.html#l-${l.id}">${esc(l.t)}</a>` : ''}</div>
    <p class="qt">${hi(o ? stem : text, terms)}</p>${op}
    ${ans ? `<details class="sol ak"><summary>Show answer</summary><div><p><b>Answer: ${esc(ans)}</b> <span class="small">(${src})</span></p>${ex ? `<p class="ex">${esc(ex)}</p>` : ''}${l ? `<p class="small">Revise: <a href="guide.html#l-${l.id}">${esc(l.t)}</a></p>` : ''}</div></details>` : (l ? `<p class="small" style="margin:6px 0 0">Taught in <a href="guide.html#l-${l.id}">${esc(l.t)}</a>.</p>` : '')}</article>`;
  }
  document.addEventListener('toggle', e => {
    const d = e.target; if (!d.classList || !d.classList.contains('ak')) return;
    d.closest('.pq').querySelectorAll('li[data-right]').forEach(li => li.classList.toggle('ri', d.open && li.dataset.right === 'true'));
  }, true);
  function run() {
    scopeChips();
    const t = X.track(); const terms = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    let r = Q.filter(x => {
      if (S.id) return x[0] + '-' + x[1] === S.id;
      const p = X.part(x[5]);
      if (S.lesson && x[6] !== S.lesson) return false;
      if (S.sec) { if (x[5] !== S.sec) return false; }
      else if (S.scope === '') { if (p !== 'A' && p !== t) return false; }
      else if (S.scope !== 'all' && p !== S.scope) return false;
      if (S.year && x[0] !== +S.year) return false;
      if (S.type && x[3] !== S.type) return false;
      if (S.num && !x[4]) return false;
      if (S.key && !x[8]) return false;
      if (terms.length) { const b = (x[7] + ' ' + (x[9] || '')).toLowerCase(); if (!terms.every(w => b.includes(w))) return false; }
      return true;
    });
    if (S.year) r = r.slice().sort((a, b) => (+a[1]) - (+b[1]));
    const l = LES[S.lesson];
    $('fLes').innerHTML = l ? `<p class="co info" style="margin:10px 0"><b>Lesson:</b> <a href="guide.html#l-${l.id}">${esc(l.t)}</a> · <button class="btn sm alt" id="clrL">Show all lessons</button></p>`
      : S.id ? `<p class="co info" style="margin:10px 0">One question from Ask a doubt. <button class="btn sm alt" id="clrL">Show all questions</button></p>` : '';
    const c = $('clrL'); if (c) c.onclick = () => { S.lesson = ''; S.id = ''; run(); };
    const nk = r.filter(x => x[8]).length;
    $('cnt').textContent = `${r.length.toLocaleString('en-IN')} question${r.length === 1 ? '' : 's'}${nk ? `, ${nk} with answers` : ''}${S.year ? ', in paper order' : ', newest first'}`;
    $('list').innerHTML = r.slice(0, S.n).map(x => card(x, terms)).join('') + (r.length > S.n ? `<p class="more"><button class="btn alt" id="more">Show 30 more (${r.length - S.n} left)</button></p>` : '') + (r.length ? '' : '<p class="mute">No question matches. Clear a filter or the search.</p>');
    const m = $('more'); if (m) m.onclick = () => { S.n += 30; run(); };
    try { const p = new URLSearchParams(); if (S.lesson) p.set('l', S.lesson); if (S.sec) p.set('s', S.sec); if (S.year) p.set('y', S.year); if (S.type) p.set('t', S.type); if (S.q) p.set('q', S.q); if (S.scope) p.set('scope', S.scope); if (S.id) p.set('id', S.id); history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '')); } catch (e) {}
  }
  run();
  addEventListener('trackchange', () => { S.n = 30; run(); });
})();
