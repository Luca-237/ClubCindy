// Puertos de salida: lo que los casos de uso necesitan del mundo exterior.
// Cada adaptador (Supabase, memoria, sistema de gestion) implementa estas firmas.
// Este archivo solo documenta; JavaScript no tiene interfaces, pero `verificarPuerto`
// falla al arrancar si a un adaptador le falta un metodo.

/**
 * @typedef {object} Cliente
 * @property {string} id
 * @property {string|null} authId
 * @property {string} nombre
 * @property {string|null} apellido
 * @property {string} celular
 * @property {string|null} email
 * @property {string} dni
 * @property {string|null} nacimiento
 * @property {{puntos:boolean, sorteos:boolean, codigos:boolean, promociones:boolean}} avisos
 * @property {number} saldo
 * @property {Date|null} notifVistasEn  hasta cuando vio la bandeja de notificaciones
 * @property {Date|null} nacimientoCargadoEn
 * @property {{multiplicador:number, venceEn:Date}|null} bono  multiplicador para la proxima compra
 * @property {Date|null} bonoOfrecidoEn
 * @property {'respondida'|'descartada'|null} encuestaEstado
 */

export const PUERTOS = Object.freeze({
  /** Datos de clientes. */
  clientes: ['porId', 'porAuthId', 'porCelular', 'porDni', 'crear', 'actualizar', 'borrar', 'claveDe', 'guardarClave'],

  /** Contraseñas e identificadores: nunca se guarda la contraseña, solo su hash. */
  credenciales: ['nuevoId', 'hashear', 'verificar'],

  /**
   * Operaciones sobre el saldo. Cada una es atomica: o se hace entera o no se hace.
   * - acreditarFactura: lanza FacturaYaUsada o LimiteDiario si otra operacion gano la carrera.
   * - canjear: lanza SaldoInsuficiente.
   * - comprarNumero: lanza NumeroOcupado si el numero ya salio.
   */
  cuentas: ['acreditarFactura', 'canjear', 'vencerCodigos', 'aplicarCodigo', 'comprarNumero', 'revertirFactura'],

  /** Lecturas para pantallas y validaciones. */
  consultas: ['movimientos', 'codigosDe', 'codigo', 'numerosDe', 'usoDeFactura', 'escaneosDesde'],

  /** Catalogo de premios. */
  premios: ['listar', 'porId'],

  /** Reglas configurables. */
  reglas: ['obtener'],

  /**
   * Sorteos programados desde el panel. Los numeros de cada sorteo se identifican por su fecha.
   * - proximo(ahora): el programado mas cercano con fecha futura, o null.
   * - cancelar: devuelve los puntos de los numeros vendidos. - sortear: null si ya no estaba programado.
   */
  sorteos: ['proximo', 'listar', 'porId', 'crear', 'actualizar', 'cancelar', 'sortear', 'ganadoSinVer', 'marcarVisto'],

  /** Campañas de puntos (multiplicador por rango de dias). activas(dia) = las activas que incluyen ese dia 'YYYY-MM-DD'. */
  campanas: ['listar', 'activas', 'crear', 'actualizar'],

  /**
   * Regalos y avisos automaticos.
   * - regalar: una vez por cliente, tipo y año; devuelve el saldo nuevo o null si ya lo tenia.
   * - cumpleaneros({mes, dia, anio, cargadoAntes}), inactivos({antes, limite}), codigosPorVencer({hasta, ahora}).
   */
  beneficios: ['regalar', 'cumpleaneros', 'inactivos', 'codigosPorVencer', 'marcarRecordados'],

  /** Vitrina de productos de la app (editable desde el panel). */
  vitrina: ['listar', 'listarTodo', 'crear', 'actualizar'],

  /**
   * Catalogo de productos del sistema de gestion (Odoo), solo lectura.
   * - buscar(texto): hasta 24 productos con foto [{id, titulo, codigo, marca, miniatura}]; sin texto, los mas nuevos.
   * - imagen(id): {datos: Uint8Array, tipo: 'image/png'|...} o null si no tiene foto.
   * Si no hay acceso (clave vencida o sin cargar) lanza CatalogoSinAcceso.
   */
  catalogo: ['buscar', 'imagen'],

  /** Archivos publicos (fotos de la vitrina). subirImagen({nombre, datos, tipo}) devuelve la direccion publica. */
  archivos: ['subirImagen'],

  /** Encuesta despues de la primera compra. responder: guarda una vez y regala puntos; null si ya respondio. */
  encuesta: ['preguntas', 'todasLasPreguntas', 'crearPregunta', 'actualizarPregunta', 'responder', 'respuestas'],

  /** Numeros para el tablero del panel. */
  metricas: ['panel', 'ranking'],

  /** Datos del panel de administracion (administradores, busquedas, ajustes e historial). */
  admin: ['adminPorUsuario', 'adminPorId', 'listarAdmins', 'crearAdmin', 'actualizarAdmin', 'buscarClientes', 'ajustarPuntos',
    'listarCodigos', 'listarPremios', 'crearPremio', 'actualizarPremio', 'guardarReglas', 'registrarAccion', 'listarAcciones'],

  /**
   * Notificaciones del panel a los clientes (bandeja de la app). clienteId null = para todos.
   * - deCliente({clienteId, desde, limite}): las suyas y las generales creadas desde `desde`, mas nuevas primero.
   */
  notificaciones: ['crear', 'registrarEnvio', 'listar', 'deCliente', 'contarClientes'],

  /**
   * Celulares con los avisos activados (Web Push). Un celular (endpoint) es de un solo cliente:
   * si otro inicia sesion en el mismo celular, pasa a ser de ese.
   * - paraEnvio({clienteId, tipo}): suscripciones a las que les corresponde ese tipo segun los avisos del cliente.
   */
  suscripciones: ['guardar', 'borrar', 'borrarVencidas', 'paraEnvio'],

  /** Servicio de Web Push: enviar(suscripcion, datos) nunca lanza; devuelve {ok, vencida}. */
  push: ['clavePublica', 'enviar'],

  /** Sistema de gestion (Manager hoy, Odoo despues): fuente de verdad de las facturas. */
  gestion: ['buscarComprobante'],

  /** Registro de intentos de escaneo (para detectar abuso). */
  auditoria: ['registrarEscaneo'],

  /** Reloj y azar, inyectados para poder probar. */
  reloj: ['ahora'],
  azar: ['siguiente']
});

export function verificarPuerto(nombre, adaptador) {
  const faltan = PUERTOS[nombre].filter(m => typeof adaptador?.[m] !== 'function');
  if (faltan.length) throw new Error(`El adaptador de "${nombre}" no implementa: ${faltan.join(', ')}`);
  return adaptador;
}

// Errores que los adaptadores de `cuentas` usan para avisar un conflicto de concurrencia.
export class FacturaYaUsada extends Error { constructor() { super('Factura ya usada'); this.name = 'FacturaYaUsada'; } }
export class LimiteDiario extends Error { constructor() { super('Limite diario'); this.name = 'LimiteDiario'; } }
export class SaldoInsuficiente extends Error { constructor() { super('Saldo insuficiente'); this.name = 'SaldoInsuficiente'; } }
export class NumeroOcupado extends Error { constructor() { super('Numero ocupado'); this.name = 'NumeroOcupado'; } }
export class CatalogoSinAcceso extends Error { constructor(motivo = 'clave') { super('Catalogo sin acceso'); this.name = 'CatalogoSinAcceso'; this.motivo = motivo; } }
