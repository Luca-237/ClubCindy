import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCasosDeUso } from '../src/aplicacion/casos-de-uso.js';
import { crearCasosAdmin } from '../src/aplicacion/admin.js';
import { crearTareas } from '../src/aplicacion/tareas.js';
import { crearMemoria } from '../src/infraestructura/memoria/memoria.js';
import { crearGestionQr } from '../src/infraestructura/gestion/gestion-qr.js';
import { armarQrArca } from '../src/dominio/factura-qr.js';
import { ErrorDominio } from '../src/dominio/errores.js';
import { diaArgentina } from '../src/dominio/fechas.js';
import { validarCampana, multiplicadorDelDia, validarRespuestas, cumpleHoy } from '../src/dominio/retencion.js';
import { validarCambioReglas } from '../src/dominio/admin.js';

const DIA = 86_400_000;
const codigoDe = async (p, codigo) => { try { await p; } catch (e) { assert.ok(e instanceof ErrorDominio, e); assert.equal(e.codigo, codigo); return; } assert.fail('esperaba ' + codigo); };

function armar(inicio = '2026-03-10T15:00:00Z', reglas = {}) {
  let ahora = new Date(inicio);
  const reloj = { ahora: () => new Date(ahora) };
  let n = 0; const azar = { siguiente: () => ((n++ * 0.6180339887) % 1) };
  const enviados = [];
  const push = { clavePublica: () => 'CLAVE', async enviar(s, datos) { enviados.push({ endpoint: s.endpoint, datos }); return { ok: true, vencida: false }; } };
  const mem = crearMemoria({ reglas, sorteos: [] });
  let ids = 0;
  const credenciales = { nuevoId: () => 'u' + (++ids), hashear: async c => 'h:' + c, verificar: async (c, h) => h === 'h:' + c };
  const puertos = { ...mem, push, gestion: crearGestionQr(), credenciales, reloj, azar };
  const p = { casos: crearCasosDeUso(puertos), adm: crearCasosAdmin(puertos), tareas: crearTareas(puertos), mem, enviados,
    avanzar: ms => { ahora = new Date(ahora.getTime() + ms); }, ahora: () => new Date(ahora) };
  let nro = 1000;
  // factura de Cindy de hoy por ese importe (1 punto cada $ 100)
  p.factura = importe => armarQrArca({ ver: 1, fecha: diaArgentina(p.ahora()), cuit: 30714559261, ptoVta: 12, tipoCmp: 6, nroCmp: ++nro, importe, moneda: 'PES', ctz: 1, tipoCodAut: 'E', codAut: 70000000000000 + nro });
  p.alta = async (nombre, dni) => (await p.casos.registrar({ nombre, dni, celular: '351555' + dni.slice(-4), contrasena: 'clave1234', aceptaTerminos: true }));
  p.id = async authId => (await mem.clientes.porAuthId(authId)).id;
  return p;
}
const conAdmin = async p => { await p.mem.admin.crearAdmin({ id: 'a1', usuario: 'luca', nombre: 'Luca', claveHash: 'h:x', ahora: p.ahora() }); return 'a1'; };

test('bienvenida: 500 puntos al sumarse, una sola vez, con aviso en la bandeja', async () => {
  const p = armar();
  const { cliente, authId } = await p.alta('Ana', '20111222');
  assert.equal(cliente.saldo, 500);
  const r = await p.casos.resumen(authId);
  assert.equal(r.saldo, 500);
  assert.equal(r.movimientos[0].tipo, 'regalo');
  assert.equal(r.notificacionesSinLeer, 1);
  assert.equal(p.enviados.length, 0); // recien registrado: solo bandeja
  // con 0 no se regala
  const q = armar(undefined, { puntosBienvenida: 0 });
  assert.equal((await q.alta('Beto', '20333444')).cliente.saldo, 0);
});

