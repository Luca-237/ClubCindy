// Imprime el texto del QR de ARCA de cada factura de ejemplo (MODO_GESTION=demo),
// para pegarlo en el escaner en desarrollo.
import { facturasDeEjemplo } from '../src/infraestructura/gestion/gestion-demo.js';
import { armarQrArca, nombreComprobante } from '../src/dominio/factura-qr.js';
import { REGLAS_POR_DEFECTO } from '../src/dominio/reglas.js';

const cuit = REGLAS_POR_DEFECTO.cuitEmisor;
for (const f of facturasDeEjemplo(new Date(), cuit)) {
  const qr = armarQrArca({ ver: 1, fecha: f.fecha, cuit: Number(cuit), ptoVta: f.ptoVta, tipoCmp: f.tipoCmp, nroCmp: f.nroCmp, importe: f.importe, moneda: 'PES', ctz: 1, tipoCodAut: 'E', codAut: Number(f.cae) });
  console.log(`\n${nombreComprobante(f)}  $ ${f.importe.toLocaleString('es-AR')}  fecha ${f.fecha}${f.tieneNotaCredito ? '  (tiene nota de credito)' : ''}\n${qr}`);
}
