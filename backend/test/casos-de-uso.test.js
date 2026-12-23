import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCasosDeUso } from '../src/aplicacion/casos-de-uso.js';
import { crearMemoria } from '../src/infraestructura/memoria/memoria.js';
import { crearGestionDemo, facturasDeEjemplo } from '../src/infraestructura/gestion/gestion-demo.js';
import { crearGestionQr } from '../src/infraestructura/gestion/gestion-qr.js';
import { armarQrArca } from '../src/dominio/factura-qr.js';
import { ErrorDominio } from '../src/dominio/errores.js';

const AHORA = new Date('2026-12-22T15:00:00Z');

// Los recorridos usan reglas fijas (1 punto cada $ 1.000, solo el PV 12 y 7 dias de plazo) para
// probar cada control; las reglas actuales del club (1 %, todas las facturas) tienen su propia prueba.
const REGLAS_RECORRIDO = { puntosBienvenida: 0, pesosPorPunto: 1000, puntosDeVenta: [12], diasParaEscanear: 7 };

function armarPrueba({ reglas = REGLAS_RECORRIDO, gestion: gestionPropia } = {}) {
  let ahora = new Date(AHORA);
  const reloj = { ahora: () => new Date(ahora) };
  let n = 0; const azar = { siguiente: () => ((n++ * 0.6180339887) % 1) };
  const mem = crearMemoria({ reglas, sorteos: [{ fecha: new Date('2026-12-31T23:00:00Z'), premio: 'Valija de cabina' }] });
  const facturas = facturasDeEjemplo(AHORA);
  const gestion = gestionPropia ?? crearGestionDemo(facturas);
  // credenciales de prueba: ids u1, u2... en orden de alta y hash trivial (rapido)
  let ids = 0;
  const credenciales = { nuevoId: () => 'u' + (++ids), hashear: async c => 'h:' + c, verificar: async (c, h) => h === 'h:' + c };
  const casos = crearCasosDeUso({ ...mem, gestion, credenciales, reloj, azar });
  const qr = (i, cambios = {}) => {
    const f = facturas[i];
    return armarQrArca({ ver: 1, fecha: f.fecha, cuit: Number(f.cuit), ptoVta: f.ptoVta, tipoCmp: f.tipoCmp, nroCmp: f.nroCmp, importe: f.importe, moneda: 'PES', ctz: 1, tipoCodAut: 'E', codAut: Number(f.cae), ...cambios });
  };
  return { casos, mem, gestion, qr, avanzar: ms => { ahora = new Date(ahora.getTime() + ms); } };
}

const codigoDe = async (p, codigo) => { try { await p; } catch (e) { assert.ok(e instanceof ErrorDominio, e); assert.equal(e.codigo, codigo); return; } assert.fail('esperaba ' + codigo); };

test('registro y resumen', async () => {
  const { casos } = armarPrueba();
  await codigoDe(casos.resumen('u1'), 'NO_REGISTRADO');
  const { cliente: c, authId } = await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '351 555-0142', contrasena: 'clave1234', aceptaTerminos: true });
  assert.equal(c.saldo, 0);
  assert.equal(authId, 'u1');
  await codigoDe(casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true }), 'YA_REGISTRADO');
  await codigoDe(casos.registrar({ nombre: 'Otra', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true }), 'YA_REGISTRADO');
  // Otro DNI con el mismo celular tampoco: el celular sigue siendo unico.
  await codigoDe(casos.registrar({ nombre: 'Otra', dni: '22333444', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true }), 'YA_REGISTRADO');
  const r = await casos.resumen('u1');
  assert.equal(r.proximoPremio.id, 'd10');
  assert.equal(r.sorteo.fecha.toISOString(), '2026-12-31T23:00:00.000Z');
});

