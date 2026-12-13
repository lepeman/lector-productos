/**
 * @fileoverview Service Worker para funcionamiento Offline-First en GitHub Pages.
 * Cachea los recursos estáticos locales (App Shell) y los módulos ESM de CDN
 * (@supabase/supabase-js y @zxing/browser), dejando pasar sin cachear las
 * consultas dinámicas a la API de Supabase.
 */

const CACHE_NAME = 'lector-productos-v1';

const APP_SHELL_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './css/styles.css',
    './js/app.js',
    './js/models/Product.js',
    './js/adapters/IndexedDBAdapter.js',
    './js/adapters/cloudAdapter.js',
    './js/adapters/cameraScanner.js',
    './js/services/ProductSyncService.js',
    './js/adapters/ProductCatalogService.js',
];

// Activación: elimina versiones antiguas de caché al actualizar CACHE_NAME
self.addEventListener>('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => 
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((oldKey) => caches.delete(oldKey))
            )
        )
    );
    self.clients.claim();
});

// Interceptación de peticiones
self.addEventListener('fetch', (event) => {
    const { request } = event;

    if (request.method !== 'GET') {
        return;
    }

    const url = new URL(request.url);

    // 1. No interceptar peticiones a la base de datos Supabase (las maneja IndexedDB/cloudAdapter)
    if (url.hostname.endsWith('.supabase.co')) {
        return;
    }

    // 2. Módulos externos en CDN (Supabase JS y ZXing): Cache-First con guardado dinámico
    if (url.hostname === 'cdn.jsdelivr.net') {
        event.respondWith(
            caches.match(request).then((cachedResponse) => {
                if (cachedResponse) {
                    return cachedResponse;
                }
                return fetch(request).then((networkResponse) => {
                    if (networkResponse && networkResponse.ok) {
                        const copy = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    }
                    return networkResponse;
                });
            })
        );
        return;
    }

    // 3. Archivos propios en GitHub Pages: Network-First con fallback a Caché
    // (Permite recibir actualizaciones al recargar con red y abrir instantáneo sin red)
    if (url.origin === self.location.origin) {
        event.respondWith(
            fetch(request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.ok) {
                        const copy = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    }
                    return networkResponse;
                })
                .catch(() => caches.match(request))
        );
    }
});