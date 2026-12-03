/* Local-only PWA worker. Its scope is the preview HTML, not legacy /drewo/. */
const CACHE_NAME = 'waydean-preview-shell-v95';
const PAGE_URL = new URL('./waydean-preview.html', self.location.href);
const PAGE_PATH = PAGE_URL.pathname;
const PRECACHE = [
  './waydean-preview-bundle.css?v=20261201-shell-1',
  '/assets/drewo-icons.svg?v=20261127-arrows',
  '/assets/auth-lock.js?v=1',
  '/assets/drewo-motion.css?v=20261127-4',
  '/assets/drewo-icons.svg?v=20261201-shell-1',
  '/assets/drewo-shell.css?v=20261202-topographic-4',
  './waydean-preview.html',
  './waydean-preview.webmanifest',
  './bg-day-2.jpg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './waydean-preview-loading.css?v=1',
  './waydean-preview.css?v=account-history-1',
  './waydean-preview.css',
  './waydean-preview-camera.css?v=camera-pan-20261116-2',
  './waydean-preview-master.css?v=person-card-width-1',
  './waydean-preview-lod.css?v=uniform-markers-20261030-1',
  './waydean-preview-edit.css?v=person-actions-20261108-1',
  './waydean-preview-readiness.css',
  './waydean-preview-main-polish.css?v=6',
  './waydean-preview-desktop-controls.css',
  './waydean-preview-mobile-controls.css?v=touch-guard-20261114-1',
  './waydean-preview-layout.css?v=pwa-fixed-app-shell-3',
  './waydean-preview-minimap.css?v=4',
  './waydean-preview-editorial.css?v=cards-dock-5-person-card-width-1',
  './waydean-preview-history.css?v=local-history-1',
  './waydean-preview-pwa.css?v=dialog-close-20261102-1',
  './waydean-preview-video.css?v=video-local-1',
  './waydean-preview-self.css?v=uniform-markers-20261030-1',
  './waydean-preview-glass-cards.css?v=uniform-markers-20261030-1',
  './waydean-preview-auth.css?v=dialog-close-20261102-1',
  './waydean-preview-person-sheet.css?v=person-actions-20261108-1',
  './waydean-preview-appearance.css?v=dropdown-polish-20261106-1',
  './waydean-preview-demo.css?v=demo-interface-2',
  './waydean-color-scheme.css?v=dark-default-20261103-1',
  './waydean-preview.js?v=lineage-whoami-retention-20261030-1&person-sheet=editor-actions-20261102-1&appearance=dark-default-20261103-1&header-badge-removed=20261102-1&export-workshop=20261103-1&family-auth=legacy-view-20261104-1&trees-cabinet-admin-only=20261105-1&person-actions=20261108-1&demo-interface=1&camera-pan=20261116-2&tree-pwa=20261119-2&fast-start=20261119-2&family-export=20261119-1&whoami-restore=20261119-2&initial-tree=20261123-1&atlas=1&motion=20261124-1&private-shell=1&verified-family=1&private-photo=1&shared-route=1&family-install=1&account=8&shell=2',
  './waydean-preview-appearance.mjs?v=dark-default-20261103-1',
  './waydean-preview-family-auth.mjs?v=family-handoff-1',
  './waydean-preview-family-api.mjs?v=family-places-1',
  './waydean-preview-publish.mjs?v=person-gender-publish-20261108-1',
  './waydean-preview-admin-api.mjs?v=private-photo-1',
  './waydean-preview-admin-controls.mjs?v=account-admin-controls-2',
  './waydean-admin-identity.mjs?v=1',
  './waydean-preview-whoami.mjs?v=atlas-family-1',
  './waydean-preview-account-history.mjs?v=1',
  './waydean-preview-pwa.mjs?v=20261201-palette-1',
  './waydean-preview-private-photo.mjs?v=1',
  './waydean-preview-video-handoff.mjs?v=browser-export-1',
  './waydean-preview-model.mjs?v=person-card-gender-20261108-1',
  './waydean-preview-camera.mjs?v=camera-pan-20261116-1',
  './waydean-preview-access.mjs?v=admin-auth-2',
  './waydean-preview-lines.mjs',
  './waydean-preview-fixture.mjs',
  './waydean-preview-selection.mjs',
  './waydean-preview-lod.mjs?v=lod-13-camera-style-buckets',
  './waydean-preview-dates.mjs?v=calendar-parity-1',
  './waydean-preview-route.mjs?v=shared-family-1',
  '/assets/drewo-auth-preferences.mjs',
  '/assets/drewo-manager-auth.mjs?v=1',
  '/assets/drewo-family-password.mjs?v=1',
  './waydean-preview-edit.mjs?v=person-gender-20261108-1',
  './waydean-preview-storage.mjs?v=3',
  '../docs/design/waydean/assets/references/waydean-mobile-tree-background.png',
  '../docs/design/waydean/assets/demo/waydean-demo-elder-portrait.jpg',
  '../docs/design/waydean/assets/demo/waydean-demo-middle-aged-portrait.jpg',
  '../docs/design/waydean/fixtures/master-tree.json'
];

