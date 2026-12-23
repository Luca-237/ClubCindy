// Adaptador de entrada HTTP con estandares web (Request -> Response).
// Corre igual en Node (servidor.js) y en la Edge Function de Supabase (Deno).
// Traduce pedidos a casos de uso y errores a respuestas: no tiene reglas de negocio.

import { ErrorDominio, ErrorInfraestructura, CODIGOS } from '../dominio/errores.js';

const ESTADOS = {
  [CODIGOS.DATOS_INVALIDOS]: 400,
  [CODIGOS.NO_AUTORIZADO]: 401,
  [CODIGOS.CREDENCIALES_INVALIDAS]: 401,
  [CODIGOS.DEMASIADOS_INTENTOS]: 429,
  [CODIGOS.NO_REGISTRADO]: 403,
  [CODIGOS.NO_ENCONTRADO]: 404,
  [CODIGOS.PREMIO_INEXISTENTE]: 404,
  [CODIGOS.CODIGO_INEXISTENTE]: 404,
  [CODIGOS.YA_REGISTRADO]: 409,
  [CODIGOS.CODIGO_USADO]: 409,
  [CODIGOS.CODIGO_VENCIDO]: 410,
  [CODIGOS.SALDO_INSUFICIENTE]: 422
};
const MAX_CUERPO = 20 * 1024;

