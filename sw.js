// Lets the page open without a network. Page files come from the network first, so a new upload to GitHub shows up at once;
// recordings never change, so a day that has been opened keeps its sound on the device.
const NAME = 'toeic-vocab-1', FILES = ['./', 'index.html', 'grade.js', 'ai.js', 'save.js', 'app.js', 'words.json', 'manifest.json', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('toeic-vocab-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const store = async (req, res) => { if (res.ok && res.status === 200) (await caches.open(NAME)).put(req, res.clone()); return res; };
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;   // AI and GitHub requests are never touched
  if (u.pathname.includes('/audio/')) return e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(x => store(r, x))));
  e.respondWith((async () => {
    const kept = await caches.match(r, {ignoreSearch: true}), net = fetch(r).then(x => store(r, x));
    if (!kept) return net;
    return Promise.race([net.catch(() => kept), new Promise(ok => setTimeout(ok, 4000, kept))]);
  })());
});