test('escanear: suma una sola vez y deja registro', async () => {
  const { casos, mem, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  const r = await casos.escanear('u1', qr(0));
  assert.equal(r.ok, true);
  assert.equal(r.puntos, 48);
  assert.equal(r.saldo, 48);
  const otra = await casos.escanear('u1', qr(0));
  assert.equal(otra.ok, false);
  assert.equal(otra.controlFallido, 'no_usada');
  assert.equal((await casos.resumen('u1')).saldo, 48);
  assert.equal(mem._db.intentos.length, 2);
});

test('escanear: otro cliente tampoco puede usar la misma factura', async () => {
  const { casos, qr } = armarPrueba();
  await casos.registrar({ nombre: 'A', dni: '15550001', celular: '3515550001', contrasena: 'clave1234', aceptaTerminos: true });
  await casos.registrar({ nombre: 'B', dni: '15550002', celular: '3515550002', contrasena: 'clave1234', aceptaTerminos: true });
  assert.equal((await casos.escanear('u1', qr(1))).ok, true);
  assert.equal((await casos.escanear('u2', qr(1))).controlFallido, 'no_usada');
});

test('escanear: rechazos', async () => {
  const { casos, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  assert.equal((await casos.escanear('u1', 'hola')).controlFallido, 'lectura');
  assert.equal((await casos.escanear('u1', qr(0, { cuit: 30000000007 }))).controlFallido, 'emisor');
  assert.equal((await casos.escanear('u1', qr(0, { ptoVta: 3 }))).controlFallido, 'punto_venta');
  assert.equal((await casos.escanear('u1', qr(0, { nroCmp: 9999 }))).controlFallido, 'existe');
  assert.equal((await casos.escanear('u1', qr(3, { importe: 250000 }))).controlFallido, 'coincide');
  assert.equal((await casos.escanear('u1', qr(2))).controlFallido, 'plazo');
  assert.equal((await casos.escanear('u1', qr(4))).controlFallido, 'sin_nc');
  assert.equal((await casos.resumen('u1')).saldo, 0);
});

test('escanear: limite diario, tambien si dos escaneos llegan a la vez', async () => {
  const { casos, mem, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  mem._db.reglas.facturasPorDia = 1;
  const [a, b] = await Promise.all([casos.escanear('u1', qr(0)), casos.escanear('u1', qr(1))]);
  assert.deepEqual([a.ok, b.ok].sort(), [false, true]);
  assert.equal([a, b].find(x => !x.ok).controlFallido, 'limite_diario');
});

test('escanear: la misma factura dos veces a la vez suma una sola vez', async () => {
  const { casos, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  const rs = await Promise.all([casos.escanear('u1', qr(0)), casos.escanear('u1', qr(0)), casos.escanear('u1', qr(0))]);
  assert.equal(rs.filter(r => r.ok).length, 1);
  assert.equal((await casos.resumen('u1')).saldo, 48);
});

test('canje, caja y vencimiento', async () => {
  const { casos, qr, avanzar } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  await codigoDe(casos.canjear('u1', 'd10'), 'SALDO_INSUFICIENTE');
  await casos.escanear('u1', qr(1)); // 126 pts
  await codigoDe(casos.canjear('u1', 'nada'), 'PREMIO_INEXISTENTE');

  const c1 = await casos.canjear('u1', 'd10');
  assert.equal(c1.saldo, 26);
  assert.match(c1.codigo, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal((await casos.consultarCodigo(c1.codigo.toLowerCase())).estado, 'pendiente');
  const ap = await casos.aplicarCodigo(c1.codigo);
  assert.equal(ap.aplicadoAhora, true);
  assert.equal(ap.clienteNombre, 'Carla');
  await codigoDe(casos.aplicarCodigo(c1.codigo), 'CODIGO_USADO');
  await codigoDe(casos.consultarCodigo('ZZZZZZ'), 'CODIGO_INEXISTENTE');
  await codigoDe(casos.consultarCodigo('<script>'), 'CODIGO_INEXISTENTE');

  // codigo que vence sin usarse: devuelve los puntos
  await casos.escanear('u1', qr(3)); // +25 = 51
  await casos.escanear('u1', qr(0)); // +48 = 99... ya hay 3 facturas hoy? no: 1 (qr1), 2 (qr3), 3 (qr0)
  const s = (await casos.resumen('u1')).saldo;
  assert.equal(s, 99);
});

test('codigo vencido devuelve puntos y la caja no lo acepta', async () => {
  const { casos, qr, avanzar } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  await casos.escanear('u1', qr(1)); // 126
  const c = await casos.canjear('u1', 'd10'); // 26
  avanzar(31 * 86_400_000);
  await codigoDe(casos.aplicarCodigo(c.codigo), 'CODIGO_VENCIDO');
  const r = await casos.resumen('u1');
  assert.equal(r.saldo, 126);
  assert.equal(r.movimientos[0].tipo, 'vencimiento');
});

test('sorteo: numeros distintos y descuenta puntos', async () => {
  const { casos, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  await casos.escanear('u1', qr(1)); // 126
  const a = await casos.comprarNumeroSorteo('u1');
  const b = await casos.comprarNumeroSorteo('u1');
  assert.notEqual(a.numero, b.numero);
  assert.equal(b.saldo, 26);
  await codigoDe(casos.comprarNumeroSorteo('u1'), 'SALDO_INSUFICIENTE');
  assert.deepEqual((await casos.resumen('u1')).sorteo.numeros, [a.numero, b.numero]);
});

test('nota de credito: descuenta y puede dejar saldo negativo', async () => {
  const { casos, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  await casos.escanear('u1', qr(1)); // 126
  await casos.canjear('u1', 'd10');  // 26
  const r = await casos.registrarNotaCredito({ cuit: '30714559261', ptoVta: 12, tipoCmp: 6, nroCmp: 4498 });
  assert.equal(r.descontados, 126);
  assert.equal((await casos.resumen('u1')).saldo, -100);
  assert.equal((await casos.registrarNotaCredito({ cuit: '30714559261', ptoVta: 12, tipoCmp: 6, nroCmp: 4498 })).descontados, 0);
});

test('perfil, avisos y baja', async () => {
  const { casos, qr } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  await casos.registrar({ nombre: 'Otra', dni: '15550999', celular: '3515550999', contrasena: 'clave1234', aceptaTerminos: true });
  const p = await casos.actualizarPerfil('u1', { nombre: 'Carlita', apellido: 'Gómez', email: 'C@MAIL.COM' });
  assert.equal(p.email, 'c@mail.com');
  await codigoDe(casos.actualizarPerfil('u1', { celular: '3515550999' }), 'YA_REGISTRADO');
  await codigoDe(casos.actualizarPerfil('u1', { email: 'x@' }), 'DATOS_INVALIDOS');
  const a = await casos.actualizarAvisos('u1', { promociones: true });
  assert.equal(a.avisos.promociones, true);
  assert.equal(a.avisos.puntos, true);

  await casos.escanear('u1', qr(0));
  await casos.darseDeBaja('u1');
  await codigoDe(casos.resumen('u1'), 'NO_REGISTRADO');
  // la factura sigue marcada como usada aunque el cliente se haya ido
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  assert.equal((await casos.escanear('u3', qr(0))).controlFallido, 'no_usada');
});

test('si falla el sistema de gestion, no se suman puntos y el error sube', async () => {
  const mem = crearMemoria({ reglas: { puntosBienvenida: 0 } });
  const casos = crearCasosDeUso({ ...mem, gestion: { buscarComprobante: async () => { throw new Error('caido'); } },
    credenciales: { nuevoId: () => 'u1', hashear: async c => c, verificar: async () => true }, reloj: { ahora: () => AHORA }, azar: { siguiente: Math.random } });
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  const f = facturasDeEjemplo(AHORA)[0];
  await assert.rejects(casos.escanear('u1', armarQrArca({ fecha: f.fecha, cuit: 30714559261, ptoVta: 12, tipoCmp: 6, nroCmp: f.nroCmp, importe: f.importe, codAut: Number(f.cae) })), /caido/);
  assert.equal((await casos.resumen('u1')).saldo, 0);
});

test('ingreso con DNI y contraseña', async () => {
  const { casos } = armarPrueba();
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '351 555-0142', contrasena: 'clave1234', aceptaTerminos: true });
  assert.equal((await casos.ingresar({ dni: '15550142', contrasena: 'clave1234' })).authId, 'u1');
  await codigoDe(casos.ingresar({ dni: '15550142', contrasena: 'otra12345' }), 'CREDENCIALES_INVALIDAS');
  await codigoDe(casos.ingresar({ dni: '19999999', contrasena: 'clave1234' }), 'CREDENCIALES_INVALIDAS');
  // Con el celular ya no se ingresa.
  await codigoDe(casos.ingresar({ celular: '3515550142', contrasena: 'clave1234' }), 'CREDENCIALES_INVALIDAS');
  assert.equal((await casos.ingresar({ dni: '15.550.142', contrasena: 'clave1234' })).authId, 'u1');
  await codigoDe(casos.ingresar({ dni: 'x', contrasena: 'clave1234' }), 'CREDENCIALES_INVALIDAS');
  // la contraseña no tiene reglas de formato: solo no puede estar vacia
  await codigoDe(casos.registrar({ nombre: 'C', dni: '15550143', celular: '3515550143', contrasena: '', aceptaTerminos: true }), 'DATOS_INVALIDOS');
  await casos.registrar({ nombre: 'C', dni: '15550143', celular: '3515550143', contrasena: '1', aceptaTerminos: true });
  await casos.registrar({ nombre: 'D', dni: '15550144', celular: '3515550144', contrasena: 'perro', aceptaTerminos: true });
  assert.equal((await casos.ingresar({ dni: '15550143', contrasena: '1' })).authId, 'u2');
  // cambio de contraseña
  await codigoDe(casos.cambiarContrasena('u1', { actual: 'mal12345', nueva: 'nueva1234' }), 'DATOS_INVALIDOS');
  await casos.cambiarContrasena('u1', { actual: 'clave1234', nueva: 'nueva1234' });
  await codigoDe(casos.ingresar({ dni: '15550142', contrasena: 'clave1234' }), 'CREDENCIALES_INVALIDAS');
  assert.equal((await casos.ingresar({ dni: '15550142', contrasena: 'nueva1234' })).authId, 'u1');
  // el hash nunca sale en los datos del cliente
  assert.equal(JSON.stringify(await casos.resumen('u1')).includes('h:'), false);
});

test('reglas actuales: 1 % de la compra y suman todas las facturas de Cindy (modo qr)', async () => {
  const { casos, qr } = armarPrueba({ reglas: {}, gestion: crearGestionQr() });
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  // Factura de hace 15 dias, de otro punto de venta y que no esta en ningun sistema de gestion.
  const r = await casos.escanear('u1', qr(2, { ptoVta: 113, nroCmp: 777, importe: 599.99 }));
  assert.equal(r.ok, true, JSON.stringify(r.pasos));
  assert.equal(r.puntos, 5); // $ 599,99 -> 5 puntos (se redondea para abajo)
  assert.match(r.pasos.find(p => p.id === 'existe').detalle, /datos del QR/);
  // Sigue sin poder usarse dos veces, ni con otro CUIT.
  assert.equal((await casos.escanear('u1', qr(2, { ptoVta: 113, nroCmp: 777, importe: 599.99 }))).controlFallido, 'no_usada');
  assert.equal((await casos.escanear('u1', qr(0, { cuit: 30000000007 }))).controlFallido, 'emisor');
});

test('fecha de inicio: solo suman las facturas desde ese dia', async () => {
  const { casos, qr } = armarPrueba({ reglas: { fechaDesde: '2026-12-24' }, gestion: crearGestionQr() });
  await casos.registrar({ nombre: 'Carla', dni: '15550142', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true });
  const antes = await casos.escanear('u1', qr(0, { fecha: '2026-12-23' }));
  assert.equal(antes.controlFallido, 'desde');
  assert.match(antes.mensaje, /antes del inicio del club/);
  const justo = await casos.escanear('u1', qr(0, { fecha: '2026-12-24', nroCmp: 9001 }));
  assert.equal(justo.ok, false);
  assert.equal(justo.controlFallido, 'plazo'); // fecha posterior a "hoy" de la prueba
});
