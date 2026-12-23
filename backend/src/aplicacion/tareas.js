// Tareas automaticas del club. Se corren una vez por dia (Supabase las dispara con pg_cron a las 9 de Argentina)
// y se pueden repetir sin problema: cada regalo y cada aviso queda registrado para no mandarlo dos veces.

import { crearReglas } from '../dominio/reglas.js';
import { diaArgentina } from '../dominio/fechas.js';
import { partesDia, DIAS_ANTICIPACION_CUMPLE } from '../dominio/retencion.js';
import { crearAvisador } from './avisos.js';

const DIA = 86_400_000;
const fechaCorta = d => { const [a, m, dd] = diaArgentina(d).split('-'); return `${dd}/${m}/${a}`; };
const x = n => String(n).replace('.', ',');

export function crearTareas({ clientes, cuentas, reglas, beneficios, notificaciones, suscripciones, push, reloj }) {
  const avisar = crearAvisador({ notificaciones, suscripciones, push, reloj });
  const seguro = (lista, fn) => Promise.all(lista.map(i => fn(i).then(() => 1, () => 0))).then(r => r.reduce((s, n) => s + n, 0));

  return {
    async diarias() {
      const ahora = reloj.ahora(), r = crearReglas(await reglas.obtener());
      const { anio, mes, dia } = partesDia(diaArgentina(ahora));
      const vencidos = await cuentas.vencerCodigos(ahora);

      // Cumpleaños: el regalo es para quien cargo la fecha con tiempo (evita que la cargue el mismo dia para cobrarlo).
      let cumpleanos = 0;
      if (r.puntosCumpleanos > 0) {
        const lista = await beneficios.cumpleaneros({ anio, mes, dia, cargadoAntes: new Date(ahora.getTime() - DIAS_ANTICIPACION_CUMPLE * DIA) });
        cumpleanos = await seguro(lista, async c => {
          const saldo = await beneficios.regalar({ clienteId: c.id, tipo: 'cumpleanos', anio, puntos: r.puntosCumpleanos, detalle: 'Regalo de cumpleaños', ahora });
          if (saldo !== null) await avisar({ clienteId: c.id, titulo: `¡Feliz cumpleaños, ${c.nombre}!`, cuerpo: `Te regalamos ${r.puntosCumpleanos} puntos para festejar. Ya los tenés en tu cuenta.` });
        });
      }

      // Quien no compra hace N dias: bono para multiplicar los puntos de su proxima compra.
      const inactivos = r.multiplicadorInactivo > 1 ? await beneficios.inactivos({ antes: new Date(ahora.getTime() - r.diasInactivo * DIA), limite: 1000 }) : [];
      const venceEn = new Date(ahora.getTime() + r.diasBono * DIA);
      const bonos = await seguro(inactivos, async c => {
        await clientes.actualizar(c.id, { bono: { multiplicador: r.multiplicadorInactivo, venceEn }, bonoOfrecidoEn: ahora });
        await avisar({ clienteId: c.id, titulo: `Te extrañamos: puntos x${x(r.multiplicadorInactivo)} en tu próxima compra`,
          cuerpo: `Volvé al local antes del ${fechaCorta(venceEn)} y tu próxima factura suma ${r.multiplicadorInactivo === 2 ? 'el doble' : 'x' + x(r.multiplicadorInactivo)} de puntos.` });
      });

      // Codigos de canje que vencen en los proximos 7 dias y todavia no se avisaron.
      const porVencer = await beneficios.codigosPorVencer({ hasta: new Date(ahora.getTime() + 7 * DIA), ahora });
      const recordados = await seguro(porVencer, async o => {
        await avisar({ clienteId: o.clienteId, tipo: 'codigos', titulo: 'Tu código de canje vence pronto',
          cuerpo: `El código ${o.codigo} (${o.premioNombre}) vence el ${fechaCorta(o.venceEn)}. Usalo en la caja del local antes de esa fecha.` });
      });
      await beneficios.marcarRecordados(porVencer.map(o => o.codigo), ahora);

      return { vencidos, cumpleanos, bonos, recordados };
    }
  };
}
