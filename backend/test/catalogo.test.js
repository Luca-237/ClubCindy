import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCasosAdmin } from '../src/aplicacion/admin.js';
import { CatalogoSinAcceso } from '../src/aplicacion/puertos.js';
import { crearMemoria } from '../src/infraestructura/memoria/memoria.js';
import { crearCatalogoOdoo, crearCatalogoPendiente, dominioBusqueda, tipoImagen } from '../src/infraestructura/odoo/catalogo-odoo.js';
import { crearCatalogoDemo } from '../src/infraestructura/odoo/catalogo-demo.js';
import { ErrorDominio } from '../src/dominio/errores.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const b64 = bytes => btoa(String.fromCharCode(...bytes));

function odooFalso(respuestas) {
  const pedidos = [];
  const fetch = async (url, op) => {
    const cuerpo = JSON.parse(op.body);
    pedidos.push({ url, cuerpo, auth: op.headers.Authorization });
    const r = respuestas(url, cuerpo);
    return { ok: r.estado === 200, status: r.estado, json: async () => r.datos, text: async () => JSON.stringify(r.datos ?? '') };
  };
  return { fetch, pedidos };
}

test('odoo: busca cada palabra en nombre o código, descarta los sin foto y arma la miniatura', async () => {
  const o = odooFalso(() => ({ estado: 200, datos: [
    { id: 7, name: ' Mochila Clio ', default_code: '1CL18', x_marca: [3, 'Bagcherry'], image_128: b64(PNG) },
    { id: 8, name: 'Sin foto', default_code: false, x_marca: false, image_128: false },
    { id: 9, name: 'Cartera', default_code: false, x_marca: 'Trendy', image_128: b64(PNG) }
  ] }));
  const cat = crearCatalogoOdoo({ url: 'https://odoo.test', clave: 'k', fetch: o.fetch });
  const r = await cat.buscar('mochila  clio');
  assert.equal(o.pedidos[0].url, 'https://odoo.test/json/2/product.template/search_read');
  assert.equal(o.pedidos[0].auth, 'bearer k');
  assert.deepEqual(o.pedidos[0].cuerpo.domain, dominioBusqueda('mochila clio'));
  assert.deepEqual(dominioBusqueda('mochila clio').slice(2), ['|', ['name', 'ilike', 'mochila'], ['default_code', 'ilike', 'mochila'], '|', ['name', 'ilike', 'clio'], ['default_code', 'ilike', 'clio']]);
  assert.deepEqual(r.map(x => [x.id, x.titulo, x.codigo, x.marca]), [[7, 'Mochila Clio', '1CL18', 'Bagcherry'], [9, 'Cartera', null, 'Trendy']]);
  assert.ok(r[0].miniatura.startsWith('data:image/png;base64,'));
});

test('odoo: la foto grande se valida por sus bytes y la clave rechazada da CatalogoSinAcceso', async () => {
  const svg = new TextEncoder().encode('<svg></svg>');
  const o = odooFalso((url, c) => c.ids[0] === 1 ? { estado: 200, datos: [{ id: 1, image_1024: b64(PNG) }] }
    : c.ids[0] === 2 ? { estado: 200, datos: [{ id: 2, image_1024: b64(svg) }] } : { estado: 200, datos: [{ id: 3, image_1024: false }] });
  const cat = crearCatalogoOdoo({ url: 'https://odoo.test', clave: 'k', fetch: o.fetch });
  const img = await cat.imagen(1);
  assert.equal(img.tipo, 'image/png'); assert.deepEqual([...img.datos], [...PNG]);
  assert.equal(await cat.imagen(2), null); // SVG no
  assert.equal(await cat.imagen(3), null);
  assert.equal(tipoImagen(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');

  const rechazo = crearCatalogoOdoo({ url: 'https://odoo.test', clave: 'vieja', fetch: odooFalso(() => ({ estado: 401, datos: {} })).fetch });
  await assert.rejects(rechazo.buscar('x'), e => e instanceof CatalogoSinAcceso && e.motivo === 'clave');
});

function panel(catalogo) {
  const mem = crearMemoria({ sorteos: [] });
  const reloj = { ahora: () => new Date('2026-12-28T15:00:00Z') };
  const adm = crearCasosAdmin({ ...mem, catalogo, push: { clavePublica: () => '', enviar: async () => ({ ok: true }) }, reloj, azar: { siguiente: () => 0.5 },
    credenciales: { nuevoId: () => 'x', hashear: async c => c, verificar: async () => true } });
  return { mem, adm, admin: () => mem.admin.crearAdmin({ id: 'a1', usuario: 'luca', nombre: 'Luca', claveHash: 'h', ahora: reloj.ahora() }).then(() => 'a1') };
}

test('vitrina desde Odoo: se busca, se elige y la foto se copia a los archivos públicos', async () => {
  const p = panel(crearCatalogoDemo());
  const a = await p.admin();
  const todos = await p.adm.buscarCatalogo(a, '');
  assert.ok(todos.length >= 5);
  const [mochila] = await p.adm.buscarCatalogo(a, 'clio');
  assert.equal(mochila.marca, 'Bagcherry');
  const v = await p.adm.crearVitrina(a, { catalogoId: mochila.id, titulo: mochila.titulo, marca: mochila.marca, nuevo: true });
  assert.ok(v.foto.startsWith('data:image/svg+xml;base64,'));
  assert.equal(v.nuevo, true);
  const [historial] = await p.mem.admin.listarAcciones(1);
  assert.equal(historial.detalle.odoo, mochila.id);
  // cambiar el producto de uno existente
  const [valija] = await p.adm.buscarCatalogo(a, 'valija');
  const e = await p.adm.actualizarVitrina(a, v.id, { catalogoId: valija.id, titulo: valija.titulo });
  assert.notEqual(e.foto, v.foto);
  await assert.rejects(p.adm.crearVitrina(a, { catalogoId: 1, titulo: 'No existe' }), e => e instanceof ErrorDominio && e.codigo === 'DATOS_INVALIDOS');
});

test('vitrina desde Odoo: sin clave o con la clave vencida avisa qué hacer', async () => {
  const p = panel(crearCatalogoPendiente());
  const a = await p.admin();
  await assert.rejects(p.adm.buscarCatalogo(a, 'x'), e => e.codigo === 'CATALOGO_SIN_ACCESO' && /ClaveOdoo/.test(e.message) && /Falta conectar/.test(e.message));
  const vencida = panel({ buscar: async () => { throw new CatalogoSinAcceso('clave'); }, imagen: async () => null });
  await assert.rejects(vencida.adm.buscarCatalogo(await vencida.admin(), 'x'), e => e.codigo === 'CATALOGO_SIN_ACCESO' && /vencido/.test(e.message));
});
