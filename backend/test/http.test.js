import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { leerConfig } from '../src/config.js';
import { armar } from '../src/contenedor.js';
import { crearManejador } from '../src/http/manejador.js';
import { crearServidorNode } from '../src/http/nodo.js';
import { armarQrArca } from '../src/dominio/factura-qr.js';
import { facturasDeEjemplo } from '../src/infraestructura/gestion/gestion-demo.js';

let servidor, url, datos;
const config = leerConfig({ MODO_DATOS: 'memoria', MODO_GESTION: 'demo', CAJA_TOKEN: 'caja-secreta-de-prueba-123456', GESTION_TOKEN: 'gestion-secreta-de-prueba-1234' });
const errores = [];

before(async () => {
  const piezas = armar(config);
  datos = piezas.datos;
  datos._db.reglas.puntosBienvenida = 0; // las pruebas cuentan el saldo desde 0
  const { casos, casosAdmin, identidad, identidadAdmin, intentos } = piezas;
  const registro = { error: (...a) => errores.push(a), info() {} };
  servidor = crearServidorNode(crearManejador({ casos, casosAdmin, identidad, identidadAdmin, config, intentos, registro }), { registro });
  await new Promise(r => servidor.listen(0, r));
  url = `http://127.0.0.1:${servidor.address().port}/api`;
});
after(() => servidor.close());

const pedir = async (metodo, ruta, { token, cuerpo } = {}) => {
  const r = await fetch(url + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { estado: r.status, datos: r.status === 204 ? null : await r.json() };
};

test('recorrido completo por HTTP', async () => {
  assert.equal((await pedir('GET', '/salud')).estado, 200);
  assert.equal((await pedir('GET', '/yo')).estado, 401);
  assert.equal((await pedir('GET', '/yo', { token: 'cliente-1' })).estado, 401); // token inventado

  const reg = await pedir('POST', '/clientes', { cuerpo: { nombre: 'Carla', dni: '15550142', celular: '351 555-0142', contrasena: 'clave1234', aceptaTerminos: true } });
  assert.equal(reg.estado, 201);
  assert.equal(JSON.stringify(reg.datos).includes('scrypt'), false);
  assert.equal((await pedir('POST', '/clientes', { cuerpo: { nombre: 'Otra', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true } })).estado, 409);

  // ingreso: con la contraseña correcta da un token que sirve; alterado no sirve
  assert.equal((await pedir('POST', '/sesiones', { cuerpo: { dni: '15550142', contrasena: 'mala12345' } })).estado, 401);
  const ses = await pedir('POST', '/sesiones', { cuerpo: { dni: '15550142', contrasena: 'clave1234' } });
  assert.equal(ses.estado, 200);
  const tk = ses.datos.token;
  assert.equal((await pedir('GET', '/yo', { token: tk })).datos.cliente.nombre, 'Carla');
  assert.equal((await pedir('GET', '/yo', { token: tk.slice(0, -2) + 'xx' })).estado, 401);

  const f = facturasDeEjemplo()[1];
  const qr = armarQrArca({ ver: 1, fecha: f.fecha, cuit: 30714559261, ptoVta: 12, tipoCmp: 6, nroCmp: f.nroCmp, importe: f.importe, tipoCodAut: 'E', codAut: Number(f.cae) });
  const esc = await pedir('POST', '/escaneos', { token: tk, cuerpo: { qr } });
  assert.equal(esc.datos.ok, true);
  assert.equal(esc.datos.saldo, 1269); // $ 126.900: el 1 %

  const canje = await pedir('POST', '/canjes', { token: tk, cuerpo: { premioId: 'd10' } });
  assert.equal(canje.estado, 201);
  const codigo = canje.datos.codigo;

  assert.equal((await pedir('GET', '/caja/codigos/' + codigo)).estado, 401);
  assert.equal((await pedir('GET', '/caja/codigos/' + codigo, { token: 'otra-clave' })).estado, 401);
  const caja = await pedir('GET', '/caja/codigos/' + codigo, { token: config.cajaToken });
  assert.equal(caja.datos.estado, 'pendiente');
  assert.equal((await pedir('POST', `/caja/codigos/${codigo}/aplicar`, { token: config.cajaToken })).estado, 200);
  assert.equal((await pedir('POST', `/caja/codigos/${codigo}/aplicar`, { token: config.cajaToken })).datos.error.codigo, 'CODIGO_USADO');

  const nc = await pedir('POST', '/gestion/notas-credito', { token: config.gestionToken, cuerpo: { cuit: '30714559261', ptoVta: 12, tipoCmp: 6, nroCmp: f.nroCmp } });
  assert.equal(nc.datos.descontados, 1269);

  assert.equal((await pedir('PATCH', '/yo/perfil', { token: tk, cuerpo: { email: 'mal' } })).estado, 400);
  assert.equal((await pedir('DELETE', '/yo', { token: tk })).estado, 204);
});

test('JSON roto y rutas inexistentes no tiran el servidor', async () => {
  const r = await fetch(url + '/escaneos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x-1' }, body: '{roto' });
  assert.equal(r.status, 400);
  assert.equal((await pedir('GET', '/nada')).estado, 404);
});

