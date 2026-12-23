// Adaptadores en memoria: implementan los mismos puertos que Supabase.
// Sirven para las pruebas automaticas y para levantar el backend sin base (MODO_DATOS=memoria).
// JavaScript corre de a un paso, asi que cada metodo es atomico sin necesidad de bloqueos.

import { randomUUID } from 'node:crypto';
import { REGLAS_POR_DEFECTO } from '../../dominio/reglas.js';
import { proximoSorteo } from '../../dominio/canje.js';
import { FacturaYaUsada, LimiteDiario, SaldoInsuficiente, NumeroOcupado } from '../../aplicacion/puertos.js';

const PREMIOS_INICIALES = [
  { id: 'd10', nombre: '10% de descuento', descripcion: 'En una compra, hasta $ 15.000.', puntos: 100, activo: true, orden: 1 },
  { id: 'd20', nombre: '20% de descuento', descripcion: 'En una compra, hasta $ 40.000.', puntos: 250, activo: true, orden: 2 },
  { id: 'reg', nombre: 'Producto de regalo', descripcion: 'Elegís uno de una selección del local.', puntos: 400, activo: true, orden: 3 }
];

const copia = o => (o == null ? o : structuredClone(o));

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
    suscripciones: new Map()    // endpoint -> { endpoint, clienteId, p256dh, auth, creadoEn }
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
        dni: d.dni, nacimiento: null, avisos: { ...d.avisos }, saldo: 0, aceptaTerminosEn: d.aceptaTerminosEn, notifVistasEn: null };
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
      db.notificaciones = db.notificaciones.filter(n => n.clienteId !== id);
      // las facturas usadas se conservan (sin cliente) para que no se puedan volver a usar
      for (const f of db.facturas.values()) if (f.clienteId === id) f.clienteId = null;
    }
  };

  const cuentas = {
    async acreditarFactura({ clienteId, clave, puntos, detalle, ahora, desdeDia, maximoDiario }) {
      if (db.facturas.has(clave)) throw new FacturaYaUsada();
      const hoy = [...db.facturas.values()].filter(f => f.clienteId === clienteId && f.usadaEn >= desdeDia).length;
      if (hoy >= maximoDiario) throw new LimiteDiario();
      db.facturas.set(clave, { clienteId, puntos, usadaEn: new Date(ahora), revertidaEn: null });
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

  return {
    clientes, cuentas, consultas, sorteos: sorteosApi, admin: adminApi, notificaciones, suscripciones,
    premios: {
      async listar() { return copia(db.premios.filter(p => p.activo).sort((a, b) => a.orden - b.orden)); },
      async porId(id) { return copia(db.premios.find(p => p.id === id) ?? null); }
    },
    reglas: { async obtener() { return copia(db.reglas); } },
    auditoria: { async registrarEscaneo(i) { db.intentos.push(copia(i)); } },
    _db: db // solo para pruebas
  };
}
