// Envio de notificaciones Web Push (las que aparecen en el celular aunque la app este cerrada).
// Implementa los estandares sin librerias, solo con WebCrypto (anda igual en Node y en Deno):
//  - RFC 8291 / 8188: el mensaje va cifrado para ese celular (aes128gcm); el servicio de push no lo puede leer.
//  - RFC 8292 (VAPID): cada envio va firmado con la clave del club, asi nadie mas puede mandar en su nombre.
// Las claves VAPID se generan con `node scripts/claves-push.js` (ver deploy\subir-funcion.ps1 -ClavesPush).

const subtle = globalThis.crypto.subtle;
const utf8 = s => new TextEncoder().encode(s);

export function aBase64Url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function deBase64Url(texto) {
  const s = String(texto).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
const unir = (...partes) => {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
};
async function hmac(clave, datos) {
  const k = await subtle.importKey('raw', clave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, datos));
}
const UNO = new Uint8Array([1]);

/** Cifra el mensaje para una suscripcion (RFC 8291). Devuelve el cuerpo listo para mandar. */
export async function cifrarParaSuscripcion({ p256dh, auth }, plano, { sal = crypto.getRandomValues(new Uint8Array(16)) } = {}) {
  const publicaCel = deBase64Url(p256dh), secreto = deBase64Url(auth);
  const efimera = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicaNuestra = new Uint8Array(await subtle.exportKey('raw', efimera.publicKey));
  const claveCel = await subtle.importKey('raw', publicaCel, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const compartido = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: claveCel }, efimera.privateKey, 256));

  const prkClave = await hmac(secreto, compartido);
  const ikm = await hmac(prkClave, unir(utf8('WebPush: info\0'), publicaCel, publicaNuestra, UNO));
  const prk = await hmac(sal, ikm);
  const cek = (await hmac(prk, unir(utf8('Content-Encoding: aes128gcm\0'), UNO))).slice(0, 16);
  const nonce = (await hmac(prk, unir(utf8('Content-Encoding: nonce\0'), UNO))).slice(0, 12);

  const k = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // un solo registro: el texto y el delimitador 0x02 de "ultimo registro"
  const cifrado = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, unir(plano, new Uint8Array([2]))));
  const tamRegistro = new Uint8Array([0, 0, 0x10, 0]); // 4096
  return unir(sal, tamRegistro, new Uint8Array([publicaNuestra.length]), publicaNuestra, cifrado);
}

/**
 * @param {object} p
 * @param {string} p.publica   clave publica VAPID (base64url, 65 bytes sin comprimir)
 * @param {string} p.privada   clave privada VAPID (base64url, 32 bytes: el "d" de la clave)
 * @param {string} p.contacto  "mailto:..." o "https://..." para que el servicio de push sepa de quien es
 * @param {typeof fetch} [p.pedir]
 */
export function crearWebPush({ publica, privada, contacto, pedir = (...a) => fetch(...a), reloj = { ahora: () => new Date() } }) {
  if (!publica || !privada) {
    return { clavePublica: () => null, async enviar() { return { ok: false, vencida: false, estado: 0 }; } };
  }
  const pub = deBase64Url(publica);
  const jwk = { kty: 'EC', crv: 'P-256', x: aBase64Url(pub.slice(1, 33)), y: aBase64Url(pub.slice(33, 65)), d: privada, ext: true };
  let firma = null;
  const claveFirma = () => (firma ??= subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']));

  // Un JWT por servicio de push (Google, Mozilla, Apple...), reusado mientras le queden mas de 1 h.
  const jwts = new Map();
  async function vapid(aud) {
    const ahora = Math.floor(reloj.ahora().getTime() / 1000);
    const g = jwts.get(aud);
    if (g && g.exp - ahora > 3600) return g.token;
    const exp = ahora + 12 * 3600;
    const parte = o => aBase64Url(utf8(JSON.stringify(o)));
    const sinFirma = parte({ typ: 'JWT', alg: 'ES256' }) + '.' + parte({ aud, exp, sub: contacto });
    const s = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await claveFirma(), utf8(sinFirma)));
    const token = sinFirma + '.' + aBase64Url(s);
    jwts.set(aud, { token, exp });
    return token;
  }

  return {
    clavePublica: () => publica,
    /**
     * Manda un mensaje a una suscripcion. Nunca lanza: devuelve si salio y si la suscripcion ya no existe
     * (el cliente desinstalo la app o le saco el permiso), para borrarla.
     */
    async enviar(sus, datos, { ttl = 3 * 24 * 3600 } = {}) {
      try {
        const cuerpo = await cifrarParaSuscripcion(sus, utf8(JSON.stringify(datos)));
        const r = await pedir(sus.endpoint, {
          method: 'POST',
          headers: {
            TTL: String(ttl), Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
            Authorization: `vapid t=${await vapid(new URL(sus.endpoint).origin)}, k=${publica}`
          },
          body: cuerpo
        });
        return { ok: r.status >= 200 && r.status < 300, vencida: r.status === 404 || r.status === 410, estado: r.status };
      } catch {
        return { ok: false, vencida: false, estado: 0 };
      }
    }
  };
}

/** Genera un par de claves VAPID nuevo (base64url). */
export async function generarClavesVapid() {
  const par = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publica = new Uint8Array(await subtle.exportKey('raw', par.publicKey));
  const { d } = await subtle.exportKey('jwk', par.privateKey);
  return { publica: aBase64Url(publica), privada: d };
}
