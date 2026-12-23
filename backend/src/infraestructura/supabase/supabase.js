// Adaptadores de Supabase (PostgreSQL). Traducen entre filas de la base y objetos del dominio,
// y convierten los errores de la base en errores de los puertos.
// Usa la clave service_role: este archivo solo corre en el servidor.

import { createClient } from '@supabase/supabase-js';
import { ErrorInfraestructura } from '../../dominio/errores.js';
import { FacturaYaUsada, LimiteDiario, SaldoInsuficiente, NumeroOcupado } from '../../aplicacion/puertos.js';

const aCliente = f => f && ({
  id: f.id, authId: f.auth_id, nombre: f.nombre, apellido: f.apellido, celular: f.celular, email: f.email,
  dni: f.dni, nacimiento: f.nacimiento, avisos: f.avisos, saldo: f.saldo, aceptaTerminosEn: new Date(f.acepta_terminos_en)
});
const CAMPOS_CLIENTE = { nombre: 'nombre', apellido: 'apellido', celular: 'celular', email: 'email', nacimiento: 'nacimiento', avisos: 'avisos' };

const aCodigo = f => f && ({
  codigo: f.codigo, clienteId: f.cliente_id, premioId: f.premio_id, premioNombre: f.premio_nombre, premioDescripcion: f.premio_descripcion,
  puntos: f.puntos, estado: f.estado, creadoEn: new Date(f.creado_en), venceEn: new Date(f.vence_en),
  usadoEn: f.usado_en ? new Date(f.usado_en) : null, clienteNombre: f.cliente_nombre ?? f.clientes?.nombre ?? null
});
const aMovimiento = f => ({ id: f.id, tipo: f.tipo, detalle: f.detalle, puntos: f.puntos, creadoEn: new Date(f.creado_en) });

/** Ejecuta una consulta y convierte cualquier error de red o de la base en ErrorInfraestructura. */
async function q(origen, promesa) {
  let r;
  try { r = await promesa; } catch (e) { throw new ErrorInfraestructura(origen, e); }
  if (r.error) throw new ErrorInfraestructura(origen, r.error);
  return r.data;
}

/** Llama a una funcion de la base; los errores con nombre conocido se traducen a errores de puerto. */
async function rpc(sb, fn, args) {
  let r;
  try { r = await sb.rpc(fn, args); } catch (e) { throw new ErrorInfraestructura('supabase.' + fn, e); }
  if (r.error) {
    const m = r.error.message || '';
    if (m.includes('FACTURA_USADA')) throw new FacturaYaUsada();
    if (m.includes('LIMITE_DIARIO')) throw new LimiteDiario();
    if (m.includes('SALDO_INSUFICIENTE')) throw new SaldoInsuficiente();
    if (m.includes('NUMERO_OCUPADO')) throw new NumeroOcupado();
    throw new ErrorInfraestructura('supabase.' + fn, r.error);
  }
  return r.data;
}

