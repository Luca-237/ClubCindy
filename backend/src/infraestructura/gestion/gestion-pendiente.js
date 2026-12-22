// Lugar para la conexion real con el sistema de gestion (Manager hoy, Odoo despues).
// Mientras no exista, rechaza con un error claro en vez de dar por buena una factura.
// Para implementarlo: devolver { importe, cae, fecha, tieneNotaCredito } o null si no existe.

import { ErrorInfraestructura } from '../../dominio/errores.js';

export function crearGestionPendiente(nombre) {
  return {
    async buscarComprobante() {
      throw new ErrorInfraestructura('sistema de gestion', new Error(`La conexion con ${nombre} todavia no esta implementada`));
    }
  };
}
