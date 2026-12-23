import { useEffect, useState } from 'react';
import { Icono } from '../componentes/basicos.jsx';
import { CampoClave } from './Registro.jsx';

const AVISOS = [
  ['puntos', 'Puntos sumados', 'Cuando se acredita una factura.'],
  ['sorteos', 'Sorteos', 'Recordatorio antes de cada sorteo y resultados.'],
  ['codigos', 'Códigos por vencer', 'Si tenés un canje sin usar.'],
  ['promociones', 'Novedades y promociones', 'Lanzamientos y puntos dobles.']
];

export function Perfil({ abierto, cliente, saldo, club, reglas, encuesta, alCambiar, alCerrar, abrirHoja, tema, alCerrarSesion, avisosCelular, escritorio = false }) {
  const [f, setF] = useState({});
  const [msg, setMsg] = useState({ tipo: 'err', texto: '' });
  const [guardando, setGuardando] = useState(false);
  const [clave, setClave] = useState({ actual: '', nueva: '', msg: '', tipo: 'err', enviando: false });

  useEffect(() => {
    if (abierto) {
      setF({ nombre: cliente.nombre, apellido: cliente.apellido ?? '', celular: cliente.celular, email: cliente.email ?? '', nacimiento: cliente.nacimiento ?? '' });
      setMsg({ tipo: 'err', texto: '' });
      setClave({ actual: '', nueva: '', msg: '', tipo: 'err', enviando: false });
    }
  }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps

  const campo = (k, etiqueta, props = {}) => <>
    <label htmlFor={'pf-' + k}>{etiqueta}</label>
    <input id={'pf-' + k} value={f[k] ?? ''} onChange={e => setF({ ...f, [k]: e.target.value })} {...props} />
  </>;

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    try { alCambiar(await club.actualizarPerfil(f)); setMsg({ tipo: 'ok', texto: 'Cambios guardados.' }); }
    catch (err) { setMsg({ tipo: 'err', texto: err.message }); }
    finally { setGuardando(false); }
  }

  async function cambiarClave(e) {
    e.preventDefault();
    setClave(c => ({ ...c, enviando: true, msg: '' }));
    try {
      await club.cambiarContrasena({ actual: clave.actual, nueva: clave.nueva });
      setClave({ actual: '', nueva: '', msg: 'Contraseña cambiada.', tipo: 'ok', enviando: false });
    } catch (err) { setClave(c => ({ ...c, msg: err.message, tipo: 'err', enviando: false })); }
  }

  async function aviso(k, v) {
    try { alCambiar(await club.actualizarAvisos({ [k]: v })); }
    catch (err) { setMsg({ tipo: 'err', texto: err.message }); }
  }

  const fila = (icono, t, d, onClick, cls = '') => (
    <button className={'it rowb2 ' + cls} type="button" onClick={onClick}>
      <span className="ci"><Icono n={icono} /></span><span className="tx"><b>{t}</b>{d && <small>{d}</small>}</span><Icono n="chev" />
    </button>
  );

  return (
    <div className={'prof' + (abierto ? ' on' : '')} aria-hidden={!abierto}>
      {escritorio
        ? <div className="pfh"><b>Configuración</b><button className="icb" type="button" onClick={alCerrar} aria-label="Cerrar"><Icono n="x" /></button></div>
        : <div className="pfh"><button className="icb" type="button" onClick={alCerrar} aria-label="Volver"><Icono n="back" /></button><b>Perfil y configuración</b></div>}
      <div className="pfw">
      <div className="c pfc">
        <span className="big">{(cliente.nombre[0] || '?').toUpperCase()}</span>
        <span><b>{cliente.nombre}{cliente.apellido ? ' ' + cliente.apellido : ''}</b><small>DNI {cliente.dni} · {saldo} pts</small></span>
      </div>

      <div className="secp">Datos personales</div>
      <form className="c pff" onSubmit={guardar} noValidate>
        {campo('nombre', 'Nombre', { autoComplete: 'given-name' })}
        {campo('apellido', 'Apellido', { autoComplete: 'family-name' })}
        {campo('celular', 'Celular (WhatsApp)', { inputMode: 'tel', autoComplete: 'tel' })}
        {campo('email', 'Email (opcional)', { type: 'email', inputMode: 'email', autoComplete: 'email' })}
        <label htmlFor="pf-dni">DNI</label>
        <input id="pf-dni" value={cliente.dni ?? ''} readOnly aria-readonly="true" className="fijo" />
        <small className="note">Es con lo que ingresás al club, por eso no se puede cambiar.</small>
        {cliente.nacimiento
          ? <><label htmlFor="pf-nac">Fecha de nacimiento</label>
              <input id="pf-nac" value={cliente.nacimiento.split('-').reverse().join('/')} readOnly aria-readonly="true" className="fijo" />
              <small className="note">Ya está cargada. Si hay un error, pedí que la corrijan en el local.</small></>
          : <>{campo('nacimiento', 'Fecha de nacimiento (opcional)', { type: 'date' })}
              <small className="note">{reglas?.puntosCumpleanos > 0 ? `Te regalamos ${reglas.puntosCumpleanos} puntos el día de tu cumpleaños. Cargala con al menos un mes de anticipación; después no se puede cambiar.` : 'Se carga una sola vez.'}</small></>}
        <div className={msg.tipo} role="status">{msg.texto}</div>
        <button className="b1" type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar cambios'}</button>
      </form>

      <div className="secp">Contraseña</div>
      <form className="c pff" onSubmit={cambiarClave} noValidate>
        <CampoClave id="pf-actual" etiqueta="Contraseña actual" valor={clave.actual} alCambiar={v => setClave(c => ({ ...c, actual: v }))} />
        <CampoClave id="pf-nueva" etiqueta="Contraseña nueva" valor={clave.nueva} alCambiar={v => setClave(c => ({ ...c, nueva: v }))} nueva />
        <div className={clave.tipo} role="status">{clave.msg}</div>
        <button className="b1" type="submit" disabled={clave.enviando || !clave.actual || !clave.nueva}>{clave.enviando ? 'Guardando...' : 'Cambiar contraseña'}</button>
      </form>

      <div className="secp">Apariencia</div>
      <div className="seg" role="group" aria-label="Tema">
        {[['light', 'Claro'], ['dark', 'Oscuro'], ['auto', 'Automático']].map(([k, t]) =>
          <button key={k} type="button" aria-pressed={tema.elegido === k} onClick={() => tema.elegir(k)}>{t}</button>)}
      </div>

      <div className="secp">Avisos</div>
      <div className="c">
        {avisosCelular && ['activo', 'inactivo'].includes(avisosCelular.estado) && <label className="tg">
          <span className="tx"><b>En este celular</b><small>{avisosCelular.error || 'Notificaciones del club aunque la app esté cerrada.'}</small></span>
          <input className="sw" type="checkbox" checked={avisosCelular.estado === 'activo'} disabled={avisosCelular.ocupado}
            onChange={e => (e.target.checked ? avisosCelular.activar() : avisosCelular.desactivar())} /></label>}
        {AVISOS.map(([k, t, d]) => (
          <label className="tg" key={k}><span className="tx"><b>{t}</b><small>{d}</small></span>
            <input className="sw" type="checkbox" checked={!!cliente.avisos?.[k]} onChange={e => aviso(k, e.target.checked)} /></label>
        ))}
      </div>

      <div className="secp">Cuenta</div>
      <div className="c">
        {encuesta && fila('star', 'Encuesta', reglas?.puntosEncuesta > 0 ? `Respondé y sumá ${reglas.puntosEncuesta} puntos` : 'Contanos cómo te fue', encuesta)}
        {fila('help', 'Ayuda', 'Preguntas frecuentes y contacto', () => abrirHoja('como'))}
        {fila('file', 'Términos y privacidad', 'Reglas del programa y Ley 25.326', () => abrirHoja('terminos'))}
        {fila('out', 'Cerrar sesión', '', alCerrarSesion)}
        {fila('trash', 'Darme de baja del club', 'Borra tus datos y tus puntos', () => abrirHoja('baja'), 'danger')}
      </div>
      <div className="ver"><span className="mini-logo">Club Cindy</span></div>
      </div>
    </div>
  );
}