export function crearClienteSupabase({ url, claveServicio }) {
  return createClient(url, claveServicio, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function crearSupabase(sb) {
  const iso = d => new Date(d).toISOString();

  const clientes = {
    async porId(id) { return aCliente(await q('clientes', sb.from('clientes').select('*').eq('id', id).maybeSingle())); },
    async porAuthId(authId) { return aCliente(await q('clientes', sb.from('clientes').select('*').eq('auth_id', authId).maybeSingle())); },
    async porDni(dni) { return aCliente(await q('clientes', sb.from('clientes').select('*').eq('dni', dni).maybeSingle())); },
    async porCelular(celular) { return aCliente(await q('clientes', sb.from('clientes').select('*').eq('celular', celular).maybeSingle())); },
    async crear(d) {
      return aCliente(await q('clientes', sb.from('clientes').insert({
        auth_id: d.authId, nombre: d.nombre, dni: d.dni, celular: d.celular, clave_hash: d.claveHash ?? null, avisos: d.avisos, acepta_terminos_en: iso(d.aceptaTerminosEn)
      }).select('*').single()));
    },
    async actualizar(id, cambios) {
      const fila = { actualizado_en: new Date().toISOString() };
      for (const [k, v] of Object.entries(cambios)) if (CAMPOS_CLIENTE[k]) fila[CAMPOS_CLIENTE[k]] = v;
      return aCliente(await q('clientes', sb.from('clientes').update(fila).eq('id', id).select('*').single()));
    },
    async borrar(id) { await q('clientes', sb.from('clientes').delete().eq('id', id)); },
    async claveDe(id) { return (await q('clientes', sb.from('clientes').select('clave_hash').eq('id', id).maybeSingle()))?.clave_hash ?? null; },
    async guardarClave(id, hash) { await q('clientes', sb.from('clientes').update({ clave_hash: hash, actualizado_en: new Date().toISOString() }).eq('id', id)); }
  };

  const cuentas = {
    acreditarFactura: ({ clienteId, clave, comprobante: c, puntos, detalle, ahora, desdeDia, maximoDiario }) => rpc(sb, 'acreditar_factura', {
      p_cliente: clienteId, p_clave: clave, p_cuit: c.cuit, p_pto_vta: c.ptoVta, p_tipo_cmp: c.tipoCmp, p_nro_cmp: c.nroCmp,
      p_fecha: c.fecha, p_importe: c.importe, p_cae: c.codAut, p_puntos: puntos, p_detalle: detalle,
      p_ahora: iso(ahora), p_desde_dia: iso(desdeDia), p_maximo_diario: maximoDiario
    }),
    canjear: ({ clienteId, premio, codigo, venceEn, ahora }) => rpc(sb, 'canjear_premio', {
      p_cliente: clienteId, p_premio: premio.id, p_codigo: codigo, p_vence_en: iso(venceEn), p_ahora: iso(ahora)
    }),
    vencerCodigos: ahora => rpc(sb, 'vencer_codigos', { p_ahora: iso(ahora) }),
    async aplicarCodigo(codigo, ahora) {
      const r = await rpc(sb, 'aplicar_codigo', { p_codigo: codigo, p_ahora: iso(ahora) });
      return r.estado === 'inexistente' ? r : { ...aCodigo(r), aplicadoAhora: r.aplicado_ahora };
    },
    comprarNumero: ({ clienteId, sorteo, numero, costo, ahora }) => rpc(sb, 'comprar_numero_sorteo', {
      p_cliente: clienteId, p_sorteo: iso(sorteo), p_numero: numero, p_costo: costo, p_ahora: iso(ahora)
    }),
    revertirFactura: ({ clave, detalle, ahora }) => rpc(sb, 'revertir_factura', { p_clave: clave, p_detalle: detalle, p_ahora: iso(ahora) })
  };

  const consultas = {
    async movimientos(clienteId, limite) {
      return (await q('movimientos', sb.from('movimientos').select('id,tipo,detalle,puntos,creado_en').eq('cliente_id', clienteId).order('id', { ascending: false }).limit(limite))).map(aMovimiento);
    },
    async codigosDe(clienteId, limite) {
      return (await q('codigos_canje', sb.from('codigos_canje').select('*').eq('cliente_id', clienteId).order('creado_en', { ascending: false }).limit(limite))).map(aCodigo);
    },
    async codigo(codigo) {
      return aCodigo(await q('codigos_canje', sb.from('codigos_canje').select('*, clientes(nombre)').eq('codigo', codigo).maybeSingle()));
    },
    async numerosDe(clienteId, sorteo) {
      return (await q('numeros_sorteo', sb.from('numeros_sorteo').select('numero').eq('cliente_id', clienteId).eq('sorteo', iso(sorteo)).order('id'))).map(f => f.numero);
    },
    async usoDeFactura(clave) {
      const f = await q('facturas_usadas', sb.from('facturas_usadas').select('usada_en').eq('clave', clave).maybeSingle());
      return f ? { usadaEn: new Date(f.usada_en) } : null;
    },
    async escaneosDesde(clienteId, desde) {
      const r = await q('facturas_usadas', sb.from('facturas_usadas').select('clave', { count: 'exact', head: true }).eq('cliente_id', clienteId).gte('usada_en', iso(desde)).then(x => ({ ...x, data: x.count })));
      return r ?? 0;
    }
  };

  return {
    clientes, cuentas, consultas,
    premios: {
      async listar() { return q('premios', sb.from('premios').select('*').eq('activo', true).order('orden')); },
      async porId(id) { return q('premios', sb.from('premios').select('*').eq('id', id).maybeSingle()); }
    },
    reglas: {
      async obtener() {
        const f = await q('reglas', sb.from('reglas').select('*').eq('id', 1).maybeSingle());
        return f ? {
          pesosPorPunto: f.pesos_por_punto, diasParaEscanear: f.dias_para_escanear, fechaDesde: f.fecha_desde, facturasPorDia: f.facturas_por_dia,
          minutosCodigo: f.minutos_codigo, puntosPorNumeroSorteo: f.puntos_por_numero_sorteo, cuitEmisor: f.cuit_emisor, puntosDeVenta: f.puntos_de_venta
        } : {};
      }
    },
    auditoria: {
      async registrarEscaneo({ clienteId, clave, ok, controlFallido, pasos, ahora }) {
        await q('intentos_escaneo', sb.from('intentos_escaneo').insert({ cliente_id: clienteId, clave, ok, control_fallido: controlFallido, pasos, creado_en: iso(ahora) }));
      }
    }
  };
}

/** Identidad: valida el token de Supabase Auth que manda el frontend. */
