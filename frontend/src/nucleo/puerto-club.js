// Puerto del frontend: lo que las pantallas le piden al club.
// Las pantallas solo conocen estas funciones; el adaptador HTTP las implementa contra la API.
// Si manana cambia la API (o se prueba sin servidor), se cambia el adaptador, no las pantallas.

export const METODOS_CLUB = [
  'registrar', 'ingresar', 'cambiarContrasena', 'resumen', 'premios', 'escanear', 'canjear', 'comprarNumero',
  'actualizarPerfil', 'actualizarAvisos', 'darseDeBaja',
  'notificaciones', 'marcarLeidas', 'clavePush', 'suscribirPush', 'desuscribirPush',
  'vitrina', 'encuesta', 'responderEncuesta', 'descartarEncuesta', 'premioVisto'
];

/** Error que devuelve el club, con un codigo estable y un mensaje para mostrar. */
export class ErrorClub extends Error {
  constructor(codigo, mensaje, extra = {}) { super(mensaje); this.name = 'ErrorClub'; this.codigo = codigo; this.extra = extra; }
}

export function verificarClub(adaptador) {
  const faltan = METODOS_CLUB.filter(m => typeof adaptador?.[m] !== 'function');
  if (faltan.length) throw new Error('El adaptador del club no implementa: ' + faltan.join(', '));
  return adaptador;
}
