// Casos de uso del club. Solo dependen del dominio y de los puertos que reciben.
// Ninguno sabe si detras hay Supabase, memoria o lo que sea.

import { ErrorDominio, CODIGOS } from '../dominio/errores.js';
import { diaArgentina, inicioDiaArgentina } from '../dominio/fechas.js';
import { leerQrArca, QrInvalido, claveComprobante, nombreComprobante } from '../dominio/factura-qr.js';
import { crearReglas, participaPuntoDeVenta } from '../dominio/reglas.js';
import { validarFactura, mensajeCliente } from '../dominio/validacion-factura.js';
import { generarCodigoCanje, normalizarCodigo, esCodigoValido, vencimientoCodigo, generarNumeroSorteo, proximoPremio } from '../dominio/canje.js';
import { validarRegistro, validarPerfil, validarAvisos, validarContrasena, normalizarDni, AVISOS_POR_DEFECTO } from '../dominio/perfil.js';
import { validarSuscripcion } from '../dominio/notificaciones.js';
import { FacturaYaUsada, LimiteDiario, SaldoInsuficiente, NumeroOcupado } from './puertos.js';

const noRegistrado = () => new ErrorDominio(CODIGOS.NO_REGISTRADO, 'Todavía no estás registrado en el club.');
const saldoInsuficiente = () => new ErrorDominio(CODIGOS.SALDO_INSUFICIENTE, 'No te alcanzan los puntos.');

/**
 * @param {object} p  adaptadores de cada puerto (ver puertos.js)
 */
