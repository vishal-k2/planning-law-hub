/* Hub: the 51-day plan as weeks of plots, today's routine, marks by section and the topic index. */
(function () {
  const D = window.G, X = window.GX, esc = X.esc;
  const $ = id => document.getElementById(id);
  const SEC = {}; D.sections.forEach(s => SEC[s.c] = s);
  const LES = {}; D.lessons.forEach(l => LES[l.id] = l);
  const bySec = {}; D.lessons.forEach(l => (bySec[l.s] = bySec[l.s] || []).push(l));
  const ymd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const now = new Date(); const T = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const START = ymd(D.start), EXAM = ymd(D.exam);
  const fmt = d => d.toLocaleDateString('en-IN', {weekday: 'short', day: 'numeric', month: 'short'});
  const fmtS = d => d.toLocaleDateString('en-IN', {day: 'numeric', month: 'short'});
  const secName = c => c === 'GA' ? 'General Aptitude' : c + ' ' + SEC[c].n;
  const inTrack = c => { const p = X.part(c); return p === 'GA' || p === 'A' || p === X.track(); };
  const DAYS = () => {
    const t = X.track(); const out = []; let i = 0;
    D.plan.forEach((p, pi) => {
      const ds = Array.isArray(p.days) ? p.days : p.days[t];
      ds.forEach(d => {
        const date = new Date(START); date.setDate(date.getDate() + i);
        const z = d[2].length ? LES[d[2][0]].s : '';
        const test = d[3].includes('mock') || /paper|test/i.test(d[0]);
        out.push({i, pi, ph: p.ph, t: d[0], d: d[1], l: d[2], a: d[3], date, z, test, key: (Array.isArray(p.days) ? '' : t) + i});
        i++;
      });
    });
    return out;
  };
  let dd = LS();
  function LS() { return X.LS.json('gate27-days', {}); }
  const saveDays = () => X.LS.set('gate27-days', JSON.stringify(dd));
  const ACT = {help: ['guide.html#start', 'How to use the guide'], syllabus: ['guide.html#start-weight', 'Syllabus weightage'], pyq: ['papers.html', 'Past papers'], num: ['numericals.html', 'Numericals'], quiz: ['trainer.html', 'Recall trainer'], mock: ['mock.html', 'Mock test'], formulas: ['formulas.html', 'Formula sheet']};
  const ti = Math.floor((T - START) / 864e5);
  let sel = 0;
  const zoneCol = z => z ? (X.part(z) === 'B1' || X.part(z) === 'B2' ? 'var(--c' + X.part(z) + ')' : X.col(z)) : 'var(--cX)';

  /* ---------- countdown and status ---------- */
  function head(days) {
    const toExam = Math.ceil((EXAM - T) / 864e5);
    $('cd').innerHTML = toExam > 0 ? `<b>${toExam} days</b><span>to the first GATE 2027 exam day, Sat 6 Feb</span>` : `<b>Exam season</b><span>GATE 2027 has begun. Revise, sleep well, stay calm.</span>`;
    $('status').textContent = ti < 0 ? `The 51-day plan starts on ${fmt(START)}${ti === -1 ? ', tomorrow' : ''}. Tap any day to see its plan. Today: open each resource once and bookmark this page.`
      : ti >= days.length ? 'The 51-day plan is complete. Each day: one trainer round, one formula-sheet pass and any lesson you marked weak.'
      : `Day ${ti + 1} of ${days.length}. Tap any day to see its plan.`;
  }
  /* ---------- weeks of plots ---------- */
  function weeks(days) {
    let h = '';
    for (let w = 0; w * 7 < days.length; w++) {
      const ch = days.slice(w * 7, w * 7 + 7);
      h += `<div class="wk"><p class="wl">Week ${w + 1}<span>${fmtS(ch[0].date)} – ${fmtS(ch[ch.length - 1].date)} · ${esc(ch[0].ph)}</span></p><div class="road"><div class="plots">` + ch.map(d => {
        const done = !!dd[d.key];
        return `<button class="plot${d.i < ti ? ' past' : ''}${done ? ' done' : ''}" data-d="${d.i}" style="background:${zoneCol(d.z)}" aria-pressed="${d.i === sel}" aria-label="Day ${d.i + 1}, ${fmt(d.date)}, ${esc(d.t)}${d.test ? ', full timed test' : ''}${done ? ', done' : ''}"><b>${d.i + 1}</b><small>${esc(fmtS(d.date))}</small>${d.test ? '<i class="mk" aria-hidden="true"></i>' : ''}${done ? '<i class="ok" aria-hidden="true">✓</i>' : ''}</button>`;
      }).join('') + '</div></div></div>';
    }
    $('weeks').innerHTML = h;
    const t = X.track();
    $('legend').innerHTML = [['GA', 'General Aptitude'], ['A.1', 'A.1 Design & Graphics'], ['A.2', 'A.2 Environment & Landscape'], ['A.3', 'A.3 Urban Design & Conservation'], ['A.4', 'A.4 Planning, Housing & Real Estate'], [t + '.1', 'Part ' + t + (t === 'B1' ? ' Architecture' : ' Planning')]]
      .map(([c, n]) => `<span><i class="sw" style="background:${zoneCol(c)}"></i>${esc(n)}</span>`).join('') + `<span><i class="sw" style="background:var(--cX)"></i>Tests and revision</span><span><i class="dot"></i>Full timed test</span>`;
  }
  /* ---------- the selected day ---------- */
  function wbtn(l) { return `<button class="btn sm" data-w="${l.id}" aria-expanded="false" aria-label="Watch ${l.v.length} videos for ${esc(l.t)}">Watch (${l.v.length})</button>`; }
  function lrow(l) {
    return `<li data-host><span>${esc(l.t)} <span class="tag">${esc(l.s)}</span></span><span class="ln">${l.v.length ? wbtn(l) : ''}<a href="guide.html#l-${l.id}">Notes</a>${l.nq ? `<a href="papers.html?l=${l.id}">Past Qs (${l.nq})</a>` : ''}${X.dnBtn(l.id, l.t)}</span></li>`;
  }
  function day(days) {
    for (const b of document.querySelectorAll('.plot')) b.setAttribute('aria-pressed', +b.dataset.d === sel);
    const d = days[sel]; if (!d) return;
    const lab = sel === ti ? 'Today' : (ti < 0 && sel === 0 ? (ti === -1 ? 'Starts tomorrow' : 'First day') : '');
    $('dt').textContent = (lab ? lab + ': ' : '') + 'Day ' + (sel + 1) + ', ' + fmt(d.date);
    $('dsub').textContent = 'Phase ' + (d.pi + 1) + ' · ' + d.ph;
    const ls = d.l.map(id => LES[id]);
    const year = (/GATE (\d{4}) paper/.exec(d.t) || [])[1];
    const acts = d.a.map(a => { let [h, t] = ACT[a]; if (a === 'pyq' && year) { h = 'papers.html?y=' + year + '&scope=all'; t = 'GATE ' + year + ' questions'; } return `<a class="btn${a === d.a[0] ? '' : ' alt'}" href="${h}">${esc(t)}</a>`; }).join('');
    let h = `<li><time>7:00 am<small>20 min</small></time><div><b>Recall trainer, due cards first.</b><div class="btns"><a class="btn alt" href="trainer.html">Open trainer</a></div></div></li>`;
    h += `<li><time>${ls.length ? 'Learn' : 'Study'}<small>${ls.length ? '2 hours' : '3 hours'}</small></time><div><b>${esc(d.t)}</b><p>${esc(d.d)}</p>${ls.length ? `<ul class="steps"><li>Read</li><li>Watch</li><li>Blurt 5 min</li><li>Fix in red</li></ul><ul class="tl">${ls.map(lrow).join('')}</ul>` : ''}${acts ? `<div class="btns">${acts}</div>` : ''}</div></li>`;
    if (ls.length) {
      const pq = ls.filter(l => l.nq);
      h += `<li><time>Practise<small>60 min</small></time><div><b>${pq.length ? 'Past GATE questions on today\'s lessons' : 'Recall trainer on today\'s sections'}</b>${pq.length ? `<div class="btns">${pq.map((l, k) => `<a class="btn${k ? ' alt' : ''}" href="papers.html?l=${l.id}">${esc(l.t)} (${l.nq})</a>`).join('')}</div>` : `<div class="btns"><a class="btn alt" href="trainer.html?s=${encodeURIComponent(ls[0].s)}">Trainer: ${esc(ls[0].s)}</a></div>`}</div></li>`;
      if (d.a.includes('num') || ls.some(l => l.fx)) h += `<li><time>Numericals<small>30 min</small></time><div><b>Solve on paper first, then open the solution.</b> ${ls.filter(l => l.fx).length ? 'Formulas for today: ' + ls.filter(l => l.fx).map(l => `<a href="guide.html#l-${l.id}">${esc(l.t)}</a>`).join(', ') + '.' : ''}<div class="btns"><a class="btn alt" href="numericals.html">Numericals</a></div></div></li>`;
    }
    h += `<li><time>7:30 pm<small>15 min</small></time><div><b>Formula sheet pass</b> for the sections you have started.<div class="btns"><a class="btn alt" href="formulas.html">Formula sheet</a></div></div></li>`;
    h += `<li><time>Night<small>15 min</small></time><div><b>${ls.length ? 'Blurt today\'s topics once more, tick them Done, then mark the day done.' : 'Note your misses, then mark the day done.'}</b><div class="btns"><button type="button" class="btn${dd[d.key] ? ' alt' : ''}" id="dayDone">${dd[d.key] ? 'Day ' + (sel + 1) + ' done ✓ (tap to undo)' : 'Mark day ' + (sel + 1) + ' done'}</button></div></div></li>`;
    $('sched').innerHTML = h; X.paintDone();
    $('dayDone').onclick = () => { if (dd[d.key]) delete dd[d.key]; else dd[d.key] = Date.now(); saveDays(); weeks(days); day(days); };
  }
  /* ---------- watch panel ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    const host = b.closest('[data-host]'); if (!host) return;
    const old = host.querySelector(':scope > .mp');
    if (old) { old.remove(); b.setAttribute('aria-expanded', 'false'); return; }
    const l = LES[b.dataset.w];
    host.insertAdjacentHTML('beforeend', `<div class="mp">${l.v.map(v => X.ycard(v[0], v[1])).join('')}<p class="ytnote">Videos play here through YouTube. <a href="guide.html#l-${l.id}">Read the lesson notes</a> before or after.</p></div>`);
    b.setAttribute('aria-expanded', 'true');
  });
  /* ---------- marks by section ---------- */
  function weights() {
    const secs = D.sections.filter(s => inTrack(s.c)).sort((a, b) => b.m - a.m);
    $('wts').innerHTML = secs.map(s => {
      const ls = bySec[s.c] || []; const dn = ls.filter(l => X.done[l.id]).length; const p = ls.length ? Math.round(100 * dn / ls.length) : 0;
      return `<a class="sw2" href="guide.html#sec-${s.c.toLowerCase().replace('.', '')}"><span class="cc"><i class="sw" style="background:${X.col(s.c)}"></i>${esc(s.c)}</span><span><span class="nm">${esc(s.n)}</span><span class="tr" aria-hidden="true"><i style="width:${p}%;background:${X.col(s.c)}"></i></span></span><span class="mk">~${s.m} marks<br>${dn}/${ls.length} done</span></a>`;
    }).join('');
    const pb = $('pbBar'); if (pb) pb.style.background = 'var(--c' + X.track() + ')';
  }
  /* ---------- topic index ---------- */
  let sf = '', fAsked = false, fNew = false, fTodo = false, q = '';
  function planDayOf(days) { const m = {}; days.forEach(d => d.l.forEach(id => { if (!(id in m)) m[id] = d.i + 1; })); return m; }
  const high = l => l.n5 >= 3 || l.nq >= 12;
  function topics(days) {
    const ls = D.lessons.filter(l => inTrack(l.s));
    const n = ls.filter(l => X.done[l.id]).length;
    $('prog').innerHTML = `<b>${n} of ${ls.length} lessons done</b><span class="pb" role="progressbar" aria-valuemin="0" aria-valuemax="${ls.length}" aria-valuenow="${n}" aria-label="Lessons done"><i style="width:${(100 * n / ls.length).toFixed(1)}%"></i></span>`;
    const secs = D.sections.filter(s => inTrack(s.c));
    if (sf && !secs.some(s => s.c === sf)) sf = '';
    $('sfil').innerHTML = `<button class="chip" data-sf="" aria-pressed="${!sf}">All sections</button>` + secs.map(s => `<button class="chip" data-sf="${s.c}" aria-pressed="${sf === s.c}"><i class="sw" style="background:${X.col(s.c)}"></i>${esc(s.c === 'GA' ? 'GA' : s.c)} ${esc(s.n)}</button>`).join('');
    const pd = planDayOf(days);
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const match = l => { if (!terms.length) return true; const b = (l.t + ' ' + l.st + ' ' + l.pts.join(' ') + ' ' + (l.fx || []).join(' ') + ' ' + (l.tbl ? l.tbl.rows.map(r => r.join(' ')).join(' ') : '')).toLowerCase(); return terms.every(t => b.includes(t)); };
    let h = '', shown = 0;
    secs.forEach(s => {
      if (sf && s.c !== sf) return;
      const rows = (bySec[s.c] || []).filter(l => match(l) && (!fAsked || l.n5) && (!fNew || l.nw) && (!fTodo || !X.done[l.id]));
      if (!rows.length) return; shown += rows.length;
      h += `<div class="uh"><h3><i class="sw" style="background:${X.col(s.c)}"></i>${esc(secName(s.c))}<a href="guide.html#sec-${s.c.toLowerCase().replace('.', '')}">~${s.m} marks · Read the section</a></h3></div>` + rows.map(l => `<div class="trow${X.done[l.id] ? ' done' : ''}" data-host id="t-${l.id}"><div><div class="tt">${esc(l.t)}</div><div class="meta">${high(l) ? '<i class="hi">High priority</i>' : ''}${l.nw ? '<i class="newt">New in 2027</i>' : ''}<span class="tag">${l.s === 'GA' ? 'GA: 10 questions in every paper' : l.nq ? `Asked ${l.nq} time${l.nq > 1 ? 's' : ''}, last ${l.ly}` : 'Not asked yet'}</span>${pd[l.id] ? `<span class="tag">Plan day ${pd[l.id]}</span>` : ''}</div></div><div class="ln">${l.v.length ? wbtn(l) + `<span class="kinds"><i class="yb" aria-hidden="true"></i>${l.v.length} YouTube</span>` : ''}<a href="guide.html#l-${l.id}">Notes</a>${l.nq ? `<a href="papers.html?l=${l.id}">Past Qs (${l.nq})</a>` : ''}${X.dnBtn(l.id, l.t)}</div></div>`).join('');
    });
    $('list').innerHTML = h || '<p class="empty">No lesson matches. Clear the search or a filter.</p>';
    X.paintDone();
  }
  function rep() {
    const top = D.lessons.filter(l => inTrack(l.s)).sort((a, b) => b.nq - a.nq).slice(0, 12);
    $('rep').innerHTML = top.map(l => `<button class="chip" data-jump="${l.id}"><i class="sw" style="background:${X.col(l.s)}"></i>${esc(l.t)} <span class="tag">${l.nq}</span></button>`).join('');
  }
  document.addEventListener('click', e => {
    const j = e.target.closest('[data-jump]');
    if (j) { const l = LES[j.dataset.jump]; sf = ''; q = ''; $('q').value = ''; fAsked = fNew = fTodo = false; ['asked', 'isnew', 'todo'].forEach(i => $(i).setAttribute('aria-pressed', 'false')); topics(cur); const r = $('t-' + l.id); if (r) { r.scrollIntoView({block: 'center'}); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1800); } return; }
    const s = e.target.closest('[data-sf]'); if (s) { sf = s.dataset.sf; topics(cur); return; }
    const p = e.target.closest('.plot'); if (p) { sel = +p.dataset.d; day(cur); }
  });
  [['asked', () => fAsked = !fAsked], ['isnew', () => fNew = !fNew], ['todo', () => fTodo = !fTodo]].forEach(([id, f]) => $(id).onclick = () => { f(); $(id).setAttribute('aria-pressed', id === 'asked' ? fAsked : id === 'isnew' ? fNew : fTodo); topics(cur); });
  let tm; $('q').oninput = () => { clearTimeout(tm); tm = setTimeout(() => { q = $('q').value.trim(); topics(cur); }, 150); };
  $('weeks').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    sel = Math.min(cur.length - 1, Math.max(0, sel + (e.key === 'ArrowRight' ? 1 : -1))); day(cur);
    const b = document.querySelector(`.plot[data-d="${sel}"]`); if (b) b.focus();
  });

  let cur = DAYS();
  sel = Math.min(Math.max(ti, 0), cur.length - 1);
  function all() { cur = DAYS(); head(cur); weeks(cur); day(cur); weights(); rep(); topics(cur); }
  all();
  addEventListener('trackchange', all);
  addEventListener('donechange', () => { weights(); topics(cur); });
})();
