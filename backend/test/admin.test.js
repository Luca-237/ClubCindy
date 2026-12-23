import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCasosDeUso } from '../src/aplicacion/casos-de-uso.js';
import { crearCasosAdmin } from '../src/aplicacion/admin.js';
import { crearMemoria } from '../src/infraestructura/memoria/memoria.js';
import { crearGestionDemo } from '../src/infraestructura/gestion/gestion-demo.js';
import { ErrorDominio } from '../src/dominio/errores.js';
import { validarCambioReglas, idDePremio, generarClaveTemporal } from '../src/dominio/admin.js';

const AHORA = new Date('2026-12-22T15:00:00Z');
const FIN_DE_MES = new Date('2026-12-31T23:00:00Z');

function armar() {
  let ahora = new Date(AHORA);
  const reloj = { ahora: () => new Date(ahora) };
  let n = 0; const azar = { siguiente: () => ((n++ * 0.6180339887) % 1) };
  const mem = crearMemoria({ reglas: { puntosBienvenida: 0 }, sorteos: [{ fecha: FIN_DE_MES, premio: 'Valija de cabina' }] });
  let ids = 0;
  const credenciales = { nuevoId: () => 'u' + (++ids), hashear: async c => 'h:' + c, verificar: async (c, h) => h === 'h:' + c };
  const puertos = { ...mem, gestion: crearGestionDemo([]), credenciales, reloj, azar };
  const casos = crearCasosDeUso(puertos);
  const adm = crearCasosAdmin(puertos);
  return { casos, adm, mem, avanzar: ms => { ahora = new Date(ahora.getTime() + ms); } };
}

// Primer administrador como lo crea el script: con clave propia.
async function conAdmin(p) {
  await p.mem.admin.crearAdmin({ id: 'a1', usuario: 'luca', nombre: 'Luca', claveHash: 'h:clave-admin-1', ahora: AHORA });
  const { adminId } = await p.adm.ingresar({ usuario: 'Luca', contrasena: 'clave-admin-1' });
  return adminId;
}
const alta = (casos, nombre, dni) => casos.registrar({ nombre, dni, celular: '351555' + dni.slice(-4), contrasena: 'clave1234', aceptaTerminos: true });
const codigoDe = async (p, codigo) => { try { await p; } catch (e) { assert.ok(e instanceof ErrorDominio, e); assert.equal(e.codigo, codigo); return; } assert.fail('esperaba ' + codigo); };

test('admin: ingreso, credenciales malas y administrador desactivado', async () => {
  const p = armar();
  const a = await conAdmin(p);
  assert.equal(a, 'a1');
  await codigoDe(p.adm.ingresar({ usuario: 'luca', contrasena: 'otra' }), 'CREDENCIALES_INVALIDAS');
  await codigoDe(p.adm.ingresar({ usuario: 'nadie', contrasena: 'clave-admin-1' }), 'CREDENCIALES_INVALIDAS');
  // un token de cliente no sirve: el id no es de un administrador
  await codigoDe(p.adm.buscarClientes('u1', ''), 'NO_AUTORIZADO');

  const { admin: otro, clave } = await p.adm.crearAdmin(a, { usuario: 'mariela', nombre: 'Mariela' });
  assert.equal(clave.length, 10);
  assert.equal(otro.claveHash, undefined);
  const { adminId: m } = await p.adm.ingresar({ usuario: 'mariela', contrasena: clave });
  await p.adm.actualizarAdmin(a, m, { activo: false });
  await codigoDe(p.adm.ingresar({ usuario: 'mariela', contrasena: clave }), 'CREDENCIALES_INVALIDAS');
  await codigoDe(p.adm.listarAdmins(m), 'NO_AUTORIZADO');
  await codigoDe(p.adm.actualizarAdmin(a, a, { activo: false }), 'CONFLICTO');
  await codigoDe(p.adm.crearAdmin(a, { usuario: 'mariela', nombre: 'Otra' }), 'YA_REGISTRADO');
});

