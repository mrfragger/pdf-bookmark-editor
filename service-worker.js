const CACHE_NAME = 'pdf-editor-v13';
const urlsToCache = [
  './',
  './index.html',
  './index.css',
  './index.min.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './pdfcolumnsplitter.html',
  './pdf2html.html',
  './pdf2html.js',
  './joinphotos.html',
  './joinphotos.js',
  './masonryavif.html',
  './masonryavif.css',
  './masonryavif.js',
  './avif-encoder.js',
  './avif_enc.js',
  './avif_enc.wasm.gz',
  './jszip.min.js',
  './pdf.min.js',
  './pdf.worker.min.js',
  './pdf-lib.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        if (response) {
          return response;
        }

        const fetchRequest = event.request.clone();

        return fetch(fetchRequest).then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }

          const responseToCache = response.clone();

          caches.open(CACHE_NAME)
            .then((cache) => {
              cache.put(event.request, responseToCache);
            });

          return response;
        });
      })
  );
});
