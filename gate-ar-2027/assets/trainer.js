/* Recall trainer: MCQs in a five-drawer Leitner box, saved in this browser. */
(function () {
  const D = window.G, P = window.GP, X = window.GX, esc = X.esc;
  const el = document.getElementById('tr');
  const SEC = {}; D.sections.forEach(s => SEC[s.c] = s);
  const ALL = P.quiz.map((q, i) => ({i, s: q[0], q: q[1], o: q[2], a: q[3], e: q[4]}));
  const INT = [0, 1, 2, 4, 7, 15, 30];
  const T0 = new Date(2026, 0, 1);
  const today = () => { const n = new Date(); return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - T0) / 864e5); };
  let R = X.LS.json('gate27-quiz', {}); let days = X.LS.json('gate27-qdays', []);
  const save = () => { X.LS.set('gate27-quiz', JSON.stringify(R)); X.LS.set('gate27-qdays', JSON.stringify(days.slice(-400))); };
  const drawer = r => !r || r.b === 0 ? 1 : r.b === 1 ? 2 : r.b === 2 ? 3 : r.b <= 4 ? 4 : 5;
  const isDue = c => { const r = R[c.i]; return !r || r.d <= today(); };
  const u = new URLSearchParams(location.search);
  let mode = ['due', 'weak', 'new', 'all'].includes(u.get('mode')) ? u.get('mode') : 'due';
  let sec = u.get('s') || '';
  if (sec && SEC[sec]) { const p = X.part(sec); if (p === 'B1' || p === 'B2') X.setTrack(p); }
  let queue = [], cur = null, picked = null, sess = {c: 0, w: 0};
  const inTrack = c => { const p = X.part(c); return p === 'GA' || p === 'A' || p === X.track(); };
  const pool = () => ALL.filter(c => inTrack(c.s) && (!sec || c.s === sec));
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function build() {
    const p = pool();
    if (mode === 'due') { const due = p.filter(c => R[c.i] && R[c.i].d <= today()).sort((a, b) => drawer(R[a.i]) - drawer(R[b.i])); queue = due.concat(shuffle(p.filter(c => !R[c.i]))); }
    else if (mode === 'new') queue = shuffle(p.filter(c => !R[c.i]));
    else if (mode === 'weak') {
      const acc = {}; p.forEach(c => { const r = R[c.i]; const a = acc[c.s] = acc[c.s] || {c: 0, t: 0}; if (r) { a.c += r.c; a.t += r.c + r.w; } });
      const rate = s => acc[s] && acc[s].t ? acc[s].c / acc[s].t : .5;
      queue = p.filter(c => R[c.i] && R[c.i].w > 0).sort((a, b) => (R[b.i].w - R[b.i].c) - (R[a.i].w - R[a.i].c));
      const worst = [...new Set(p.map(c => c.s))].sort((a, b) => rate(a) - rate(b)).slice(0, 2);
      queue = queue.concat(shuffle(p.filter(c => worst.includes(c.s) && !queue.includes(c))));
    } else queue = shuffle(p.slice());
    next();
  }
  function next() { cur = queue.shift() || null; picked = null; draw(); }
  function stats() {
    const p = pool(); const n = [0, 0, 0, 0, 0, 0]; let due = 0, c = 0, w = 0, seen = 0;
    p.forEach(x => { const r = R[x.i]; n[drawer(r)]++; if (isDue(x)) due++; if (r) { seen++; c += r.c; w += r.w; } });
    let st = 0; const set = new Set(days); let t = today(); if (!set.has(t)) t--; while (set.has(t)) { st++; t--; }
    return {n, due, acc: c + w ? Math.round(100 * c / (c + w)) : null, seen, total: p.length, st};
  }
  function draw() {
    const s = stats(); const secs = D.sections.filter(x => inTrack(x.c) && ALL.some(c => c.s === x.c));
    if (sec && !secs.some(x => x.c === sec)) sec = '';
    const modes = [['due', 'Due and new'], ['weak', 'Weak spots'], ['new', 'Only new'], ['all', 'Everything, shuffled']];
    const mx = Math.max(1, ...s.n.slice(1));
    let card;
    if (!cur) card = `<div class="qcard"><div class="qm"><span>${sec ? esc(sec + ' ' + SEC[sec].n) : 'All sections'}</span></div><p class="qq">${mode === 'due' ? 'Nothing is due in this view. Well done.' : 'No cards in this view.'}</p><p>${mode === 'due' ? 'Cards you know come back after 2, 4, 7, 15 and 30 days. Come back tomorrow, or practise another way:' : 'Pick another mode or section.'}</p><div class="btns"><button class="btn" data-mode="all">Everything, shuffled</button><button class="btn alt" data-mode="weak">Weak spots</button></div></div>`;
    else {
      const r = R[cur.i]; const ans = picked != null;
      card = `<div class="qcard"><div class="qm"><span><i class="sw-c" style="background:${X.col(cur.s)}"></i>${esc(cur.s === 'GA' ? 'General Aptitude' : cur.s + ' ' + SEC[cur.s].n)}</span><span>Drawer <b>${drawer(r)}</b> · ${queue.length} more in this round</span></div>
      <p class="qq">${esc(cur.q)}</p><div class="opts">${cur.o.map((o, k) => `<button class="opt${ans ? (k === cur.a ? ' right' : k === picked ? ' wrong' : '') : ''}" data-k="${k}" ${ans ? 'disabled' : ''}><span class="k">${'ABCD'[k]}</span><span>${esc(o)}</span></button>`).join('')}</div>
      ${ans ? `<div class="fb ${picked === cur.a ? 'ok' : 'no'}"><h4>${picked === cur.a ? 'Got it. Moved up to drawer ' + drawer(R[cur.i]) : 'Missed. Back to drawer 1; it returns tomorrow'}</h4><p>${picked === cur.a ? '' : 'Answer: <b>' + 'ABCD'[cur.a] + '. ' + esc(cur.o[cur.a]) + '</b>. '}${esc(cur.e)}</p></div><div class="btns"><button class="btn" id="nx">Next card</button><a class="btn alt" href="guide.html#sec-${cur.s.toLowerCase().replace('.', '')}">Revise ${esc(cur.s)}</a></div>` : '<p class="small">Tip: press 1 to 4 or A to D to answer, Enter for the next card.</p>'}</div>`;
    }
    el.innerHTML = `<div class="chips" role="group" aria-label="Mode">${modes.map(([k, n]) => `<button class="chip" data-mode="${k}" aria-pressed="${mode === k}">${n}</button>`).join('')}</div>
    <div class="chips" style="margin-top:10px" role="group" aria-label="Section"><button class="chip" data-sec="" aria-pressed="${!sec}">All sections</button>${secs.map(x => `<button class="chip" data-sec="${x.c}" aria-pressed="${sec === x.c}"><i class="sw" style="background:${X.col(x.c)}"></i>${esc(x.c)}</button>`).join('')}</div>
    <div class="stage">${card}
    <aside class="box"><h2>Your card box</h2><p><span class="big">${s.due}</span> due now in this view</p>
    ${[1, 2, 3, 4, 5].map(k => `<div class="drawer"><span>Drawer ${k}${k === 5 ? ' (known)' : ''}</span><span class="tr"><i style="width:${Math.round(100 * s.n[k] / mx)}%"></i></span><span class="n">${s.n[k]}</span></div>`).join('')}
    <p class="small">New cards start in drawer 1. Got it moves a card one drawer up; missed sends it back to drawer 1. Drawer 1 repeats every day, drawer 2 after 1–2 days, 3 after 2, 4 after 4–7, 5 after 15–30.</p>
    <div class="statrow"><div class="stat"><b>${s.acc == null ? '–' : s.acc + '%'}</b><span>accuracy</span></div><div class="stat"><b>${s.st}</b><span>day streak</span></div><div class="stat"><b>${s.seen}/${s.total}</b><span>cards seen</span></div></div>
    <p class="small">This session: ${sess.c} right, ${sess.w} missed.</p>
    <div id="rst"><button class="btn alt sm" id="reset">Reset progress</button></div></aside></div>
    <p class="small" style="margin-top:14px">Progress is saved in this browser only. Each card names its section; the full notes are in the <a href="guide.html">study guide</a>.</p>`;
    const nx = document.getElementById('nx'); if (nx) nx.focus({preventScroll: true});
  }
  el.addEventListener('click', e => {
    const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; build(); return; }
    const s = e.target.closest('[data-sec]'); if (s) { sec = s.dataset.sec; build(); return; }
    const o = e.target.closest('.opt'); if (o && cur && picked == null) return answer(+o.dataset.k);
    if (e.target.id === 'nx') return next();
    if (e.target.id === 'reset') { document.getElementById('rst').innerHTML = `<p class="small"><b>Clear every drawer and start again?</b></p><div class="btns"><button class="btn red sm" id="yes">Yes, reset</button><button class="btn alt sm" id="no">Keep my progress</button></div>`; return; }
    if (e.target.id === 'yes') { R = {}; days = []; save(); sess = {c: 0, w: 0}; build(); return; }
    if (e.target.id === 'no') draw();
  });
  function answer(k) {
    picked = k; const ok = k === cur.a; const r = R[cur.i] || {b: 0, d: 0, c: 0, w: 0};
    if (ok) { r.b = Math.min(6, r.b + 1); r.c++; sess.c++; } else { r.b = 0; r.w++; sess.w++; }
    r.d = today() + (ok ? INT[r.b] : 1); R[cur.i] = r;
    if (!days.includes(today())) days.push(today());
    save(); draw();
  }
  document.addEventListener('keydown', e => {
    if (e.target.matches('input,textarea,select')) return;
    if (cur && picked == null) { const k = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase()); if (k >= 0 && k < cur.o.length) { e.preventDefault(); answer(k); } }
    else if (picked != null && e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { e.preventDefault(); next(); }
  });
  addEventListener('trackchange', build);
  build();
})();
