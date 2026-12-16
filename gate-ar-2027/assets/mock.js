/* Mock test: 65 questions, 3 hours, GATE marking, saved as you go. */
(function () {
  const D = window.G, P = window.GP, X = window.GX, esc = X.esc;
  const el = document.getElementById('mk');
  const SEC = {}; D.sections.forEach(s => SEC[s.c] = s);
  const st = X.LS.json('gate27-mock', {cur: null, hist: [], last: null});
  const save = () => X.LS.set('gate27-mock', JSON.stringify(st));
  const qsFor = b => P.mock.filter(q => q.part === 'GA' || q.part === 'A' || q.part === b);
  const isAns = v => v != null && v !== '' && !(Array.isArray(v) && !v.length);
  function grade(q, a) {
    if (!isAns(a)) return {s: 'u', m: 0};
    if (q.type === 'MCQ') return a === q.ans ? {s: 'c', m: q.marks} : {s: 'w', m: -q.marks / 3};
    if (q.type === 'MSQ') return [...a].sort().join() === [...q.ans].sort().join() ? {s: 'c', m: q.marks} : {s: 'w', m: 0};
    const v = parseFloat(String(a).replace(/,/g, '')); return !isNaN(v) && v >= q.ans[0] - 1e-9 && v <= q.ans[1] + 1e-9 ? {s: 'c', m: q.marks} : {s: 'w', m: 0};
  }
  const fmtT = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2, '0')).join(':'); };
  let timer = null;
  function home() {
    clearInterval(timer);
    const h = st.hist.slice().reverse(); const t = X.track();
    el.innerHTML = `<div class="grid2" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:28px">
    <div><div class="bar" role="img" aria-label="GA 15 marks, Part A 60 marks, Part B 25 marks" style="display:flex;height:58px;border-radius:8px;overflow:hidden;color:#fff;font:700 18px 'Barlow Condensed',sans-serif"><div style="flex:15;background:var(--cGA);padding:6px 10px">GA<br><small style="font:500 13px Barlow">10 Qs · 15</small></div><div style="flex:60;background:var(--cA1);padding:6px 10px">Part A<br><small style="font:500 13px Barlow">39 Qs · 60</small></div><div style="flex:25;background:var(--c${t});padding:6px 10px">Part B<br><small style="font:500 13px Barlow">16 Qs · 25</small></div></div>
    <div class="co"><p class="h">Rules, as in GATE</p><p>A wrong 1-mark MCQ costs ⅓ mark and a wrong 2-mark MCQ costs ⅔. MSQ and NAT questions have no negative marks and no partial credit. Use only a basic calculator. Your answers are saved in this browser as you go, so you can close the page and come back; the clock keeps running.</p></div>
    <div class="btns"><button class="btn red" data-start="B1">Start with Part B1 Architecture</button><button class="btn red" data-start="B2">Start with Part B2 Planning</button></div></div>
    <div><h2 style="font:700 28px 'Barlow Condensed',sans-serif;margin:0 0 8px">Your attempts</h2>${h.length ? `<div class="tw"><table><thead><tr><th>Date</th><th>Part B</th><th>Score</th><th>Right</th><th>Wrong</th><th>Left</th></tr></thead><tbody>${h.map(x => `<tr><td>${new Date(x.t).toLocaleString('en-IN', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})}</td><td>${x.b}</td><td><b>${x.score.toFixed(2)}</b></td><td>${x.c}</td><td>${x.w}</td><td>${x.u}</td></tr>`).join('')}</tbody></table></div>${st.last ? '<p><button class="btn alt" id="rev">Review your last attempt</button></p>' : ''}` : '<p class="mute">No attempts yet. Sit the mock in one go, on a laptop if you can, with the phone away.</p>'}
    <p class="small">Recent GATE AR qualifying cut-offs for the general category have been in the low 40s. Aim well above that: 60+ marks usually means a top rank.</p></div></div>`;
  }
  function run() {
    const M = st.cur; const qs = qsFor(M.b); const q = qs[M.i]; const a = M.ans[q.n];
    const left = () => M.start + 180 * 60e3 - Date.now();
    if (left() <= 0) return finish();
    const body = q.type === 'NAT' ? `<label style="display:flex;flex-direction:column;gap:6px;font-weight:600">Your answer, a number<input class="natin" type="text" inputmode="decimal" id="nat" value="${esc(a == null ? '' : a)}" autocomplete="off" style="max-width:260px"></label>`
      : `<div class="opts">${q.opts.map((o, k) => { const on = q.type === 'MSQ' ? (a || []).includes(k) : a === k; return `<button class="opt${on ? ' sel' : ''}" data-k="${k}" aria-pressed="${on}"><span class="k">${'ABCD'[k]}</span><span>${esc(o)}</span></button>`; }).join('')}</div>`;
    const parts = [['GA', 'General Aptitude'], ['A', 'Part A'], [M.b, 'Part ' + M.b]];
    const na = qs.filter(x => isAns(M.ans[x.n])).length;
    el.innerHTML = `<div class="mbar" role="region" aria-label="Test status"><b>Mock · Part ${M.b}</b><span class="tm" id="tm" aria-label="Time left">${fmtT(left())}</span><span>${na}/${qs.length} answered</span><button class="btn sm" id="sub">Submit</button></div>
    <div class="mgrid"><div><div class="qcard"><div class="qm"><span>Question ${M.i + 1} of ${qs.length} · ${esc(q.part === 'GA' ? 'General Aptitude' : 'Part ' + q.part)} · ${esc(q.sec)}</span><span>${q.type} · ${q.marks} mark${q.marks > 1 ? 's' : ''} · ${q.type === 'MCQ' ? '<b>−' + (q.marks === 1 ? '⅓' : '⅔') + ' if wrong</b>' : 'no negative'}</span></div>
    <p class="qq">${esc(q.q)}</p>${q.type === 'MSQ' ? '<p class="small">Select one or more options.</p>' : ''}${body}</div>
    <div class="btns"><button class="btn alt sm" id="pv" ${M.i === 0 ? 'disabled' : ''}>← Previous</button><button class="btn alt sm" id="mr">${M.mark[q.n] ? 'Unmark review' : 'Mark for review'}</button><button class="btn alt sm" id="cl">Clear answer</button><button class="btn sm" id="nx">${M.i < qs.length - 1 ? 'Save and next →' : 'Save'}</button></div><div id="cf"></div></div>
    <aside class="box">${parts.map(([p, n]) => `<h3 style="font:700 18px 'Barlow Condensed',sans-serif;margin:4px 0">${n}</h3><div class="pal">${qs.map((x, k) => x.part === p ? `<button class="${isAns(M.ans[x.n]) ? 'a' : ''} ${M.mark[x.n] ? 'm' : ''} ${k === M.i ? 'cur' : ''}" data-j="${k}" aria-label="Question ${k + 1}${isAns(M.ans[x.n]) ? ', answered' : ''}${M.mark[x.n] ? ', marked' : ''}">${k + 1}</button>` : '').join('')}</div>`).join('')}
    <p class="small">Green: answered. Amber line: marked for review. Blue ring: this question.</p></aside></div>`;
    const setA = v => { M.ans[q.n] = v; save(); };
    el.querySelectorAll('.opt').forEach(b => b.onclick = () => { const k = +b.dataset.k; if (q.type === 'MSQ') { const s = new Set(M.ans[q.n] || []); s.has(k) ? s.delete(k) : s.add(k); setA([...s].sort()); } else setA(M.ans[q.n] === k ? null : k); run(); });
    const ni = document.getElementById('nat'); if (ni) ni.oninput = () => setA(ni.value.trim());
    document.getElementById('pv').onclick = () => { M.i--; save(); run(); scrollTo(0, el.offsetTop - 70); };
    document.getElementById('nx').onclick = () => { if (M.i < qs.length - 1) { M.i++; save(); } run(); scrollTo(0, el.offsetTop - 70); };
    document.getElementById('mr').onclick = () => { M.mark[q.n] = !M.mark[q.n]; save(); run(); };
    document.getElementById('cl').onclick = () => { delete M.ans[q.n]; save(); run(); };
    el.querySelectorAll('.pal button').forEach(b => b.onclick = () => { M.i = +b.dataset.j; save(); run(); });
    document.getElementById('sub').onclick = () => {
      const un = qs.length - na;
      document.getElementById('cf').innerHTML = `<div class="co tip"><p class="h">Submit the test?</p><p>${un ? un + ' question' + (un === 1 ? ' is' : 's are') + ' unanswered. ' : ''}You cannot change answers after submitting.</p><div class="btns"><button class="btn red" id="yes">Yes, submit</button><button class="btn alt" id="no">Keep working</button></div></div>`;
      document.getElementById('yes').onclick = finish; document.getElementById('no').onclick = () => document.getElementById('cf').innerHTML = '';
      document.getElementById('cf').scrollIntoView({block: 'center'});
    };
    clearInterval(timer);
    timer = setInterval(() => { const t = document.getElementById('tm'); if (!t || !st.cur) return clearInterval(timer); const l = left(); t.textContent = fmtT(l); t.classList.toggle('low', l < 10 * 60e3); if (l <= 0) { clearInterval(timer); finish(); } }, 1000);
  }
  function finish() {
    clearInterval(timer); const M = st.cur; if (!M) return;
    const qs = qsFor(M.b); let score = 0, c = 0, w = 0, u = 0;
    qs.forEach(q => { const g = grade(q, M.ans[q.n]); score += g.m; if (g.s === 'c') c++; else if (g.s === 'w') w++; else u++; });
    st.hist.push({t: Date.now(), b: M.b, score: Math.round(score * 100) / 100, c, w, u}); st.last = {b: M.b, ans: M.ans}; st.cur = null; save();
    result(st.last); scrollTo(0, 0);
  }
  let MF = 'all';
  function result(L, keep) {
    const qs = qsFor(L.b); const g = qs.map(q => Object.assign({q}, grade(q, L.ans[q.n])));
    const score = g.reduce((s, x) => s + x.m, 0);
    const by = {}; g.forEach(x => { const k = x.q.part; const o = by[k] = by[k] || {m: 0, max: 0}; o.m += x.m; o.max += x.q.marks; });
    const sec = {}; g.forEach(x => { const o = sec[x.q.sec] = sec[x.q.sec] || {m: 0, max: 0}; o.m += x.m; o.max += x.q.marks; });
    const fs = [['all', 'All'], ['w', 'Wrong'], ['u', 'Not answered'], ['c', 'Right'], ['NAT', 'Numericals']];
    const show = g.filter(x => MF === 'all' || x.s === MF || (MF === 'NAT' && x.q.type === 'NAT'));
    const at = (q, a) => !isAns(a) ? 'not answered' : q.type === 'NAT' ? a : (Array.isArray(a) ? a : [a]).map(k => 'ABCD'[k] + '. ' + q.opts[k]).join('; ');
    const cr = q => q.type === 'NAT' ? (q.ans[0] === q.ans[1] ? q.ans[0] : q.ans[0] + ' to ' + q.ans[1]) : (Array.isArray(q.ans) ? q.ans : [q.ans]).map(k => 'ABCD'[k] + '. ' + q.opts[k]).join('; ');
    const order = D.sections.map(s => s.c);
    el.innerHTML = `<h2 style="font:700 30px 'Barlow Condensed',sans-serif;margin:0">Mock result · Part ${L.b}</h2><div class="score">${score.toFixed(2)}<span class="mute" style="font-size:.4em"> / 100</span></div>
    <p>${g.filter(x => x.s === 'c').length} right, ${g.filter(x => x.s === 'w').length} wrong, ${g.filter(x => x.s === 'u').length} not answered.</p>
    <div class="res3">${[['GA', 'General Aptitude'], ['A', 'Part A'], [L.b, 'Part ' + L.b]].map(([k, n]) => `<div class="rbox"><span class="small">${n}</span><b>${(by[k] ? by[k].m : 0).toFixed(2)} <span class="mute" style="font-size:.55em">/ ${by[k] ? by[k].max : 0}</span></b></div>`).join('')}</div>
    <h3 style="font:700 24px 'Barlow Condensed',sans-serif;margin:18px 0 4px">By section</h3>${Object.keys(sec).sort((a, b) => order.indexOf(a) - order.indexOf(b)).map(k => { const p = Math.max(0, Math.round(100 * sec[k].m / sec[k].max)); return `<a class="sw2" href="guide.html#sec-${k.toLowerCase().replace('.', '')}"><span class="cc"><i class="sw" style="background:${X.col(k)}"></i>${esc(k)}</span><span><span class="nm">${SEC[k] ? esc(SEC[k].n) : ''}</span><span class="tr"><i style="width:${p}%;background:${X.col(k)}"></i></span></span><span class="mk">${sec[k].m.toFixed(2)} / ${sec[k].max}</span></a>`; }).join('')}
    <h3 id="mf" style="font:700 24px 'Barlow Condensed',sans-serif;margin:22px 0 8px">Review every question</h3><div class="chips">${fs.map(([k, n]) => `<button class="chip" data-mf="${k}" aria-pressed="${MF === k}">${n}</button>`).join('')}</div>
    <div style="margin-top:12px">${show.map(x => `<article class="pq"><div class="m"><b>Q${qs.indexOf(x.q) + 1}</b><span>${esc(x.q.sec)}</span><span>${x.q.type} · ${x.q.marks} mark${x.q.marks > 1 ? 's' : ''}</span><span class="pill ${x.s === 'c' ? 'g' : x.s === 'w' ? 'r' : ''}">${x.s === 'c' ? 'Right' : x.s === 'w' ? 'Wrong' : 'Not answered'} · ${x.m >= 0 ? '+' : ''}${x.m.toFixed(2)}</span></div><p class="qt"><b>${esc(x.q.q)}</b></p><p class="small">Your answer: ${esc(at(x.q, L.ans[x.q.n]))}</p><div class="ab"><p><b>Answer: ${esc(cr(x.q))}</b></p><p>${esc(x.q.ex)}</p>${SEC[x.q.sec] ? `<p class="small"><a href="guide.html#sec-${x.q.sec.toLowerCase().replace('.', '')}">Revise ${esc(x.q.sec)} ${esc(SEC[x.q.sec].n)}</a></p>` : ''}</div></article>`).join('') || '<p class="mute">Nothing in this filter.</p>'}</div>
    <div class="btns"><button class="btn" id="home">Back to mock home</button></div>`;
    el.querySelectorAll('[data-mf]').forEach(b => b.onclick = () => { MF = b.dataset.mf; result(L, true); document.getElementById('mf').scrollIntoView({block: 'start'}); });
    document.getElementById('home').onclick = () => { home(); scrollTo(0, 0); };
  }
  el.addEventListener('click', e => {
    const s = e.target.closest('[data-start]'); if (s) { X.setTrack(s.dataset.start); st.cur = {b: s.dataset.start, start: Date.now(), ans: {}, mark: {}, i: 0}; save(); run(); scrollTo(0, el.offsetTop - 70); return; }
    if (e.target.id === 'rev') { MF = 'all'; result(st.last); }
  });
  if (st.cur) run(); else home();
})();
