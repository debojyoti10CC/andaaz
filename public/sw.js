/** Lets the app open from the home screen. Pages come from the network first, so nobody is stuck on an old version. */
const KEEP = 'andaaz-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('andaaz-') && k !== KEEP).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request: q } = e, url = new URL(q.url);
  if (q.method !== 'GET' || q.headers.has('range') || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(q).then((r) => { if (r.status === 200) { const copy = r.clone(); e.waitUntil(caches.open(KEEP).then((c) => c.put(q, copy)).catch(() => {})); } return r; }).catch(async () => (await caches.match(q)) || Response.error()));
});
