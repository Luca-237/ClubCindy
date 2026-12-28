// Errores del dominio: describen un problema de negocio con un codigo estable.
// La capa HTTP los traduce a respuestas; nunca llevan detalles de infraestructura.

export class ErrorDominio extends Error {
  /**
   * @param {string} codigo   identificador estable (ej. 'SALDO_INSUFICIENTE')
   * @param {string} mensaje  texto para mostrarle al cliente
   * @param {object} [extra]  datos adicionales seguros de exponer
   */
  constructor(codigo, mensaje, extra = {}) {
    super(mensaje);
    this.name = 'ErrorDominio';
    this.codigo = codigo;
    this.extra = extra;
  }
}

// Falla de una pieza externa (base, sistema de gestion, etc.). El mensaje original
// queda en `causa` para el registro, pero no se le muestra al cliente.
export class ErrorInfraestructura extends Error {
  constructor(origen, causa) {
    super(`Fallo en ${origen}`);
    this.name = 'ErrorInfraestructura';
    this.origen = origen;
    this.causa = causa;
  }
}

export const CODIGOS = Object.freeze({
  NO_ENCONTRADO: 'NO_ENCONTRADO',
  DATOS_INVALIDOS: 'DATOS_INVALIDOS',
  NO_REGISTRADO: 'NO_REGISTRADO',
  YA_REGISTRADO: 'YA_REGISTRADO',
  SALDO_INSUFICIENTE: 'SALDO_INSUFICIENTE',
  PREMIO_INEXISTENTE: 'PREMIO_INEXISTENTE',
  CODIGO_INEXISTENTE: 'CODIGO_INEXISTENTE',
  CODIGO_USADO: 'CODIGO_USADO',
  CODIGO_VENCIDO: 'CODIGO_VENCIDO',
  NO_AUTORIZADO: 'NO_AUTORIZADO',
  CREDENCIALES_INVALIDAS: 'CREDENCIALES_INVALIDAS',
  DEMASIADOS_INTENTOS: 'DEMASIADOS_INTENTOS',
  CONFLICTO: 'CONFLICTO',
  CATALOGO_SIN_ACCESO: 'CATALOGO_SIN_ACCESO'
});
