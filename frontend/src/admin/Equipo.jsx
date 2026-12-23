// Administradores del panel e historial de acciones.
import { useState } from 'react';
import { Icono, Cabecera, Falla, Vacio, Cargando, Estado, Dialogo, ClaveUnaVez, Confirmar, useCarga, useAccion, fechaHoraCorta, numero } from './comunes.jsx';

export function Administradores({ api, yo }) {
  const { datos: lista, error, recargar } = useCarga(() => api.listarAdmins(), []);
  const [nuevo, setNuevo] = useState(false);
  const [clave, setClave] = useState(null);
  const [pedir, setPedir] = useState(null); // { admin, que: 'activo'|'clave' }

  return <>
    <Cabecera titulo="Administradores" detalle="Cada persona entra con su usuario. Todo lo que hace queda en el historial.">
      <button type="button" className="ad-btn" onClick={() => setNuevo(true)}><Icono n="plus" />Agregar administrador</button>
    </Cabecera>
    <Falla texto={error} />
    {!lista ? <Cargando /> : (
      <table className="ad-tabla">
        <thead><tr><th>Usuario</th><th>Nombre</th><th>Último ingreso</th><th>Estado</th><th /></tr></thead>
        <tbody>{lista.map(a => (
          <tr key={a.id} className={a.activo ? '' : 'apagado'}>
            <td><code>{a.usuario}</code>{a.id === yo.id && <small className="ad-gris"> (vos)</small>}</td><td>{a.nombre}</td>
            <td className="ad-fecha">{a.ultimoIngreso ? fechaHoraCorta(a.ultimoIngreso) : 'Nunca'}</td>
            <td><Estado valor={a.activo ? 'activo' : 'inactivo'} />{a.claveTemporal && a.activo && <small className="ad-gris"> clave temporal</small>}</td>
            <td className="ad-acciones">{a.id !== yo.id && <>
              <button type="button" className="ad-btn chico sec" onClick={() => setPedir({ admin: a, que: 'clave' })}>Nueva clave</button>
              <button type="button" className="ad-btn chico sec" onClick={() => setPedir({ admin: a, que: 'activo' })}>{a.activo ? 'Desactivar' : 'Activar'}</button>
            </>}</td>
          </tr>))}</tbody>
      </table>
    )}
    {nuevo && <NuevoAdmin api={api} alCerrar={() => setNuevo(false)} alCrear={async r => { setNuevo(false); setClave({ clave: r.clave, para: r.admin.nombre }); await recargar(); }} />}
    {pedir && <Confirmar
      titulo={pedir.que === 'clave' ? '¿Generar una contraseña nueva?' : pedir.admin.activo ? '¿Desactivar al administrador?' : '¿Activar al administrador?'}
      texto={pedir.que === 'clave' ? 'Generar' : pedir.admin.activo ? 'Desactivar' : 'Activar'} peligro={pedir.que === 'activo' && pedir.admin.activo}
      alCerrar={() => setPedir(null)}
      alConfirmar={async () => {
        const r = await api.actualizarAdmin(pedir.admin.id, pedir.que === 'clave' ? { claveTemporal: true } : { activo: !pedir.admin.activo });
        if (r.clave) setClave({ clave: r.clave, para: pedir.admin.nombre });
        await recargar();
      }}>
      <p>{pedir.que === 'clave'
        ? <>La contraseña actual de <b>{pedir.admin.nombre}</b> deja de funcionar. Al entrar con la nueva le pide cambiarla.</>
        : pedir.admin.activo ? <><b>{pedir.admin.nombre}</b> no va a poder entrar al panel. Se puede volver a activar.</> : <><b>{pedir.admin.nombre}</b> va a poder entrar de nuevo con su contraseña.</>}</p>
    </Confirmar>}
    {clave && <ClaveUnaVez clave={clave.clave} para={clave.para} alCerrar={() => setClave(null)} />}
  </>;
}

function NuevoAdmin({ api, alCerrar, alCrear }) {
  const [usuario, setUsuario] = useState('');
  const [nombre, setNombre] = useState('');
  const { ocupado, error, correr } = useAccion();
  return (
    <Dialogo titulo="Agregar administrador" alCerrar={alCerrar}>
      <form className="ad-form" onSubmit={e => { e.preventDefault(); correr(async () => alCrear(await api.crearAdmin({ usuario, nombre }))); }}>
        <label>Usuario<input value={usuario} onChange={e => setUsuario(e.target.value.toLowerCase().replace(/\s/g, ''))} maxLength={40} required autoFocus placeholder="Ej. mariela" autoComplete="off" /></label>
        <label>Nombre<input value={nombre} onChange={e => setNombre(e.target.value)} maxLength={60} required placeholder="Ej. Mariela" /></label>
        <p className="ad-nota">Se genera una contraseña temporal que vas a ver una sola vez. Al entrar, le pide cambiarla.</p>
        <Falla texto={error} />
        <div className="ad-pie"><button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button><button className="ad-btn" disabled={ocupado}>Agregar</button></div>
      </form>
    </Dialogo>
  );
}

