// Only the public catalog shell is available offline. Invitations retain their query in the page.
const cacheName = 'drewo-atlas-shell-v24';
const shell = [
 './', '/nek/manifest.webmanifest', '/drewo/icon-192.png', '/drewo/icon-512.png', '/drewo/apple-touch-icon.png',
 './style.css?v=20261204-cinematic-luminous-1', './opening.css?v=20261204-cinematic-luminous-1', './interface.css?v=20261204-cinematic-luminous-1', './vendor/maplibre-gl.css',
 './assets/cormorant.css', './assets/source-sans.css', './assets/relief-overview.webp',
 './access.js?v=20261201-shell-1', './owner-account.mjs?v=20261201-shell-1', './app.mjs?v=20261204-cinematic-luminous-1', './map.mjs?v=20261204-cinematic-luminous-1', './camera.mjs?v=20261204-cinematic-luminous-1', './atlas-state.mjs?v=f3463c6',
 './viewport.mjs?v=20261204-cinematic-luminous-1', './terrain-scene.mjs?v=20261204-cinematic-luminous-1', './map-style.mjs?v=20261201-relief-1', './markers.mjs?v=family-2',
 './vendor/maplibre-gl.mjs', './vendor/maplibre-gl-worker.mjs', './vendor/three.core.js', './vendor/three.module.js',
 './catalog.mjs', './media.mjs', './relief.mjs', './cosmos-overlay.mjs', './world-view.mjs', './world-decoration.mjs', './world-raster.mjs', './zoom-focus.mjs', './scene-details.mjs', './atmosphere.mjs', './waterways.mjs', './rivers.mjs',
 './settlements.mjs', './sheet.mjs', './entry-motion.mjs', './ambient-audio.mjs',
 '/drewo/waydean-preview-family-auth.mjs?v=family-logout-1',
 '/nek/nek.js?v=11', '/assets/drewo-motion.css?v=20261127-4', '/trees/supabase-config.js', '/assets/drewo-auth-preferences.mjs', '/assets/drewo-manager-auth.mjs?v=1', '/assets/drewo-icons.svg', '/assets/drewo-icons.svg?v=20261201-shell-1', '/assets/drewo-shell.css?v=20261202-topographic-4'
];
const allowed = new Set(shell.map(path => new URL(path,self.location.href).href));
self.addEventListener('install', event => event.waitUntil((async () => {
 const cache = await caches.open(cacheName);
 await cache.addAll(shell);
 await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
 const keys = await caches.keys();
 await Promise.all(keys.filter(key => key.startsWith('drewo-atlas-shell-') && key !== cacheName).map(key => caches.delete(key)));
 await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
 const req = event.request;
 if (req.method !== 'GET') return;
 const nav = req.mode === 'navigate' && ['/atlas/', '/atlas/index.html'].includes(new URL(req.url).pathname);
 if (!nav && !allowed.has(req.url)) return;
 event.respondWith((async () => {
  const key = nav ? new URL('./',self.location.href).href : req.url;
  const cache = await caches.open(cacheName);
  try {
   const response = await fetch(req);
   if (response.ok && !response.redirected) await cache.put(key,response.clone());
   return response;
  } catch {
   return await cache.match(key) || Response.error();
  }
 })());
});
