import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerQrArca, armarQrArca, claveComprobante, nombreComprobante, QrInvalido } from '../src/dominio/factura-qr.js';
import { validarFactura } from '../src/dominio/validacion-factura.js';
import { crearReglas, puntosPorImporte } from '../src/dominio/reglas.js';
import { proximoSorteo, generarCodigoCanje, esCodigoValido, normalizarCodigo } from '../src/dominio/canje.js';
import { validarPerfil, validarRegistro } from '../src/dominio/perfil.js';
import { diaArgentina, inicioDiaArgentina, diasEntre } from '../src/dominio/fechas.js';

const base = { ver: 1, fecha: '2026-12-22', cuit: 30714559261, ptoVta: 12, tipoCmp: 6, nroCmp: 4521, importe: 48500, moneda: 'PES', ctz: 1, tipoDocRec: 99, nroDocRec: 0, tipoCodAut: 'E', codAut: 76512345678901 };
// Reglas fijas para probar cada control (las del club hoy no filtran PV ni plazo).
const reglas = crearReglas({ pesosPorPunto: 1000, puntosDeVenta: [12], diasParaEscanear: 7 });

test('lee un QR de ARCA', () => {
  const q = leerQrArca(armarQrArca(base));
  assert.equal(q.cuit, '30714559261');
  assert.equal(q.codAut, '76512345678901');
  assert.equal(claveComprobante(q), '30714559261-12-6-4521');
  assert.equal(nombreComprobante(q), 'FB 0012-00004521');
});

test('rechaza QR que no son de ARCA o estan rotos', () => {
  assert.throws(() => leerQrArca('https://google.com'), QrInvalido);
  assert.throws(() => leerQrArca('https://www.arca.gob.ar/fe/qr/?p=%%%'), QrInvalido);
  assert.throws(() => leerQrArca(armarQrArca({ ...base, codAut: 123 })), QrInvalido);
  assert.throws(() => leerQrArca(armarQrArca({ ...base, fecha: '2026-02-30' })), QrInvalido);
  assert.throws(() => leerQrArca(armarQrArca({ ...base, importe: -5 })), QrInvalido);
  assert.throws(() => leerQrArca(12345), QrInvalido);
});

const valido = (extra = {}) => validarFactura({
  qr: leerQrArca(armarQrArca(base)),
  comprobante: { importe: 48500, cae: '76512345678901', tieneNotaCredito: false },
  usadaEn: null, escaneosHoy: 0, reglas, hoy: '2026-12-22', ...extra
});

test('factura valida suma 1 punto cada $ 1.000 (con esas reglas)', () => {
  const r = valido();
  assert.equal(r.ok, true);
  assert.equal(r.puntos, 48);
  assert.equal(r.pasos.length, 10);
});

test('cada control corta en su lugar y omite los siguientes', () => {
  const casos = [
    [{ qr: null, errorLectura: 'x' }, 'lectura'],
    [{ qr: leerQrArca(armarQrArca({ ...base, cuit: 30000000007 })) }, 'emisor'],
    [{ qr: leerQrArca(armarQrArca({ ...base, ptoVta: 3 })) }, 'punto_venta'],
    [{ comprobante: null }, 'existe'],
    [{ comprobante: { importe: 250000, cae: '76512345678901', tieneNotaCredito: false } }, 'coincide'],
    [{ comprobante: { importe: 48500, cae: '99999999999999', tieneNotaCredito: false } }, 'coincide'],
    [{ usadaEn: new Date() }, 'no_usada'],
    [{ comprobante: { importe: 48500, cae: '76512345678901', tieneNotaCredito: true } }, 'sin_nc'],
    [{ reglas: crearReglas({ ...reglas, fechaDesde: '2026-12-23' }) }, 'desde'],
    [{ hoy: '2027-01-05' }, 'plazo'],
    [{ hoy: '2026-12-21' }, 'plazo'], // factura con fecha futura
    [{ escaneosHoy: 3 }, 'limite_diario']
  ];
  for (const [extra, id] of casos) {
    const r = valido(extra);
    assert.equal(r.ok, false, id);
    assert.equal(r.controlFallido, id);
    assert.equal(r.puntos, 0);
    assert.ok(r.mensaje);
    const i = r.pasos.findIndex(p => p.id === id);
    assert.ok(r.pasos.slice(i + 1).every(p => p.estado === 'omitido'), 'omite despues de ' + id);
  }
});

