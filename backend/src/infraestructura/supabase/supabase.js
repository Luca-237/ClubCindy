// Adaptadores de Supabase (PostgreSQL). Traducen entre filas de la base y objetos del dominio,
// y convierten los errores de la base en errores de los puertos.
// Usa la clave service_role: este archivo solo corre en el servidor.

import { createClient } from '@supabase/supabase-js';
import { ErrorInfraestructura } from '../../dominio/errores.js';
import { FacturaYaUsada, LimiteDiario, SaldoInsuficiente, NumeroOcupado } from '../../aplicacion/puertos.js';

const aCliente = f => f && ({
  id: f.id, authId: f.auth_id, nombre: f.nombre, apellido: f.apellido, celular: f.celular, email: f.email,
  dni: f.dni, nacimiento: f.nacimiento, avisos: f.avisos, saldo: f.saldo, aceptaTerminosEn: new Date(f.acepta_terminos_en),
  notifVistasEn: f.notif_vistas_en ? new Date(f.notif_vistas_en) : null,
  nacimientoCargadoEn: f.nacimiento_cargado_en ? new Date(f.nacimiento_cargado_en) : null,
  bono: f.bono_multiplicador ? { multiplicador: Number(f.bono_multiplicador), venceEn: new Date(f.bono_vence_en) } : null,
  bonoOfrecidoEn: f.bono_ofrecido_en ? new Date(f.bono_ofrecido_en) : null,
  encuestaEstado: f.encuesta_estado ?? null
});
const CAMPOS_CLIENTE = { nombre: 'nombre', apellido: 'apellido', celular: 'celular', email: 'email', nacimiento: 'nacimiento', avisos: 'avisos',
  notifVistasEn: 'notif_vistas_en', nacimientoCargadoEn: 'nacimiento_cargado_en', bonoOfrecidoEn: 'bono_ofrecido_en', encuestaEstado: 'encuesta_estado' };

const aCodigo = f => f && ({
  codigo: f.codigo, clienteId: f.cliente_id, premioId: f.premio_id, premioNombre: f.premio_nombre, premioDescripcion: f.premio_descripcion,
  puntos: f.puntos, estado: f.estado, creadoEn: new Date(f.creado_en), venceEn: new Date(f.vence_en),
  usadoEn: f.usado_en ? new Date(f.usado_en) : null, clienteNombre: f.cliente_nombre ?? f.clientes?.nombre ?? null
});
const aSorteo = (f, vendidos = 0) => f && ({
  id: Number(f.id), fecha: new Date(f.fecha), premio: f.premio, descripcion: f.descripcion ?? '', estado: f.estado,
  numeroGanador: f.numero_ganador ?? null, ganadorId: f.ganador_id ?? null, ganadorNombre: f.ganador_nombre ?? null,
  sorteadoEn: f.sorteado_en ? new Date(f.sorteado_en) : null, sorteadoPor: f.admins?.nombre ?? null, numerosVendidos: vendidos
});
const aAdmin = f => f && ({
  id: f.id, usuario: f.usuario, nombre: f.nombre, claveHash: f.clave_hash, activo: f.activo, claveTemporal: f.clave_temporal,
  creadoEn: new Date(f.creado_en), ultimoIngreso: f.ultimo_ingreso ? new Date(f.ultimo_ingreso) : null
});
const CAMPOS_ADMIN = { nombre: 'nombre', claveHash: 'clave_hash', activo: 'activo', claveTemporal: 'clave_temporal', ultimoIngreso: 'ultimo_ingreso' };
const CAMPOS_REGLAS = { pesosPorPunto: 'pesos_por_punto', diasParaEscanear: 'dias_para_escanear', fechaDesde: 'fecha_desde', facturasPorDia: 'facturas_por_dia',
  diasCodigo: 'dias_codigo', puntosPorNumeroSorteo: 'puntos_por_numero_sorteo', puntosDeVenta: 'puntos_de_venta',
  puntosBienvenida: 'puntos_bienvenida', puntosCumpleanos: 'puntos_cumpleanos', diasInactivo: 'dias_inactivo',
  multiplicadorInactivo: 'multiplicador_inactivo', diasBono: 'dias_bono', puntosEncuesta: 'puntos_encuesta' };
