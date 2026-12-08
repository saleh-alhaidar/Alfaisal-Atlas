var CACHE = 'atlas-shell-v9';
var FILES = ['./', 'index.html', 'style.css?v=9', 'config.js?v=9', 'business.js?v=9', 'data.js?v=9', 'api.js?v=9', 'route.js?v=9', 'map.js?v=9', 'admin.js?v=9', 'app.js?v=9'];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES);
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) {
      return key !== CACHE;
    }).map(function (key) {
      return caches.delete(key);
    }));
  }).then(function () {
    return self.clients.claim();
  }));
});

self.addEventListener('fetch', function (event) {
  var url = new URL(event.request.url);
  var allowed = url.origin === location.origin || url.hostname === 'cdn.jsdelivr.net';

  if (event.request.method !== 'GET' || !allowed) {
    return;
  }

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' }).then(function (response) {
      var copy = response.clone();
      caches.open(CACHE).then(function (cache) {
        cache.put(event.request, copy);
      });
      return response;
    }).catch(function () {
      return caches.match(event.request);
    })
  );
});
