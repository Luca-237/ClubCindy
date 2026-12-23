// Limite de intentos fallidos (para el ingreso): frena a quien prueba contraseñas.
// Esta version vive en memoria del proceso: sirve para desarrollo y pruebas.
// En la Edge Function cada instancia tiene su propia memoria, asi que ahi se usa la de Supabase
// (infraestructura/supabase/intentos.js), con la misma interfaz.

export function crearLimitador({ minutos = 15, ahora = () => Date.now() } = {}) {
  const fallos = new Map(); // clave -> [tiempos]
  const vigentes = clave => {
    const desde = ahora() - minutos * 6e4;
    const t = (fallos.get(clave) ?? []).filter(x => x > desde);
    if (t.length) fallos.set(clave, t); else fallos.delete(clave);
    return t;
  };
  return {
    bloqueado: async (clave, maximo) => vigentes(clave).length >= maximo,
    fallo: async clave => {
      if (!fallos.has(clave) && fallos.size >= 10000) fallos.delete(fallos.keys().next().value); // tope de memoria
      fallos.set(clave, [...vigentes(clave), ahora()]);
    },
    limpiar: async clave => { fallos.delete(clave); }
  };
}
