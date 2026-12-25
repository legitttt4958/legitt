/* Portal Legitt · service worker
   Rede primeiro; sem internet, abre a última versão guardada da casca do portal.
   Dados do banco nunca são guardados aqui (passam direto para o Supabase). */
const CACHE = 'legitt-portal-v1';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icone-192.png'])).catch(() => undefined));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter((n) => n.startsWith('legitt-portal-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const resp = await (req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache' }) : fetch(req));
      if (resp.ok && resp.type === 'basic') cache.put(req.mode === 'navigate' ? './index.html' : req, resp.clone());
      return resp;
    } catch {
      const guardada = await cache.match(req.mode === 'navigate' ? './index.html' : req);
      if (guardada) return guardada;
      throw new Error('sem internet');
    }
  })());
});
