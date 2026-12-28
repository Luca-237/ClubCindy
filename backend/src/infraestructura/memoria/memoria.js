// Adaptadores en memoria: implementan los mismos puertos que Supabase.
// Sirven para las pruebas automaticas y para levantar el backend sin base (MODO_DATOS=memoria).
// JavaScript corre de a un paso, asi que cada metodo es atomico sin necesidad de bloqueos.

import { randomUUID } from 'node:crypto';
import { REGLAS_POR_DEFECTO } from '../../dominio/reglas.js';
import { proximoSorteo } from '../../dominio/canje.js';
import { cumpleHoy } from '../../dominio/retencion.js';
import { diaArgentina } from '../../dominio/fechas.js';
import { FacturaYaUsada, LimiteDiario, SaldoInsuficiente, NumeroOcupado } from '../../aplicacion/puertos.js';

const PREMIOS_INICIALES = [
  { id: 'd10', nombre: '10% de descuento', descripcion: 'En una compra, hasta $ 15.000.', puntos: 100, activo: true, orden: 1 },
  { id: 'd20', nombre: '20% de descuento', descripcion: 'En una compra, hasta $ 40.000.', puntos: 250, activo: true, orden: 2 },
  { id: 'reg', nombre: 'Producto de regalo', descripcion: 'Elegís uno de una selección del local.', puntos: 400, activo: true, orden: 3 }
];

const copia = o => (o == null ? o : structuredClone(o));

const FOTO = 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/';
const VITRINA_INICIAL = [
  { id: 1, titulo: 'Mini cartera Trendy', foto: FOTO + '1226-4a4b5ea60e4bce127117908699597271-480-0.webp', marca: null, nuevo: false, activo: true, orden: 1 },
  { id: 2, titulo: 'Mochila Clio Bagcherry', foto: FOTO + '44721-bd7ffdcbd25d50abc417914902397900-480-0.webp', marca: 'Bagcherry', nuevo: true, activo: true, orden: 2 }
];
const PREGUNTAS_INICIALES = [
  { id: 1, texto: '¿Cómo fue tu experiencia en el local?', tipo: 'estrellas', opciones: [], orden: 1, activa: true },
  { id: 2, texto: '¿Cómo conociste el Club Cindy?', tipo: 'opciones', opciones: ['En el local', 'Instagram', 'Un amigo o familiar', 'Otro'], orden: 2, activa: true },
  { id: 3, texto: '¿Qué te gustaría encontrar en el club?', tipo: 'texto', opciones: [], orden: 3, activa: true }
];

// Un sorteo de ejemplo a fin de mes, para desarrollo y pruebas.
const sorteosIniciales = () => [{ fecha: proximoSorteo(new Date()), premio: 'Valija de cabina (ejemplo)', descripcion: '' }];

