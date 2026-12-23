// Reglas configurables del programa. Viven en la base (tabla `reglas`), pero el dominio
// las valida y les da valores por defecto para que un dato roto no rompa el calculo.

import { esFechaValida } from './fechas.js';

export const REGLAS_POR_DEFECTO = Object.freeze({
  pesosPorPunto: 100,           // 1 punto cada $ 100: el 1 % de la compra ($ 500 = 5 puntos)
  diasParaEscanear: null,       // dias para cargar la factura desde que se emitio; null = sin limite
  fechaDesde: null,             // 'YYYY-MM-DD': solo suman las facturas emitidas desde ese dia; null = todas
  facturasPorDia: 3,            // maximo de facturas por cliente por dia
  minutosCodigo: 30,            // vigencia del codigo de canje
  puntosPorNumeroSorteo: 50,    // costo de un numero de sorteo
  cuitEmisor: '30714559261',    // Bags Store SRL
  puntosDeVenta: []             // puntos de venta que participan; vacio = todos
});

const positivo = (v, def) => (Number.isInteger(v) && v > 0 ? v : def);

export function crearReglas(datos = {}) {
  const d = REGLAS_POR_DEFECTO;
  return Object.freeze({
    pesosPorPunto: positivo(datos.pesosPorPunto, d.pesosPorPunto),
    diasParaEscanear: datos.diasParaEscanear === null ? null : positivo(datos.diasParaEscanear, d.diasParaEscanear),
    fechaDesde: esFechaValida(datos.fechaDesde) ? datos.fechaDesde : d.fechaDesde,
    facturasPorDia: positivo(datos.facturasPorDia, d.facturasPorDia),
    minutosCodigo: positivo(datos.minutosCodigo, d.minutosCodigo),
    puntosPorNumeroSorteo: positivo(datos.puntosPorNumeroSorteo, d.puntosPorNumeroSorteo),
    cuitEmisor: /^\d{11}$/.test(String(datos.cuitEmisor ?? '')) ? String(datos.cuitEmisor) : d.cuitEmisor,
    puntosDeVenta: Object.freeze(Array.isArray(datos.puntosDeVenta)
      ? datos.puntosDeVenta.filter(n => Number.isInteger(n) && n > 0)
      : [...d.puntosDeVenta])
  });
}

/** Si el punto de venta participa (lista vacia: participan todos). */
export const participaPuntoDeVenta = (ptoVta, reglas) => !reglas.puntosDeVenta.length || reglas.puntosDeVenta.includes(ptoVta);

/** Puntos que da un importe: el entero de abajo ($ 599 = 5 puntos con $ 100 por punto). */
export const puntosPorImporte = (importe, reglas) => Math.max(0, Math.floor(importe / reglas.pesosPorPunto));
