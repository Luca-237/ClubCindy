// Sistema de gestion de demostracion: facturas de ejemplo, como en el prototipo.
// Reemplaza a Manager/Odoo mientras no este hecha la conexion real.
// NUNCA usar en produccion: el contenedor lo impide (ver contenedor.js).

const hace = (dias, ahora) => new Date(ahora.getTime() - 3 * 3600_000 - dias * 864e5).toISOString().slice(0, 10);

export function facturasDeEjemplo(ahora = new Date(), cuit = '30714559261') {
  const f = (ptoVta, nroCmp, importe, dias, cae, tieneNotaCredito = false) =>
    ({ cuit, ptoVta, tipoCmp: 6, nroCmp, importe, fecha: hace(dias, ahora), cae, tieneNotaCredito });
  return [
    f(12, 4521, 48500, 0, '76512345678901'),
    f(12, 4498, 126900, 2, '76512345670022'),
    f(12, 4380, 89000, 15, '76512345661234'),
    f(12, 4502, 25000, 1, '76512345670555'),
    f(12, 4470, 64300, 4, '76512345668811', true)
  ];
}

export function crearGestionDemo(facturas = facturasDeEjemplo()) {
  const lista = facturas.map(x => ({ ...x }));
  return {
    async buscarComprobante({ cuit, ptoVta, tipoCmp, nroCmp }) {
      const x = lista.find(f => f.cuit === cuit && f.ptoVta === ptoVta && f.tipoCmp === tipoCmp && f.nroCmp === nroCmp);
      return x ? { importe: x.importe, cae: x.cae, fecha: x.fecha, tieneNotaCredito: x.tieneNotaCredito } : null;
    },
    /** Solo demo: marca una nota de credito. */
    cargarNotaCredito(nroCmp) { const x = lista.find(f => f.nroCmp === nroCmp); if (x) x.tieneNotaCredito = true; }
  };
}
