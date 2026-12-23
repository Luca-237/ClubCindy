// Avisos en el celular (Web Push): pedir permiso, suscribir este dispositivo y avisarle al club.
// Necesita el service worker, que solo se registra en la version publicada.

const deBase64Url = t => {
  const s = t.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
};
const esIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const soportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registro() {
  if (!soportado()) return null;
  // sin service worker registrado (por ejemplo en desarrollo) no se puede
  const r = await navigator.serviceWorker.getRegistration();
  return r ? navigator.serviceWorker.ready : null;
}

/**
 * Estado de los avisos en este dispositivo:
 * 'activo' | 'inactivo' | 'bloqueado' (el permiso se nego) | 'instalar' (iPhone: hace falta instalar la app) | 'no'
 */
export async function estadoAvisos() {
  if (!soportado()) return esIos() && !instalada() ? 'instalar' : 'no';
  const r = await registro();
  if (!r) return 'no';
  if (Notification.permission === 'denied') return 'bloqueado';
  const s = await r.pushManager.getSubscription();
  return s && Notification.permission === 'granted' ? 'activo' : 'inactivo';
}

/** Pide permiso (tiene que ser desde un toque del cliente) y suscribe el dispositivo. */
export async function activarAvisos(club) {
  const r = await registro();
  if (!r) throw new Error('Este navegador no permite avisos.');
  const { clave } = await club.clavePush();
  if (!clave) throw new Error('Los avisos en el celular todavía no están disponibles.');
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new Error('Para recibir avisos, permití las notificaciones del Club Cindy en el navegador.');
  let s = await r.pushManager.getSubscription();
  // si la suscripcion es de otra clave (se cambiaron las claves del club), se rehace
  const otra = s && s.options?.applicationServerKey && new Uint8Array(s.options.applicationServerKey).join() !== deBase64Url(clave).join();
  if (otra) { await s.unsubscribe(); s = null; }
  s ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deBase64Url(clave) });
  await club.suscribirPush(s.toJSON());
}

export async function desactivarAvisos(club) {
  const r = await registro();
  const s = await r?.pushManager.getSubscription();
  if (!s) return;
  await club.desuscribirPush(s.endpoint).catch(() => {});
  await s.unsubscribe();
}

/** Al abrir la app: si ya estan activos, se le recuerda al club (por si cambio de cuenta o se borro). */
export async function sincronizarAvisos(club) {
  try {
    if (await estadoAvisos() !== 'activo') return;
    const s = await (await registro()).pushManager.getSubscription();
    await club.suscribirPush(s.toJSON());
  } catch { /* no es grave: se reintenta la proxima vez */ }
}

/** Al cerrar sesion: este celular deja de recibir los avisos de esa cuenta. */
export async function olvidarAvisos(club) {
  try {
    const s = await (await registro())?.pushManager.getSubscription();
    if (s) await club.desuscribirPush(s.endpoint);
  } catch { /* sin conexion: el servidor lo limpia cuando el aviso no llegue */ }
}