export function crearMemoria({ reglas = {}, premios = PREMIOS_INICIALES, sorteos = sorteosIniciales() } = {}) {
  const db = {
    claves: new Map(), // clienteId -> hash de la contraseña (fuera del objeto cliente)
    clientes: new Map(),        // id -> cliente
    facturas: new Map(),        // clave -> { clienteId, puntos, usadaEn, revertidaEn }
    movimientos: [],            // { id, clienteId, tipo, detalle, puntos, creadoEn }
    codigos: new Map(),         // codigo -> { codigo, clienteId, premioId, premioNombre, puntos, estado, creadoEn, venceEn, usadoEn }
    numeros: [],                // { clienteId, sorteo, numero, puntos, creadoEn }
    intentos: [],
    reglas: { ...REGLAS_POR_DEFECTO, ...reglas },
    premios: premios.map(p => ({ ...p })),
    sorteos: sorteos.map((s, i) => ({ id: i + 1, estado: 'programado', numeroGanador: null, ganadorId: null, ganadorNombre: null,
      sorteadoEn: null, sorteadoPor: null, descripcion: '', ...s, fecha: new Date(s.fecha) })),
    admins: new Map(),          // id -> { id, usuario, nombre, claveHash, activo, claveTemporal, creadoEn, ultimoIngreso }
    acciones: [],               // { id, adminId, accion, clienteId, detalle, creadoEn }
    notificaciones: [],         // { id, titulo, cuerpo, tipo, clienteId, adminId, enviados, fallidos, creadoEn }
    suscripciones: new Map(),   // endpoint -> { endpoint, clienteId, p256dh, auth, creadoEn }
    regalos: new Set(),         // 'clienteId|tipo|anio'
    campanas: [],               // { id, nombre, desde, hasta, multiplicador, activa }
    vitrina: VITRINA_INICIAL.map(v => ({ ...v })),
    preguntas: PREGUNTAS_INICIALES.map(p => ({ ...p, opciones: [...p.opciones] })),
    respuestas: new Map()       // clienteId -> { respuestas, creadoEn }
  };
  let sec = 0;
  const mover = (clienteId, tipo, detalle, puntos, ahora) => {
    db.movimientos.push({ id: ++sec, clienteId, tipo, detalle, puntos, creadoEn: new Date(ahora) });
    db.clientes.get(clienteId).saldo += puntos;
  };
  const cliente = id => db.clientes.get(id);

  const clientes = {
    async porId(id) { return copia(cliente(id) ?? null); },
    async porAuthId(authId) { return copia([...db.clientes.values()].find(c => c.authId === authId) ?? null); },
    async porDni(dni) { return copia([...db.clientes.values()].find(c => c.dni === dni) ?? null); },
    async porCelular(celular) { return copia([...db.clientes.values()].find(c => c.celular === celular) ?? null); },
    async crear(d) {
      const c = { id: randomUUID(), authId: d.authId, nombre: d.nombre, apellido: null, celular: d.celular, email: null,
        dni: d.dni, nacimiento: null, avisos: { ...d.avisos }, saldo: 0, aceptaTerminosEn: d.aceptaTerminosEn, notifVistasEn: null,
        nacimientoCargadoEn: null, bono: null, bonoOfrecidoEn: null, encuestaEstado: null };
      db.clientes.set(c.id, c);
      if (d.claveHash) db.claves.set(c.id, d.claveHash);
      return copia(c);
    },
    async claveDe(id) { return db.claves.get(id) ?? null; },
    async guardarClave(id, hash) { db.claves.set(id, hash); },
    async actualizar(id, cambios) { Object.assign(cliente(id), copia(cambios)); return copia(cliente(id)); },
    async borrar(id) {
      db.clientes.delete(id);
      db.claves.delete(id);
      db.movimientos = db.movimientos.filter(m => m.clienteId !== id);
      db.numeros = db.numeros.filter(n => n.clienteId !== id);
      for (const [k, o] of db.codigos) if (o.clienteId === id) db.codigos.delete(k);
      for (const [k, x] of db.suscripciones) if (x.clienteId === id) db.suscripciones.delete(k);
      for (const k of db.regalos) if (k.startsWith(id + '|')) db.regalos.delete(k);
      db.respuestas.delete(id);
      db.notificaciones = db.notificaciones.filter(n => n.clienteId !== id);
      // las facturas usadas se conservan (sin cliente) para que no se puedan volver a usar
      for (const f of db.facturas.values()) if (f.clienteId === id) f.clienteId = null;
    }
  };

  const cuentas = {
    async acreditarFactura({ clienteId, clave, comprobante, puntos, detalle, ahora, desdeDia, maximoDiario }) {
      if (db.facturas.has(clave)) throw new FacturaYaUsada();
      const hoy = [...db.facturas.values()].filter(f => f.clienteId === clienteId && f.usadaEn >= desdeDia).length;
      if (hoy >= maximoDiario) throw new LimiteDiario();
      db.facturas.set(clave, { clienteId, puntos, importe: comprobante?.importe ?? 0, usadaEn: new Date(ahora), revertidaEn: null });
      mover(clienteId, 'factura', detalle, puntos, ahora);
      return cliente(clienteId).saldo;
    },
    async canjear({ clienteId, premio, codigo, venceEn, ahora }) {
      if (db.codigos.has(codigo)) return null;
      if (cliente(clienteId).saldo < premio.puntos) throw new SaldoInsuficiente();
      db.codigos.set(codigo, { codigo, clienteId, premioId: premio.id, premioNombre: premio.nombre, premioDescripcion: premio.descripcion,
        puntos: premio.puntos, estado: 'pendiente', creadoEn: new Date(ahora), venceEn: new Date(venceEn), usadoEn: null });
      mover(clienteId, 'canje', 'Canje: ' + premio.nombre, -premio.puntos, ahora);
      return cliente(clienteId).saldo;
    },
    async vencerCodigos(ahora) {
      let n = 0;
      for (const o of db.codigos.values()) if (o.estado === 'pendiente' && o.venceEn < ahora) {
        o.estado = 'vencido';
        mover(o.clienteId, 'vencimiento', `Código ${o.codigo} vencido, puntos devueltos`, o.puntos, ahora);
        n++;
      }
      return n;
    },
    async aplicarCodigo(codigo, ahora) {
      const o = db.codigos.get(codigo);
      if (!o) return { estado: 'inexistente' };
      if (o.estado !== 'pendiente') return { ...copia(o), aplicadoAhora: false };
      o.estado = 'usado'; o.usadoEn = new Date(ahora);
      return { ...copia(o), clienteNombre: cliente(o.clienteId)?.nombre ?? null, aplicadoAhora: true };
    },
    async comprarNumero({ clienteId, sorteo, numero, costo, ahora }) {
      if (db.numeros.some(x => x.sorteo.getTime() === sorteo.getTime() && x.numero === numero)) throw new NumeroOcupado();
      if (cliente(clienteId).saldo < costo) throw new SaldoInsuficiente();
      db.numeros.push({ clienteId, sorteo: new Date(sorteo), numero, puntos: costo, creadoEn: new Date(ahora) });
      mover(clienteId, 'sorteo', 'Número de sorteo N° ' + numero, -costo, ahora);
      return cliente(clienteId).saldo;
    },
    async revertirFactura({ clave, detalle, ahora }) {
      const f = db.facturas.get(clave);
      if (!f || f.revertidaEn || !f.clienteId || !cliente(f.clienteId)) return 0;
      f.revertidaEn = new Date(ahora);
      mover(f.clienteId, 'devolucion', detalle, -f.puntos, ahora);
      return f.puntos;
    }
  };

  const consultas = {
    async movimientos(clienteId, limite) {
      return copia(db.movimientos.filter(m => m.clienteId === clienteId).sort((a, b) => b.id - a.id).slice(0, limite));
    },
    async codigosDe(clienteId, limite) {
      return copia([...db.codigos.values()].filter(o => o.clienteId === clienteId).sort((a, b) => b.creadoEn - a.creadoEn).slice(0, limite));
    },
    async codigo(codigo) {
      const o = db.codigos.get(codigo);
      return o ? { ...copia(o), clienteNombre: cliente(o.clienteId)?.nombre ?? null } : null;
    },
    async numerosDe(clienteId, sorteo) {
      return db.numeros.filter(n => n.clienteId === clienteId && n.sorteo.getTime() === sorteo.getTime()).map(n => n.numero);
    },
    async usoDeFactura(clave) {
      const f = db.facturas.get(clave);
      return f ? { usadaEn: new Date(f.usadaEn) } : null;
    },
    async escaneosDesde(clienteId, desde) {
      return [...db.facturas.values()].filter(f => f.clienteId === clienteId && f.usadaEn >= desde).length;
    }
  };

  const vendidos = s => db.numeros.filter(n => n.sorteo.getTime() === s.fecha.getTime());
  const conVendidos = s => s && { ...copia(s), numerosVendidos: vendidos(s).length };
  const sorteosApi = {
    async proximo(ahora) {
      const s = db.sorteos.filter(x => x.estado === 'programado' && x.fecha > ahora).sort((a, b) => a.fecha - b.fecha)[0];
      return conVendidos(s ?? null);
    },
    async listar() { return [...db.sorteos].sort((a, b) => b.fecha - a.fecha).map(conVendidos); },
    async porId(id) { return conVendidos(db.sorteos.find(s => s.id === Number(id)) ?? null); },
    async crear(d) {
      const s = { id: Math.max(0, ...db.sorteos.map(x => x.id)) + 1, estado: 'programado', numeroGanador: null, ganadorId: null,
        ganadorNombre: null, sorteadoEn: null, sorteadoPor: null, ...copia(d), fecha: new Date(d.fecha) };
      db.sorteos.push(s);
      return conVendidos(s);
    },
    async actualizar(id, cambios) {
      const s = db.sorteos.find(x => x.id === Number(id));
      Object.assign(s, copia(cambios), cambios.fecha ? { fecha: new Date(cambios.fecha) } : {});
      return conVendidos(s);
    },
    async cancelar({ id, ahora }) {
      const s = db.sorteos.find(x => x.id === Number(id));
      if (!s || s.estado !== 'programado') return { devueltos: 0 };
      s.estado = 'cancelado';
      let devueltos = 0;
      for (const n of vendidos(s)) {
        if (!cliente(n.clienteId)) continue;
        mover(n.clienteId, 'sorteo', `Sorteo cancelado: devolución del N° ${n.numero}`, n.puntos, ahora);
        devueltos += n.puntos;
      }
      return { devueltos };
    },
    async ganadoSinVer(clienteId) {
      const s = db.sorteos.filter(x => x.estado === 'sorteado' && x.ganadorId === clienteId && !x.ganadorVistoEn).sort((a, b) => b.sorteadoEn - a.sorteadoEn)[0];
      return conVendidos(s ?? null);
    },
    async marcarVisto(id, clienteId, ahora) {
      const s = db.sorteos.find(x => x.id === Number(id) && x.ganadorId === clienteId);
      if (s && !s.ganadorVistoEn) s.ganadorVistoEn = new Date(ahora);
    },
    async sortear({ id, azar, adminId, ahora }) {
      const s = db.sorteos.find(x => x.id === Number(id));
      if (!s || s.estado !== 'programado') return null;
      const lista = vendidos(s).filter(n => cliente(n.clienteId));
      const g = lista.length ? lista[Math.min(lista.length - 1, Math.floor(azar * lista.length))] : null;
      Object.assign(s, { estado: 'sorteado', numeroGanador: g?.numero ?? null, ganadorId: g?.clienteId ?? null,
        ganadorNombre: g ? [cliente(g.clienteId).nombre, cliente(g.clienteId).apellido].filter(Boolean).join(' ') : null,
        sorteadoEn: new Date(ahora), sorteadoPor: db.admins.get(adminId)?.nombre ?? null });
      return conVendidos(s);
    }
  };

  const resumenCliente = c => ({ id: c.id, nombre: c.nombre, apellido: c.apellido, dni: c.dni, celular: c.celular, email: c.email, saldo: c.saldo });
  const adminApi = {
    async adminPorUsuario(usuario) { return copia([...db.admins.values()].find(a => a.usuario === usuario) ?? null); },
    async adminPorId(id) { const a = db.admins.get(id); return a ? copia(a) : null; },
    async listarAdmins() { return copia([...db.admins.values()].sort((a, b) => a.usuario.localeCompare(b.usuario))); },
    async crearAdmin({ id, usuario, nombre, claveHash, ahora }) {
      const a = { id, usuario, nombre, claveHash, activo: true, claveTemporal: true, creadoEn: new Date(ahora), ultimoIngreso: null };
      db.admins.set(id, a);
      return copia(a);
    },
    async actualizarAdmin(id, cambios) { Object.assign(db.admins.get(id), copia(cambios)); return copia(db.admins.get(id)); },
    async buscarClientes(texto, limite) {
      const llano = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const q = llano(texto), digitos = texto.replace(/\D/g, '');
      return [...db.clientes.values()]
        .filter(c => !q || [c.nombre, c.apellido, c.email].some(v => v && llano(v).includes(q)) || (digitos && (c.dni.includes(digitos) || c.celular.includes(digitos))))
        .sort((a, b) => a.nombre.localeCompare(b.nombre)).slice(0, limite).map(resumenCliente);
    },
    async ajustarPuntos({ clienteId, puntos, detalle, ahora }) {
      mover(clienteId, 'ajuste', detalle, puntos, ahora);
      return cliente(clienteId).saldo;
    },
    async listarCodigos({ estado, texto, limite }) {
      return [...db.codigos.values()]
        .filter(o => (!estado || o.estado === estado) && (!texto || o.codigo.includes(texto)))
        .sort((a, b) => b.creadoEn - a.creadoEn).slice(0, limite)
        .map(o => ({ ...copia(o), clienteNombre: cliente(o.clienteId)?.nombre ?? null, clienteDni: cliente(o.clienteId)?.dni ?? null }));
    },
    async listarPremios() { return copia([...db.premios].sort((a, b) => a.orden - b.orden)); },
    async crearPremio(p) { db.premios.push(copia(p)); return copia(p); },
    async actualizarPremio(id, cambios) {
      const p = db.premios.find(x => x.id === id);
      if (!p) return null;
      Object.assign(p, copia(cambios));
      return copia(p);
    },
    async guardarReglas(cambios) { Object.assign(db.reglas, copia(cambios)); },
    async registrarAccion({ adminId, accion, clienteId, detalle, ahora }) {
      db.acciones.push({ id: db.acciones.length + 1, adminId, accion, clienteId, detalle: copia(detalle), creadoEn: new Date(ahora) });
    },
    async listarAcciones(limite) {
      return [...db.acciones].reverse().slice(0, limite).map(x => ({ ...copia(x), adminNombre: db.admins.get(x.adminId)?.nombre ?? null,
        clienteNombre: x.clienteId ? cliente(x.clienteId)?.nombre ?? null : null }));
    }
  };

  const notificaciones = {
    async crear(d) {
      const n = { id: db.notificaciones.length + 1, enviados: 0, fallidos: 0, ...copia(d), creadoEn: new Date(d.ahora) };
      delete n.ahora;
      db.notificaciones.push(n);
      return copia(n);
    },
    async registrarEnvio(id, { enviados, fallidos }) { Object.assign(db.notificaciones.find(n => n.id === id), { enviados, fallidos }); },
    async listar(limite) {
      return [...db.notificaciones].reverse().slice(0, limite).map(n => ({ ...copia(n), adminNombre: db.admins.get(n.adminId)?.nombre ?? null,
        clienteNombre: n.clienteId ? cliente(n.clienteId)?.nombre ?? null : null }));
    },
    async deCliente({ clienteId, desde, limite }) {
      return db.notificaciones.filter(n => n.clienteId === clienteId || (n.clienteId === null && n.creadoEn >= desde))
        .sort((a, b) => b.creadoEn - a.creadoEn || b.id - a.id).slice(0, limite)
        .map(({ id, titulo, cuerpo, tipo, creadoEn }) => ({ id, titulo, cuerpo, tipo, creadoEn: new Date(creadoEn) }));
    },
    async contarClientes() { return db.clientes.size; }
  };

  const suscripciones = {
    async guardar({ clienteId, endpoint, p256dh, auth, ahora }) { db.suscripciones.set(endpoint, { endpoint, clienteId, p256dh, auth, creadoEn: new Date(ahora) }); },
    async borrar({ clienteId, endpoint }) { if (db.suscripciones.get(endpoint)?.clienteId === clienteId) db.suscripciones.delete(endpoint); },
    async borrarVencidas(endpoints) { for (const e of endpoints) db.suscripciones.delete(e); },
    async paraEnvio({ clienteId, tipo }) {
      return [...db.suscripciones.values()]
        .filter(x => (!clienteId || x.clienteId === clienteId) && (tipo === 'general' || cliente(x.clienteId)?.avisos?.[tipo] === true))
        .map(({ endpoint, p256dh, auth }) => ({ endpoint, p256dh, auth }));
    }
  };

  const mover2 = mover;
  const beneficios = {
    async regalar({ clienteId, tipo, anio, puntos, detalle, ahora }) {
      const k = `${clienteId}|${tipo}|${anio}`;
      if (db.regalos.has(k) || !cliente(clienteId)) return null;
      db.regalos.add(k);
      mover2(clienteId, 'regalo', detalle, puntos, ahora);
      return cliente(clienteId).saldo;
    },
    async cumpleaneros({ anio, mes, dia, cargadoAntes }) {
      const hoy = `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
      return copia([...db.clientes.values()].filter(c => c.nacimiento && c.nacimientoCargadoEn && c.nacimientoCargadoEn <= cargadoAntes
        && cumpleHoy(c.nacimiento, hoy) && !db.regalos.has(`${c.id}|cumpleanos|${anio}`)));
    },
    async inactivos({ antes, limite }) {
      const ultima = new Map();
      for (const f of db.facturas.values()) if (f.clienteId && !f.revertidaEn && (!ultima.has(f.clienteId) || f.usadaEn > ultima.get(f.clienteId))) ultima.set(f.clienteId, f.usadaEn);
      return copia([...ultima].filter(([id, u]) => u < antes && cliente(id) && (!cliente(id).bonoOfrecidoEn || cliente(id).bonoOfrecidoEn < u))
        .sort((a, b) => a[1] - b[1]).slice(0, limite).map(([id]) => cliente(id)));
    },
    async codigosPorVencer({ hasta, ahora }) {
      return [...db.codigos.values()].filter(o => o.estado === 'pendiente' && !o.recordadoEn && o.venceEn > ahora && o.venceEn <= hasta)
        .map(o => ({ codigo: o.codigo, clienteId: o.clienteId, premioNombre: o.premioNombre, venceEn: new Date(o.venceEn) }));
    },
    async marcarRecordados(codigos, ahora) { for (const c of codigos) { const o = db.codigos.get(c); if (o) o.recordadoEn = new Date(ahora); } }
  };

  const campanas = {
    async listar() { return copia([...db.campanas].sort((a, b) => b.desde.localeCompare(a.desde) || b.id - a.id)); },
    async activas(dia) { return copia(db.campanas.filter(c => c.activa && c.desde <= dia && dia <= c.hasta)); },
    async crear(d) { const c = { id: db.campanas.length + 1, activa: true, ...copia(d) }; db.campanas.push(c); return copia(c); },
    async actualizar(id, cambios) {
      const c = db.campanas.find(x => x.id === Number(id));
      if (!c) return null;
      Object.assign(c, copia(cambios));
      return copia(c);
    }
  };

  const vitrina = {
    async listar() { return copia(db.vitrina.filter(v => v.activo).sort((a, b) => a.orden - b.orden || a.id - b.id)); },
    async listarTodo() { return copia([...db.vitrina].sort((a, b) => a.orden - b.orden || a.id - b.id)); },
    async crear(d) { const v = { id: Math.max(0, ...db.vitrina.map(x => x.id)) + 1, marca: null, nuevo: false, activo: true, orden: 0, ...copia(d) }; db.vitrina.push(v); return copia(v); },
    async actualizar(id, cambios) {
      const v = db.vitrina.find(x => x.id === Number(id));
      if (!v) return null;
      Object.assign(v, copia(cambios));
      return copia(v);
    }
  };

  const encuesta = {
    async preguntas() { return copia(db.preguntas.filter(p => p.activa).sort((a, b) => a.orden - b.orden || a.id - b.id)); },
    async todasLasPreguntas() { return copia([...db.preguntas].sort((a, b) => a.orden - b.orden || a.id - b.id)); },
    async crearPregunta(d) { const p = { id: Math.max(0, ...db.preguntas.map(x => x.id)) + 1, opciones: [], orden: 0, activa: true, ...copia(d) }; db.preguntas.push(p); return copia(p); },
    async actualizarPregunta(id, cambios) {
      const p = db.preguntas.find(x => x.id === Number(id));
      if (!p) return null;
      Object.assign(p, copia(cambios));
      return copia(p);
    },
    async responder({ clienteId, respuestas, puntos, anio, ahora }) {
      if (db.respuestas.has(clienteId) || !cliente(clienteId)) return null;
      db.respuestas.set(clienteId, { respuestas: copia(respuestas), creadoEn: new Date(ahora) });
      cliente(clienteId).encuestaEstado = 'respondida';
      if (puntos > 0) await beneficios.regalar({ clienteId, tipo: 'encuesta', anio, puntos, detalle: 'Regalo por responder la encuesta', ahora });
      return cliente(clienteId).saldo;
    },
    async respuestas(limite) {
      return [...db.respuestas].sort((a, b) => b[1].creadoEn - a[1].creadoEn).slice(0, limite)
        .map(([clienteId, r]) => ({ clienteId, clienteNombre: cliente(clienteId)?.nombre ?? null, respuestas: copia(r.respuestas), creadoEn: new Date(r.creadoEn) }));
    }
  };

  const metricas = {
    async panel({ desde, inactivoAntes }) {
      const fs = [...db.facturas.values()];
      const vigentes = fs.filter(f => f.usadaEn >= desde && !f.revertidaEn);
      const ultima = new Map();
      for (const f of fs) if (f.clienteId && (!ultima.has(f.clienteId) || f.usadaEn > ultima.get(f.clienteId))) ultima.set(f.clienteId, f.usadaEn);
      const movs = db.movimientos.filter(m => m.creadoEn >= desde);
      const cods = [...db.codigos.values()].filter(o => o.creadoEn >= desde);
      const porDia = new Map();
      for (const f of vigentes) { const d = diaArgentina(f.usadaEn); porDia.set(d, (porDia.get(d) ?? 0) + 1); }
      return {
        clientes: db.clientes.size,
        nuevos: [...db.clientes.values()].filter(c => c.aceptaTerminosEn >= desde).length,
        activos: new Set(vigentes.filter(f => f.clienteId).map(f => f.clienteId)).size,
        inactivos: [...ultima.values()].filter(u => u < inactivoAntes).length,
        sinCompras: [...db.clientes.keys()].filter(id => !ultima.has(id)).length,
        facturas: vigentes.length,
        importe: vigentes.reduce((s, f) => s + (f.importe ?? 0), 0),
        puntosDados: movs.filter(m => m.puntos > 0 && ['factura', 'regalo', 'ajuste'].includes(m.tipo)).reduce((s, m) => s + m.puntos, 0),
        puntosUsados: -movs.filter(m => m.puntos < 0 && ['canje', 'sorteo'].includes(m.tipo)).reduce((s, m) => s + m.puntos, 0),
        canjes: cods.length,
        canjesUsados: cods.filter(o => o.estado === 'usado').length,
        conAvisos: new Set([...db.suscripciones.values()].map(x => x.clienteId)).size,
        encuestas: [...db.respuestas.values()].filter(r => r.creadoEn >= desde).length,
        porDia: [...porDia].sort().map(([dia, facturas]) => ({ dia, facturas }))
      };
    },
    async ranking({ desde, limite }) {
      const m = new Map();
      for (const f of db.facturas.values()) {
        if (!f.clienteId || f.revertidaEn || f.usadaEn < desde || !cliente(f.clienteId)) continue;
        const r = m.get(f.clienteId) ?? { dias: new Set(), facturas: 0, importe: 0, ultima: f.usadaEn };
        r.dias.add(diaArgentina(f.usadaEn)); r.facturas++; r.importe += f.importe ?? 0; if (f.usadaEn > r.ultima) r.ultima = f.usadaEn;
        m.set(f.clienteId, r);
      }
      return [...m].map(([id, r]) => { const c = cliente(id); return { id, nombre: c.nombre, apellido: c.apellido, dni: c.dni, saldo: c.saldo, visitas: r.dias.size, facturas: r.facturas, importe: r.importe, ultima: new Date(r.ultima) }; })
        .sort((a, b) => b.visitas - a.visitas || b.facturas - a.facturas || b.importe - a.importe).slice(0, limite);
    }
  };

  // Fotos subidas: en memoria quedan como data: (se ven en el navegador sin servidor de archivos).
  const archivos = {
    async subirImagen({ datos, tipo }) {
      let bin = ''; for (let i = 0; i < datos.length; i += 0x8000) bin += String.fromCharCode(...datos.subarray(i, i + 0x8000));
      return `data:${tipo};base64,${btoa(bin)}`;
    }
  };

  return {
    clientes, cuentas, consultas, sorteos: sorteosApi, admin: adminApi, notificaciones, suscripciones,
    beneficios, campanas, vitrina, encuesta, metricas, archivos,
    premios: {
      async listar() { return copia(db.premios.filter(p => p.activo).sort((a, b) => a.orden - b.orden)); },
      async porId(id) { return copia(db.premios.find(p => p.id === id) ?? null); }
    },
    reglas: { async obtener() { return copia(db.reglas); } },
    auditoria: { async registrarEscaneo(i) { db.intentos.push(copia(i)); } },
    _db: db // solo para pruebas
  };
}
