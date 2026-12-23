// Controles que tiene que pasar una factura para sumar puntos, en orden.
// Funcion pura: recibe todo lo que necesita y devuelve el resultado de cada control.
// Si un control falla, los siguientes quedan "omitido" (asi se ve exactamente donde corto).

import { diasEntre } from './fechas.js';
import { nombreComprobante } from './factura-qr.js';
import { puntosPorImporte, participaPuntoDeVenta } from './reglas.js';

export const CONTROLES = Object.freeze([
  { id: 'lectura', nombre: 'Leer y decodificar el QR', cliente: 'Ese código no es el QR de una factura. Buscá el QR del pie de la factura.' },
  { id: 'emisor', nombre: 'Emisor: CUIT de Cindy', cliente: 'Esta factura no es de Cindy.' },
  { id: 'punto_venta', nombre: 'Punto de venta habilitado', cliente: 'Las compras de este punto de venta no suman puntos.' },
  { id: 'existe', nombre: 'Existe en el sistema de gestión', cliente: 'No encontramos esta factura. Si la compra es de hoy, probá de nuevo en un rato.' },
  { id: 'coincide', nombre: 'Importe y CAE coinciden', cliente: 'Los datos del QR no coinciden con la factura.' },
  { id: 'no_usada', nombre: 'No fue usada antes', cliente: 'Esta factura ya sumó puntos.' },
  { id: 'sin_nc', nombre: 'Sin nota de crédito', cliente: 'Esta compra tuvo una devolución y no suma puntos.' },
  { id: 'desde', nombre: 'Emitida desde el inicio del club', cliente: 'Esta factura es de antes del inicio del club y no suma puntos.' },
  { id: 'plazo', nombre: 'Dentro del plazo', cliente: 'Pasó el plazo para cargar esta factura.' },
  { id: 'limite_diario', nombre: 'Límite diario del cliente', cliente: 'Llegaste al maximo de facturas por hoy. Seguí mañana.' }
]);

export const mensajeCliente = id => CONTROLES.find(c => c.id === id)?.cliente ?? 'No pudimos validar la factura.';

/**
 * @param {object} p
 * @param {object|null} p.qr            datos leidos del QR, o null si no se pudo leer
 * @param {string} [p.errorLectura]     motivo si no se pudo leer
 * @param {object|null} p.comprobante   lo que dice el sistema de gestion ({importe, cae, tieneNotaCredito}) o null
 * @param {Date|null} p.usadaEn         cuando sumo puntos antes, o null
 * @param {number} p.escaneosHoy        facturas que ya sumo hoy el cliente
 * @param {object} p.reglas
 * @param {string} p.hoy                'YYYY-MM-DD' en Argentina
 */
export function validarFactura({ qr, errorLectura, comprobante, usadaEn, escaneosHoy, reglas, hoy }) {
  const pasos = [];
  let corto = false;
  const control = (id, evaluar) => {
    const { nombre } = CONTROLES.find(c => c.id === id);
    if (corto) { pasos.push({ id, nombre, estado: 'omitido', detalle: 'No se evalúa' }); return; }
    const { ok, detalle } = evaluar();
    pasos.push({ id, nombre, estado: ok ? 'ok' : 'mal', detalle });
    if (!ok) corto = true;
  };

  control('lectura', () => qr ? { ok: true, detalle: 'JSON en Base64 dentro de la URL de ARCA.' } : { ok: false, detalle: errorLectura || 'No se pudo leer el QR.' });
  control('emisor', () => ({ ok: qr.cuit === reglas.cuitEmisor, detalle: qr.cuit === reglas.cuitEmisor ? `CUIT ${qr.cuit}` : `CUIT ${qr.cuit} no es de Cindy.` }));
  control('punto_venta', () => {
    const ok = participaPuntoDeVenta(qr.ptoVta, reglas), pv = String(qr.ptoVta).padStart(4, '0');
    return { ok, detalle: !ok ? `PV ${pv} no participa del programa.` : reglas.puntosDeVenta.length ? `PV ${pv} participa del programa.` : `PV ${pv} (participan todos).` };
  });
  control('existe', () => comprobante
    ? { ok: true, detalle: comprobante.sinVerificar ? `Sin consultar el sistema de gestión: se toman los datos del QR (${nombreComprobante(qr)}).` : `Encontrada: ${nombreComprobante(qr)}.` }
    : { ok: false, detalle: `No hay ningún comprobante ${nombreComprobante(qr)}. El QR puede ser inventado.` });
  control('coincide', () => {
    const ok = Math.abs(comprobante.importe - qr.importe) < 0.01 && String(comprobante.cae) === qr.codAut;
    return { ok, detalle: ok ? `Importe ${comprobante.importe}, CAE ${comprobante.cae}.` : `El QR dice ${qr.importe} y el sistema ${comprobante.importe}, o el CAE no coincide.` };
  });
  control('no_usada', () => usadaEn ? { ok: false, detalle: `Ya sumó puntos el ${usadaEn.toISOString()}.` } : { ok: true, detalle: 'Primera vez que se escanea.' });
  control('sin_nc', () => comprobante.tieneNotaCredito ? { ok: false, detalle: 'La factura tiene una devolución cargada.' } : { ok: true, detalle: 'Sin devoluciones.' });
  control('desde', () => !reglas.fechaDesde
    ? { ok: true, detalle: 'Suman todas las facturas, sin fecha de inicio.' }
    : qr.fecha >= reglas.fechaDesde
      ? { ok: true, detalle: `Emitida el ${qr.fecha}, desde el ${reglas.fechaDesde}.` }
      : { ok: false, detalle: `Emitida el ${qr.fecha}, antes del ${reglas.fechaDesde}.` });
  control('plazo', () => {
    const d = diasEntre(qr.fecha, hoy);
    const tope = reglas.diasParaEscanear;
    const dias = `Emitida hace ${d} día${d === 1 ? '' : 's'}`;
    if (d < 0) return { ok: false, detalle: `La fecha de la factura (${qr.fecha}) es posterior a hoy.` };
    return tope == null ? { ok: true, detalle: `${dias} (sin plazo).` } : { ok: d <= tope, detalle: `${dias} (plazo: ${tope}).` };
  });
  control('limite_diario', () => ({ ok: escaneosHoy < reglas.facturasPorDia, detalle: `${escaneosHoy} de ${reglas.facturasPorDia} facturas hoy.` }));

  const ok = pasos.every(p => p.estado === 'ok');
  const fallo = pasos.find(p => p.estado === 'mal');
  return {
    ok,
    pasos,
    puntos: ok ? puntosPorImporte(comprobante.importe, reglas) : 0,
    controlFallido: fallo?.id ?? null,
    mensaje: ok ? null : mensajeCliente(fallo.id)
  };
}