const aPremio = f => f && ({ id: f.id, nombre: f.nombre, descripcion: f.descripcion, puntos: f.puntos, activo: f.activo, orden: f.orden, marca: f.marca ?? null, imagen: f.imagen ?? null });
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
      for (const [k, v] of Object.entries(cambios)) if (CAMPOS_CLIENTE[k]) fila[CAMPOS_CLIENTE[k]] = v instanceof Date ? iso(v) : v;
      if ('bono' in cambios) { fila.bono_multiplicador = cambios.bono?.multiplicador ?? null; fila.bono_vence_en = cambios.bono ? iso(cambios.bono.venceEn) : null; }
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

  // Cantidad de numeros vendidos por fecha de sorteo.
  async function vendidosPor(fechas) {
    if (!fechas.length) return new Map();
    const filas = await q('numeros_sorteo', sb.from('numeros_sorteo').select('sorteo').in('sorteo', fechas.map(iso)));
    const m = new Map();
    for (const f of filas) { const k = new Date(f.sorteo).getTime(); m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  }
  const SEL_SORTEO = '*, admins(nombre)';
  const conVendidos = async filas => {
    const m = await vendidosPor(filas.map(f => f.fecha));
    return filas.map(f => aSorteo(f, m.get(new Date(f.fecha).getTime()) ?? 0));
  };

  const sorteos = {
    async proximo(ahora) {
      const f = await q('sorteos', sb.from('sorteos').select(SEL_SORTEO).eq('estado', 'programado').gt('fecha', iso(ahora)).order('fecha').limit(1).maybeSingle());
      return f ? (await conVendidos([f]))[0] : null;
    },
    async listar() { return conVendidos(await q('sorteos', sb.from('sorteos').select(SEL_SORTEO).order('fecha', { ascending: false }).limit(100))); },
    async porId(id) {
      const f = await q('sorteos', sb.from('sorteos').select(SEL_SORTEO).eq('id', id).maybeSingle());
      return f ? (await conVendidos([f]))[0] : null;
    },
    async crear(d) {
      const f = await q('sorteos', sb.from('sorteos').insert({ fecha: iso(d.fecha), premio: d.premio, descripcion: d.descripcion ?? '' }).select(SEL_SORTEO).single());
      return aSorteo(f, 0);
    },
    async actualizar(id, c) {
      const fila = {};
      if (c.fecha) fila.fecha = iso(c.fecha);
      if ('premio' in c) fila.premio = c.premio;
      if ('descripcion' in c) fila.descripcion = c.descripcion;
      const f = await q('sorteos', sb.from('sorteos').update(fila).eq('id', id).select(SEL_SORTEO).single());
      return (await conVendidos([f]))[0];
    },
    async cancelar({ id, ahora }) { return { devueltos: await rpc(sb, 'cancelar_sorteo', { p_sorteo: id, p_ahora: iso(ahora) }) }; },
    async ganadoSinVer(clienteId) {
      const f = await q('sorteos', sb.from('sorteos').select(SEL_SORTEO).eq('estado', 'sorteado').eq('ganador_id', clienteId).is('ganador_visto_en', null)
        .order('sorteado_en', { ascending: false }).limit(1).maybeSingle());
      return f ? aSorteo(f) : null;
    },
    async marcarVisto(id, clienteId, ahora) {
      await q('sorteos', sb.from('sorteos').update({ ganador_visto_en: iso(ahora) }).eq('id', id).eq('ganador_id', clienteId).is('ganador_visto_en', null));
    },
    async sortear({ id, azar, adminId, ahora }) {
      const r = await rpc(sb, 'sortear', { p_sorteo: id, p_azar: azar, p_admin: adminId, p_ahora: iso(ahora) });
      return r ? sorteos.porId(id) : null;
    }
  };

  const aResumen = f => ({ id: f.id, nombre: f.nombre, apellido: f.apellido, dni: f.dni, celular: f.celular, email: f.email, saldo: f.saldo });
  const admin = {
    async adminPorUsuario(usuario) { return aAdmin(await q('admins', sb.from('admins').select('*').eq('usuario', usuario).maybeSingle())); },
    async adminPorId(id) {
      if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
      return aAdmin(await q('admins', sb.from('admins').select('*').eq('id', id).maybeSingle()));
    },
    async listarAdmins() { return (await q('admins', sb.from('admins').select('*').order('usuario'))).map(aAdmin); },
    async crearAdmin({ id, usuario, nombre, claveHash, ahora }) {
      return aAdmin(await q('admins', sb.from('admins').insert({ id, usuario, nombre, clave_hash: claveHash, creado_en: iso(ahora) }).select('*').single()));
    },
    async actualizarAdmin(id, cambios) {
      const fila = {};
      for (const [k, v] of Object.entries(cambios)) if (CAMPOS_ADMIN[k]) fila[CAMPOS_ADMIN[k]] = v instanceof Date ? iso(v) : v;
      return aAdmin(await q('admins', sb.from('admins').update(fila).eq('id', id).select('*').single()));
    },
    async buscarClientes(texto, limite) { return (await rpc(sb, 'buscar_clientes', { p_texto: texto, p_limite: limite })).map(aResumen); },
    ajustarPuntos: ({ clienteId, puntos, detalle, referencia, ahora }) => rpc(sb, 'ajustar_puntos', {
      p_cliente: clienteId, p_puntos: puntos, p_detalle: detalle, p_referencia: referencia, p_ahora: iso(ahora)
    }),
    async listarCodigos({ estado, texto, limite }) {
      let c = sb.from('codigos_canje').select('*, clientes(nombre, dni)').order('creado_en', { ascending: false }).limit(limite);
      if (estado) c = c.eq('estado', estado);
      if (texto) c = c.like('codigo', `%${texto}%`);
      return (await q('codigos_canje', c)).map(f => ({ ...aCodigo(f), clienteDni: f.clientes?.dni ?? null }));
    },
    async listarPremios() { return (await q('premios', sb.from('premios').select('*').order('orden'))).map(aPremio); },
    async crearPremio(p) { return aPremio(await q('premios', sb.from('premios').insert(p).select('*').single())); },
    async actualizarPremio(id, cambios) { return aPremio(await q('premios', sb.from('premios').update(cambios).eq('id', id).select('*').maybeSingle())); },
    async guardarReglas(cambios, ahora) {
      const fila = { actualizado_en: iso(ahora ?? new Date()) };
      for (const [k, v] of Object.entries(cambios)) if (CAMPOS_REGLAS[k]) fila[CAMPOS_REGLAS[k]] = v;
      await q('reglas', sb.from('reglas').update(fila).eq('id', 1));
    },
    async registrarAccion({ adminId, accion, clienteId, detalle, ahora }) {
      await q('acciones_admin', sb.from('acciones_admin').insert({ admin_id: adminId, accion, cliente_id: clienteId, detalle, creado_en: iso(ahora) }));
    },
    async listarAcciones(limite) {
      return (await q('acciones_admin', sb.from('acciones_admin').select('*, admins(nombre), clientes(nombre)').order('id', { ascending: false }).limit(limite)))
        .map(f => ({ id: f.id, adminId: f.admin_id, accion: f.accion, clienteId: f.cliente_id, detalle: f.detalle, creadoEn: new Date(f.creado_en),
          adminNombre: f.admins?.nombre ?? null, clienteNombre: f.clientes?.nombre ?? null }));
    }
  };

  const aNotificacion = f => ({ id: Number(f.id), titulo: f.titulo, cuerpo: f.cuerpo, tipo: f.tipo, clienteId: f.cliente_id ?? null,
    adminId: f.admin_id ?? null, enviados: f.enviados, fallidos: f.fallidos, creadoEn: new Date(f.creado_en) });
  const notificaciones = {
    async crear({ titulo, cuerpo, tipo, clienteId, adminId, ahora }) {
      return aNotificacion(await q('notificaciones', sb.from('notificaciones').insert({
        titulo, cuerpo, tipo, cliente_id: clienteId, admin_id: adminId, creado_en: iso(ahora)
      }).select('*').single()));
    },
    async registrarEnvio(id, { enviados, fallidos }) { await q('notificaciones', sb.from('notificaciones').update({ enviados, fallidos }).eq('id', id)); },
    async listar(limite) {
      return (await q('notificaciones', sb.from('notificaciones').select('*, admins(nombre), clientes(nombre)').order('id', { ascending: false }).limit(limite)))
        .map(f => ({ ...aNotificacion(f), adminNombre: f.admins?.nombre ?? null, clienteNombre: f.clientes?.nombre ?? null }));
    },
    async deCliente({ clienteId, desde, limite }) {
      const filas = await q('notificaciones', sb.from('notificaciones').select('id,titulo,cuerpo,tipo,creado_en')
        .or(`cliente_id.eq.${clienteId},and(cliente_id.is.null,creado_en.gte.${iso(desde)})`)
        .order('creado_en', { ascending: false }).order('id', { ascending: false }).limit(limite));
      return filas.map(f => ({ id: Number(f.id), titulo: f.titulo, cuerpo: f.cuerpo, tipo: f.tipo, creadoEn: new Date(f.creado_en) }));
    },
    async contarClientes() {
      return (await q('clientes', sb.from('clientes').select('id', { count: 'exact', head: true }).then(x => ({ ...x, data: x.count })))) ?? 0;
    }
  };

  const suscripciones = {
    async guardar({ clienteId, endpoint, p256dh, auth, ahora }) {
      await q('suscripciones_push', sb.from('suscripciones_push').upsert(
        { endpoint, cliente_id: clienteId, p256dh, auth, actualizado_en: iso(ahora) }, { onConflict: 'endpoint' }));
    },
    async borrar({ clienteId, endpoint }) { await q('suscripciones_push', sb.from('suscripciones_push').delete().eq('endpoint', endpoint).eq('cliente_id', clienteId)); },
    async borrarVencidas(endpoints) {
      if (endpoints.length) await q('suscripciones_push', sb.from('suscripciones_push').delete().in('endpoint', endpoints));
    },
    async paraEnvio({ clienteId, tipo }) { return rpc(sb, 'suscripciones_para', { p_cliente: clienteId, p_tipo: tipo }); }
  };

  const beneficios = {
    regalar: ({ clienteId, tipo, anio, puntos, detalle, ahora }) => rpc(sb, 'regalar_puntos', {
      p_cliente: clienteId, p_tipo: tipo, p_anio: anio, p_puntos: puntos, p_detalle: detalle, p_ahora: iso(ahora)
    }),
    async cumpleaneros({ anio, mes, dia, cargadoAntes }) {
      return (await rpc(sb, 'cumpleaneros', { p_mes: mes, p_dia: dia, p_anio: anio, p_cargado_antes: iso(cargadoAntes) })).map(aCliente);
    },
    async inactivos({ antes, limite }) { return (await rpc(sb, 'clientes_inactivos', { p_antes: iso(antes), p_limite: limite })).map(aCliente); },
    async codigosPorVencer({ hasta, ahora }) {
      return (await q('codigos_canje', sb.from('codigos_canje').select('codigo, cliente_id, premio_nombre, vence_en').eq('estado', 'pendiente')
        .is('recordado_en', null).gt('vence_en', iso(ahora)).lte('vence_en', iso(hasta)).limit(2000)))
        .map(f => ({ codigo: f.codigo, clienteId: f.cliente_id, premioNombre: f.premio_nombre, venceEn: new Date(f.vence_en) }));
    },
    async marcarRecordados(codigos, ahora) {
      if (codigos.length) await q('codigos_canje', sb.from('codigos_canje').update({ recordado_en: iso(ahora) }).in('codigo', codigos));
    }
  };

  const aCampana = f => f && ({ id: Number(f.id), nombre: f.nombre, desde: f.desde, hasta: f.hasta, multiplicador: Number(f.multiplicador), activa: f.activa });
  const campanas = {
    async listar() { return (await q('campanas', sb.from('campanas').select('*').order('desde', { ascending: false }).order('id', { ascending: false }).limit(200))).map(aCampana); },
    async activas(dia) { return (await q('campanas', sb.from('campanas').select('*').eq('activa', true).lte('desde', dia).gte('hasta', dia))).map(aCampana); },
    async crear(d) { return aCampana(await q('campanas', sb.from('campanas').insert(d).select('*').single())); },
    async actualizar(id, c) { return aCampana(await q('campanas', sb.from('campanas').update(c).eq('id', id).select('*').maybeSingle())); }
  };

  const aVitrina = f => f && ({ id: Number(f.id), titulo: f.titulo, foto: f.foto, marca: f.marca ?? null, nuevo: f.nuevo, activo: f.activo, orden: f.orden });
  const vitrina = {
    async listar() { return (await q('vitrina', sb.from('vitrina').select('*').eq('activo', true).order('orden').order('id'))).map(aVitrina); },
    async listarTodo() { return (await q('vitrina', sb.from('vitrina').select('*').order('orden').order('id'))).map(aVitrina); },
    async crear(d) { return aVitrina(await q('vitrina', sb.from('vitrina').insert(d).select('*').single())); },
    async actualizar(id, c) { return aVitrina(await q('vitrina', sb.from('vitrina').update(c).eq('id', id).select('*').maybeSingle())); }
  };

  const aPregunta = f => f && ({ id: Number(f.id), texto: f.texto, tipo: f.tipo, opciones: f.opciones ?? [], orden: f.orden, activa: f.activa });
  const encuesta = {
    async preguntas() { return (await q('encuesta_preguntas', sb.from('encuesta_preguntas').select('*').eq('activa', true).order('orden').order('id'))).map(aPregunta); },
    async todasLasPreguntas() { return (await q('encuesta_preguntas', sb.from('encuesta_preguntas').select('*').order('orden').order('id'))).map(aPregunta); },
    async crearPregunta(d) { return aPregunta(await q('encuesta_preguntas', sb.from('encuesta_preguntas').insert(d).select('*').single())); },
    async actualizarPregunta(id, c) { return aPregunta(await q('encuesta_preguntas', sb.from('encuesta_preguntas').update(c).eq('id', id).select('*').maybeSingle())); },
    responder: ({ clienteId, respuestas, puntos, anio, ahora }) => rpc(sb, 'responder_encuesta', {
      p_cliente: clienteId, p_respuestas: respuestas, p_puntos: puntos, p_anio: anio, p_ahora: iso(ahora)
    }),
    async respuestas(limite) {
      return (await q('encuesta_respuestas', sb.from('encuesta_respuestas').select('*, clientes(nombre)').order('creado_en', { ascending: false }).limit(limite)))
        .map(f => ({ clienteId: f.cliente_id, clienteNombre: f.clientes?.nombre ?? null, respuestas: f.respuestas, creadoEn: new Date(f.creado_en) }));
    }
  };

  const metricas = {
    async panel({ desde, inactivoAntes }) {
      const m = await rpc(sb, 'metricas_panel', { p_desde: iso(desde), p_inactivo_antes: iso(inactivoAntes) });
      return { ...m, importe: Number(m.importe) };
    },
    async ranking({ desde, limite }) {
      return (await rpc(sb, 'ranking_clientes', { p_desde: iso(desde), p_limite: limite })).map(f => ({
        id: f.id, nombre: f.nombre, apellido: f.apellido, dni: f.dni, saldo: f.saldo, visitas: Number(f.visitas), facturas: Number(f.facturas),
        importe: Number(f.importe), ultima: new Date(f.ultima)
      }));
    }
  };

  // Fotos de la vitrina en Storage (bucket publico "vitrina", migracion 011).
  const archivos = {
    async subirImagen({ nombre, datos, tipo }) {
      const balde = sb.storage.from('vitrina');
      await q('storage.vitrina', balde.upload(nombre, datos, { contentType: tipo, upsert: true, cacheControl: '31536000' }));
      return balde.getPublicUrl(nombre).data.publicUrl;
    }
  };

  return {
    clientes, cuentas, consultas, sorteos, admin, notificaciones, suscripciones, beneficios, campanas, vitrina, encuesta, metricas, archivos,
    premios: {
      async listar() { return (await q('premios', sb.from('premios').select('*').eq('activo', true).order('orden'))).map(aPremio); },
      async porId(id) { return aPremio(await q('premios', sb.from('premios').select('*').eq('id', id).maybeSingle())); }
    },
    reglas: {
      async obtener() {
        const f = await q('reglas', sb.from('reglas').select('*').eq('id', 1).maybeSingle());
        return f ? {
          pesosPorPunto: f.pesos_por_punto, diasParaEscanear: f.dias_para_escanear, fechaDesde: f.fecha_desde, facturasPorDia: f.facturas_por_dia,
          diasCodigo: f.dias_codigo, puntosPorNumeroSorteo: f.puntos_por_numero_sorteo, cuitEmisor: f.cuit_emisor, puntosDeVenta: f.puntos_de_venta,
          puntosBienvenida: f.puntos_bienvenida, puntosCumpleanos: f.puntos_cumpleanos, diasInactivo: f.dias_inactivo,
          multiplicadorInactivo: f.multiplicador_inactivo == null ? undefined : Number(f.multiplicador_inactivo), diasBono: f.dias_bono, puntosEncuesta: f.puntos_encuesta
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
