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

// ---- Avisos (Web Push) ----
// Llega cifrado desde el servidor del club; el navegador lo descifra y lo entrega aca.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data?.json() ?? {}; } catch { d = { cuerpo: e.data?.text() }; }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.titulo || 'Club Cindy', {
      body: d.cuerpo || '',
      icon: '/iconos/icono-192.png',
      tag: d.id ? 'club-' + d.id : undefined,
      lang: 'es-AR',
      data: { url: '/?avisos=1' }
    });
    // si la app esta abierta, que actualice el contador de la campanita
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ tipo: 'aviso-nuevo' });
  })());
});

// Tocar la notificacion abre la app (o la trae al frente) en la bandeja de avisos.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const abiertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = abiertas.find(c => new URL(c.url).origin === self.location.origin && !new URL(c.url).pathname.startsWith('/admin'));
    if (app) { await app.focus(); app.postMessage({ tipo: 'abrir-avisos' }); return; }
    await self.clients.openWindow(e.notification.data?.url || '/');
  })());
});
