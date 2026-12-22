// Reglas configurables del programa. Viven en la base (tabla `reglas`), pero el dominio
// las valida y les da valores por defecto para que un dato roto no rompa el calculo.

export const REGLAS_POR_DEFECTO = Object.freeze({
  pesosPorPunto: 1000,          // 1 punto cada $ 1.000
  diasParaEscanear: 7,          // la factura se carga dentro de los 7 dias
  facturasPorDia: 3,            // maximo de facturas por cliente por dia
  minutosCodigo: 30,            // vigencia del codigo de canje
  puntosPorNumeroSorteo: 50,    // costo de un numero de sorteo
  cuitEmisor: '30714559261',    // Bags Store SRL
  puntosDeVenta: [12]           // puntos de venta que participan (ejemplo)
});

const positivo = (v, def) => (Number.isInteger(v) && v > 0 ? v : def);

export function crearReglas(datos = {}) {
  const d = REGLAS_POR_DEFECTO;
  return Object.freeze({
    pesosPorPunto: positivo(datos.pesosPorPunto, d.pesosPorPunto),
    diasParaEscanear: positivo(datos.diasParaEscanear, d.diasParaEscanear),
    facturasPorDia: positivo(datos.facturasPorDia, d.facturasPorDia),
    minutosCodigo: positivo(datos.minutosCodigo, d.minutosCodigo),
    puntosPorNumeroSorteo: positivo(datos.puntosPorNumeroSorteo, d.puntosPorNumeroSorteo),
    cuitEmisor: /^\d{11}$/.test(String(datos.cuitEmisor ?? '')) ? String(datos.cuitEmisor) : d.cuitEmisor,
    puntosDeVenta: Array.isArray(datos.puntosDeVenta) && datos.puntosDeVenta.length
      ? Object.freeze(datos.puntosDeVenta.filter(n => Number.isInteger(n) && n > 0))
      : d.puntosDeVenta
  });
}

/** Puntos que da un importe. */
export const puntosPorImporte = (importe, reglas) => Math.max(0, Math.floor(importe / reglas.pesosPorPunto));
