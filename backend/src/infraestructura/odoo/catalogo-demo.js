// Catalogo de ejemplo para desarrollo sin Odoo: pocos productos con una foto dibujada (SVG).
// Solo se usa con datos en memoria y sin ODOO_API_KEY.

const PRODUCTOS = [
  [9101, 'Mochila urbana Clio 18"', '1CL1801', 'Bagcherry', '#e84e1b'],
  [9102, 'Cartera bandolera Trendy', '1TR2203', 'Trendy', '#8a2d0f'],
  [9103, 'Valija carry on 20" rígida', '5VA2001', 'Travel Blue', '#1d4e89'],
  [9104, 'Billetera mujer Chimola', '2BI0410', 'Chimola', '#c2185b'],
  [9105, 'Riñonera deportiva', '1RI0102', null, '#2e7d32'],
  [9106, 'Cartuchera triple Capibara', '3CA0310', 'Isakito', '#6d4c41'],
  [9107, 'Bolso matero con cierre', '1BM0501', null, '#455a64'],
  [9108, 'Paraguas automático', '7PA0001', null, '#37474f']
];

const svg = (titulo, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480">`
  + `<rect width="480" height="480" fill="#f4f4f4"/><rect x="110" y="120" width="260" height="250" rx="36" fill="${color}"/>`
  + `<rect x="190" y="80" width="100" height="60" rx="20" fill="none" stroke="${color}" stroke-width="16"/>`
  + `<text x="240" y="430" font-family="sans-serif" font-size="26" text-anchor="middle" fill="#555">${titulo.replace(/[<&"]/g, '')}</text></svg>`;

export function crearCatalogoDemo() {
  const lista = PRODUCTOS.map(([id, titulo, codigo, marca, color]) => ({ id, titulo, codigo, marca, foto: svg(titulo, color) }));
  return {
    async buscar(texto) {
      const palabras = String(texto ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      return lista
        .filter(p => palabras.every(w => p.titulo.toLowerCase().includes(w) || p.codigo.toLowerCase().includes(w)))
        .map(({ foto, ...p }) => ({ ...p, miniatura: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(foto) }));
    },
    async imagen(id) {
      const p = lista.find(x => x.id === Number(id));
      return p ? { datos: new TextEncoder().encode(p.foto), tipo: 'image/svg+xml' } : null;
    }
  };
}
