import { useEffect, useState } from 'react';
import { Icono } from '../componentes/basicos.jsx';

const AVISOS = [
  ['puntos', 'Puntos sumados', 'Cuando se acredita una factura.'],
  ['sorteos', 'Sorteos', 'Recordatorio antes de cada sorteo y resultados.'],
  ['codigos', 'Códigos por vencer', 'Si tenés un canje sin usar.'],
  ['promociones', 'Novedades y promociones', 'Lanzamientos y puntos dobles.']
];

export function Perfil({ abierto, cliente, saldo, club, alCambiar, alCerrar, abrirHoja, tema, alCerrarSesion }) {
  const [f, setF] = useState({});
  const [msg, setMsg] = useState({ tipo: 'err', texto: '' });
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (abierto) {
      setF({ nombre: cliente.nombre, apellido: cliente.apellido ?? '', celular: cliente.celular, email: cliente.email ?? '', dniCuit: cliente.dniCuit ?? '', nacimiento: cliente.nacimiento ?? '' });
      setMsg({ tipo: 'err', texto: '' });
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
      <div className="pfh"><button className="icb" type="button" onClick={alCerrar} aria-label="Volver"><Icono n="back" /></button><b>Perfil y configuración</b></div>
      <div className="c pfc">
        <span className="big">{(cliente.nombre[0] || '?').toUpperCase()}</span>
        <span><b>{cliente.nombre}{cliente.apellido ? ' ' + cliente.apellido : ''}</b><small>{cliente.celular} · {saldo} pts</small></span>
      </div>

      <div className="secp">Datos personales</div>
      <form className="c pff" onSubmit={guardar} noValidate>
        {campo('nombre', 'Nombre', { autoComplete: 'given-name' })}
        {campo('apellido', 'Apellido', { autoComplete: 'family-name' })}
        {campo('celular', 'Celular (WhatsApp)', { inputMode: 'tel', autoComplete: 'tel' })}
        {campo('email', 'Email (opcional)', { type: 'email', inputMode: 'email', autoComplete: 'email' })}
        {campo('dniCuit', 'DNI o CUIT (opcional)', { inputMode: 'numeric' })}
        <small className="note">Si la factura sale a tu nombre, con esto la reconocemos más rápido.</small>
        {campo('nacimiento', 'Fecha de nacimiento (opcional)', { type: 'date' })}
        <small className="note">Para mandarte un regalo en tu cumpleaños.</small>
        <div className={msg.tipo} role="status">{msg.texto}</div>
        <button className="b1" type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar cambios'}</button>
      </form>

      <div className="secp">Apariencia</div>
      <div className="seg" role="group" aria-label="Tema">
        {[['light', 'Claro'], ['dark', 'Oscuro'], ['auto', 'Automático']].map(([k, t]) =>
          <button key={k} type="button" aria-pressed={tema.elegido === k} onClick={() => tema.elegir(k)}>{t}</button>)}
      </div>

      <div className="secp">Avisos por WhatsApp</div>
      <div className="c">
        {AVISOS.map(([k, t, d]) => (
          <label className="tg" key={k}><span className="tx"><b>{t}</b><small>{d}</small></span>
            <input className="sw" type="checkbox" checked={!!cliente.avisos?.[k]} onChange={e => aviso(k, e.target.checked)} /></label>
        ))}
      </div>

      <div className="secp">Cuenta</div>
      <div className="c">
        {fila('help', 'Ayuda', 'Preguntas frecuentes y contacto', () => abrirHoja('como'))}
        {fila('file', 'Términos y privacidad', 'Reglas del programa y Ley 25.326', () => abrirHoja('terminos'))}
        {fila('out', 'Cerrar sesión', '', alCerrarSesion)}
        {fila('trash', 'Darme de baja del club', 'Borra tus datos y tus puntos', () => abrirHoja('baja'), 'danger')}
      </div>
      <div className="ver"><span className="mini-logo">Club Cindy</span></div>
    </div>
  );
}