test('produccion no arranca con piezas de prueba', () => {
  assert.throws(() => leerConfig({ NODE_ENV: 'production', MODO_DATOS: 'memoria' }), /memoria/);
  assert.throws(() => leerConfig({ NODE_ENV: 'production', SUPABASE_URL: 'x', SUPABASE_SERVICE_ROLE_KEY: 'y' }), /SESION_SECRETO/);
  assert.throws(() => leerConfig({ NODE_ENV: 'production', SUPABASE_URL: 'x', SUPABASE_SERVICE_ROLE_KEY: 'y', MODO_GESTION: 'demo' }), /demo/);
});

test('ingreso: frena tras 5 intentos fallidos', async () => {
  await pedir('POST', '/clientes', { cuerpo: { nombre: 'Lim', dni: '15557777', celular: '3515557777', contrasena: 'clave1234', aceptaTerminos: true } });
  for (let i = 0; i < 5; i++) assert.equal((await pedir('POST', '/sesiones', { cuerpo: { dni: '15557777', contrasena: 'mala12345' } })).estado, 401);
  const r = await pedir('POST', '/sesiones', { cuerpo: { dni: '15557777', contrasena: 'clave1234' } });
  assert.equal(r.estado, 429);
});

test('CORS: solo para los origenes permitidos, y la ruta funciona con prefijo (como en Supabase)', async () => {
  const pre = await fetch(url + '/premios', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5195' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), 'http://localhost:5195');
  const otro = await fetch(url + '/premios', { headers: { Origin: 'https://otro.com' } });
  assert.equal(otro.headers.get('access-control-allow-origin'), null);
  const conPrefijo = await fetch(url.replace(/\/api$/, '/club/api') + '/salud');
  assert.equal(conPrefijo.status, 200);
});

test('panel: token propio, el de cliente no sirve y limite de intentos', async () => {
  const { hashear } = (await import('../src/infraestructura/credenciales.js')).crearCredenciales();
  await datos.admin.crearAdmin({ id: '00000000-0000-4000-8000-000000000001', usuario: 'prueba.admin', nombre: 'Prueba', claveHash: await hashear('clave-de-panel-1'), ahora: new Date() });
  const reg = await pedir('POST', '/clientes', { cuerpo: { nombre: 'Dora', dni: '30111222', celular: '351 555-0999', contrasena: 'clave1234', aceptaTerminos: true } });
  assert.equal((await pedir('GET', '/admin/clientes', { token: reg.datos.token })).estado, 401);

  const ses = await pedir('POST', '/admin/sesiones', { cuerpo: { usuario: 'Prueba.Admin', contrasena: 'clave-de-panel-1' } });
  assert.equal(ses.estado, 200);
  const tk = ses.datos.token;
  assert.equal((await pedir('GET', '/yo', { token: tk })).estado, 401); // y al reves tampoco
  const b = await pedir('GET', '/admin/clientes?q=dora', { token: tk });
  assert.deepEqual(b.datos.map(c => c.nombre), ['Dora']);
  const aj = await pedir('POST', `/admin/clientes/${b.datos[0].id}/ajustes`, { token: tk, cuerpo: { puntos: 25, motivo: 'Bienvenida' } });
  assert.deepEqual(aj.datos, { saldo: 25 });

  // notificaciones: el panel manda, el cliente la ve en su bandeja y la marca leida
  assert.equal((await pedir('POST', '/admin/notificaciones', { token: reg.datos.token, cuerpo: { titulo: 'x', cuerpo: 'y' } })).estado, 401);
  const env = await pedir('POST', '/admin/notificaciones', { token: tk, cuerpo: { titulo: 'Hola Dora', cuerpo: 'Te sumamos 25 puntos.', clienteId: b.datos[0].id } });
  assert.equal(env.estado, 201);
  assert.equal((await pedir('GET', '/admin/notificaciones/alcance?tipo=promociones', { token: tk })).estado, 200);
  assert.equal((await pedir('GET', '/admin/notificaciones', { token: tk })).datos[0].titulo, 'Hola Dora');
  assert.equal((await pedir('GET', '/yo/notificaciones')).estado, 401);
  const bandeja = await pedir('GET', '/yo/notificaciones', { token: reg.datos.token });
  assert.deepEqual([bandeja.datos.sinLeer, bandeja.datos.notificaciones[0].titulo], [1, 'Hola Dora']);
  assert.equal((await pedir('POST', '/yo/notificaciones/leidas', { token: reg.datos.token })).estado, 200);
  assert.equal((await pedir('GET', '/yo', { token: reg.datos.token })).datos.notificacionesSinLeer, 0);
  assert.equal((await pedir('GET', '/push/clave')).estado, 200);
  assert.equal(JSON.stringify((await pedir('GET', '/admin/admins', { token: tk })).datos).includes('scrypt'), false);

  for (let i = 0; i < 5; i++) assert.equal((await pedir('POST', '/admin/sesiones', { cuerpo: { usuario: 'prueba.admin', contrasena: 'mala' } })).estado, 401);
  assert.equal((await pedir('POST', '/admin/sesiones', { cuerpo: { usuario: 'prueba.admin', contrasena: 'clave-de-panel-1' } })).estado, 429);
});