test('cumpleaños: fecha que se carga una vez, con 30 dias de anticipacion, un regalo por año', async () => {
  const p = armar('2026-03-10T15:00:00Z');
  const { authId } = await p.alta('Ana', '20111222');
  await p.casos.actualizarPerfil(authId, { nacimiento: '1990-03-20' });
  // no se puede cambiar despues (asi no se cobra el regalo varias veces)
  await codigoDe(p.casos.actualizarPerfil(authId, { nacimiento: '1990-03-11' }), 'DATOS_INVALIDOS');
  await p.casos.actualizarPerfil(authId, { nacimiento: '1990-03-20', nombre: 'Ana María' }); // la misma fecha no molesta

  // el 20/03 de este año no: la cargo 10 dias antes
  p.avanzar(10 * DIA);
  assert.equal((await p.tareas.diarias()).cumpleanos, 0);
  // al año siguiente si, y una sola vez aunque la tarea corra dos veces
  p.avanzar(365 * DIA);
  assert.equal(diaArgentina(p.ahora()), '2027-03-20');
  assert.equal((await p.tareas.diarias()).cumpleanos, 1);
  assert.equal((await p.tareas.diarias()).cumpleanos, 0);
  const r = await p.casos.resumen(authId);
  assert.equal(r.saldo, 1000);
  assert.ok(r.movimientos.some(m => m.detalle === 'Regalo de cumpleaños'));
  assert.match((await p.casos.misNotificaciones(authId)).notificaciones[0].titulo, /Feliz cumpleaños/);

  // 29/02 festeja el 28/02 en años no bisiestos
  assert.equal(cumpleHoy('2000-02-29', '2027-02-28'), true);
  assert.equal(cumpleHoy('2000-02-29', '2028-02-28'), false);
  assert.equal(cumpleHoy('2000-02-29', '2028-02-29'), true);
});

test('campañas: multiplican los puntos en sus dias; vale la mayor y no se acumula con el bono', async () => {
  assert.throws(() => validarCampana({ nombre: 'x', desde: '2026-03-10', hasta: '2026-03-01', multiplicador: 2 }, { nuevo: true }), /anterior/);
  assert.throws(() => validarCampana({ nombre: 'x', desde: '2026-03-01', hasta: '2026-03-10', multiplicador: 1 }, { nuevo: true }), /mayor que 1/);
  assert.equal(validarCampana({ nombre: 'x', desde: '2026-03-01', hasta: '2026-03-10', multiplicador: '1,5' }, { nuevo: true }).multiplicador, 1.5);
  assert.equal(multiplicadorDelDia([{ activa: true, desde: '2026-03-01', hasta: '2026-03-10', multiplicador: 2 }, { activa: false, desde: '2026-03-01', hasta: '2026-03-31', multiplicador: 3 }], '2026-03-10'), 2);

  const p = armar('2026-03-10T15:00:00Z', { puntosBienvenida: 0 });
  const a = await conAdmin(p);
  const { authId } = await p.alta('Ana', '20111222');
  const camp = await p.adm.crearCampana(a, { nombre: 'Vuelta al cole', desde: '2026-03-10', hasta: '2026-03-15', multiplicador: 2 });
  assert.deepEqual((await p.casos.resumen(authId)).campana, { nombre: 'Vuelta al cole', multiplicador: 2, hasta: '2026-03-15' });
  const r = await p.casos.escanear(authId, p.factura(12345));
  assert.equal(r.ok, true);
  assert.deepEqual([r.puntosBase, r.puntos, r.multiplicador], [123, 246, 2]);
  assert.match((await p.casos.resumen(authId)).movimientos[0].detalle, /x2/);

  // pausada no cuenta; fuera de fecha tampoco
  await p.adm.actualizarCampana(a, camp.id, { activa: false });
  assert.equal((await p.casos.escanear(authId, p.factura(10000))).puntos, 100);
  await p.adm.actualizarCampana(a, camp.id, { activa: true });
  p.avanzar(6 * DIA);
  assert.equal((await p.casos.resumen(authId)).campana, null);
  assert.equal((await p.casos.escanear(authId, p.factura(10000))).puntos, 100);
  await codigoDe(p.adm.actualizarCampana(a, camp.id, { hasta: '2026-03-01' }), 'DATOS_INVALIDOS');
});

