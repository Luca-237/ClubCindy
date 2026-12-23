// Adaptador HTTP del puerto del club. Convierte respuestas y fallas de red en ErrorClub,
// asi las pantallas siempre reciben el mismo tipo de error con un mensaje para mostrar.

import { ErrorClub } from '../nucleo/puerto-club.js';

const fechas = o => {
  if (Array.isArray(o)) return o.map(fechas);
  if (o && typeof o === 'object') {
    const r = {};
    for (const [k, v] of Object.entries(o)) r[k] = typeof v === 'string' && /(En|fecha|venceEn|sorteo)$/.test(k) && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : fechas(v);
    return r;
  }
  return o;
};

/**
 * @param {object} p
 * @param {string} p.base                 URL base de la API (ej. '/api')
 * @param {{token:()=>Promise<string|null>, guardar:(t:string)=>Promise<void>}} p.sesion  donde vive el token
 */
export function crearClubHttp({ base, sesion }) {
  const token = () => sesion.token();
  async function pedir(metodo, ruta, cuerpo) {
    const t = await token();
    let r;
    try {
      r = await fetch(base + ruta, {
        method: metodo,
        headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
      });
    } catch {
      throw new ErrorClub('SIN_CONEXION', 'No hay conexión. Revisá tu internet y probá de nuevo.');
    }
    if (r.status === 204) return null;
    let datos = null;
    try { datos = await r.json(); } catch { /* respuesta sin JSON */ }
    if (!r.ok) {
      const e = datos?.error ?? {};
      throw new ErrorClub(e.codigo ?? 'ERROR_' + r.status, e.mensaje ?? 'Algo salió mal. Probá de nuevo.', e);
    }
    return fechas(datos);
  }

  return {
    /** Alta con contraseña: deja la sesion abierta. */
    async registrar(datos) { const r = await pedir('POST', '/clientes', datos); await sesion.guardar(r.token); return r.cliente; },
    /** Ingreso con DNI y contraseña: deja la sesion abierta. */
    async ingresar(datos) { const r = await pedir('POST', '/sesiones', datos); await sesion.guardar(r.token); },
    cambiarContrasena: datos => pedir('PATCH', '/yo/contrasena', datos),
    resumen: () => pedir('GET', '/yo'),
    premios: () => pedir('GET', '/premios'),
    escanear: qr => pedir('POST', '/escaneos', { qr }),
    canjear: premioId => pedir('POST', '/canjes', { premioId }),
    comprarNumero: () => pedir('POST', '/sorteos/numeros'),
    actualizarPerfil: datos => pedir('PATCH', '/yo/perfil', datos),
    actualizarAvisos: datos => pedir('PATCH', '/yo/avisos', datos),
    darseDeBaja: () => pedir('DELETE', '/yo'),
    notificaciones: () => pedir('GET', '/yo/notificaciones'),
    marcarLeidas: () => pedir('POST', '/yo/notificaciones/leidas'),
    clavePush: () => pedir('GET', '/push/clave'),
    suscribirPush: suscripcion => pedir('POST', '/yo/push', suscripcion),
    desuscribirPush: endpoint => pedir('POST', '/yo/push/baja', { endpoint }),
    vitrina: () => pedir('GET', '/vitrina'),
    encuesta: () => pedir('GET', '/yo/encuesta'),
    responderEncuesta: respuestas => pedir('POST', '/yo/encuesta', { respuestas }),
    descartarEncuesta: () => pedir('POST', '/yo/encuesta/descartar'),
    premioVisto: sorteoId => pedir('POST', `/yo/sorteos/${sorteoId}/visto`)
  };
}
