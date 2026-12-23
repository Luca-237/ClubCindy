// Codigos de canje y numeros de sorteo.

// Sin I, O, 0 ni 1 para que no se confundan al dictarlos en la caja.
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** @param {() => number} azar  numero en [0, 1) */
export function generarCodigoCanje(azar) {
  let c = '';
  for (let i = 0; i < 6; i++) c += ALFABETO[Math.floor(azar() * ALFABETO.length)];
  return c;
}

export const normalizarCodigo = c => String(c ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
export const esCodigoValido = c => /^[A-HJ-NP-Z2-9]{6}$/.test(c);

export const vencimientoCodigo = (ahora, reglas) => new Date(ahora.getTime() + reglas.diasCodigo * 86_400_000);

/** Numero de sorteo de 4 cifras, '0001' a '9999'. */
export const generarNumeroSorteo = azar => String(Math.floor(azar() * 9999) + 1).padStart(4, '0');

/**
 * Fecha del proximo sorteo: ultimo dia del mes a las 20:00 de Argentina (23:00 UTC).
 * Si ya paso, el del mes siguiente.
 */
export function proximoSorteo(ahora) {
  const ar = new Date(ahora.getTime() - 3 * 3600_000);
  const y = ar.getUTCFullYear(), m = ar.getUTCMonth();
  let d = new Date(Date.UTC(y, m + 1, 0, 23, 0, 0));
  if (d <= ahora) d = new Date(Date.UTC(y, m + 2, 0, 23, 0, 0));
  return d;
}

/** Premio al que apunta el cliente: el primero que todavia no alcanza, o el mas caro. */
export function proximoPremio(premios, saldo) {
  const orden = [...premios].sort((a, b) => a.puntos - b.puntos);
  return orden.find(p => p.puntos > saldo) ?? orden[orden.length - 1] ?? null;
}
