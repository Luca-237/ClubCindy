import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCasosDeUso } from '../src/aplicacion/casos-de-uso.js';
import { crearCasosAdmin } from '../src/aplicacion/admin.js';
import { crearMemoria } from '../src/infraestructura/memoria/memoria.js';
import { crearGestionDemo } from '../src/infraestructura/gestion/gestion-demo.js';
import { ErrorDominio } from '../src/dominio/errores.js';
import { validarNotificacion, validarSuscripcion } from '../src/dominio/notificaciones.js';
import { crearWebPush, generarClavesVapid, aBase64Url, deBase64Url } from '../src/infraestructura/push/web-push.js';

const subtle = globalThis.crypto.subtle;
const AHORA = new Date('2026-12-23T15:00:00Z');
const codigoDe = async (p, codigo) => { try { await p; } catch (e) { assert.ok(e instanceof ErrorDominio, e); assert.equal(e.codigo, codigo); return; } assert.fail('esperaba ' + codigo); };

/** Un "celular" de prueba: sus claves y como descifraria lo que le llega (RFC 8291 del lado del receptor). */
async function celular() {
  const par = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publica = new Uint8Array(await subtle.exportKey('raw', par.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const hmac = async (k, d) => new Uint8Array(await subtle.sign('HMAC', await subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), d));
  const unir = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
  const t = s => new TextEncoder().encode(s);
  return {
    keys: { p256dh: aBase64Url(publica), auth: aBase64Url(auth) },
    async descifrar(cuerpo) {
      const sal = cuerpo.slice(0, 16), largo = cuerpo[20], suya = cuerpo.slice(21, 21 + largo), cifrado = cuerpo.slice(21 + largo);
      const k = await subtle.importKey('raw', suya, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const compartido = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: k }, par.privateKey, 256));
      const ikm = await hmac(await hmac(auth, compartido), unir(t('WebPush: info\0'), publica, suya, new Uint8Array([1])));
      const prk = await hmac(sal, ikm);
      const cek = (await hmac(prk, unir(t('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
      const nonce = (await hmac(prk, unir(t('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
      const plano = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), cifrado));
      assert.equal(plano.at(-1), 2); // delimitador de ultimo registro
      return JSON.parse(new TextDecoder().decode(plano.slice(0, -1)));
    }
  };
}

test('web push: el celular descifra el mensaje y la firma VAPID es valida', async () => {
  const claves = await generarClavesVapid();
  assert.equal(deBase64Url(claves.publica).length, 65);
  const cel = await celular();
  const pedidos = [];
  const push = crearWebPush({ ...claves, contacto: 'https://clubcindy.bagsstore.com.ar', pedir: async (url, op) => { pedidos.push({ url, op }); return { status: 201 }; } });
  const r = await push.enviar({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', ...cel.keys }, { titulo: 'Hola', cuerpo: 'Ñandú 50% off' });
  assert.deepEqual(r, { ok: true, vencida: false, estado: 201 });

  const { op } = pedidos[0];
  assert.equal(op.headers['Content-Encoding'], 'aes128gcm');
  assert.deepEqual(await cel.descifrar(op.body), { titulo: 'Hola', cuerpo: 'Ñandú 50% off' });

  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(op.headers.Authorization);
  assert.equal(k, claves.publica);
  const [h, p, s] = t.split('.');
  const datos = JSON.parse(new TextDecoder().decode(deBase64Url(p)));
  assert.equal(datos.aud, 'https://fcm.googleapis.com');
  assert.ok(datos.exp > Date.now() / 1000 && datos.exp <= Date.now() / 1000 + 24 * 3600);
  const pub = await subtle.importKey('raw', deBase64Url(claves.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, deBase64Url(s), new TextEncoder().encode(h + '.' + p)));

  // suscripcion que ya no existe; error de red; sin claves no se manda nada
  const p410 = crearWebPush({ ...claves, contacto: 'x', pedir: async () => ({ status: 410 }) });
  assert.equal((await p410.enviar({ endpoint: 'https://fcm.googleapis.com/x', ...cel.keys }, {})).vencida, true);
  const caido = crearWebPush({ ...claves, contacto: 'x', pedir: async () => { throw new Error('red'); } });
  assert.deepEqual(await caido.enviar({ endpoint: 'https://fcm.googleapis.com/x', ...cel.keys }, {}), { ok: false, vencida: false, estado: 0 });
  assert.equal(crearWebPush({}).clavePublica(), null);
});

test('notificaciones: validaciones del mensaje y de la suscripcion', async () => {
  assert.deepEqual(validarNotificacion({ titulo: '  Hola  ', cuerpo: 'Texto' }), { titulo: 'Hola', cuerpo: 'Texto', tipo: 'general', clienteId: null });
  assert.throws(() => validarNotificacion({ titulo: '', cuerpo: 'x' }), /título/);
  assert.throws(() => validarNotificacion({ titulo: 'x'.repeat(61), cuerpo: 'x' }), /60/);
  assert.throws(() => validarNotificacion({ titulo: 'x', cuerpo: 'x'.repeat(241) }), /240/);
  assert.throws(() => validarNotificacion({ titulo: 'x', cuerpo: 'x', tipo: 'otro' }), /Tipo/);

  const { keys } = await celular();
  for (const endpoint of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-bl2p.notify.windows.com/w/?token=a']) {
    assert.equal(validarSuscripcion({ endpoint, keys }).endpoint, endpoint);
  }
  // cualquier otra direccion se rechaza (el servidor le haria un pedido)
  for (const endpoint of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://evil.com/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.com/a', 'https://169.254.169.254/']) {
    assert.throws(() => validarSuscripcion({ endpoint, keys }), /avisos/);
  }
  assert.throws(() => validarSuscripcion({ endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: 'corta', auth: keys.auth } }));
});

test('notificaciones: a todos y a uno, bandeja, leidas y avisos al celular segun el perfil', async () => {
  let ahora = new Date(AHORA);
  const reloj = { ahora: () => new Date(ahora) };
  const enviados = [];
  const push = {
    clavePublica: () => 'CLAVE',
    async enviar(s, datos) { enviados.push({ endpoint: s.endpoint, datos }); return s.endpoint.endsWith('/vieja') ? { ok: false, vencida: true } : { ok: true, vencida: false }; }
  };
  const mem = crearMemoria({ reglas: { puntosBienvenida: 0 }, sorteos: [] });
  let ids = 0;
  const credenciales = { nuevoId: () => 'u' + (++ids), hashear: async c => 'h:' + c, verificar: async (c, h) => h === 'h:' + c };
  const puertos = { ...mem, push, gestion: crearGestionDemo([]), credenciales, reloj, azar: { siguiente: () => 0.5 } };
  const casos = crearCasosDeUso(puertos), adm = crearCasosAdmin(puertos);
  await mem.admin.crearAdmin({ id: 'a1', usuario: 'luca', nombre: 'Luca', claveHash: 'h:x', ahora });

  const alta = async (nombre, dni) => (await casos.registrar({ nombre, dni, celular: '351555' + dni.slice(-4), contrasena: 'clave1234', aceptaTerminos: true }));
  const ana = await alta('Ana', '20111222'), beto = await alta('Beto', '20333444');
  const cel = n => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, keys: { p256dh: aBase64Url(new Uint8Array(65).fill(4)), auth: aBase64Url(new Uint8Array(16)) } });
  await casos.suscribirPush(ana.authId, cel('ana'));
  await casos.suscribirPush(beto.authId, cel('beto'));
  await casos.suscribirPush(beto.authId, cel('vieja'));
  await codigoDe(casos.suscribirPush(ana.authId, { endpoint: 'https://evil.com/x', keys: {} }), 'DATOS_INVALIDOS');

  // general: a todos los celulares; el que ya no existe se borra
  ahora = new Date(ahora.getTime() + 60_000);
  assert.deepEqual(await adm.alcanceNotificacion('a1', {}), { clientes: 2, celulares: 3, pushDisponible: true });
  const r = await adm.enviarNotificacion('a1', { titulo: 'Puntos dobles', cuerpo: 'Este sábado en el local.' });
  assert.deepEqual([r.enviados, r.fallidos], [2, 1]);
  assert.equal(enviados.length, 3);
  assert.equal(enviados[0].datos.titulo, 'Puntos dobles');
  assert.equal((await adm.alcanceNotificacion('a1', {})).celulares, 2);

  // promociones: solo a quien tiene prendido ese aviso (por defecto esta apagado)
  await casos.actualizarAvisos(ana.authId, { promociones: true });
  enviados.length = 0;
  await adm.enviarNotificacion('a1', { titulo: 'Liquidación', cuerpo: 'Mochilas.', tipo: 'promociones' });
  assert.deepEqual(enviados.map(e => e.endpoint), [cel('ana').endpoint]);

  // a un cliente: solo el
  enviados.length = 0;
  ahora = new Date(ahora.getTime() + 60_000);
  await adm.enviarNotificacion('a1', { titulo: 'Ganaste', cuerpo: 'Pasá por el local.', clienteId: (await mem.clientes.porAuthId(beto.authId)).id });
  assert.deepEqual(enviados.map(e => e.endpoint), [cel('beto').endpoint]);
  assert.equal((await adm.detalleCliente('a1', (await mem.clientes.porAuthId(beto.authId)).id)).celulares, 1);

  // bandejas: Ana ve las dos generales; Beto las dos generales y la suya
  const bA = await casos.misNotificaciones(ana.authId), bB = await casos.misNotificaciones(beto.authId);
  assert.deepEqual(bA.notificaciones.map(n => n.titulo), ['Liquidación', 'Puntos dobles']);
  assert.deepEqual(bB.notificaciones.map(n => n.titulo), ['Ganaste', 'Liquidación', 'Puntos dobles']);
  assert.equal((await casos.resumen(beto.authId)).notificacionesSinLeer, 3);
  await casos.marcarNotificacionesLeidas(beto.authId);
  assert.equal((await casos.resumen(beto.authId)).notificacionesSinLeer, 0);
  assert.ok((await casos.misNotificaciones(beto.authId)).notificaciones.every(n => n.leida));

  // quien se suma despues no ve las generales viejas
  ahora = new Date(ahora.getTime() + 60_000);
  const caro = await alta('Caro', '20555666');
  assert.equal((await casos.misNotificaciones(caro.authId)).notificaciones.length, 0);

  // historial del panel y registro de la accion
  const hist = await adm.listarNotificaciones('a1');
  assert.equal(hist.length, 3);
  assert.equal(hist[0].clienteNombre, 'Beto');
  assert.equal(hist[2].enviados, 2);
  assert.ok((await adm.listarAcciones('a1')).some(x => x.accion === 'notificacion' && x.detalle.para === 'todos'));

  // si el celular pasa a otra cuenta, deja de ser del primero; baja del celular y baja del club
  await casos.suscribirPush(caro.authId, cel('ana'));
  assert.equal((await adm.alcanceNotificacion('a1', { clienteId: (await mem.clientes.porAuthId(ana.authId)).id })).celulares, 0);
  await casos.desuscribirPush(caro.authId, { endpoint: cel('ana').endpoint });
  await casos.darseDeBaja(beto.authId);
  assert.equal((await adm.alcanceNotificacion('a1', {})).celulares, 0);
  assert.equal((await adm.listarNotificaciones('a1')).length, 2); // la individual de Beto se borra con el

  await codigoDe(adm.enviarNotificacion('a1', { titulo: 'x', cuerpo: 'y', clienteId: 'no-existe' }), 'NO_ENCONTRADO');
  await codigoDe(adm.enviarNotificacion('otro', { titulo: 'x', cuerpo: 'y' }), 'NO_AUTORIZADO');
});

test('notificaciones: sin claves de push quedan solo en la bandeja', async () => {
  const mem = crearMemoria({ reglas: { puntosBienvenida: 0 }, sorteos: [] });
  const credenciales = { nuevoId: () => 'u1', hashear: async c => 'h:' + c, verificar: async () => true };
  const puertos = { ...mem, push: crearWebPush({}), gestion: crearGestionDemo([]), credenciales, reloj: { ahora: () => new Date(AHORA) }, azar: { siguiente: () => 0.5 } };
  const casos = crearCasosDeUso(puertos), adm = crearCasosAdmin(puertos);
  await mem.admin.crearAdmin({ id: 'a1', usuario: 'luca', nombre: 'Luca', claveHash: 'h:x', ahora: AHORA });
  const c = await casos.registrar({ nombre: 'Ana', dni: '20111222', celular: '3515551222', contrasena: 'clave1234', aceptaTerminos: true });
  assert.deepEqual(casos.clavePush(), { clave: null });
  await codigoDe(casos.suscribirPush(c.authId, {}), 'CONFLICTO');
  assert.equal((await adm.alcanceNotificacion('a1', {})).pushDisponible, false);
  await adm.enviarNotificacion('a1', { titulo: 'Hola', cuerpo: 'Bienvenida' });
  assert.equal((await casos.misNotificaciones(c.authId)).sinLeer, 1);
});
