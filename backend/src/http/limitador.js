// Limite de intentos fallidos (para el ingreso): frena a quien prueba contraseñas.
// Vive en memoria del proceso: alcanza con un solo servidor. Con varios, pasarlo a la base.

export function crearLimitador({ maximo = 5, minutos = 15, ahora = () => Date.now() } = {}) {
  const fallos = new Map(); // clave -> [tiempos]
  const vigentes = clave => {
    const desde = ahora() - minutos * 6e4;
    const t = (fallos.get(clave) ?? []).filter(x => x > desde);
    if (t.length) fallos.set(clave, t); else fallos.delete(clave);
    return t;
  };
  return {
    bloqueado: clave => vigentes(clave).length >= maximo,
    fallo: clave => {
      if (!fallos.has(clave) && fallos.size >= 10000) fallos.delete(fallos.keys().next().value); // tope de memoria
      fallos.set(clave, [...vigentes(clave), ahora()]);
    },
    limpiar: clave => { fallos.delete(clave); }
  };
}