test('reglas con datos rotos usan los valores por defecto', () => {
  const r = crearReglas({ pesosPorPunto: -1, puntosDeVenta: 'x', cuitEmisor: 'x', diasParaEscanear: -3, fechaDesde: '2026-13-01' });
  assert.equal(r.pesosPorPunto, 100);
  assert.deepEqual([...r.puntosDeVenta], []);
  assert.equal(r.cuitEmisor, '30714559261');
  assert.equal(r.diasParaEscanear, null);
  assert.equal(r.fechaDesde, null);
});

test('reglas del club: 1 % de la compra, todas las facturas', () => {
  const r = crearReglas();
  assert.equal(puntosPorImporte(500, r), 5);
  assert.equal(puntosPorImporte(599.99, r), 5);
  assert.equal(puntosPorImporte(99, r), 0);
  assert.equal(puntosPorImporte(126900, r), 1269);
  assert.equal(crearReglas({ fechaDesde: '2026-12-24' }).fechaDesde, '2026-12-24');
  assert.equal(crearReglas({ diasParaEscanear: null }).diasParaEscanear, null);
  const comprobante = { importe: 48500, cae: '76512345678901', tieneNotaCredito: false };
  // Factura vieja de otro punto de venta: con las reglas del club pasa.
  const v = validarFactura({ qr: leerQrArca(armarQrArca({ ...base, ptoVta: 200, fecha: '2025-03-01' })), comprobante, usadaEn: null, escaneosHoy: 0, reglas: r, hoy: '2026-12-23' });
  assert.equal(v.ok, true, JSON.stringify(v.pasos));
  assert.equal(v.puntos, 485);
  // Con fecha futura no.
  const f = validarFactura({ qr: leerQrArca(armarQrArca({ ...base, fecha: '2026-12-30' })), comprobante, usadaEn: null, escaneosHoy: 0, reglas: r, hoy: '2026-12-23' });
  assert.equal(f.controlFallido, 'plazo');
});

test('fechas en hora argentina', () => {
  const t = new Date('2026-12-23T02:30:00Z'); // 22/12 23:30 en Argentina
  assert.equal(diaArgentina(t), '2026-12-22');
  assert.equal(inicioDiaArgentina(t).toISOString(), '2026-12-22T03:00:00.000Z');
  assert.equal(diasEntre('2026-12-15', '2026-12-22'), 7);
});

test('proximo sorteo: ultimo dia del mes a las 20 h', () => {
  assert.equal(proximoSorteo(new Date('2026-12-22T15:00:00Z')).toISOString(), '2026-12-31T23:00:00.000Z');
  assert.equal(proximoSorteo(new Date('2026-12-31T23:30:00Z')).toISOString(), '2027-01-31T23:00:00.000Z');
});

test('codigos de canje sin caracteres confusos', () => {
  let i = 0; const azar = () => (i++ * 0.137) % 1;
  for (let k = 0; k < 50; k++) assert.ok(esCodigoValido(generarCodigoCanje(azar)));
  assert.equal(normalizarCodigo(' k7p-2qx '), 'K7P2QX');
  assert.equal(esCodigoValido('K0P2QX'), false);
});

test('perfil: valida y normaliza', () => {
  const base = { nombre: 'Carla', dni: '30123456', celular: '3515550142', contrasena: 'clave1234', aceptaTerminos: true };
  assert.deepEqual(validarRegistro({ ...base, nombre: '  Carla  ', dni: '30.123.456', celular: '351 555-0142' }), { nombre: 'Carla', dni: '30123456', celular: '3515550142', contrasena: 'clave1234' });
  assert.equal(validarRegistro({ ...base, dni: '7123456' }).dni, '7123456');
  assert.equal(validarRegistro({ ...base, contrasena: '1234' }).contrasena, '1234');
  assert.throws(() => validarRegistro({ ...base, contrasena: '' }), /contraseña/);
  assert.throws(() => validarRegistro({ ...base, celular: '351' }), /celular/);
  for (const malo of ['', '123456', '123456789', '20301234567', '30a23456', undefined]) assert.throws(() => validarRegistro({ ...base, dni: malo }), /DNI/);
  assert.throws(() => validarRegistro({ ...base, aceptaTerminos: false }));
  // El DNI no se cambia desde el perfil: se ignora si llega.
  assert.deepEqual(validarPerfil({ dni: '99999999', email: 'A@B.COM' }), { email: 'a@b.com' });
  assert.throws(() => validarPerfil({ email: 'carla@' }), /email/);
  assert.throws(() => validarPerfil({ nacimiento: '2030-01-01' }, { hoy: '2026-12-22' }));
});