test('admin: buscar clientes, dar y quitar puntos, clave temporal', async () => {
  const p = armar();
  const a = await conAdmin(p);
  const { cliente: carla } = await alta(p.casos, 'Carla', '15550142');
  await alta(p.casos, 'Ramón', '20333444');
  assert.deepEqual((await p.adm.buscarClientes(a, 'carl')).map(c => c.nombre), ['Carla']);
  assert.deepEqual((await p.adm.buscarClientes(a, '20.333')).map(c => c.nombre), ['Ramón']);
  assert.deepEqual((await p.adm.buscarClientes(a, 'RAMON')).map(c => c.nombre), ['Ramón']);
  assert.equal((await p.adm.buscarClientes(a, '')).length, 2);

  assert.deepEqual(await p.adm.ajustarPuntos(a, carla.id, { puntos: 300, motivo: 'Compensación' }), { saldo: 300 });
  assert.deepEqual(await p.adm.ajustarPuntos(a, carla.id, { puntos: '-120', motivo: 'Corrección' }), { saldo: 180 });
  await codigoDe(p.adm.ajustarPuntos(a, carla.id, { puntos: 0, motivo: 'x' }), 'DATOS_INVALIDOS');
  await codigoDe(p.adm.ajustarPuntos(a, carla.id, { puntos: 5, motivo: '  ' }), 'DATOS_INVALIDOS');
  const d = await p.adm.detalleCliente(a, carla.id);
  assert.deepEqual(d.movimientos.map(m => [m.tipo, m.puntos, m.detalle]), [['ajuste', -120, 'Corrección'], ['ajuste', 300, 'Compensación']]);

  const { clave } = await p.adm.claveTemporalCliente(a, carla.id);
  await codigoDe(p.casos.ingresar({ dni: '15550142', contrasena: 'clave1234' }), 'CREDENCIALES_INVALIDAS');
  assert.ok((await p.casos.ingresar({ dni: '15550142', contrasena: clave })).authId);

  const acciones = await p.adm.listarAcciones(a);
  assert.deepEqual(acciones.map(x => x.accion), ['clave_temporal_cliente', 'ajuste_puntos', 'ajuste_puntos']);
  assert.equal(acciones[0].adminNombre, 'Luca');
  assert.equal(acciones[0].clienteNombre, 'Carla');
});

test('admin: reglas y premios', async () => {
  const p = armar();
  const a = await conAdmin(p);
  const r = await p.adm.actualizarReglas(a, { pesosPorPunto: 200, puntosDeVenta: '113, 200', fechaDesde: '2026-12-24', diasParaEscanear: '' });
  assert.equal(r.pesosPorPunto, 200);
  assert.deepEqual(r.puntosDeVenta, [113, 200]);
  assert.equal(r.fechaDesde, '2026-12-24');
  assert.equal(r.diasParaEscanear, null);
  assert.equal(r.cuitEmisor, '30714559261');
  await codigoDe(p.adm.actualizarReglas(a, { pesosPorPunto: -1 }), 'DATOS_INVALIDOS');
  await codigoDe(p.adm.actualizarReglas(a, { cuitEmisor: '1' }), 'DATOS_INVALIDOS');

  const nuevo = await p.adm.crearPremio(a, { nombre: 'Envío gratis', descripcion: 'En la próxima compra', puntos: 150 });
  assert.equal(nuevo.id, 'envio-gratis');
  await p.adm.actualizarPremio(a, 'envio-gratis', { activo: false, puntos: 180 });
  assert.ok(!(await p.casos.listarPremios()).some(x => x.id === 'envio-gratis'));
  assert.equal((await p.adm.listarPremios(a)).find(x => x.id === 'envio-gratis').puntos, 180);
  await codigoDe(p.adm.actualizarPremio(a, 'no-existe', { puntos: 5 }), 'NO_ENCONTRADO');
});

