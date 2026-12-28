// Conexion del panel con la API (/api/admin/...). La sesion del administrador vive en
// sessionStorage: se cierra sola al cerrar la pestaña y no se mezcla con la del cliente.

import { ErrorClub } from '../nucleo/puerto-club.js';

const CLAVE = 'club-admin-sesion';
const leer = () => { try { return sessionStorage.getItem(CLAVE); } catch { return null; } };
const guardar = t => { try { t ? sessionStorage.setItem(CLAVE, t) : sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } };

const FECHA = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
const conFechas = o => {
  if (Array.isArray(o)) return o.map(conFechas);
  if (o && typeof o === 'object') {
    const r = {};
    for (const [k, v] of Object.entries(o)) r[k] = typeof v === 'string' && FECHA.test(v) && /(En|fecha|Ingreso)$/.test(k) ? new Date(v) : conFechas(v);
    return r;
  }
  return o;
};

export function crearApiAdmin({ base, alVencer }) {
  let token = leer();
  async function pedir(metodo, ruta, cuerpo) {
    let r;
    try {
      r = await fetch(base + '/admin' + ruta, {
        method: metodo,
        headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
      });
    } catch {
      throw new ErrorClub('SIN_CONEXION', 'No hay conexión. Revisá internet y probá de nuevo.');
    }
    let datos = null;
    try { datos = await r.json(); } catch { /* sin cuerpo */ }
    if (!r.ok) {
      const e = datos?.error ?? {};
      if (r.status === 401 && ruta !== '/sesiones') { token = null; guardar(null); alVencer?.(); }
      throw new ErrorClub(e.codigo ?? 'ERROR_' + r.status, e.mensaje ?? 'Algo salió mal. Probá de nuevo.', e);
    }
    return conFechas(datos);
  }
  const q = o => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString(); return s ? '?' + s : ''; };
  const id = v => encodeURIComponent(v);

  return {
    tieneSesion: () => Boolean(token),
    async ingresar(usuario, contrasena) { const r = await pedir('POST', '/sesiones', { usuario, contrasena }); token = r.token; guardar(token); },
    salir() { token = null; guardar(null); },
    yo: () => pedir('GET', '/yo'),
    cambiarMiContrasena: (actual, nueva) => pedir('PATCH', '/yo/contrasena', { actual, nueva }),

    buscarClientes: texto => pedir('GET', '/clientes' + q({ q: texto })),
    detalleCliente: c => pedir('GET', '/clientes/' + id(c)),
    ajustarPuntos: (c, puntos, motivo) => pedir('POST', `/clientes/${id(c)}/ajustes`, { puntos, motivo }),
    claveTemporalCliente: c => pedir('POST', `/clientes/${id(c)}/clave-temporal`),

    listarCodigos: (estado, texto) => pedir('GET', '/codigos' + q({ estado, q: texto })),
    consultarCodigo: c => pedir('GET', '/codigos/' + id(c)),
    aplicarCodigo: c => pedir('POST', `/codigos/${id(c)}/aplicar`),

    listarPremios: () => pedir('GET', '/premios'),
    crearPremio: d => pedir('POST', '/premios', d),
    actualizarPremio: (p, d) => pedir('PATCH', '/premios/' + id(p), d),

    listarSorteos: () => pedir('GET', '/sorteos'),
    crearSorteo: d => pedir('POST', '/sorteos', d),
    actualizarSorteo: (s, d) => pedir('PATCH', '/sorteos/' + s, d),
    cancelarSorteo: s => pedir('POST', `/sorteos/${s}/cancelar`),
    sortear: s => pedir('POST', `/sorteos/${s}/sortear`),

    obtenerReglas: () => pedir('GET', '/reglas'),
    actualizarReglas: d => pedir('PATCH', '/reglas', d),

    listarAdmins: () => pedir('GET', '/admins'),
    crearAdmin: d => pedir('POST', '/admins', d),
    actualizarAdmin: (a, d) => pedir('PATCH', '/admins/' + id(a), d),
    listarAcciones: () => pedir('GET', '/acciones'),

    listarNotificaciones: () => pedir('GET', '/notificaciones'),
    alcanceNotificacion: (tipo, cliente) => pedir('GET', '/notificaciones/alcance' + q({ tipo, cliente })),
    enviarNotificacion: d => pedir('POST', '/notificaciones', d),

    listarCampanas: () => pedir('GET', '/campanas'),
    crearCampana: d => pedir('POST', '/campanas', d),
    actualizarCampana: (c, d) => pedir('PATCH', '/campanas/' + c, d),
    listarVitrina: () => pedir('GET', '/vitrina'),
    buscarCatalogo: texto => pedir('GET', '/catalogo?q=' + encodeURIComponent(texto)),
    crearVitrina: d => pedir('POST', '/vitrina', d),
    actualizarVitrina: (v, d) => pedir('PATCH', '/vitrina/' + v, d),
    resultadosEncuesta: () => pedir('GET', '/encuesta'),
    listarPreguntas: () => pedir('GET', '/encuesta/preguntas'),
    crearPregunta: d => pedir('POST', '/encuesta/preguntas', d),
    actualizarPregunta: (p, d) => pedir('PATCH', '/encuesta/preguntas/' + p, d),
    metricas: dias => pedir('GET', '/metricas' + q({ dias }))
  };
}
