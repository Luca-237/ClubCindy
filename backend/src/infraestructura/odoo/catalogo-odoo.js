// Catalogo de Odoo (API JSON-2 de Odoo 19), solo lectura: busca productos y trae su foto para la vitrina.
// La clave (ODOO_API_KEY) es un secreto de la funcion; nunca va en el codigo ni se muestra.
// Solo usa search_read y read.

import { ErrorInfraestructura } from '../../dominio/errores.js';
import { CatalogoSinAcceso } from '../../aplicacion/puertos.js';

const MAX = 24;

/** Tipo de imagen por sus primeros bytes. Solo los formatos que la app muestra sin riesgo (sin SVG). */
export function tipoImagen(bytes) {
  const b = bytes;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

const deBase64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** x_marca puede venir como texto o como [id, nombre]; vacio = false. */
const marcaDe = m => (Array.isArray(m) ? m[1] : m) || null;

/** Dominio de Odoo: activos y a la venta, y cada palabra en el nombre o en el codigo. */
export function dominioBusqueda(texto) {
  const palabras = String(texto ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const d = [['active', '=', true], ['sale_ok', '=', true]];
  for (const p of palabras) d.push('|', ['name', 'ilike', p], ['default_code', 'ilike', p]);
  return d;
}

export function crearCatalogoOdoo({ url, clave, fetch: pedir = globalThis.fetch, tiempo = 12_000 }) {
  async function llamar(modelo, metodo, cuerpo) {
    let r;
    try {
      r = await pedir(`${url}/json/2/${modelo}/${metodo}`, {
        method: 'POST',
        headers: { Authorization: 'bearer ' + clave, 'Content-Type': 'application/json', 'User-Agent': 'club-cindy-vitrina' },
        body: JSON.stringify({ context: { lang: 'es_AR' }, ...cuerpo }),
        signal: AbortSignal.timeout(tiempo)
      });
    } catch (e) { throw new ErrorInfraestructura('odoo.' + metodo, e); }
    if (r.status === 401 || r.status === 403) throw new CatalogoSinAcceso('clave');
    if (!r.ok) throw new ErrorInfraestructura('odoo.' + metodo, new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`));
    return r.json();
  }

  return {
    async buscar(texto) {
      // Se piden de mas porque los que no tienen foto se descartan; los mas nuevos primero (lanzamientos).
      const filas = await llamar('product.template', 'search_read', {
        domain: dominioBusqueda(texto), fields: ['name', 'default_code', 'x_marca', 'image_128'], limit: 48, order: 'create_date desc, id desc'
      });
      return filas.filter(f => f.image_128).slice(0, MAX).map(f => {
        const tipo = tipoImagen(deBase64(f.image_128.slice(0, 24))) ?? 'image/png';
        return { id: f.id, titulo: String(f.name ?? '').trim(), codigo: f.default_code || null, marca: marcaDe(f.x_marca), miniatura: `data:${tipo};base64,${f.image_128}` };
      });
    },

    async imagen(id) {
      const [f] = await llamar('product.template', 'read', { ids: [id], fields: ['image_1024'] });
      if (!f || !f.image_1024) return null;
      const datos = deBase64(f.image_1024);
      const tipo = tipoImagen(datos);
      return tipo ? { datos, tipo } : null;
    }
  };
}

/** Sin clave cargada: el panel avisa que falta conectar Odoo. */
export function crearCatalogoPendiente() {
  const falta = async () => { throw new CatalogoSinAcceso('sin-clave'); };
  return { buscar: falta, imagen: falta };
}