test('inactivos: a los 35 dias sin comprar reciben x2 para la proxima compra, una vez por periodo', async () => {
  const p = armar('2026-03-10T15:00:00Z', { puntosBienvenida: 0 });
  const { authId } = await p.alta('Ana', '20111222');
  await p.alta('Nunca compró', '20999888');
  await p.casos.escanear(authId, p.factura(10000));
  p.avanzar(34 * DIA);
  assert.equal((await p.tareas.diarias()).bonos, 0);
  p.avanzar(2 * DIA);
  assert.equal((await p.tareas.diarias()).bonos, 1); // el que nunca compro no entra
  assert.equal((await p.tareas.diarias()).bonos, 0);
  const res = await p.casos.resumen(authId);
  assert.equal(res.bono.multiplicador, 2);
  assert.match((await p.casos.misNotificaciones(authId)).notificaciones[0].titulo, /x2/);

  // se usa en la proxima compra y desaparece
  p.avanzar(3600_000);
  const r = await p.casos.escanear(authId, p.factura(10000));
  assert.deepEqual([r.puntos, r.multiplicador], [200, 2]);
  assert.equal((await p.casos.resumen(authId)).bono, null);
  assert.equal((await p.casos.escanear(authId, p.factura(10000))).puntos, 100);

  // otra vez 35 dias sin comprar: se le vuelve a ofrecer
  p.avanzar(36 * DIA);
  assert.equal((await p.tareas.diarias()).bonos, 1);
  // si no lo usa a tiempo, vence
  p.avanzar(31 * DIA);
  assert.equal((await p.casos.resumen(authId)).bono, null);
  assert.equal((await p.casos.escanear(authId, p.factura(10000))).puntos, 100);
});

test('codigos: duran 30 dias y se avisa una vez, una semana antes de vencer', async () => {
  const p = armar('2026-03-10T15:00:00Z');
  const { authId } = await p.alta('Ana', '20111222');
  const c = await p.casos.canjear(authId, 'd10');
  assert.equal(Math.round((c.venceEn - p.ahora()) / DIA), 30);
  p.avanzar(22 * DIA);
  assert.equal((await p.tareas.diarias()).recordados, 0);
  p.avanzar(1.5 * DIA);
  assert.equal((await p.tareas.diarias()).recordados, 1);
  assert.equal((await p.tareas.diarias()).recordados, 0);
  assert.match((await p.casos.misNotificaciones(authId)).notificaciones[0].cuerpo, new RegExp(c.codigo));
});

test('sorteo: a todos el numero sin nombre; al ganador su aviso y el premio en la app hasta que lo ve', async () => {
  const p = armar('2026-03-10T15:00:00Z');
  const a = await conAdmin(p);
  const { authId } = await p.alta('Ana', '20111222');
  const otro = await p.alta('Beto', '20333444');
  const s = await p.adm.crearSorteo(a, { fecha: new Date(p.ahora().getTime() + DIA).toISOString(), premio: 'Valija de cabina', descripcion: 'Color a elección' });
  const { numero } = await p.casos.comprarNumeroSorteo(authId);
  p.avanzar(2 * DIA);
  await p.adm.sortear(a, s.id);
  const general = (await p.casos.misNotificaciones(otro.authId)).notificaciones[0];
  assert.match(general.titulo, new RegExp(numero));
  assert.doesNotMatch(general.titulo + general.cuerpo, /Ana/);
  assert.match((await p.casos.misNotificaciones(authId)).notificaciones[0].titulo, /Ganaste/);

  const r = await p.casos.resumen(authId);
  assert.deepEqual([r.premioGanado.premio, r.premioGanado.numero, r.premioGanado.descripcion], ['Valija de cabina', numero, 'Color a elección']);
  assert.equal((await p.casos.resumen(otro.authId)).premioGanado, null);
  await p.casos.verPremioGanado(otro.authId, s.id); // otro no lo puede marcar
  assert.ok((await p.casos.resumen(authId)).premioGanado);
  await p.casos.verPremioGanado(authId, s.id);
  assert.equal((await p.casos.resumen(authId)).premioGanado, null);
});

