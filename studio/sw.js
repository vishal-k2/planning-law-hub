// Serves the generated study sites for preview from Cache Storage, at <app>/preview/<subject>/...
const CACHE = 'ssm-preview';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || e.request.method !== 'GET') return;
  const scope = new URL('./', self.location.href).pathname;
  if (!u.pathname.startsWith(scope + 'preview/')) return;
  e.respondWith((async () => {
    let path = decodeURIComponent(u.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const c = await caches.open(CACHE);
    let r = await c.match(new Request(u.origin + path));
    if (!r && !/\.[a-z0-9]+$/i.test(path)) r = await c.match(new Request(u.origin + path + '/index.html'));
    return r || new Response('<!doctype html><meta charset="utf-8"><p style="font:16px system-ui;padding:20px">This page is not in the preview. Build the website again in Study Site Maker.</p>', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  })());
});
