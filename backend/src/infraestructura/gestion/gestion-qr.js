// Modo "qr": mientras no este la conexion con el sistema de gestion (Manager/Odoo), la factura
// se da por buena con los datos de su propio QR (importe, CAE, fecha).
// OJO: el QR de ARCA no tiene firma, asi que alguien que sepa armarlo podria inventar una factura.
// Lo que sigue frenando: CUIT de Cindy, una sola vez por factura y el limite diario por cliente.
// Usarlo solo para la prueba interna; cuando exista la conexion real, pasar a ese modo.

export function crearGestionQr() {
  return {
    async buscarComprobante(qr) {
      return { importe: qr.importe, cae: qr.codAut, fecha: qr.fecha, tieneNotaCredito: false, sinVerificar: true };
    }
  };
}
