// auto-bumped with version.js (pre-commit + bump-version.yml) — bytes must change for SW updates
const APP_VERSION = '1.1.21';
const CACHE_NAME = `devstretch-plus-v${APP_VERSION}`;
const ASSETS = [
    '/',
    '/index.html',
    '/style.css',
    '/version.js',
    '/exercises.json',
    '/notifications.js',
    '/script.js',
    '/pwa.js',
    '/manifest.json',
    '/icons/favicon.ico',
    '/icons/apple-touch-icon.png',
    '/icons/icon-72x72.png',
    '/icons/icon-96x96.png',
    '/icons/icon-192x192.png',
    '/icons/icon-512x512.png',
    '/sounds/Alarm03.wav',
    '/sounds/beep-01a.wav',
    '/sounds/beep-07a.wav',
    '/sounds/pause.wav',
    '/sounds/complete.wav',
    '/sounds/long-bell.wav'
];

self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (e) => {
    e.respondWith(
        caches.match(e.request).then(response => response || fetch(e.request))
    );
});
