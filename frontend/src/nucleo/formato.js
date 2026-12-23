// Formatos para mostrar. Sin React ni red: funciones puras.

export const pesos = n => '$\u00a0' + Math.round(n).toLocaleString('es-AR');
/**
 * Que facturas suman, en palabras, segun las reglas: '' si suman todas,
 * o por ejemplo 'emitida desde el 24/12/2026' o 'dentro de los 7 días'.
 */
export function condicionFactura({ fechaDesde, diasParaEscanear } = {}) {
  const partes = [];
  if (fechaDesde) { const [a, m, d] = fechaDesde.split('-'); partes.push(`emitida desde el ${d}/${m}/${a}`); }
  if (diasParaEscanear) partes.push(`dentro de los ${diasParaEscanear} días`);
  return partes.join(' y ');
}

export const p2 = n => String(n).padStart(2, '0');
export const fechaCorta = t => new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
export const fechaHora = t => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} a las ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

/** Partes de una cuenta regresiva. */
export function partesRestantes(hasta, ahora = Date.now()) {
  let ms = Math.max(0, new Date(hasta) - ahora);
  return [[864e5, 'días'], [36e5, 'horas'], [6e4, 'min'], [1e3, 'seg']].map(([k, etiqueta]) => {
    const v = Math.floor(ms / k); ms -= v * k; return { valor: p2(v), etiqueta };
  });
}

export const iconoMovimiento = tipo => ({ factura: 'receipt', canje: 'ticket', sorteo: 'ticket', vencimiento: 'undo', devolucion: 'undo', ajuste: 'sliders', regalo: 'rewards' }[tipo] ?? 'receipt');

/** 2 -> 'x2', 1.5 -> 'x1,5' */
export const veces = n => 'x' + String(n).replace('.', ',');
/** 'YYYY-MM-DD' -> 'DD/MM' */
export const diaMes = d => { const [, m, dd] = String(d).split('-'); return `${dd}/${m}`; };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function estadoCodigo(c, ahora = Date.now()) {
  if (c.estado === 'usado') return { clase: 'used', texto: 'Usado en caja' };
  if (c.estado === 'vencido' || new Date(c.venceEn) < ahora) return { clase: 'exp', texto: 'Vencido, puntos devueltos' };
  const ms = new Date(c.venceEn) - ahora;
  const texto = ms >= 864e5 ? plural(Math.floor(ms / 864e5), 'día', 'días') : ms >= 36e5 ? plural(Math.floor(ms / 36e5), 'hora', 'horas') : plural(Math.max(1, Math.ceil(ms / 6e4)), 'minuto', 'minutos');
  return { clase: ms < 7 * 864e5 ? '' : 'ok', texto: 'Vence en ' + texto };
}