export function crearCasosDeUso({ clientes, cuentas, consultas, premios, reglas, sorteos, notificaciones, suscripciones, push, gestion, auditoria, credenciales, reloj, azar }) {
  const leerReglas = async () => crearReglas(await reglas.obtener());
  const azarFn = () => azar.siguiente();

  async function clienteDe(authId) {
    const c = await clientes.porAuthId(authId);
    if (!c) throw noRegistrado();
    return c;
  }

  // Bandeja: las notificaciones propias y las generales mandadas desde que se sumo al club.
  async function bandeja(c, limite = 30) {
    const lista = await notificaciones.deCliente({ clienteId: c.id, desde: c.aceptaTerminosEn, limite });
    const vistas = c.notifVistasEn ? new Date(c.notifVistasEn).getTime() : 0;
    return lista.map(n => ({ ...n, leida: new Date(n.creadoEn).getTime() <= vistas }));
  }

  return {
    /**
     * Alta en el club con DNI, celular y contraseña.
     * @returns {{authId:string, cliente:object}} authId identifica la sesion (lo usa el adaptador de entrada)
     */
    async registrar(datos) {
      const { nombre, dni, celular, contrasena } = validarRegistro(datos);
      if (await clientes.porDni(dni)) throw new ErrorDominio(CODIGOS.YA_REGISTRADO, 'Ya hay una cuenta con ese DNI. Ingresá con tu contraseña.', { campo: 'dni' });
      if (await clientes.porCelular(celular)) throw new ErrorDominio(CODIGOS.YA_REGISTRADO, 'Ya hay una cuenta con ese celular. Ingresá con tu contraseña.', { campo: 'celular' });
      const authId = credenciales.nuevoId();
      const claveHash = await credenciales.hashear(contrasena);
      const cliente = await clientes.crear({ authId, nombre, dni, celular, claveHash, avisos: { ...AVISOS_POR_DEFECTO }, aceptaTerminosEn: reloj.ahora() });
      return { authId, cliente };
    },

    /**
     * Ingreso con DNI y contraseña. El error es el mismo si no existe el DNI o si la clave
     * esta mal, para no revelar quien esta registrado.
     */
    async ingresar({ dni, contrasena } = {}) {
      const malo = () => new ErrorDominio(CODIGOS.CREDENCIALES_INVALIDAS, 'DNI o contraseña incorrectos.');
      let doc;
      try { doc = normalizarDni(dni); } catch { throw malo(); }
      const c = await clientes.porDni(doc);
      const hash = c ? await clientes.claveDe(c.id) : null;
      // se verifica igual aunque no exista, para que la respuesta tarde lo mismo
      const ok = await credenciales.verificar(typeof contrasena === 'string' ? contrasena : '', hash);
      if (!c || !hash || !ok) throw malo();
      return { authId: c.authId };
    },

    /** Cambio de contraseña desde el perfil: pide la actual. */
    async cambiarContrasena(authId, { actual, nueva } = {}) {
      const c = await clienteDe(authId);
      const clave = validarContrasena(nueva, 'nueva');
      if (!(await credenciales.verificar(typeof actual === 'string' ? actual : '', await clientes.claveDe(c.id)))) {
        throw new ErrorDominio(CODIGOS.DATOS_INVALIDOS, 'La contraseña actual no es correcta.', { campo: 'actual' });
      }
      await clientes.guardarClave(c.id, await credenciales.hashear(clave));
      return { ok: true };
    },

    /** Todo lo que muestra la pantalla de inicio. */
    async resumen(authId) {
      const c = await clienteDe(authId);
      const sorteo = await sorteos.proximo(reloj.ahora());
      const [r, movs, codigos, numeros, lista, avisos] = await Promise.all([
        leerReglas(), consultas.movimientos(c.id, 20), consultas.codigosDe(c.id, 20),
        sorteo ? consultas.numerosDe(c.id, sorteo.fecha) : [], premios.listar(), bandeja(c)
      ]);
      return {
        cliente: c,
        saldo: c.saldo,
        proximoPremio: proximoPremio(lista, c.saldo),
        movimientos: movs,
        codigos,
        notificacionesSinLeer: avisos.filter(n => !n.leida).length,
        // null si no hay ningun sorteo programado
        sorteo: sorteo && { fecha: sorteo.fecha, premio: sorteo.premio, descripcion: sorteo.descripcion, costo: r.puntosPorNumeroSorteo, numeros },
        reglas: { pesosPorPunto: r.pesosPorPunto, diasParaEscanear: r.diasParaEscanear, fechaDesde: r.fechaDesde, minutosCodigo: r.minutosCodigo }
      };
    },

    /** El cliente escanea el QR de una factura. */
    async escanear(authId, textoQr) {
      const c = await clienteDe(authId);
      const ahora = reloj.ahora(), r = await leerReglas();

      let qr = null, errorLectura = null;
      try { qr = leerQrArca(textoQr); } catch (e) { if (e instanceof QrInvalido) errorLectura = e.message; else throw e; }

      // Solo se consulta lo que hace falta: si el QR no es de Cindy, no se molesta al sistema de gestion.
      const pasaPrevios = qr && qr.cuit === r.cuitEmisor && participaPuntoDeVenta(qr.ptoVta, r);
      const clave = qr ? claveComprobante(qr) : null;
      const [comprobante, uso, escaneosHoy] = pasaPrevios
        ? await Promise.all([gestion.buscarComprobante(qr), consultas.usoDeFactura(clave), consultas.escaneosDesde(c.id, inicioDiaArgentina(ahora))])
        : [null, null, 0];

      let res = validarFactura({ qr, errorLectura, comprobante, usadaEn: uso?.usadaEn ?? null, escaneosHoy, reglas: r, hoy: diaArgentina(ahora) });
      let saldo = c.saldo;

      if (res.ok) {
        try {
          saldo = await cuentas.acreditarFactura({
            clienteId: c.id, clave, comprobante: qr, puntos: res.puntos,
            detalle: 'Factura ' + nombreComprobante(qr), ahora,
            desdeDia: inicioDiaArgentina(ahora), maximoDiario: r.facturasPorDia
          });
        } catch (e) {
          // Otro escaneo gano la carrera entre la validacion y el guardado.
          const id = e instanceof FacturaYaUsada ? 'no_usada' : e instanceof LimiteDiario ? 'limite_diario' : null;
          if (!id) throw e;
          res = { ...res, ok: false, puntos: 0, controlFallido: id, mensaje: mensajeCliente(id),
            pasos: res.pasos.map(p => p.id === id ? { ...p, estado: 'mal', detalle: 'Se detecto al guardar.' } : p) };
        }
      }

      await auditoria.registrarEscaneo({ clienteId: c.id, clave, ok: res.ok, controlFallido: res.controlFallido, pasos: res.pasos, ahora })
        .catch(() => { /* la auditoria no debe tumbar el escaneo */ });

      return { ...res, comprobante: qr ? nombreComprobante(qr) : null, importe: qr?.importe ?? null, saldo };
    },

    /** Lista de premios. */
    listarPremios: () => premios.listar(),

    /** Canjear puntos por un premio: genera un codigo para mostrar en la caja. */
    async canjear(authId, premioId) {
      const c = await clienteDe(authId);
      const premio = await premios.porId(premioId);
      if (!premio || !premio.activo) throw new ErrorDominio(CODIGOS.PREMIO_INEXISTENTE, 'Ese premio no está disponible.');
      if (c.saldo < premio.puntos) throw saldoInsuficiente();
      const ahora = reloj.ahora(), r = await leerReglas(), venceEn = vencimientoCodigo(ahora, r);
      for (let intento = 0; intento < 5; intento++) {
        const codigo = generarCodigoCanje(azarFn);
        try {
          const saldo = await cuentas.canjear({ clienteId: c.id, premio, codigo, venceEn, ahora });
          if (saldo === null) continue; // codigo repetido: se prueba otro
          return { codigo, premio, venceEn, saldo };
        } catch (e) { if (e instanceof SaldoInsuficiente) throw saldoInsuficiente(); throw e; }
      }
      throw new Error('No se pudo generar un codigo unico');
    },

    /** Comprar un numero para el proximo sorteo. */
    async comprarNumeroSorteo(authId) {
      const c = await clienteDe(authId);
      const ahora = reloj.ahora(), r = await leerReglas(), proximo = await sorteos.proximo(ahora);
      if (!proximo) throw new ErrorDominio(CODIGOS.CONFLICTO, 'Ahora no hay ningún sorteo programado.');
      const sorteo = proximo.fecha;
      if (c.saldo < r.puntosPorNumeroSorteo) throw saldoInsuficiente();
      for (let intento = 0; intento < 20; intento++) {
        const numero = generarNumeroSorteo(azarFn);
        try {
          const saldo = await cuentas.comprarNumero({ clienteId: c.id, sorteo, numero, costo: r.puntosPorNumeroSorteo, ahora });
          return { numero, sorteo, saldo };
        } catch (e) {
          if (e instanceof NumeroOcupado) continue;
          if (e instanceof SaldoInsuficiente) throw saldoInsuficiente();
          throw e;
        }
      }
      throw new Error('No se pudo asignar un numero libre');
    },

    async actualizarPerfil(authId, datos) {
      const c = await clienteDe(authId);
      const cambios = validarPerfil(datos, { hoy: diaArgentina(reloj.ahora()) });
      if (cambios.celular && cambios.celular !== c.celular) {
        const otro = await clientes.porCelular(cambios.celular);
        if (otro && otro.id !== c.id) throw new ErrorDominio(CODIGOS.YA_REGISTRADO, 'Ese celular ya está registrado en el club.', { campo: 'celular' });
      }
      return clientes.actualizar(c.id, cambios);
    },

    async actualizarAvisos(authId, datos) {
      const c = await clienteDe(authId);
      return clientes.actualizar(c.id, { avisos: { ...c.avisos, ...validarAvisos(datos) } });
    },

    // ---- Notificaciones ----

    async misNotificaciones(authId) {
      const lista = await bandeja(await clienteDe(authId));
      return { notificaciones: lista, sinLeer: lista.filter(n => !n.leida).length };
    },

    async marcarNotificacionesLeidas(authId) {
      const c = await clienteDe(authId);
      await clientes.actualizar(c.id, { notifVistasEn: reloj.ahora() });
      return { ok: true };
    },

    /** Clave publica para que el celular se suscriba (null si el envio al celular no esta configurado). */
    clavePush: () => ({ clave: push.clavePublica() }),

    /** El celular activo los avisos: se guarda su suscripcion para mandarle notificaciones. */
    async suscribirPush(authId, datos) {
      const c = await clienteDe(authId);
      if (!push.clavePublica()) throw new ErrorDominio(CODIGOS.CONFLICTO, 'Los avisos en el celular todavía no están disponibles.');
      await suscripciones.guardar({ clienteId: c.id, ...validarSuscripcion(datos), ahora: reloj.ahora() });
      return { ok: true };
    },

    async desuscribirPush(authId, { endpoint } = {}) {
      const c = await clienteDe(authId);
      if (typeof endpoint === 'string' && endpoint) await suscripciones.borrar({ clienteId: c.id, endpoint });
      return { ok: true };
    },

    /** Baja del club: se borran sus datos, saldo, codigos y numeros (Ley 25.326). */
    async darseDeBaja(authId) {
      const c = await clienteDe(authId);
      await clientes.borrar(c.id);
    },

    // ---- Caja del local ----

    /** La caja consulta un codigo antes de aplicarlo. */
    async consultarCodigo(codigoTexto) {
      const codigo = normalizarCodigo(codigoTexto);
      if (!esCodigoValido(codigo)) throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      await cuentas.vencerCodigos(reloj.ahora());
      const o = await consultas.codigo(codigo);
      if (!o) throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      return o;
    },

    /** La caja aplica el codigo en la venta. Solo una vez. */
    async aplicarCodigo(codigoTexto) {
      const codigo = normalizarCodigo(codigoTexto);
      if (!esCodigoValido(codigo)) throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      const ahora = reloj.ahora();
      await cuentas.vencerCodigos(ahora);
      const r = await cuentas.aplicarCodigo(codigo, ahora);
      if (r.estado === 'inexistente') throw new ErrorDominio(CODIGOS.CODIGO_INEXISTENTE, 'Código inexistente. Revisá que esté bien escrito.');
      if (r.estado === 'usado' && !r.aplicadoAhora) throw new ErrorDominio(CODIGOS.CODIGO_USADO, 'Este código ya se usó.', { usadoEn: r.usadoEn });
      if (r.estado === 'vencido') throw new ErrorDominio(CODIGOS.CODIGO_VENCIDO, 'El código venció. Los puntos ya volvieron al cliente.');
      return r;
    },

    /** Tarea periodica: devuelve los puntos de los codigos vencidos. */
    vencerCodigos: () => cuentas.vencerCodigos(reloj.ahora()),

    // ---- Sistema de gestion ----

    /** Llega una nota de credito: si la factura ya habia sumado, se descuentan esos puntos (el saldo puede quedar negativo). */
    async registrarNotaCredito({ cuit, ptoVta, tipoCmp, nroCmp }) {
      const clave = claveComprobante({ cuit: String(cuit), ptoVta, tipoCmp, nroCmp });
      const descontados = await cuentas.revertirFactura({ clave, detalle: 'Devolución ' + nombreComprobante({ ptoVta, tipoCmp, nroCmp }), ahora: reloj.ahora() });
      return { clave, descontados };
    }
  };
}
