// Lectura del QR de facturas de ARCA.
// Especificacion: https://www.arca.gob.ar/fe/qr/especificaciones.asp
// El QR es una URL https://www.arca.gob.ar/fe/qr/?p=<JSON en Base64>.
// No esta firmado: cualquiera puede generar uno, por eso despues se valida contra el sistema de gestion.

import { esFechaValida } from './fechas.js';

const TIPOS = {
  1: 'FA', 2: 'NDA', 3: 'NCA', 6: 'FB', 7: 'NDB', 8: 'NCB', 11: 'FC', 12: 'NDC', 13: 'NCC',
  51: 'FM', 201: 'FCEA', 206: 'FCEB', 211: 'FCEC'
};

export class QrInvalido extends Error {
  constructor(mensaje) { super(mensaje); this.name = 'QrInvalido'; }
}

function decodificarBase64(b64) {
  let s = b64.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  while (s.length % 4) s += '=';
  const binario = atob(s);
  const bytes = Uint8Array.from(binario, c => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

const entero = (v, campo) => {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
  if (!Number.isSafeInteger(n) || n < 0) throw new QrInvalido(`El campo "${campo}" del QR no es válido.`);
  return n;
};

/**
 * Convierte el texto leido por la camara en los datos del comprobante.
 * @param {string} texto
 * @returns {{ver:number, fecha:string, cuit:string, ptoVta:number, tipoCmp:number, nroCmp:number,
 *   importe:number, moneda:string, ctz:number, tipoDocRec:number|null, nroDocRec:string|null,
 *   tipoCodAut:'E'|'A', codAut:string}}
 */
export function leerQrArca(texto) {
  if (typeof texto !== 'string' || texto.length > 2000) throw new QrInvalido('No es un QR de factura de ARCA.');
  const m = texto.trim().match(/[?&]p=([^&\s#]+)/);
  if (!m) throw new QrInvalido('No es un QR de factura de ARCA (falta el parámetro p).');

  let j;
  try { j = JSON.parse(decodificarBase64(decodeURIComponent(m[1]))); }
  catch { throw new QrInvalido('El contenido del QR no se pudo decodificar.'); }
  if (!j || typeof j !== 'object') throw new QrInvalido('El contenido del QR no es válido.');

  if (!esFechaValida(j.fecha)) throw new QrInvalido('La fecha del QR no es válida.');
  const importe = Number(j.importe);
  if (!Number.isFinite(importe) || importe <= 0) throw new QrInvalido('El importe del QR no es válido.');
  const codAut = String(j.codAut ?? '');
  if (!/^\d{14}$/.test(codAut)) throw new QrInvalido('El código de autorización (CAE) del QR no es válido.');
  const tipoCodAut = j.tipoCodAut === 'A' ? 'A' : j.tipoCodAut === 'E' || j.tipoCodAut == null ? 'E' : null;
  if (!tipoCodAut) throw new QrInvalido('El tipo de autorización del QR no es válido.');

  return {
    ver: entero(j.ver ?? 1, 'ver'),
    fecha: j.fecha,
    cuit: String(entero(j.cuit, 'cuit')),
    ptoVta: entero(j.ptoVta, 'ptoVta'),
    tipoCmp: entero(j.tipoCmp, 'tipoCmp'),
    nroCmp: entero(j.nroCmp, 'nroCmp'),
    importe: Math.round(importe * 100) / 100,
    moneda: String(j.moneda ?? 'PES'),
    ctz: Number(j.ctz ?? 1),
    tipoDocRec: j.tipoDocRec == null ? null : entero(j.tipoDocRec, 'tipoDocRec'),
    nroDocRec: j.nroDocRec == null ? null : String(entero(j.nroDocRec, 'nroDocRec')),
    tipoCodAut,
    codAut
  };
}

/** Identificador unico del comprobante: un QR solo suma una vez. */
export const claveComprobante = c => `${c.cuit}-${c.ptoVta}-${c.tipoCmp}-${c.nroCmp}`;

/** Nombre legible, ej. "FB 0012-00004521". */
export const nombreComprobante = c =>
  `${TIPOS[c.tipoCmp] ?? 'Cbte ' + c.tipoCmp} ${String(c.ptoVta).padStart(4, '0')}-${String(c.nroCmp).padStart(8, '0')}`;

/** Arma el texto de un QR de ARCA (lo usan las pruebas y la demo). */
export function armarQrArca(datos) {
  const json = JSON.stringify(datos);
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  return 'https://www.arca.gob.ar/fe/qr/?p=' + b64;
}
