// Limite de intentos de ingreso guardado en Supabase (tabla intentos_ingreso, migracion 003).
// Misma interfaz que http/limitador.js, pero compartido entre todas las instancias de la API.

import { ErrorInfraestructura } from '../../dominio/errores.js';

export function crearIntentosSupabase(sb, { minutos = 15 } = {}) {
  const llamar = async (origen, promesa) => {
    let r;
    try { r = await promesa; } catch (e) { throw new ErrorInfraestructura(origen, e); }
    if (r.error) throw new ErrorInfraestructura(origen, r.error);
    return r.data;
  };
  return {
    bloqueado: async (clave, maximo) => (await llamar('intentos', sb.rpc('intentos_recientes', { p_clave: clave, p_minutos: minutos }))) >= maximo,
    fallo: async clave => { await llamar('intentos', sb.rpc('registrar_intento_fallido', { p_clave: clave })); },
    limpiar: async clave => { await llamar('intentos', sb.from('intentos_ingreso').delete().eq('clave', clave)); }
  };
}
