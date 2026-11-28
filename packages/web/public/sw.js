// Minimal service worker so the phone can "Add to Home Screen". It never caches show data:
// the engine on the Pi is always the source of truth.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