test('admin: sorteos programados, cancelados y sorteados', async () => {
  const p = armar();
  const a = await conAdmin(p);
  const { authId, cliente: c } = await alta(p.casos, 'Carla', '15550142');
  await p.adm.ajustarPuntos(a, c.id, { puntos: 500, motivo: 'Prueba' });

  // el cliente ve el premio que puso el panel
  const s1 = (await p.adm.listarSorteos(a))[0];
  await p.adm.actualizarSorteo(a, s1.id, { premio: 'Valija Travel Blue' });
  assert.equal((await p.casos.resumen(authId)).sorteo.premio, 'Valija Travel Blue');

  await p.casos.comprarNumeroSorteo(authId);
  await p.casos.comprarNumeroSorteo(authId);
  await codigoDe(p.adm.actualizarSorteo(a, s1.id, { fecha: '2027-01-15T23:00:00Z' }), 'CONFLICTO');
  await codigoDe(p.adm.sortear(a, s1.id), 'CONFLICTO'); // todavia no es la fecha

  // un segundo sorteo; cancelar el primero devuelve los puntos
  await codigoDe(p.adm.crearSorteo(a, { fecha: '2026-12-01T23:00:00Z', premio: 'X' }), 'DATOS_INVALIDOS');
  const s2 = await p.adm.crearSorteo(a, { fecha: '2027-01-31T23:00:00Z', premio: 'Mochila' });
  await codigoDe(p.adm.crearSorteo(a, { fecha: '2027-01-31T23:00:00Z', premio: 'Otra' }), 'CONFLICTO');
  assert.equal((await p.casos.resumen(authId)).saldo, 400);
  assert.deepEqual(await p.adm.cancelarSorteo(a, s1.id), { devueltos: 100 });
  const r = await p.casos.resumen(authId);
  assert.equal(r.saldo, 500);
  assert.equal(r.sorteo.premio, 'Mochila');
  assert.deepEqual(r.sorteo.numeros, []);

  const { numero } = await p.casos.comprarNumeroSorteo(authId);
  p.avanzar(45 * 86_400_000);
  const g = await p.adm.sortear(a, s2.id);
  assert.equal(g.estado, 'sorteado');
  assert.equal(g.numeroGanador, numero);
  assert.equal(g.ganadorNombre, 'Carla');
  assert.equal(g.sorteadoPor, 'Luca');
  await codigoDe(p.adm.sortear(a, s2.id), 'CONFLICTO');
  // sin sorteos programados no se venden numeros
  assert.equal((await p.casos.resumen(authId)).sorteo, null);
  await codigoDe(p.casos.comprarNumeroSorteo(authId), 'CONFLICTO');
});

test('admin: sorteo sin numeros vendidos queda sin ganador', async () => {
  const p = armar();
  const a = await conAdmin(p);
  p.avanzar(10 * 86_400_000);
  const g = await p.adm.sortear(a, (await p.adm.listarSorteos(a))[0].id);
  assert.equal(g.estado, 'sorteado');
  assert.equal(g.numeroGanador, null);
});

test('admin: codigos de canje, listar y marcar usado', async () => {
  const p = armar();
  const a = await conAdmin(p);
  const { authId, cliente: c } = await alta(p.casos, 'Carla', '15550142');
  await p.adm.ajustarPuntos(a, c.id, { puntos: 1000, motivo: 'Prueba' });
  const o1 = await p.casos.canjear(authId, 'd10');
  const o2 = await p.casos.canjear(authId, 'd20');
  assert.equal((await p.adm.listarCodigos(a, { estado: 'pendiente' })).length, 2);
  const u = await p.adm.aplicarCodigo(a, o1.codigo.toLowerCase());
  assert.equal(u.estado, 'usado');
  await codigoDe(p.adm.aplicarCodigo(a, o1.codigo), 'CODIGO_USADO');
  const lista = await p.adm.listarCodigos(a, { estado: 'usado' });
  assert.deepEqual(lista.map(x => [x.codigo, x.clienteNombre, x.clienteDni]), [[o1.codigo, 'Carla', '15550142']]);
  assert.equal((await p.adm.listarCodigos(a, { texto: o2.codigo.slice(0, 4) }))[0].codigo, o2.codigo);
  p.avanzar(31 * 86_400_000);
  assert.equal((await p.adm.consultarCodigo(a, o2.codigo)).estado, 'vencido');
  await codigoDe(p.adm.aplicarCodigo(a, o2.codigo), 'CODIGO_VENCIDO');
  await codigoDe(p.adm.consultarCodigo(a, 'ZZZZZZ'), 'CODIGO_INEXISTENTE');
});

test('admin: dominio', () => {
  assert.deepEqual(validarCambioReglas({ puntosDeVenta: '' }), { puntosDeVenta: [] });
  assert.throws(() => validarCambioReglas({}), ErrorDominio);
  assert.equal(idDePremio('20% de descuento', ['20-de-descuento']), '20-de-descuento-2');
  const clave = generarClaveTemporal(() => 0.5);
  assert.equal(clave.length, 10);
  assert.ok(!/[Il10O]/.test(clave));
});
