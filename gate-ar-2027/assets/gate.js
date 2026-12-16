/* Shared by every GATE AR 2027 page: Part B track, Done ticks, YouTube cards that play on the page. */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    json(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  };
  const root = document.documentElement;
  const q = new URLSearchParams(location.search);
  if (q.get('track') === 'B1' || q.get('track') === 'B2') { root.dataset.track = q.get('track'); LS.set('gate27-track', q.get('track')); }
  if (!root.dataset.track) root.dataset.track = LS.get('gate27-track', 'B1');

  const GX = window.GX = {
    esc, LS,
    track: () => root.dataset.track || 'B1',
    trackName: t => t === 'B1' ? 'Architecture (B1)' : 'Planning (B2)',
    setTrack(t) {
      if (t !== 'B1' && t !== 'B2') return;
      root.dataset.track = t; LS.set('gate27-track', t); paintTrack();
      window.dispatchEvent(new CustomEvent('trackchange', {detail: t}));
    },
    done: LS.json('gate27-done', {}),
    saveDone() { LS.set('gate27-done', JSON.stringify(GX.done)); },
    part: c => c === 'GA' ? 'GA' : String(c).split('.')[0],
    col(c) { if (!c) return 'var(--cX)'; if (c === 'GA') return 'var(--cGA)'; const p = String(c).split('.')[0]; return p === 'A' ? 'var(--cA' + String(c).split('.')[1] + ')' : 'var(--c' + p + ')'; },
    hms(s) { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0'); },
    ytUrl: id => id.startsWith('list:') ? 'https://www.youtube.com/playlist?list=' + id.slice(5) : 'https://www.youtube.com/watch?v=' + id,
    ycard(title, id, note) {
      const pl = id.startsWith('list:');
      const img = pl ? '' : `<img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">`;
      return `<figure class="vc yv"><button type="button" class="ytf" data-yt="${esc(id)}" aria-label="Play ${esc(title)}">${img}<span class="yp" aria-hidden="true"></span>${pl ? '<span class="st">Playlist</span>' : ''}</button><figcaption><b>${esc(title)}</b>${note ? `<span class="tag" style="white-space:normal">${esc(note)}</span>` : ''}<a class="yl" href="${esc(GX.ytUrl(id))}" target="_blank" rel="noopener">Open on YouTube</a></figcaption></figure>`;
    },
    dnBtn(id, label) { const on = !!GX.done[id]; return `<button type="button" class="dn" data-done="${esc(id)}" aria-pressed="${on}" aria-label="Done: ${esc(label || id)}">Done</button>`; }
  };

  function paintTrack() {
    const t = GX.track();
    document.querySelectorAll('[data-track-btn]').forEach(b => b.setAttribute('aria-pressed', b.dataset.trackBtn === t));
    document.querySelectorAll('[data-track-name]').forEach(e => e.textContent = GX.trackName(t));
    document.querySelectorAll('[data-track-code]').forEach(e => e.textContent = t);
  }
  GX.paintTrack = paintTrack;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-track-btn]'); if (b) GX.setTrack(b.dataset.trackBtn);
  });

  /* Done ticks: any element with data-done, saved in this browser */
  function paintDone() {
    document.querySelectorAll('[data-done]').forEach(b => {
      const on = !!GX.done[b.dataset.done]; b.setAttribute('aria-pressed', on);
      const row = b.closest('.trow'); if (row) row.classList.toggle('done', on);
    });
    document.querySelectorAll('[data-toc-done]').forEach(a => a.classList.toggle('dn-y', !!GX.done[a.dataset.tocDone]));
  }
  GX.paintDone = paintDone;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-done]'); if (!b) return;
    const id = b.dataset.done;
    if (GX.done[id]) delete GX.done[id]; else GX.done[id] = Date.now();
    GX.saveDone(); paintDone();
    window.dispatchEvent(new CustomEvent('donechange', {detail: id}));
  });

  /* YouTube: a thumbnail button becomes the player on tap */
  function ytPlay(btn) {
    const id = btn.dataset.yt, st = +(btn.dataset.st || 0);
    if (location.protocol === 'file:') { window.open(GX.ytUrl(id) + (st && !id.startsWith('list:') ? '&t=' + st + 's' : ''), '_blank', 'noopener'); return; }
    document.querySelectorAll('.yv iframe').forEach(f => { try { f.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*'); } catch (x) {} });
    const f = document.createElement('iframe');
    f.src = id.startsWith('list:')
      ? `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(id.slice(5))}&autoplay=1&enablejsapi=1`
      : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&enablejsapi=1${st ? '&start=' + st : ''}`;
    f.title = btn.getAttribute('aria-label') || 'YouTube video player';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
    btn.replaceWith(f);
  }
  document.addEventListener('click', e => { const b = e.target.closest('button.ytf'); if (b) ytPlay(b); });

  /* Doc pages: Contents search that filters the side list */
  function tocSearch() {
    const inp = document.getElementById('tocq'); if (!inp) return;
    const out = document.getElementById('tocn');
    const secs = [...document.querySelectorAll('.dbody [data-find]')];
    let tm;
    const run = () => {
      const v = inp.value.trim().toLowerCase();
      document.querySelectorAll('.dside li[data-for]').forEach(li => li.hidden = false);
      document.querySelectorAll('.dside .hit').forEach(a => a.classList.remove('hit'));
      if (v.length < 2) { out.textContent = ''; return; }
      const t = GX.track(); let n = 0, first = null;
      secs.forEach(s => {
        const tr = s.closest('[data-tr]'); if (tr && tr.dataset.tr !== t) return;
        const hit = s.textContent.toLowerCase().includes(v);
        const a = document.querySelector(`.dside a[href="#${s.id}"]`);
        if (hit) { n++; if (!first) first = s; if (a) a.classList.add('hit'); }
      });
      document.querySelectorAll('.dside .t2 li[data-for]').forEach(li => { li.hidden = !li.querySelector('.hit'); });
      out.innerHTML = n ? `<b>${n}</b> match${n > 1 ? 'es' : ''}. Press Enter to jump to the first.` : 'No match on this page.';
      inp.dataset.first = first ? first.id : '';
    };
    inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(run, 160); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); const id = inp.dataset.first; if (id) location.hash = id; } });
  }
  /* back to top */
  function toTop() {
    const b = document.querySelector('.totop'); if (!b) return;
    const f = () => b.hidden = scrollY < 900; f(); addEventListener('scroll', f, {passive: true});
    b.onclick = () => scrollTo({top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }
  const init = () => { paintTrack(); paintDone(); tocSearch(); toTop(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