const NOMBRES_REGLAS = {
  pesosPorPunto: 'pesos por punto', facturasPorDia: 'facturas por día', fechaDesde: 'desde la fecha', diasParaEscanear: 'días para escanear',
  puntosDeVenta: 'puntos de venta', puntosPorNumeroSorteo: 'puntos por número', minutosCodigo: 'minutos del código', diasCodigo: 'días del código',
  puntosBienvenida: 'puntos de bienvenida', puntosCumpleanos: 'puntos de cumpleaños', puntosEncuesta: 'puntos de la encuesta',
  diasInactivo: 'días sin comprar', multiplicadorInactivo: 'multiplicador', diasBono: 'días del bono'
};
const ACCIONES = {
  ajuste_puntos: x => `${x.puntos > 0 ? 'Dio' : 'Quitó'} ${numero(Math.abs(x.puntos))} puntos: ${x.motivo}`,
  clave_temporal_cliente: () => 'Generó una contraseña temporal',
  crear_campana: x => `Creó la campaña ${x.nombre} (x${String(x.multiplicador).replace('.', ',')}, del ${x.desde} al ${x.hasta})`,
  editar_campana: x => `Editó la campaña ${x.nombre}${'activa' in x ? (x.activa ? ': activada' : ': pausada') : ''}`,
  crear_vitrina: x => `Agregó a la vitrina: ${x.titulo}`,
  editar_vitrina: x => `Editó en la vitrina: ${x.titulo}${'activo' in x ? (x.activo ? ' (visible)' : ' (oculto)') : ''}`,
  crear_pregunta: x => `Agregó a la encuesta: ${x.texto}`,
  editar_pregunta: x => `Editó la pregunta: ${x.texto}`,
  aplicar_codigo: x => `Marcó usado el código ${x.codigo} (${x.premio})`,
  crear_premio: x => `Creó el premio ${x.nombre} (${numero(x.puntos)} pts)`,
  editar_premio: x => `Editó el premio ${x.id}${'activo' in x ? (x.activo ? ': activado' : ': pausado') : ''}${'puntos' in x ? `, ${numero(x.puntos)} pts` : ''}`,
  crear_sorteo: x => `Programó el sorteo ${x.premio} para el ${fechaHoraCorta(x.fecha)}`,
  editar_sorteo: x => `Editó el sorteo ${x.premio ?? 'N° ' + x.id}${x.fecha ? `: ahora el ${fechaHoraCorta(x.fecha)}` : ''}`,
  cancelar_sorteo: x => `Canceló el sorteo ${x.premio}${x.devueltos ? ` y devolvió ${numero(x.devueltos)} pts` : ''}`,
  sortear: x => x.numero ? `Sorteó ${x.premio}: ganó el N° ${x.numero} (${x.ganador})` : `Sorteó ${x.premio} sin números vendidos`,
  editar_reglas: x => 'Cambió las reglas: ' + Object.entries(x).map(([k, v]) => `${NOMBRES_REGLAS[k] ?? k} = ${Array.isArray(v) ? v.join(', ') || 'todos' : v ?? 'vacío'}`).join('; '),
  crear_admin: x => `Agregó al administrador ${x.usuario}`,
  activar_admin: x => `Activó a ${x.usuario}`,
  desactivar_admin: x => `Desactivó a ${x.usuario}`,
  clave_temporal_admin: x => `Generó una clave nueva para ${x.usuario}`,
  cambio_clave_propia: () => 'Cambió su contraseña',
  notificacion: x => `Mandó la notificación "${x.titulo}" ${x.para === 'todos' ? 'a todos' : 'al cliente'}${x.enviados ? ` (llegó a ${numero(x.enviados)} celulares)` : ''}`
};

export function Historial({ api }) {
  const { datos: lista, error } = useCarga(() => api.listarAcciones(), []);
  return <>
    <Cabecera titulo="Historial" detalle="Las últimas 200 acciones hechas desde el panel." />
    <Falla texto={error} />
    {!lista ? <Cargando /> : !lista.length ? <Vacio texto="Todavía no hay acciones." /> : (
      <table className="ad-tabla">
        <thead><tr><th>Fecha</th><th>Administrador</th><th>Acción</th><th>Cliente</th></tr></thead>
        <tbody>{lista.map(x => (
          <tr key={x.id}>
            <td className="ad-fecha">{fechaHoraCorta(x.creadoEn)}</td><td>{x.adminNombre ?? 'Borrado'}</td>
            <td>{(ACCIONES[x.accion] ?? (() => x.accion))(x.detalle ?? {})}</td><td>{x.clienteNombre ?? ''}</td>
          </tr>))}</tbody>
      </table>
    )}
  </>;
}
