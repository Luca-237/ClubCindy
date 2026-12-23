// Sesiones firmadas (HMAC-SHA256), sin guardar nada en la base.
// El token lleva el authId del cliente y su vencimiento; la firma impide fabricarlo o modificarlo.
// Si se cambia SESION_SECRETO, todas las sesiones abiertas se cierran.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const b64 = s => Buffer.from(s).toString('base64url');

/**
 * @param {object} p
 * @param {string} p.secreto
 * @param {number} [p.dias]  duracion de la sesion
 * @param {{ahora:()=>Date}} [p.reloj]
 */
export function crearSesiones({ secreto, dias = 30, reloj = { ahora: () => new Date() } }) {
  if (!secreto || secreto.length < 32) throw new Error('El secreto de sesiones debe tener al menos 32 caracteres');
  const firmar = datos => createHmac('sha256', secreto).update(datos).digest('base64url');

  return {
    /** Emite un token para el cliente. */
    emitir(authId) {
      const datos = b64(JSON.stringify({ a: authId, v: reloj.ahora().getTime() + dias * 864e5 }));
      return `${datos}.${firmar(datos)}`;
    },

    /** Lee un token; devuelve null si es falso, esta alterado o vencio. */
    async usuarioDeToken(token) {
      const [datos, firma, sobra] = String(token).split('.');
      if (!datos || !firma || sobra !== undefined) return null;
      const a = Buffer.from(firma), b = Buffer.from(firmar(datos));
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
      try {
        const { a: authId, v } = JSON.parse(Buffer.from(datos, 'base64url').toString());
        if (typeof authId !== 'string' || !(v > reloj.ahora().getTime())) return null;
        return { authId };
      } catch { return null; }
    }
  };
}
