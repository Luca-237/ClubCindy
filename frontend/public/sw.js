// Service worker del Club Cindy: hace la app instalable y la abre aunque la senal este floja.
// Solo toca archivos del propio sitio. La API (Supabase, otro dominio) nunca pasa por aca,
// asi que puntos, codigos y sesiones siempre se leen en vivo.
const CACHE = 'club-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // La pagina: primero la red (asi cada version nueva entra sola); sin red, la ultima guardada.
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const r = await fetch(req);
        if (r.ok) (await caches.open(CACHE)).put('/', r.clone());
        return r;
      } catch {
        return (await caches.match('/')) ?? Response.error();
      }
    })());
    return;
  }

  // Archivos compilados (con hash en el nombre) e iconos: no cambian, se guardan la primera vez.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/iconos/')) {
    e.respondWith((async () => {
      const guardada = await caches.match(req);
      if (guardada) return guardada;
      const r = await fetch(req);
      if (r.ok) (await caches.open(CACHE)).put(req, r.clone());
      return r;
    })());
  }
});
