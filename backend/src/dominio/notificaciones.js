// Notificaciones que el panel manda a los clientes: validacion del mensaje y de la suscripcion del celular.

import { ErrorDominio, CODIGOS } from './errores.js';

/**
 * Tipos de notificacion. "general" le llega al celular a todos los que activaron los avisos;
 * los demas solo a quienes tienen prendido ese aviso en su perfil. En la bandeja de la app se ven siempre.
 */
export const TIPOS_NOTIFICACION = ['general', 'promociones', 'sorteos'];

const invalido = (campo, mensaje) => new ErrorDominio(CODIGOS.DATOS_INVALIDOS, mensaje, { campo });
const texto = (v, max) => String(v ?? '').trim().replace(/[ \t]+/g, ' ').slice(0, max + 1);

export function validarNotificacion({ titulo, cuerpo, tipo = 'general', clienteId = null } = {}) {
  const t = texto(titulo, 60), c = String(cuerpo ?? '').trim().replace(/\n{3,}/g, '\n\n');
  if (!t) throw invalido('titulo', 'Escribí un título.');
  if (t.length > 60) throw invalido('titulo', 'El título puede tener hasta 60 caracteres.');
  if (!c) throw invalido('cuerpo', 'Escribí el mensaje.');
  if (c.length > 240) throw invalido('cuerpo', 'El mensaje puede tener hasta 240 caracteres.');
  if (!TIPOS_NOTIFICACION.includes(tipo)) throw invalido('tipo', 'Tipo de notificación inválido.');
  return { titulo: t, cuerpo: c, tipo, clienteId: clienteId ? String(clienteId) : null };
}

// Solo se aceptan los servicios de push de los navegadores: el servidor le hace un pedido a esa
// direccion, y sin esta lista un cliente podria hacerlo pegarle a cualquier lado.
const SERVICIOS_PUSH = ['fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'push.apple.com'];
const b64 = (v, bytes) => typeof v === 'string' && /^[A-Za-z0-9_-]+=*$/.test(v) && Math.floor(v.replace(/=+$/, '').length * 3 / 4) === bytes;

export function validarSuscripcion(datos = {}) {
  const malo = () => invalido('suscripcion', 'No se pudieron activar los avisos en este celular.');
  let url;
  try { url = new URL(String(datos.endpoint ?? '')); } catch { throw malo(); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || String(datos.endpoint).length > 1000 || !SERVICIOS_PUSH.some(s => host === s || host.endsWith('.' + s))) throw malo();
  const { p256dh, auth } = datos.keys ?? {};
  if (!b64(p256dh, 65) || !b64(auth, 16)) throw malo();
  return { endpoint: String(datos.endpoint), p256dh, auth };
}
