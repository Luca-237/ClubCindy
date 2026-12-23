// Adaptador de credenciales con scrypt (incluido en Node, sin dependencias).
// Formato guardado: scrypt$N$r$p$sal$hash (base64url). Cambiar los parametros a futuro no rompe
// los hashes viejos porque cada uno lleva los suyos.

import { scrypt, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const N = 16384, R = 8, P = 1, LARGO = 32;

const derivar = (clave, sal, n, r, p) => new Promise((ok, mal) =>
  scrypt(clave.normalize('NFKC'), sal, LARGO, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? mal(e) : ok(k))));

// Hash de relleno para verificar aunque el cliente no exista (la respuesta tarda lo mismo).
const RELLENO = `scrypt$${N}$${R}$${P}$${randomBytes(16).toString('base64url')}$${randomBytes(LARGO).toString('base64url')}`;

export function crearCredenciales() {
  return {
    nuevoId: () => randomUUID(),

    async hashear(clave) {
      const sal = randomBytes(16);
      const k = await derivar(clave, sal, N, R, P);
      return `scrypt$${N}$${R}$${P}$${sal.toString('base64url')}$${k.toString('base64url')}`;
    },

    async verificar(clave, guardado) {
      const partes = String(guardado || RELLENO).split('$');
      if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
      const [, n, r, p, sal, hash] = partes;
      const esperado = Buffer.from(hash, 'base64url');
      const k = await derivar(String(clave), Buffer.from(sal, 'base64url'), Number(n), Number(r), Number(p));
      return Boolean(guardado) && k.length === esperado.length && timingSafeEqual(k, esperado);
    }
  };
}
