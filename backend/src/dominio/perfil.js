// Datos del cliente: validacion y normalizacion del registro y del perfil.

import { ErrorDominio, CODIGOS } from './errores.js';
import { esFechaValida } from './fechas.js';

export const AVISOS_POR_DEFECTO = Object.freeze({ puntos: true, sorteos: true, codigos: true, promociones: false });

const invalido = (campo, mensaje) => new ErrorDominio(CODIGOS.DATOS_INVALIDOS, mensaje, { campo });
const texto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

/** Celular argentino: se guardan solo los numeros. */
export function normalizarCelular(v) {
  const n = String(v ?? '').replace(/\D/g, '');
  if (n.length < 8 || n.length > 15) throw invalido('celular', 'Revisá el celular: tiene que tener al menos 8 números.');
  return n;
}

export function validarRegistro({ nombre, celular, contrasena, aceptaTerminos }) {
  const n = texto(nombre, 60);
  if (!n) throw invalido('nombre', 'Completá tu nombre.');
  const cel = normalizarCelular(celular);
  const clave = validarContrasena(contrasena);
  if (aceptaTerminos !== true) throw invalido('aceptaTerminos', 'Para sumarte tenés que aceptar los términos del programa.');
  return { nombre: n, celular: cel, contrasena: clave };
}

/** Contraseña: de 8 a 72 caracteres, con al menos una letra y un número. No se recorta ni se cambia. */
export function validarContrasena(v, campo = 'contrasena') {
  const c = typeof v === 'string' ? v : '';
  if (c.length < 8) throw invalido(campo, 'La contraseña tiene que tener al menos 8 caracteres.');
  if (c.length > 72) throw invalido(campo, 'La contraseña puede tener hasta 72 caracteres.');
  if (!/\p{L}/u.test(c) || !/\d/.test(c)) throw invalido(campo, 'La contraseña tiene que tener letras y números.');
  return c;
}

/**
 * Valida un cambio de perfil. Solo toca los campos presentes.
 * @returns {object} campos normalizados
 */
export function validarPerfil(datos, { hoy } = {}) {
  const out = {};
  if ('nombre' in datos) {
    out.nombre = texto(datos.nombre, 60);
    if (!out.nombre) throw invalido('nombre', 'Completá tu nombre.');
  }
  if ('apellido' in datos) out.apellido = texto(datos.apellido, 60) || null;
  if ('celular' in datos) out.celular = normalizarCelular(datos.celular);
  if ('email' in datos) {
    const e = texto(datos.email, 120).toLowerCase();
    if (e && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw invalido('email', 'El email no parece válido.');
    out.email = e || null;
  }
  if ('dniCuit' in datos) {
    const d = String(datos.dniCuit ?? '').replace(/\D/g, '');
    if (d && ![7, 8, 11].includes(d.length)) throw invalido('dniCuit', 'El DNI tiene 7 u 8 números y el CUIT 11.');
    out.dniCuit = d || null;
  }
  if ('nacimiento' in datos) {
    const f = datos.nacimiento || null;
    if (f && (!esFechaValida(f) || (hoy && f > hoy) || f < '1900-01-01')) throw invalido('nacimiento', 'La fecha de nacimiento no es válida.');
    out.nacimiento = f;
  }
  return out;
}

export function validarAvisos(datos) {
  const out = {};
  for (const k of Object.keys(AVISOS_POR_DEFECTO)) if (k in datos) {
    if (typeof datos[k] !== 'boolean') throw invalido(k, 'Valor de aviso inválido.');
    out[k] = datos[k];
  }
  return out;
}
