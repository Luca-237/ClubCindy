// Adaptadores en memoria: implementan los mismos puertos que Supabase.
// Sirven para las pruebas automaticas y para levantar el backend sin base (MODO_DATOS=memoria).
// JavaScript corre de a un paso, asi que cada metodo es atomico sin necesidad de bloqueos.

import { randomUUID } from 'node:crypto';
import { REGLAS_POR_DEFECTO } from '../../dominio/reglas.js';
import { FacturaYaUsada, LimiteDiario, SaldoInsuficiente, NumeroOcupado } from '../../aplicacion/puertos.js';

const PREMIOS_INICIALES = [
  { id: 'd10', nombre: '10% de descuento', descripcion: 'En una compra, hasta $ 15.000.', puntos: 100, activo: true, orden: 1 },
  { id: 'd20', nombre: '20% de descuento', descripcion: 'En una compra, hasta $ 40.000.', puntos: 250, activo: true, orden: 2 },
  { id: 'reg', nombre: 'Producto de regalo', descripcion: 'Elegís uno de una selección del local.', puntos: 400, activo: true, orden: 3 }
];

const copia = o => (o == null ? o : structuredClone(o));

export function crearMemoria({ reglas = {}, premios = PREMIOS_INICIALES } = {}) {
  const db = {
    claves: new Map(), // clienteId -> hash de la contraseña (fuera del objeto cliente)
    clientes: new Map(),        // id -> cliente
    facturas: new Map(),        // clave -> { clienteId, puntos, usadaEn, revertidaEn }
    movimientos: [],            // { id, clienteId, tipo, detalle, puntos, creadoEn }
    codigos: new Map(),         // codigo -> { codigo, clienteId, premioId, premioNombre, puntos, estado, creadoEn, venceEn, usadoEn }
    numeros: [],                // { clienteId, sorteo, numero, puntos, creadoEn }
    intentos: [],
    reglas: { ...REGLAS_POR_DEFECTO, ...reglas },
    premios: premios.map(p => ({ ...p }))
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
        dni: d.dni, nacimiento: null, avisos: { ...d.avisos }, saldo: 0, aceptaTerminosEn: d.aceptaTerminosEn };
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

  return {
    clientes, cuentas, consultas,
    premios: {
      async listar() { return copia(db.premios.filter(p => p.activo).sort((a, b) => a.orden - b.orden)); },
      async porId(id) { return copia(db.premios.find(p => p.id === id) ?? null); }
    },
    reglas: { async obtener() { return copia(db.reglas); } },
    auditoria: { async registrarEscaneo(i) { db.intentos.push(copia(i)); } },
    _db: db // solo para pruebas
  };
}
