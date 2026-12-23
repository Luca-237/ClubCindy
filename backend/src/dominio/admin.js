// Reglas del panel de administracion: validacion de lo que cargan los administradores.
// Funciones puras: no tocan la base ni la red.

import { ErrorDominio, CODIGOS } from './errores.js';
import { esFechaValida } from './fechas.js';

const invalido = (campo, mensaje) => new ErrorDominio(CODIGOS.DATOS_INVALIDOS, mensaje, { campo });
const texto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const entero = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** Usuario de un administrador: minusculas, numeros, punto, guion y guion bajo (3 a 40). */
export function normalizarUsuario(v) {
  const u = String(v ?? '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(u)) throw invalido('usuario', 'El usuario tiene que tener de 3 a 40 letras, números, puntos o guiones, sin espacios.');
  return u;
}

export function validarAdminNuevo({ usuario, nombre } = {}) {
  const n = texto(nombre, 60);
  if (!n) throw invalido('nombre', 'Completá el nombre.');
  return { usuario: normalizarUsuario(usuario), nombre: n };
}

/** Ajuste manual de puntos: entero distinto de 0 (hasta 1.000.000 por vez) y un motivo. */
export function validarAjuste({ puntos, motivo } = {}) {
  const p = entero(puntos);
  if (!Number.isInteger(p) || p === 0 || Math.abs(p) > 1_000_000) throw invalido('puntos', 'Poné una cantidad de puntos entera, positiva para dar o negativa para quitar.');
  const m = texto(motivo, 140);
  if (!m) throw invalido('motivo', 'Escribí el motivo: el cliente lo ve en sus movimientos.');
  return { puntos: p, motivo: m };
}

/** Premio del catalogo. En una edicion solo se validan los campos que llegan. */
export function validarPremio(datos = {}, { nuevo = false } = {}) {
  const out = {};
  if (nuevo || 'nombre' in datos) {
    out.nombre = texto(datos.nombre, 60);
    if (!out.nombre) throw invalido('nombre', 'Completá el nombre del premio.');
  }
  if ('descripcion' in datos) out.descripcion = texto(datos.descripcion, 160);
  if (nuevo || 'puntos' in datos) {
    out.puntos = entero(datos.puntos);
    if (!Number.isInteger(out.puntos) || out.puntos <= 0 || out.puntos > 10_000_000) throw invalido('puntos', 'Los puntos del premio tienen que ser un número entero mayor que 0.');
  }
  if ('activo' in datos) out.activo = datos.activo === true;
  if ('orden' in datos) {
    out.orden = entero(datos.orden);
    if (!Number.isInteger(out.orden)) throw invalido('orden', 'El orden tiene que ser un número entero.');
  }
  return out;
}

/** Identificador de un premio nuevo a partir del nombre ("20% de descuento" -> "20-de-descuento"). */
export function idDePremio(nombre, existentes = []) {
  const base = String(nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'premio';
  let id = base, n = 2;
  while (existentes.includes(id)) id = `${base}-${n++}`;
  return id;
}

/** Sorteo programado. La fecha llega como ISO con hora; tiene que ser futura. */
export function validarSorteo(datos = {}, { ahora, nuevo = false } = {}) {
  const out = {};
  if (nuevo || 'fecha' in datos) {
    const f = new Date(datos.fecha);
    if (!datos.fecha || Number.isNaN(f.getTime())) throw invalido('fecha', 'Elegí el día y la hora del sorteo.');
    if (ahora && f <= ahora) throw invalido('fecha', 'La fecha del sorteo tiene que ser futura.');
    out.fecha = f;
  }
  if (nuevo || 'premio' in datos) {
    out.premio = texto(datos.premio, 80);
    if (!out.premio) throw invalido('premio', 'Escribí el premio del sorteo.');
  }
  if ('descripcion' in datos) out.descripcion = texto(datos.descripcion, 200);
  return out;
}

/** Cambios de reglas desde el panel. El CUIT del emisor no se toca desde aca. */
export function validarCambioReglas(datos = {}) {
  const out = {};
  const positivo = (k, mensaje, max = 10_000_000) => {
    if (!(k in datos)) return;
    const v = entero(datos[k]);
    if (!Number.isInteger(v) || v <= 0 || v > max) throw invalido(k, mensaje);
    out[k] = v;
  };
  positivo('pesosPorPunto', 'Los pesos por punto tienen que ser un número entero mayor que 0.');
  positivo('puntosPorNumeroSorteo', 'El costo del número de sorteo tiene que ser un entero mayor que 0.');
  positivo('facturasPorDia', 'Las facturas por día tienen que ser un entero mayor que 0.', 100);
  positivo('minutosCodigo', 'La vigencia del código tiene que ser un entero de minutos mayor que 0.', 60 * 24 * 30);
  if ('diasParaEscanear' in datos) {
    const v = datos.diasParaEscanear;
    if (v === null || v === '') out.diasParaEscanear = null;
    else {
      const d = entero(v);
      if (!Number.isInteger(d) || d <= 0 || d > 3650) throw invalido('diasParaEscanear', 'El plazo es un número de días mayor que 0, o vacío para que no haya plazo.');
      out.diasParaEscanear = d;
    }
  }
  if ('fechaDesde' in datos) {
    const v = datos.fechaDesde;
    if (v === null || v === '') out.fechaDesde = null;
    else if (!esFechaValida(v)) throw invalido('fechaDesde', 'La fecha de inicio no es válida.');
    else out.fechaDesde = v;
  }
  if ('puntosDeVenta' in datos) {
    const lista = Array.isArray(datos.puntosDeVenta) ? datos.puntosDeVenta : String(datos.puntosDeVenta ?? '').split(/[\s,;]+/).filter(Boolean);
    const pv = lista.map(entero);
    if (pv.some(n => !Number.isInteger(n) || n <= 0 || n > 99999)) throw invalido('puntosDeVenta', 'Los puntos de venta son números separados por comas, o vacío para todos.');
    out.puntosDeVenta = [...new Set(pv)].sort((a, b) => a - b);
  }
  if (!Object.keys(out).length) throw invalido('reglas', 'No hay cambios para guardar.');
  return out;
}

// Sin letras ni numeros que se confundan al dictarla (I, l, O, 0, 1).
const ALFABETO_CLAVE = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Contraseña temporal de 10 caracteres para pasarle a un cliente o a un administrador nuevo. */
export function generarClaveTemporal(azar) {
  let c = '';
  for (let i = 0; i < 10; i++) c += ALFABETO_CLAVE[Math.floor(azar() * ALFABETO_CLAVE.length)];
  return c;
}