function isPreviewResource(url) {
  return url.origin === self.location.origin && (
    url.pathname === PAGE_PATH
    || url.pathname === '/assets/drewo-icons.svg'
    || url.pathname === '/assets/drewo-motion.css'
    || url.pathname === '/assets/drewo-shell.css'
    || url.pathname.startsWith('/drewo/waydean-preview-')
    || url.pathname === '/drewo/waydean-color-scheme.css'
    || url.pathname === '/drewo/waydean-preview.webmanifest'
    || url.pathname === '/drewo/icon-192.png'
    || url.pathname === '/drewo/icon-512.png'
    || url.pathname === '/drewo/apple-touch-icon.png'
    || url.pathname.startsWith('/docs/design/waydean/assets/')
    || url.pathname.startsWith('/docs/design/waydean/fixtures/')
  );
}

async function cacheResponse(request, response) {
  if (!response || !response.ok || response.type === 'opaque' || response.redirected || /no-store|private/i.test(response.headers.get('Cache-Control') || '')) return response;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
  return response;
}

async function precacheOne(path) {
  const request = new Request(new URL(path, self.location.href).href, { cache: 'reload' });
  const response = await fetch(request);
  if (!response.ok) throw new Error(`Waydean asset unavailable: ${path} (${response.status})`);
  await cacheResponse(request, response);
}

async function notifyClients() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'WAYDEAN_PWA_CACHE_READY' });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const required = ['./waydean-preview.html'];
    for (const resource of required) await precacheOne(resource);
    await Promise.allSettled(PRECACHE.filter(resource => !required.includes(resource)).map(precacheOne));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith('waydean-preview-shell-') && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
    await notifyClients();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!isPreviewResource(url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (request.mode === 'navigate' && url.pathname === PAGE_PATH) {
      try {
        return await cacheResponse(request, await fetch(request));
      } catch {
        return cached || new Response('Waydean сохранён для офлайн-просмотра после первого открытия.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    }
    if (cached) {
      return cached;
    }
    try {
      return await cacheResponse(request, await fetch(request));
    } catch {
      return new Response('Этот файл ещё не сохранён для офлайн-просмотра.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});

self.addEventListener('push', event => {
  let data = { title: 'Waydean', body: 'В семейном древе появилось обновление.' };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    if (event.data?.text()) data.body = event.data.text();
  }
  event.waitUntil(self.registration.showNotification(String(data.title || 'Waydean'), {
    body: String(data.body || 'В семейном древе появилось обновление.'),
    icon: new URL('./icon-192.png', self.location.href).href,
    badge: new URL('./icon-192.png', self.location.href).href,
    data: { url: data.url || PAGE_URL.href },
    lang: 'ru'
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL('./waydean-preview.html', self.location.href);
  try {
    const requested = new URL(event.notification.data?.url || target.href, self.location.href);
    if (requested.origin === self.location.origin && requested.pathname === PAGE_PATH) target.href = requested.href;
  } catch {
    // Keep the safe local Waydean destination.
  }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clients => {
    const existing = clients.find(client => {
      try { return new URL(client.url).pathname === PAGE_PATH; } catch { return false; }
    });
    if (existing) {
      if ('navigate' in existing) await existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  }));
});
