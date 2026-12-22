import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { leerConfig } from '../src/config.js';
import { armar } from '../src/contenedor.js';
import { crearApp } from '../src/http/app.js';
import { armarQrArca } from '../src/dominio/factura-qr.js';
import { facturasDeEjemplo } from '../src/infraestructura/gestion/gestion-demo.js';

let servidor, url;
const config = leerConfig({ MODO_DATOS: 'memoria', MODO_GESTION: 'demo', MODO_IDENTIDAD: 'dev', CAJA_TOKEN: 'caja-secreta-de-prueba-123456', GESTION_TOKEN: 'gestion-secreta-de-prueba-1234' });
const errores = [];

before(async () => {
  const { casos, identidad } = armar(config);
  const app = crearApp({ casos, identidad, config, registro: { error: (...a) => errores.push(a), info() {} } });
  await new Promise(r => { servidor = app.listen(0, r); });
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
  assert.equal((await pedir('GET', '/yo', { token: 'cliente-1' })).datos.error.codigo, 'NO_REGISTRADO');

  const reg = await pedir('POST', '/clientes', { token: 'cliente-1', cuerpo: { nombre: 'Carla', celular: '351 555-0142', aceptaTerminos: true } });
  assert.equal(reg.estado, 201);

  const f = facturasDeEjemplo()[1];
  const qr = armarQrArca({ ver: 1, fecha: f.fecha, cuit: 30714559261, ptoVta: 12, tipoCmp: 6, nroCmp: f.nroCmp, importe: f.importe, tipoCodAut: 'E', codAut: Number(f.cae) });
  const esc = await pedir('POST', '/escaneos', { token: 'cliente-1', cuerpo: { qr } });
  assert.equal(esc.datos.ok, true);
  assert.equal(esc.datos.saldo, 126);

  const canje = await pedir('POST', '/canjes', { token: 'cliente-1', cuerpo: { premioId: 'd10' } });
  assert.equal(canje.estado, 201);
  const codigo = canje.datos.codigo;

  assert.equal((await pedir('GET', '/caja/codigos/' + codigo)).estado, 401);
  assert.equal((await pedir('GET', '/caja/codigos/' + codigo, { token: 'otra-clave' })).estado, 401);
  const caja = await pedir('GET', '/caja/codigos/' + codigo, { token: config.cajaToken });
  assert.equal(caja.datos.estado, 'pendiente');
  assert.equal((await pedir('POST', `/caja/codigos/${codigo}/aplicar`, { token: config.cajaToken })).estado, 200);
  assert.equal((await pedir('POST', `/caja/codigos/${codigo}/aplicar`, { token: config.cajaToken })).datos.error.codigo, 'CODIGO_USADO');

  const nc = await pedir('POST', '/gestion/notas-credito', { token: config.gestionToken, cuerpo: { cuit: '30714559261', ptoVta: 12, tipoCmp: 6, nroCmp: f.nroCmp } });
  assert.equal(nc.datos.descontados, 126);

  assert.equal((await pedir('PATCH', '/yo/perfil', { token: 'cliente-1', cuerpo: { email: 'mal' } })).estado, 400);
  assert.equal((await pedir('DELETE', '/yo', { token: 'cliente-1' })).estado, 204);
});

test('JSON roto y rutas inexistentes no tiran el servidor', async () => {
  const r = await fetch(url + '/escaneos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x-1' }, body: '{roto' });
  assert.equal(r.status, 400);
  assert.equal((await pedir('GET', '/nada')).estado, 404);
});

test('produccion no arranca con piezas de prueba', () => {
  assert.throws(() => leerConfig({ NODE_ENV: 'production', MODO_DATOS: 'memoria' }), /memoria/);
  assert.throws(() => leerConfig({ NODE_ENV: 'production', SUPABASE_URL: 'x', SUPABASE_SERVICE_ROLE_KEY: 'y', MODO_IDENTIDAD: 'dev' }), /dev/);
  assert.throws(() => leerConfig({ NODE_ENV: 'production', SUPABASE_URL: 'x', SUPABASE_SERVICE_ROLE_KEY: 'y', MODO_GESTION: 'demo' }), /demo/);
});
