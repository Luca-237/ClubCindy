// Adaptador de entrada HTTP. Traduce pedidos a casos de uso y errores a respuestas.
// No tiene reglas de negocio: si algo se decide aca, esta en el lugar equivocado.

import express from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { ErrorDominio, ErrorInfraestructura, CODIGOS } from '../dominio/errores.js';
import { crearLimitador } from './limitador.js';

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

const iguales = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * @param {object} p
 * @param {ReturnType<import('../aplicacion/casos-de-uso.js').crearCasosDeUso>} p.casos
 * @param {{emitir:(authId:string)=>string, usuarioDeToken:(t:string)=>Promise<{authId:string}|null>}} p.identidad  sesiones
 * @param {{cajaToken:string, gestionToken:string, origenesPermitidos:string[]}} p.config
 * @param {{error:Function, info:Function}} [p.registro]
 */
export function crearApp({ casos, identidad, config, registro = console, limitador = crearLimitador(), limitadorIp = crearLimitador({ maximo: 30 }) }) {
  const app = express();
  app.set('trust proxy', 'loopback'); // detras de nginx en el VPS: la IP real viene en X-Forwarded-For
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));

  // CORS solo para los origenes configurados (el frontend).
  app.use((req, res, next) => {
    const o = req.headers.origin;
    if (o && config.origenesPermitidos.includes(o)) {
      res.set('Access-Control-Allow-Origin', o);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  const envolver = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  const conCliente = async (req, _res, next) => {
    try {
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const u = token ? await identidad.usuarioDeToken(token) : null;
      if (!u) throw new ErrorDominio(CODIGOS.NO_AUTORIZADO, 'Iniciá sesión para continuar.');
      req.authId = u.authId;
      next();
    } catch (e) { next(e); }
  };

  const conToken = clave => (req, _res, next) => {
    const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!config[clave] || !t || !iguales(t, config[clave])) return next(new ErrorDominio(CODIGOS.NO_AUTORIZADO, 'No autorizado.'));
    next();
  };

  const r = express.Router();

  r.get('/salud', (_req, res) => res.json({ ok: true }));

  // ---- Cliente ----
  r.post('/clientes', envolver(async (req, res) => {
    const { authId, cliente } = await casos.registrar(req.body ?? {});
    res.status(201).json({ token: identidad.emitir(authId), cliente });
  }));
  r.post('/sesiones', envolver(async (req, res) => {
    const clave = req.ip + '|' + String(req.body?.celular ?? '').replace(/\D/g, '');
    if (limitador.bloqueado(clave) || limitadorIp.bloqueado(req.ip)) {
      throw new ErrorDominio(CODIGOS.DEMASIADOS_INTENTOS, 'Probaste muchas veces. Esperá 15 minutos y volvé a intentar.');
    }
    try {
      const { authId } = await casos.ingresar(req.body ?? {});
      limitador.limpiar(clave);
      res.json({ token: identidad.emitir(authId) });
    } catch (e) {
      if (e instanceof ErrorDominio && e.codigo === CODIGOS.CREDENCIALES_INVALIDAS) { limitador.fallo(clave); limitadorIp.fallo(req.ip); }
      throw e;
    }
  }));
  r.patch('/yo/contrasena', conCliente, envolver(async (req, res) => res.json(await casos.cambiarContrasena(req.authId, req.body ?? {}))));
  r.get('/yo', conCliente, envolver(async (req, res) => res.json(await casos.resumen(req.authId))));
  r.patch('/yo/perfil', conCliente, envolver(async (req, res) => res.json(await casos.actualizarPerfil(req.authId, req.body ?? {}))));
  r.patch('/yo/avisos', conCliente, envolver(async (req, res) => res.json(await casos.actualizarAvisos(req.authId, req.body ?? {}))));
  r.delete('/yo', conCliente, envolver(async (req, res) => { await casos.darseDeBaja(req.authId); res.sendStatus(204); }));
  r.post('/escaneos', conCliente, envolver(async (req, res) => res.json(await casos.escanear(req.authId, String(req.body?.qr ?? '')))));
  r.get('/premios', envolver(async (_req, res) => res.json(await casos.listarPremios())));
  r.post('/canjes', conCliente, envolver(async (req, res) => res.status(201).json(await casos.canjear(req.authId, String(req.body?.premioId ?? '')))));
  r.post('/sorteos/numeros', conCliente, envolver(async (req, res) => res.status(201).json(await casos.comprarNumeroSorteo(req.authId))));

  // ---- Caja del local ----
  r.get('/caja/codigos/:codigo', conToken('cajaToken'), envolver(async (req, res) => res.json(await casos.consultarCodigo(req.params.codigo))));
  r.post('/caja/codigos/:codigo/aplicar', conToken('cajaToken'), envolver(async (req, res) => res.json(await casos.aplicarCodigo(req.params.codigo))));

  // ---- Sistema de gestion ----
  r.post('/gestion/notas-credito', conToken('gestionToken'), envolver(async (req, res) => {
    const b = req.body ?? {};
    const n = k => Number.isSafeInteger(Number(b[k])) && Number(b[k]) > 0 ? Number(b[k]) : null;
    if (!/^\d{11}$/.test(String(b.cuit)) || !n('ptoVta') || !n('tipoCmp') || !n('nroCmp')) throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'Faltan cuit, ptoVta, tipoCmp o nroCmp.');
    res.json(await casos.registrarNotaCredito({ cuit: String(b.cuit), ptoVta: n('ptoVta'), tipoCmp: n('tipoCmp'), nroCmp: n('nroCmp') }));
  }));

  app.use('/api', r);
  app.use((_req, res) => res.status(404).json({ error: { codigo: CODIGOS.NO_ENCONTRADO, mensaje: 'No existe.' } }));

  // Manejo de errores: el dominio se muestra, lo demas se registra con un id y se oculta.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof ErrorDominio) {
      return res.status(ESTADOS[err.codigo] ?? 400).json({ error: { codigo: err.codigo, mensaje: err.message, ...err.extra } });
    }
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      return res.status(400).json({ error: { codigo: CODIGOS.DATOS_INVALIDOS, mensaje: 'El pedido no es válido.' } });
    }
    const id = randomUUID().slice(0, 8);
    const infra = err instanceof ErrorInfraestructura;
    registro.error(`[${id}] ${req.method} ${req.originalUrl}`, infra ? `${err.origen}:` : '', infra ? err.causa : err);
    res.status(infra ? 503 : 500).json({ error: {
      codigo: infra ? 'SERVICIO_NO_DISPONIBLE' : 'ERROR_INTERNO',
      mensaje: infra ? 'Ahora no podemos procesarlo. Probá de nuevo en un rato.' : 'Algo salió mal. Probá de nuevo.',
      id
    } });
  });

  return app;
}
