// Herramientas de retencion: campañas de puntos, vitrina, encuesta y fechas de cumpleaños.
// Funciones puras: validan lo que carga el panel o responde el cliente.

import { ErrorDominio, CODIGOS } from './errores.js';
import { esFechaValida } from './fechas.js';
import { urlImagen } from './admin.js';

const invalido = (campo, mensaje) => new ErrorDominio(CODIGOS.DATOS_INVALIDOS, mensaje, { campo });
const texto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const entero = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** Campaña: nombre, rango de dias (fechas de Argentina, incluidas) y multiplicador (> 1, hasta 10). */
export function validarCampana(datos = {}, { nuevo = false } = {}) {
  const out = {};
  if (nuevo || 'nombre' in datos) {
    out.nombre = texto(datos.nombre, 60);
    if (!out.nombre) throw invalido('nombre', 'Poné un nombre a la campaña (ej. Vuelta al cole).');
  }
  for (const k of ['desde', 'hasta']) if (nuevo || k in datos) {
    if (!esFechaValida(datos[k])) throw invalido(k, k === 'desde' ? 'Elegí el día de inicio.' : 'Elegí el último día.');
    out[k] = datos[k];
  }
  if (out.desde && out.hasta && out.hasta < out.desde) throw invalido('hasta', 'El último día no puede ser anterior al inicio.');
  if (nuevo || 'multiplicador' in datos) {
    const m = Number(String(datos.multiplicador ?? '').replace(',', '.'));
    if (!Number.isFinite(m) || m <= 1 || m > 10 || Math.abs(Math.round(m * 100) - m * 100) > 1e-6) throw invalido('multiplicador', 'El multiplicador tiene que ser mayor que 1 y hasta 10 (ej. 2 para puntos dobles).');
    out.multiplicador = m;
  }
  if ('activa' in datos) out.activa = datos.activa === true;
  return out;
}

/** Mayor multiplicador de las campañas activas que incluyen ese dia ('YYYY-MM-DD'). 1 si no hay. */
export function multiplicadorDelDia(campanas, dia) {
  return campanas.filter(c => c.activa && c.desde <= dia && dia <= c.hasta).reduce((m, c) => Math.max(m, c.multiplicador), 1);
}

export function validarVitrina(datos = {}, { nuevo = false, fotoAparte = false } = {}) {
  const out = {};
  if (nuevo || 'titulo' in datos) {
    out.titulo = texto(datos.titulo, 80);
    if (!out.titulo) throw invalido('titulo', 'Completá el título del producto.');
  }
  if (!fotoAparte && (nuevo || 'foto' in datos)) out.foto = urlImagen(datos.foto, 'foto', { obligatoria: true });
  if ('marca' in datos) out.marca = texto(datos.marca, 40) || null;
  if ('nuevo' in datos) out.nuevo = datos.nuevo === true;
  if ('activo' in datos) out.activo = datos.activo === true;
  if ('orden' in datos) {
    out.orden = entero(datos.orden);
    if (!Number.isInteger(out.orden)) throw invalido('orden', 'El orden tiene que ser un número entero.');
  }
  return out;
}

export const TIPOS_PREGUNTA = ['estrellas', 'opciones', 'texto'];

export function validarPregunta(datos = {}, { nuevo = false } = {}) {
  const out = {};
  if (nuevo || 'texto' in datos) {
    out.texto = texto(datos.texto, 140);
    if (!out.texto) throw invalido('texto', 'Escribí la pregunta.');
  }
  if (nuevo || 'tipo' in datos) {
    if (!TIPOS_PREGUNTA.includes(datos.tipo)) throw invalido('tipo', 'Elegí el tipo de respuesta.');
    out.tipo = datos.tipo;
  }
  if ('opciones' in datos || out.tipo === 'opciones') {
    const l = (Array.isArray(datos.opciones) ? datos.opciones : String(datos.opciones ?? '').split('\n')).map(o => texto(o, 60)).filter(Boolean);
    if (out.tipo === 'opciones' && l.length < 2) throw invalido('opciones', 'Poné al menos dos opciones, una por renglón.');
    if (l.length > 8) throw invalido('opciones', 'Hasta 8 opciones.');
    out.opciones = [...new Set(l)];
  }
  if ('activa' in datos) out.activa = datos.activa === true;
  if ('orden' in datos) {
    out.orden = entero(datos.orden);
    if (!Number.isInteger(out.orden)) throw invalido('orden', 'El orden tiene que ser un número entero.');
  }
  return out;
}

/**
 * Respuestas del cliente contra las preguntas activas. Hay que contestar todas las de estrellas y opciones;
 * las de texto son opcionales. Devuelve [{pregunta, texto, valor}].
 */
export function validarRespuestas(preguntas, respuestas = {}) {
  const r = respuestas && typeof respuestas === 'object' ? respuestas : {};
  return preguntas.map(p => {
    const v = r[p.id] ?? r[String(p.id)];
    if (p.tipo === 'estrellas') {
      const n = entero(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) throw invalido('p' + p.id, 'Elegí de 1 a 5 estrellas en: ' + p.texto);
      return { pregunta: p.id, texto: p.texto, valor: n };
    }
    if (p.tipo === 'opciones') {
      if (!p.opciones.includes(v)) throw invalido('p' + p.id, 'Elegí una opción en: ' + p.texto);
      return { pregunta: p.id, texto: p.texto, valor: v };
    }
    return { pregunta: p.id, texto: p.texto, valor: String(v ?? '').trim().slice(0, 300) };
  });
}

/**
 * Cumpleaños de hoy en Argentina: {mes, dia, anio}. Los nacidos el 29/02 festejan el 28/02 en años no bisiestos
 * (eso lo resuelve la consulta). `hoy` es 'YYYY-MM-DD'.
 */
export function partesDia(hoy) {
  const [anio, mes, dia] = hoy.split('-').map(Number);
  return { anio, mes, dia };
}
export const esBisiesto = a => a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);

/** Si hoy es su cumpleaños (para el adaptador en memoria; en la base lo hace la consulta). */
export function cumpleHoy(nacimiento, hoy) {
  if (!nacimiento) return false;
  const [, m, d] = nacimiento.split('-').map(Number);
  const { anio, mes, dia } = partesDia(hoy);
  return (m === mes && d === dia) || (m === 2 && d === 29 && mes === 2 && dia === 28 && !esBisiesto(anio));
}

/** Dias de anticipacion con que hay que cargar la fecha de nacimiento para recibir el regalo ese año. */
export const DIAS_ANTICIPACION_CUMPLE = 30;