test('encuesta: aparece despues de la primera compra, regala puntos una vez, y "ahora no" la deja en el perfil', async () => {
  const p = armar('2026-03-10T15:00:00Z', { puntosBienvenida: 0 });
  const a = await conAdmin(p);
  const { authId } = await p.alta('Ana', '20111222');
  assert.equal((await p.casos.resumen(authId)).encuestaPendiente, false); // sin compras todavia
  await p.casos.escanear(authId, p.factura(10000));
  const r = await p.casos.resumen(authId);
  assert.deepEqual([r.encuestaPendiente, r.encuestaDisponible], [true, true]);

  const { preguntas, puntos } = await p.casos.preguntasEncuesta(authId);
  assert.equal(puntos, 50);
  assert.throws(() => validarRespuestas(preguntas, {}), /estrellas/);
  await codigoDe(p.casos.responderEncuesta(authId, { respuestas: { 1: 5, 2: 'Por la tele' } }), 'DATOS_INVALIDOS');

  // "ahora no": no salta mas sola, pero se puede responder desde el perfil
  await p.casos.descartarEncuesta(authId);
  const r2 = await p.casos.resumen(authId);
  assert.deepEqual([r2.encuestaPendiente, r2.encuestaDisponible], [false, true]);

  const res = await p.casos.responderEncuesta(authId, { respuestas: { 1: 4, 2: 'Instagram', 3: 'Más premios' } });
  assert.equal(res.saldo, 150);
  await codigoDe(p.casos.responderEncuesta(authId, { respuestas: { 1: 4, 2: 'Instagram' } }), 'CONFLICTO');
  assert.equal((await p.casos.resumen(authId)).encuestaDisponible, false);

  // el panel edita las preguntas y ve los resultados
  const nueva = await p.adm.crearPregunta(a, { texto: '¿Volverías?', tipo: 'opciones', opciones: 'Sí\nNo' });
  assert.deepEqual(nueva.opciones, ['Sí', 'No']);
  await codigoDe(p.adm.crearPregunta(a, { texto: 'x', tipo: 'opciones', opciones: 'Una sola' }), 'DATOS_INVALIDOS');
  await p.adm.actualizarPregunta(a, nueva.id, { activa: false });
  const res2 = await p.adm.resultadosEncuesta(a);
  assert.equal(res2.total, 1);
  assert.equal(res2.resumen[0].promedio, 4);
  assert.equal(res2.resumen[1].conteo.Instagram, 1);
});

test('vitrina y premios por marca: editables desde el panel', async () => {
  const p = armar();
  const a = await conAdmin(p);
  const v = await p.adm.crearVitrina(a, { titulo: 'Mochila nueva', foto: 'https://acdn-us.mitiendanube.com/x.webp', marca: 'Chimola', nuevo: true });
  assert.ok((await p.casos.listarVitrina()).some(x => x.id === v.id && x.nuevo));
  await p.adm.actualizarVitrina(a, v.id, { activo: false });
  assert.ok(!(await p.casos.listarVitrina()).some(x => x.id === v.id));
  await codigoDe(p.adm.crearVitrina(a, { titulo: 'x', foto: 'http://inseguro.com/a.jpg' }), 'DATOS_INVALIDOS');
  const pr = await p.adm.crearPremio(a, { nombre: 'Billetera Chimola', puntos: 300, marca: 'Chimola', imagen: 'https://acdn-us.mitiendanube.com/b.webp' });
  assert.equal(pr.marca, 'Chimola');
  assert.equal((await p.casos.listarPremios()).find(x => x.id === pr.id).imagen, 'https://acdn-us.mitiendanube.com/b.webp');
});

test('metricas y ranking del panel', async () => {
  const p = armar('2026-03-10T15:00:00Z', { puntosBienvenida: 0 });
  const a = await conAdmin(p);
  const ana = await p.alta('Ana', '20111222'), beto = await p.alta('Beto', '20333444');
  await p.alta('Caro', '20555666');
  await p.casos.escanear(ana.authId, p.factura(10000));
  await p.casos.escanear(ana.authId, p.factura(20000));
  p.avanzar(DIA);
  await p.casos.escanear(ana.authId, p.factura(5000));
  await p.casos.escanear(beto.authId, p.factura(50000));
  const m = await p.adm.metricas(a, 30);
  assert.deepEqual([m.clientes, m.nuevos, m.activos, m.sinCompras, m.facturas, m.importe], [3, 3, 2, 1, 4, 85000]);
  assert.equal(m.puntosDados, 850);
  assert.equal(m.porDia.length, 2);
  assert.deepEqual(m.ranking.map(r => [r.nombre, r.visitas, r.facturas]), [['Ana', 2, 3], ['Beto', 1, 1]]);
  p.avanzar(40 * DIA);
  assert.equal((await p.adm.metricas(a, 30)).inactivos, 2);
});

test('reglas nuevas desde el panel', () => {
  assert.deepEqual(validarCambioReglas({ puntosBienvenida: '0', multiplicadorInactivo: '1,5', diasCodigo: 30 }), { puntosBienvenida: 0, multiplicadorInactivo: 1.5, diasCodigo: 30 });
  assert.throws(() => validarCambioReglas({ multiplicadorInactivo: '11' }), /multiplicador/);
  assert.throws(() => validarCambioReglas({ diasCodigo: 400 }), /días/);
});
