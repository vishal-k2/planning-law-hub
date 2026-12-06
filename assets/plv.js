/* Plays a one-shot part from its HLS playlist: hls.js where the browser has Media Source, else the browser's own HLS (iPhone Safari).
   s = start second, e = stop second (0 = none), auto = start playing when ready. */
(function () {
  function attach(v, url, s, e, auto) {
    s = +s || 0; e = +e || 0;
    if (v._hls) { v._hls.destroy(); v._hls = null; }
    if (window.Hls && Hls.isSupported()) {
      const h = new Hls({ startPosition: s > 0 ? s : -1, maxBufferLength: 30 });
      h.loadSource(url); h.attachMedia(v); v._hls = h;
      if (auto) h.on(Hls.Events.MANIFEST_PARSED, function () { v.play().catch(function () {}); });
    } else {
      v.src = url;
      if (auto) v.play().catch(function () {});
    }
    if (s > 0) v.addEventListener('loadedmetadata', function () { if (v.currentTime < s - 1) v.currentTime = s; }, { once: true });
    if (e > 0) {
      let armed = true;
      v.addEventListener('timeupdate', function () { if (armed && v.currentTime >= e) { armed = false; v.pause(); } });
      v.addEventListener('seeked', function () { armed = v.currentTime < e - 0.5; });
    }
  }
  window.PLV = { attach: attach };
})();
