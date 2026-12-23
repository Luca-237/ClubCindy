// Mandar una notificacion: queda en la bandeja de la app y sale como aviso a los celulares que correspondan.
// La usan el panel (a mano) y las tareas automaticas (cumpleaños, bono, codigos, sorteos).

/**
 * @param {object} p  puertos notificaciones, suscripciones, push y reloj
 * @returns {(n: {titulo:string, cuerpo:string, tipo:string, clienteId?:string|null, adminId?:string|null, alCelular?:boolean}) => Promise<{id:number, enviados:number, fallidos:number}>}
 */
export function crearAvisador({ notificaciones, suscripciones, push, reloj }) {
  /** Manda a los celulares de a tandas; borra las suscripciones que ya no existen. */
  async function repartir(lista, datos) {
    let enviados = 0, fallidos = 0;
    const vencidas = [];
    for (let i = 0; i < lista.length; i += 25) {
      const tanda = lista.slice(i, i + 25);
      const r = await Promise.all(tanda.map(s => push.enviar(s, datos)));
      r.forEach((x, j) => { if (x.ok) enviados++; else { fallidos++; if (x.vencida) vencidas.push(tanda[j].endpoint); } });
    }
    if (vencidas.length) await suscripciones.borrarVencidas(vencidas).catch(() => {});
    return { enviados, fallidos };
  }

  return async function avisar({ titulo, cuerpo, tipo = 'general', clienteId = null, adminId = null, alCelular = true }) {
    const guardada = await notificaciones.crear({ titulo, cuerpo, tipo, clienteId, adminId, ahora: reloj.ahora() });
    if (!alCelular) return { id: guardada.id, enviados: 0, fallidos: 0, guardada };
    const lista = await suscripciones.paraEnvio({ clienteId, tipo });
    const r = await repartir(lista, { id: guardada.id, titulo, cuerpo, tipo });
    if (lista.length) await notificaciones.registrarEnvio(guardada.id, r);
    return { id: guardada.id, ...r, guardada };
  };
}