/** Comparacion en tiempo constante (para las claves de caja y gestion). */
function iguales(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

const portador = req => (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
const invalido = () => new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'El pedido no es válido.');

async function leerJson(req) {
  if (req.method === 'GET' || req.method === 'DELETE') return {};
  const texto = await req.text();
  if (texto.length > MAX_CUERPO) throw invalido();
  if (!texto.trim()) return {};
  try { const j = JSON.parse(texto); return j && typeof j === 'object' ? j : {}; } catch { throw invalido(); }
}

/**
 * @param {object} p
 * @param {ReturnType<import('../aplicacion/casos-de-uso.js').crearCasosDeUso>} p.casos
 * @param {{emitir:(authId:string)=>string, usuarioDeToken:(t:string)=>Promise<{authId:string}|null>}} p.identidad
 * @param {{cajaToken:string, gestionToken:string, origenesPermitidos:string[]}} p.config
 * @param {{bloqueado:(c:string)=>Promise<boolean>, fallo:(c:string)=>Promise<void>, limpiar:(c:string)=>Promise<void>}} p.intentos
 * @param {{error:Function}} [p.registro]
 * @returns {(req: Request, info?: {ip?: string}) => Promise<Response>}
 */
export function crearManejador({ casos, identidad, config, intentos, registro = console }) {
  const json = (estado, datos) => new Response(datos === undefined ? null : JSON.stringify(datos), {
    status: estado, headers: datos === undefined ? {} : { 'Content-Type': 'application/json; charset=utf-8' }
  });

  const cliente = async req => {
    const t = portador(req);
    const u = t ? await identidad.usuarioDeToken(t) : null;
    if (!u) throw new ErrorDominio(CODIGOS.NO_AUTORIZADO, 'Iniciá sesión para continuar.');
    return u.authId;
  };
  const conClave = (req, clave) => {
    const t = portador(req);
    if (!config[clave] || !t || !iguales(t, config[clave])) throw new ErrorDominio(CODIGOS.NO_AUTORIZADO, 'No autorizado.');
  };

  // [metodo, ruta, accion(ctx)] ; ctx = {req, cuerpo, p (parametros), ip}
  const RUTAS = [
    ['GET', '/salud', () => json(200, { ok: true })],

    // ---- Cliente ----
    ['POST', '/clientes', async ({ cuerpo }) => {
      const { authId, cliente: c } = await casos.registrar(cuerpo);
      return json(201, { token: identidad.emitir(authId), cliente: c });
    }],
    ['POST', '/sesiones', async ({ cuerpo, ip }) => {
      // Por celular (no depende de la IP, que se puede falsear) y, aparte, por IP.
      const cel = 'cel:' + String(cuerpo?.celular ?? '').replace(/\D/g, '');
      const dir = 'ip:' + ip;
      if (await intentos.bloqueado(cel, 5) || await intentos.bloqueado(dir, 30)) {
        throw new ErrorDominio(CODIGOS.DEMASIADOS_INTENTOS, 'Probaste muchas veces. Esperá 15 minutos y volvé a intentar.');
      }
      try {
        const { authId } = await casos.ingresar(cuerpo);
        await intentos.limpiar(cel);
        return json(200, { token: identidad.emitir(authId) });
      } catch (e) {
        if (e instanceof ErrorDominio && e.codigo === CODIGOS.CREDENCIALES_INVALIDAS) { await intentos.fallo(cel); await intentos.fallo(dir); }
        throw e;
      }
    }],
    ['PATCH', '/yo/contrasena', async ({ req, cuerpo }) => json(200, await casos.cambiarContrasena(await cliente(req), cuerpo))],
    ['GET', '/yo', async ({ req }) => json(200, await casos.resumen(await cliente(req)))],
    ['PATCH', '/yo/perfil', async ({ req, cuerpo }) => json(200, await casos.actualizarPerfil(await cliente(req), cuerpo))],
    ['PATCH', '/yo/avisos', async ({ req, cuerpo }) => json(200, await casos.actualizarAvisos(await cliente(req), cuerpo))],
    ['DELETE', '/yo', async ({ req }) => { await casos.darseDeBaja(await cliente(req)); return json(204); }],
    ['POST', '/escaneos', async ({ req, cuerpo }) => json(200, await casos.escanear(await cliente(req), String(cuerpo?.qr ?? '')))],
    ['GET', '/premios', async () => json(200, await casos.listarPremios())],
    ['POST', '/canjes', async ({ req, cuerpo }) => json(201, await casos.canjear(await cliente(req), String(cuerpo?.premioId ?? '')))],
    ['POST', '/sorteos/numeros', async ({ req }) => json(201, await casos.comprarNumeroSorteo(await cliente(req)))],

    // ---- Caja del local ----
    ['GET', /^\/caja\/codigos\/([^/]+)$/, async ({ req, p }) => { conClave(req, 'cajaToken'); return json(200, await casos.consultarCodigo(p[0])); }],
    ['POST', /^\/caja\/codigos\/([^/]+)\/aplicar$/, async ({ req, p }) => { conClave(req, 'cajaToken'); return json(200, await casos.aplicarCodigo(p[0])); }],

    // ---- Sistema de gestion ----
    ['POST', '/gestion/notas-credito', async ({ req, cuerpo: b }) => {
      conClave(req, 'gestionToken');
      const n = k => Number.isSafeInteger(Number(b[k])) && Number(b[k]) > 0 ? Number(b[k]) : null;
      if (!/^\d{11}$/.test(String(b.cuit)) || !n('ptoVta') || !n('tipoCmp') || !n('nroCmp')) throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'Faltan cuit, ptoVta, tipoCmp o nroCmp.');
      return json(200, await casos.registrarNotaCredito({ cuit: String(b.cuit), ptoVta: n('ptoVta'), tipoCmp: n('tipoCmp'), nroCmp: n('nroCmp') }));
    }]
  ];

  const buscar = (metodo, ruta) => {
    for (const [m, patron, accion] of RUTAS) {
      if (m !== metodo) continue;
      if (typeof patron === 'string') { if (patron === ruta) return { accion, p: [] }; continue; }
      const x = patron.exec(ruta);
      if (x) return { accion, p: x.slice(1).map(decodeURIComponent) };
    }
    return null;
  };

  function cors(req, res) {
    const o = req.headers.get('origin');
    if (o && config.origenesPermitidos.includes(o)) {
      res.headers.set('Access-Control-Allow-Origin', o);
      res.headers.set('Vary', 'Origin');
      res.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE');
      res.headers.set('Access-Control-Max-Age', '600');
    }
    return res;
  }

  return async function manejar(req, { ip = '' } = {}) {
    if (req.method === 'OPTIONS') return cors(req, new Response(null, { status: 204 }));
    // La ruta es lo que sigue a "/api" (en Supabase llega como /club/api/...).
    const camino = new URL(req.url).pathname;
    const i = camino.indexOf('/api/');
    const ruta = i >= 0 ? camino.slice(i + 4) : null;
    try {
      const r = ruta && buscar(req.method, ruta);
      if (!r) return cors(req, json(404, { error: { codigo: CODIGOS.NO_ENCONTRADO, mensaje: 'No existe.' } }));
      const cuerpo = await leerJson(req);
      return cors(req, await r.accion({ req, cuerpo, p: r.p, ip }));
    } catch (err) {
      if (err instanceof ErrorDominio) {
        return cors(req, json(ESTADOS[err.codigo] ?? 400, { error: { codigo: err.codigo, mensaje: err.message, ...err.extra } }));
      }
      const id = crypto.randomUUID().slice(0, 8);
      const infra = err instanceof ErrorInfraestructura;
      registro.error(`[${id}] ${req.method} ${camino}`, infra ? `${err.origen}:` : '', infra ? err.causa : err);
      return cors(req, json(infra ? 503 : 500, { error: {
        codigo: infra ? 'SERVICIO_NO_DISPONIBLE' : 'ERROR_INTERNO',
        mensaje: infra ? 'Ahora no podemos procesarlo. Probá de nuevo en un rato.' : 'Algo salió mal. Probá de nuevo.',
        id
      } }));
    }
  };
}
