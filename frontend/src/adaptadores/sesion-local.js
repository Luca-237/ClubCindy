// Guarda la sesion del cliente en este navegador (el token firmado que da el backend).
// Si el navegador no deja guardar (modo privado estricto), la sesion dura mientras la pestaña este abierta.

const CLAVE = 'club-sesion';

export function crearSesionLocal() {
  let enMemoria = null;
  return {
    async token() { try { return localStorage.getItem(CLAVE); } catch { return enMemoria; } },
    async guardar(token) { enMemoria = token; try { localStorage.setItem(CLAVE, token); } catch { /* sin almacenamiento */ } },
    async cerrarSesion() { enMemoria = null; try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } }
  };
}
