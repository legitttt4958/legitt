/* Guarda o aplicativo para funcionar sem internet.

   Regra: com internet, sempre busca a versão mais nova no GitHub e
   atualiza a cópia guardada. Sem internet (ou com internet muito lenta),
   usa a cópia guardada. Assim as versões novas chegam a todos os
   aparelhos sem ninguém precisar apagar os dados do navegador. */
var CACHE = 'legitt-app';
var ESPERA_MAX = 4000; /* ms: depois disso, mostra a cópia guardada */

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    /* 'reload' ignora o cache do navegador e baixa a versão do servidor */
    return c.addAll([
      new Request('./', { cache: 'reload' }),
      new Request('./index.html', { cache: 'reload' }),
    ]);
  }).then(function () { return self.skipWaiting(); }));
});

/* Apaga caches antigos, inclusive o "legitt-v1" da versão anterior */
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; })
                         .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function daRede(req) {
  /* 'no-cache' confere com o servidor se há versão nova antes de usar a guardada */
  return fetch(req, { cache: 'no-cache' }).then(function (resp) {
    if (resp && resp.ok) {
      var copia = resp.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copia); });
    }
    return resp;
  });
}

function guardada(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (r) {
    return r || caches.match('./index.html');
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  /* só cuida dos arquivos do próprio aplicativo */
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* o Portal Legitt (pasta portal/) tem o próprio service worker */
  if (url.pathname.indexOf('/portal/') !== -1) return;

  e.respondWith(new Promise(function (ok) {
    var respondeu = false;
    var responder = function (r) { if (!respondeu && r) { respondeu = true; ok(r); } };

    /* internet lenta: depois de alguns segundos, mostra a cópia guardada */
    var relogio = setTimeout(function () {
      guardada(req).then(responder);
    }, ESPERA_MAX);

    daRede(req).then(function (resp) {
      clearTimeout(relogio);
      responder(resp);
    }).catch(function () {
      /* sem internet */
      clearTimeout(relogio);
      guardada(req).then(function (r) {
        responder(r || Response.error());
      });
    });
  }));
});
