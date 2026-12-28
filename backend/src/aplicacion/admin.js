// Casos de uso del panel de administracion. Cada accion que cambia algo queda registrada
// (quien, que y a que cliente) en el historial de acciones.

import { ErrorDominio, CODIGOS } from '../dominio/errores.js';
import { crearReglas } from '../dominio/reglas.js';
import { normalizarCodigo, esCodigoValido } from '../dominio/canje.js';
import { validarContrasena } from '../dominio/perfil.js';
import {
  normalizarUsuario, validarAdminNuevo, validarAjuste, validarPremio, idDePremio,
  validarSorteo, validarCambioReglas, generarClaveTemporal
} from '../dominio/admin.js';
import { validarNotificacion } from '../dominio/notificaciones.js';
import { validarCampana, validarVitrina, validarPregunta } from '../dominio/retencion.js';
import { crearAvisador } from './avisos.js';
import { CatalogoSinAcceso } from './puertos.js';

const noEncontrado = que => new ErrorDominio(CODIGOS.NO_ENCONTRADO, `No existe ${que}.`);
const conflicto = mensaje => new ErrorDominio(CODIGOS.CONFLICTO, mensaje);
const sinClave = ({ claveHash, ...a }) => a; // eslint-disable-line no-unused-vars

export function crearCasosAdmin({ admin, sorteos, clientes, cuentas, consultas, reglas, notificaciones, suscripciones, push,
  campanas, vitrina, encuesta, metricas, catalogo, archivos, credenciales, reloj, azar }) {
  const avisar = crearAvisador({ notificaciones, suscripciones, push, reloj });
  const azarFn = () => azar.siguiente();
  const leerReglas = async () => crearReglas(await reglas.obtener());

  async function adminActivo(adminId) {
    const a = await admin.adminPorId(adminId);
    if (!a || !a.activo) throw new ErrorDominio(CODIGOS.NO_AUTORIZADO, 'Iniciá sesión para continuar.');
    return a;
  }
  async function clienteDe(id) {
    const c = await clientes.porId(id);
    if (!c) throw noEncontrado('ese cliente');
    return c;
  }
  // Catalogo de Odoo: si no hay acceso, un mensaje claro para el administrador en vez de un error generico.
  const SIN_ACCESO = {
    'sin-clave': 'Falta conectar Odoo: cargá la clave con deploy\\subir-funcion.ps1 -ClaveOdoo.',
    clave: 'Odoo no aceptó la clave (puede haber vencido). Generá una nueva y cargala con deploy\\subir-funcion.ps1 -ClaveOdoo.'
  };
  async function deCatalogo(promesa) {
    try { return await promesa; } catch (e) {
      if (e instanceof CatalogoSinAcceso) throw new ErrorDominio(CODIGOS.CATALOGO_SIN_ACCESO, SIN_ACCESO[e.motivo] ?? SIN_ACCESO.clave);
      throw e;
    }
  }
  const EXTENSION = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
  /** Copia la foto del producto de Odoo a los archivos publicos y devuelve su direccion. */
  async function fotoDeCatalogo(catalogoId) {
    const id = Number(catalogoId);
    if (!Number.isInteger(id) || id <= 0) throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'Elegí un producto del catálogo.', { campo: 'catalogoId' });
    const img = await deCatalogo(catalogo.imagen(id));
    if (!img || !EXTENSION[img.tipo]) throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'Ese producto de Odoo no tiene una foto que se pueda usar.', { campo: 'catalogoId' });
    return archivos.subirImagen({ nombre: `odoo-${id}-${reloj.ahora().getTime()}.${EXTENSION[img.tipo]}`, datos: img.datos, tipo: img.tipo });
  }
  const anotar = (a, accion, detalle = {}, clienteId = null) =>
    admin.registrarAccion({ adminId: a.id, accion, clienteId, detalle, ahora: reloj.ahora() });

  return {
    // ---- Sesion ----

    /** Ingreso al panel. Mismo error si el usuario no existe, esta desactivado o la clave no es. */
    async ingresar({ usuario, contrasena } = {}) {
      const malo = () => new ErrorDominio(CODIGOS.CREDENCIALES_INVALIDAS, 'Usuario o contraseña incorrectos.');
      let u;
      try { u = normalizarUsuario(usuario); } catch { throw malo(); }
      const a = await admin.adminPorUsuario(u);
      const ok = await credenciales.verificar(typeof contrasena === 'string' ? contrasena : '', a?.claveHash ?? null);
      if (!a || !a.activo || !a.claveHash || !ok) throw malo();
      await admin.actualizarAdmin(a.id, { ultimoIngreso: reloj.ahora() });
      return { adminId: a.id };
    },

    async yo(adminId) { return sinClave(await adminActivo(adminId)); },

    async cambiarMiContrasena(adminId, { actual, nueva } = {}) {
      const a = await adminActivo(adminId);
      const clave = validarContrasena(nueva, 'nueva');
      const conHash = await admin.adminPorUsuario(a.usuario);
      if (!(await credenciales.verificar(typeof actual === 'string' ? actual : '', conHash?.claveHash ?? null))) {
        throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'La contraseña actual no es correcta.', { campo: 'actual' });
      }
      await admin.actualizarAdmin(a.id, { claveHash: await credenciales.hashear(clave), claveTemporal: false });
      await anotar(a, 'cambio_clave_propia');
      return { ok: true };
    },

    // ---- Clientes ----

    async buscarClientes(adminId, texto = '') {
      await adminActivo(adminId);
      return admin.buscarClientes(String(texto ?? '').trim().slice(0, 60), 50);
    },

    async detalleCliente(adminId, clienteId) {
      await adminActivo(adminId);
      const c = await clienteDe(clienteId);
      const [movimientos, codigos] = await Promise.all([consultas.movimientos(c.id, 100), consultas.codigosDe(c.id, 50)]);
      const { authId, ...cliente } = c; // eslint-disable-line no-unused-vars
      const celulares = (await suscripciones.paraEnvio({ clienteId: c.id, tipo: 'general' })).length;
      return { cliente, movimientos, codigos, celulares };
    },

    /** Dar (positivo) o quitar (negativo) puntos. El cliente ve el motivo en sus movimientos. */
    async ajustarPuntos(adminId, clienteId, datos) {
      const a = await adminActivo(adminId);
      const c = await clienteDe(clienteId);
      const { puntos, motivo } = validarAjuste(datos);
      const saldo = await admin.ajustarPuntos({ clienteId: c.id, puntos, detalle: motivo, referencia: 'admin:' + a.usuario, ahora: reloj.ahora() });
      await anotar(a, 'ajuste_puntos', { puntos, motivo, saldo }, c.id);
      return { saldo };
    },

    /** Contraseña temporal para el cliente: se muestra una sola vez y no se guarda en texto. */
    async claveTemporalCliente(adminId, clienteId) {
      const a = await adminActivo(adminId);
      const c = await clienteDe(clienteId);
      const clave = generarClaveTemporal(azarFn);
      await clientes.guardarClave(c.id, await credenciales.hashear(clave));
      await anotar(a, 'clave_temporal_cliente', {}, c.id);
      return { clave };
    },

    // ---- Codigos de canje ----

    async listarCodigos(adminId, { estado = '', texto = '' } = {}) {
      await adminActivo(adminId);
      await cuentas.vencerCodigos(reloj.ahora());
      const e = ['pendiente', 'usado', 'vencido'].includes(estado) ? estado : null;
      return admin.listarCodigos({ estado: e, texto: normalizarCodigo(texto).slice(0, 6), limite: 100 });
    },

    async consultarCodigo(adminId, codigoTexto) {
      await adminActivo(adminId);
      const codigo = normalizarCodigo(codigoTexto);
      if (!esCodigoValido(codigo)) throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      await cuentas.vencerCodigos(reloj.ahora());
      const o = await consultas.codigo(codigo);
      if (!o) throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      return o;
    },

    /** Marca el codigo como usado (se aplico el descuento en la venta). Solo una vez. */
    async aplicarCodigo(adminId, codigoTexto) {
      const a = await adminActivo(adminId);
      const codigo = normalizarCodigo(codigoTexto);
      if (!esCodigoValido(codigo)) throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      const ahora = reloj.ahora();
      await cuentas.vencerCodigos(ahora);
      const r = await cuentas.aplicarCodigo(codigo, ahora);
      if (r.estado === 'inexistente') throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      if (r.estado === 'usado' && !r.aplicadoAhora) throw new ErrorDominio(CODIGOS.CODIGO_USADO, 'Este código ya se usó.', { usadoEn: r.usadoEn });
      if (r.estado === 'vencido') throw new ErrorDominio(CODIGOS.CODIGO_VENCIDO, 'El código venció. Los puntos ya volvieron al cliente.');
      await anotar(a, 'aplicar_codigo', { codigo, premio: r.premioNombre }, r.clienteId);
      return r;
    },

    // ---- Premios ----

    async listarPremios(adminId) { await adminActivo(adminId); return admin.listarPremios(); },

    async crearPremio(adminId, datos) {
      const a = await adminActivo(adminId);
      const p = validarPremio(datos, { nuevo: true });
      const existentes = (await admin.listarPremios()).map(x => x.id);
      const premio = await admin.crearPremio({
        id: idDePremio(p.nombre, existentes), nombre: p.nombre, descripcion: p.descripcion ?? '', puntos: p.puntos,
        activo: p.activo ?? true, orden: p.orden ?? existentes.length + 1, marca: p.marca ?? null, imagen: p.imagen ?? null
      });
      await anotar(a, 'crear_premio', { id: premio.id, nombre: premio.nombre, puntos: premio.puntos });
      return premio;
    },

    async actualizarPremio(adminId, id, datos) {
      const a = await adminActivo(adminId);
      const cambios = validarPremio(datos);
      if (!Object.keys(cambios).length) throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'No hay cambios para guardar.');
      const premio = await admin.actualizarPremio(String(id), cambios);
      if (!premio) throw noEncontrado('ese premio');
      await anotar(a, 'editar_premio', { id: premio.id, ...cambios });
      return premio;
    },

    // ---- Sorteos ----

    async listarSorteos(adminId) { await adminActivo(adminId); return sorteos.listar(); },

    async crearSorteo(adminId, datos) {
      const a = await adminActivo(adminId);
      const s = validarSorteo(datos, { ahora: reloj.ahora(), nuevo: true });
      if ((await sorteos.listar()).some(x => x.estado !== 'cancelado' && x.fecha.getTime() === s.fecha.getTime())) {
        throw conflicto('Ya hay un sorteo programado para ese día y hora.');
      }
      const sorteo = await sorteos.crear({ fecha: s.fecha, premio: s.premio, descripcion: s.descripcion ?? '' });
      await anotar(a, 'crear_sorteo', { id: sorteo.id, fecha: sorteo.fecha, premio: sorteo.premio });
      return sorteo;
    },

    /** Cambiar premio o descripcion siempre que este programado; la fecha, solo si todavia no hay numeros. */
    async actualizarSorteo(adminId, id, datos) {
      const a = await adminActivo(adminId);
      const s = await sorteos.porId(id);
      if (!s) throw noEncontrado('ese sorteo');
      if (s.estado !== 'programado') throw conflicto('Ese sorteo ya no se puede cambiar.');
      const cambios = validarSorteo(datos, { ahora: reloj.ahora() });
      if (cambios.fecha && s.numerosVendidos > 0) throw conflicto('Ya hay números vendidos: la fecha no se puede cambiar.');
      const sorteo = await sorteos.actualizar(s.id, cambios);
      await anotar(a, 'editar_sorteo', { id: s.id, premio: s.premio, ...cambios });
      return sorteo;
    },

    /** Cancelar un sorteo programado. Si hay numeros vendidos, los puntos vuelven a cada cliente. */
    async cancelarSorteo(adminId, id) {
      const a = await adminActivo(adminId);
      const s = await sorteos.porId(id);
      if (!s) throw noEncontrado('ese sorteo');
      if (s.estado !== 'programado') throw conflicto('Ese sorteo ya no se puede cancelar.');
      const r = await sorteos.cancelar({ id: s.id, ahora: reloj.ahora() });
      await anotar(a, 'cancelar_sorteo', { id: s.id, premio: s.premio, devueltos: r.devueltos });
      return r;
    },

    /** Elegir al ganador al azar entre los numeros vendidos. Solo desde la fecha del sorteo y una vez. */
    async sortear(adminId, id) {
      const a = await adminActivo(adminId);
      const s = await sorteos.porId(id);
      if (!s) throw noEncontrado('ese sorteo');
      if (s.estado !== 'programado') throw conflicto('Ese sorteo ya se hizo o se canceló.');
      if (s.fecha > reloj.ahora()) throw conflicto('Todavía no llegó la fecha del sorteo.');
      const r = await sorteos.sortear({ id: s.id, azar: azarFn(), adminId: a.id, ahora: reloj.ahora() });
      if (!r) throw conflicto('Ese sorteo ya se hizo.');
      await anotar(a, 'sortear', { id: s.id, premio: s.premio, numero: r.numeroGanador, ganador: r.ganadorNombre }, r.ganadorId);
      // Resultado: a todos el numero (sin el nombre) y al ganador, su aviso. Si falla el aviso, el sorteo igual queda hecho.
      if (r.numeroGanador) {
        await avisar({ tipo: 'sorteos', titulo: `Sorteo: salió el N° ${r.numeroGanador}`, cuerpo: `Ya tenemos ganador de ${s.premio}. Si es tu número, entrá a la app para ver tu premio.` }).catch(() => {});
        if (r.ganadorId) await avisar({ clienteId: r.ganadorId, titulo: '¡Ganaste el sorteo!', cuerpo: `Tu número ${r.numeroGanador} ganó ${s.premio}. Entrá a la app para ver cómo retirarlo.` }).catch(() => {});
      }
      return r;
    },

    // ---- Reglas ----

    async obtenerReglas(adminId) { await adminActivo(adminId); return leerReglas(); },

    async actualizarReglas(adminId, datos) {
      const a = await adminActivo(adminId);
      const cambios = validarCambioReglas(datos);
      await admin.guardarReglas(cambios, reloj.ahora());
      await anotar(a, 'editar_reglas', cambios);
      return leerReglas();
    },

    // ---- Administradores ----

    async listarAdmins(adminId) { await adminActivo(adminId); return (await admin.listarAdmins()).map(sinClave); },

    /** Alta de otro administrador: se le genera una contraseña temporal (se muestra una sola vez). */
    async crearAdmin(adminId, datos) {
      const a = await adminActivo(adminId);
      const { usuario, nombre } = validarAdminNuevo(datos);
      if (await admin.adminPorUsuario(usuario)) throw new ErrorDominio(CODIGOS.YA_REGISTRADO, 'Ya existe un administrador con ese usuario.', { campo: 'usuario' });
      const clave = generarClaveTemporal(azarFn);
      const nuevo = await admin.crearAdmin({ id: credenciales.nuevoId(), usuario, nombre, claveHash: await credenciales.hashear(clave), ahora: reloj.ahora() });
      await anotar(a, 'crear_admin', { usuario, nombre });
      return { admin: sinClave(nuevo), clave };
    },

    /** Activar o desactivar a otro administrador, o darle una contraseña temporal nueva. */
    async actualizarAdmin(adminId, id, { activo, claveTemporal } = {}) {
      const a = await adminActivo(adminId);
      const otro = await admin.adminPorId(id);
      if (!otro) throw noEncontrado('ese administrador');
      if (otro.id === a.id) throw conflicto('No podés cambiar tu propio usuario desde acá. Para tu contraseña usá "Mi cuenta".');
      let clave = null;
      if (typeof activo === 'boolean') {
        await admin.actualizarAdmin(otro.id, { activo });
        await anotar(a, activo ? 'activar_admin' : 'desactivar_admin', { usuario: otro.usuario });
      }
      if (claveTemporal === true) {
        clave = generarClaveTemporal(azarFn);
        await admin.actualizarAdmin(otro.id, { claveHash: await credenciales.hashear(clave), claveTemporal: true });
        await anotar(a, 'clave_temporal_admin', { usuario: otro.usuario });
      }
      return { admin: sinClave(await admin.adminPorId(otro.id)), clave };
    },

    async listarAcciones(adminId) { await adminActivo(adminId); return admin.listarAcciones(200); },

    // ---- Notificaciones ----

    async listarNotificaciones(adminId) { await adminActivo(adminId); return notificaciones.listar(100); },

    /** A cuantos les llega: clientes que la ven en la app y celulares que la reciben como aviso. */
    async alcanceNotificacion(adminId, { tipo = 'general', clienteId = null } = {}) {
      await adminActivo(adminId);
      const t = validarNotificacion({ titulo: '-', cuerpo: '-', tipo, clienteId });
      if (t.clienteId) await clienteDe(t.clienteId);
      const [total, lista] = await Promise.all([t.clienteId ? 1 : notificaciones.contarClientes(), suscripciones.paraEnvio({ clienteId: t.clienteId, tipo: t.tipo })]);
      return { clientes: total, celulares: lista.length, pushDisponible: Boolean(push.clavePublica()) };
    },

    /** Manda una notificacion a todos (sin clienteId) o a un cliente: queda en su bandeja y llega a sus celulares. */
    async enviarNotificacion(adminId, datos) {
      const a = await adminActivo(adminId);
      const n = validarNotificacion(datos);
      const c = n.clienteId ? await clienteDe(n.clienteId) : null;
      const { guardada, ...r } = await avisar({ ...n, adminId: a.id });
      const envio = { enviados: r.enviados, fallidos: r.fallidos };
      await anotar(a, 'notificacion', { id: r.id, titulo: n.titulo, tipo: n.tipo, para: c ? 'cliente' : 'todos', ...envio }, c?.id ?? null);
      return { notificacion: { ...guardada, ...envio }, ...envio };
    },

    // ---- Campañas de puntos ----

    async listarCampanas(adminId) { await adminActivo(adminId); return campanas.listar(); },
    async crearCampana(adminId, datos) {
      const a = await adminActivo(adminId);
      const c = await campanas.crear({ ...validarCampana(datos, { nuevo: true }), activa: true });
      await anotar(a, 'crear_campana', { id: c.id, nombre: c.nombre, desde: c.desde, hasta: c.hasta, multiplicador: c.multiplicador });
      return c;
    },
    async actualizarCampana(adminId, id, datos) {
      const a = await adminActivo(adminId);
      const cambios = validarCampana(datos);
      const actual = (await campanas.listar()).find(x => x.id === Number(id));
      if (!actual) throw noEncontrado('esa campaña');
      const junto = { ...actual, ...cambios };
      if (junto.hasta < junto.desde) validarCampana({ desde: junto.desde, hasta: junto.hasta, nombre: junto.nombre, multiplicador: junto.multiplicador }, { nuevo: true });
      const c = await campanas.actualizar(actual.id, cambios);
      await anotar(a, 'editar_campana', { id: c.id, nombre: c.nombre, ...cambios });
      return c;
    },

    // ---- Vitrina ----

    async listarVitrina(adminId) { await adminActivo(adminId); return vitrina.listarTodo(); },
    /** Busca en Odoo para agregar a la vitrina. Sin texto devuelve los productos mas nuevos. */
    async buscarCatalogo(adminId, texto) {
      await adminActivo(adminId);
      return deCatalogo(catalogo.buscar(String(texto ?? '').trim().slice(0, 60)));
    },
    /** Con catalogoId (producto de Odoo) la foto se copia de Odoo; si no, va el link de "foto". */
    async crearVitrina(adminId, datos = {}) {
      const a = await adminActivo(adminId);
      const desdeOdoo = datos.catalogoId != null;
      const d = validarVitrina(datos, { nuevo: true, fotoAparte: desdeOdoo });
      if (desdeOdoo) d.foto = await fotoDeCatalogo(datos.catalogoId);
      const v = await vitrina.crear({ ...d, orden: d.orden ?? (await vitrina.listarTodo()).length + 1 });
      await anotar(a, 'crear_vitrina', { id: v.id, titulo: v.titulo, ...(desdeOdoo ? { odoo: Number(datos.catalogoId) } : {}) });
      return v;
    },
    async actualizarVitrina(adminId, id, datos = {}) {
      const a = await adminActivo(adminId);
      const desdeOdoo = datos.catalogoId != null;
      const cambios = validarVitrina(datos, { fotoAparte: desdeOdoo });
      if (!(await vitrina.listarTodo()).some(x => x.id === Number(id))) throw noEncontrado('ese producto');
      if (desdeOdoo) cambios.foto = await fotoDeCatalogo(datos.catalogoId);
      const v = await vitrina.actualizar(Number(id), cambios);
      if (!v) throw noEncontrado('ese producto');
      await anotar(a, 'editar_vitrina', { id: v.id, titulo: v.titulo, ...('activo' in cambios ? { activo: cambios.activo } : {}), ...(desdeOdoo ? { odoo: Number(datos.catalogoId) } : {}) });
      return v;
    },

    // ---- Encuesta ----

    async listarPreguntas(adminId) { await adminActivo(adminId); return encuesta.todasLasPreguntas(); },
    async crearPregunta(adminId, datos) {
      const a = await adminActivo(adminId);
      const d = validarPregunta(datos, { nuevo: true });
      const p = await encuesta.crearPregunta({ ...d, opciones: d.opciones ?? [], orden: d.orden ?? (await encuesta.todasLasPreguntas()).length + 1 });
      await anotar(a, 'crear_pregunta', { id: p.id, texto: p.texto });
      return p;
    },
    async actualizarPregunta(adminId, id, datos) {
      const a = await adminActivo(adminId);
      const actual = (await encuesta.todasLasPreguntas()).find(x => x.id === Number(id));
      if (!actual) throw noEncontrado('esa pregunta');
      const cambios = validarPregunta({ ...datos, tipo: datos.tipo ?? actual.tipo, opciones: datos.opciones ?? actual.opciones });
      const p = await encuesta.actualizarPregunta(actual.id, cambios);
      await anotar(a, 'editar_pregunta', { id: p.id, texto: p.texto });
      return p;
    },
    /** Respuestas recientes y, por pregunta, el promedio (estrellas) o cuantas veces se eligio cada opcion. */
    async resultadosEncuesta(adminId) {
      await adminActivo(adminId);
      const [preguntas, respuestas] = await Promise.all([encuesta.todasLasPreguntas(), encuesta.respuestas(500)]);
      const resumen = preguntas.map(p => {
        const valores = respuestas.flatMap(r => r.respuestas.filter(x => x.pregunta === p.id).map(x => x.valor)).filter(v => v !== '' && v != null);
        if (p.tipo === 'estrellas') return { pregunta: p.id, texto: p.texto, tipo: p.tipo, respuestas: valores.length, promedio: valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null };
        if (p.tipo === 'opciones') return { pregunta: p.id, texto: p.texto, tipo: p.tipo, respuestas: valores.length, conteo: Object.fromEntries([...new Set([...p.opciones, ...valores])].map(o => [o, valores.filter(v => v === o).length])) };
        return { pregunta: p.id, texto: p.texto, tipo: p.tipo, respuestas: valores.length };
      });
      return { total: respuestas.length, resumen, respuestas: respuestas.slice(0, 100) };
    },

    // ---- Metricas ----

    async metricas(adminId, dias = 30) {
      await adminActivo(adminId);
      const d = [7, 30, 90, 365].includes(Number(dias)) ? Number(dias) : 30;
      const ahora = reloj.ahora(), r = await leerReglas();
      const desde = new Date(ahora.getTime() - d * 86_400_000);
      const [panel, ranking] = await Promise.all([
        metricas.panel({ desde, inactivoAntes: new Date(ahora.getTime() - r.diasInactivo * 86_400_000) }),
        metricas.ranking({ desde, limite: 20 })
      ]);
      return { dias: d, diasInactivo: r.diasInactivo, ...panel, ranking };
    }
  };
}
