// Fechas en hora de Argentina (UTC-3, sin horario de verano).
// El dominio no lee el reloj: siempre recibe "ahora" desde afuera.

const OFFSET_MS = -3 * 60 * 60 * 1000;

/** 'YYYY-MM-DD' del dia en Argentina para un instante dado. */
export function diaArgentina(instante) {
  return new Date(instante.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Instante UTC en que empieza el dia argentino de `instante`. */
export function inicioDiaArgentina(instante) {
  return new Date(Date.parse(diaArgentina(instante) + 'T00:00:00Z') - OFFSET_MS);
}

/** Dias corridos entre dos fechas 'YYYY-MM-DD' (b - a). */
export function diasEntre(a, b) {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
}

export function esFechaValida(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T12:00:00Z'))
    && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
}
