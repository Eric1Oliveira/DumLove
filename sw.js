/* DumLove — Service Worker
   Estratégia:
   - App shell (HTML/CSS/JS/fontes/ícones): cache-first com atualização em segundo plano.
   - Navegação: network-first com fallback para o index em cache (abre offline).
   - Imagens do Supabase Storage: cache-first (ficam disponíveis offline depois de vistas).
   - API/Auth do Supabase: somente rede (nunca em cache).
   Ao publicar uma nova versão, altere CACHE_VERSION. */

const CACHE_VERSION = 'dumlove-v2';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const MEDIA_CACHE = `${CACHE_VERSION}-media`;
const MEDIA_LIMIT = 150;

const SHELL = [
  './',
  'index.html',
  'manifest.json',
  'css/tokens.css',
  'css/base.css',
  'css/components.css',
  'css/screens.css',
  'assets/vendor/supabase.js',
  'assets/fonts/fraunces-latin.woff2',
  'assets/icons/icon.svg',
  'assets/icons/icon-32.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/apple-touch-icon.png',
  'js/app.js',
  'js/lib/icons.js',
  'js/lib/dates.js',
  'js/lib/ui.js',
  'js/lib/supabase.js',
  'js/lib/cache.js',
  'js/lib/outbox.js',
  'js/lib/media.js',
  'js/lib/db.js',
  'js/lib/store.js',
  'js/lib/router.js',
  'js/lib/uploader.js',
  'js/lib/viewer.js',
  'js/screens/setup.js',
  'js/screens/auth.js',
  'js/screens/profile.js',
  'js/screens/couple.js',
  'js/screens/couple-actions.js',
  'js/screens/home.js',
  'js/screens/timeline.js',
  'js/screens/memories.js',
  'js/screens/plans.js',
  'js/screens/board.js',
  'js/screens/nos.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isStorageImage(url) {
  return /\.supabase\.(co|in)$/.test(url.hostname) && url.pathname.includes('/storage/');
}
function isSupabaseApi(url) {
  return /\.supabase\.(co|in)$/.test(url.hostname) && !isStorageImage(url);
}

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) await cache.delete(keys[0]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Nunca interceptar API/Auth do Supabase
  if (isSupabaseApi(url)) return;

  // config.js: network-first (credenciais sempre atualizadas), cache como reserva offline
  if (url.origin === self.location.origin && url.pathname.endsWith('/config.js')) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const res = await fetch(request, { cache: 'no-store' });
        if (res.ok) cache.put(request, res.clone());
        return res;
      } catch {
        return (await cache.match(request)) || Response.error();
      }
    })());
    return;
  }

  // Imagens do Storage: cache-first com rede de fallback
  if (isStorageImage(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const hit = await cache.match(request, { ignoreVary: true });
      if (hit) return hit;
      try {
        const res = await fetch(request);
        if (res.ok) { cache.put(request, res.clone()); trimCache(MEDIA_CACHE, MEDIA_LIMIT); }
        return res;
      } catch {
        return hit || Response.error();
      }
    })());
    return;
  }

  // Navegações: network-first, fallback para o app shell
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Demais recursos locais: cache-first com revalidação em segundo plano
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const hit = await cache.match(request);
      const fetchAndUpdate = fetch(request).then((res) => {
        if (res.ok) cache.put(request, res.clone());
        return res;
      }).catch(() => null);
      return hit || (await fetchAndUpdate) || Response.error();
    })());
  }
});
