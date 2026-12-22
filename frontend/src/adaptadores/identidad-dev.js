// Identidad de desarrollo: genera un id por navegador y lo usa como token.
// Solo funciona con el backend en MODO_IDENTIDAD=dev (en produccion el backend la rechaza).
// La identidad real (Supabase Auth con codigo por WhatsApp o SMS) va en otro adaptador con la misma forma.

const CLAVE = 'club-dev-usuario';

export function crearIdentidadDev() {
  return {
    async token() {
      let id = localStorage.getItem(CLAVE);
      if (!id) { id = 'dev-' + crypto.randomUUID().slice(0, 12); localStorage.setItem(CLAVE, id); }
      return id;
    },
    async cerrarSesion() { localStorage.removeItem(CLAVE); }
  };
}
