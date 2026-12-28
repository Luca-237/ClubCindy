// Panel de administracion del Club Cindy (/admin). Pensado para computadora.
import { useEffect, useMemo, useState } from 'react';
import { Icono, Falla, Dialogo, useAccion, Cargando } from './comunes.jsx';
import { crearApiAdmin } from './api-admin.js';
import { Clientes } from './Clientes.jsx';
import { Codigos } from './Codigos.jsx';
import { Premios } from './Premios.jsx';
import { Sorteos } from './Sorteos.jsx';
import { Reglas } from './Reglas.jsx';
import { Administradores, Historial } from './Equipo.jsx';
import { Notificaciones } from './Notificaciones.jsx';
import { Campanas, Vitrina, Encuesta, Metricas } from './Retencion.jsx';
import './admin.css';

const SECCIONES = [
  ['metricas', 'Métricas', 'chart'],
  ['clientes', 'Clientes', 'users'],
  ['codigos', 'Códigos de canje', 'ticket'],
  ['premios', 'Premios', 'rewards'],
  ['sorteos', 'Sorteos', 'trophy'],
  ['notificaciones', 'Notificaciones', 'bell'],
  ['campanas', 'Campañas', 'pct'],
  ['vitrina', 'Vitrina', 'image'],
  ['encuesta', 'Encuesta', 'star'],
  ['reglas', 'Reglas', 'sliders'],
  ['admins', 'Administradores', 'shield'],
  ['historial', 'Historial', 'clock']
];
const desdeUrl = () => { const s = location.hash.slice(1); return SECCIONES.some(([k]) => k === s) ? s : 'clientes'; };

export default function Admin({ base }) {
  const [vencio, setVencio] = useState(false);
  const api = useMemo(() => crearApiAdmin({ base, alVencer: () => setVencio(true) }), [base]);
  const [yo, setYo] = useState(null);
  const [estado, setEstado] = useState(api.tieneSesion() ? 'cargando' : 'ingreso');
  const [seccion, setSeccion] = useState(desdeUrl);
  const [reglas, setReglas] = useState(null);
  const [cuenta, setCuenta] = useState(false);

  useEffect(() => {
    document.title = 'Panel | Club Cindy';
    const m = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex, nofollow' });
    document.head.append(m);
    return () => m.remove();
  }, []);
  useEffect(() => { const f = () => setSeccion(desdeUrl()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  useEffect(() => { if (vencio) { setVencio(false); setYo(null); setEstado('ingreso'); } }, [vencio]);

  const cargar = async () => {
    try {
      const a = await api.yo();
      setYo(a); setEstado('listo');
      api.obtenerReglas().then(setReglas).catch(() => {});
    } catch { setEstado('ingreso'); }
  };
  useEffect(() => { if (estado === 'cargando') cargar(); }, [estado]); // eslint-disable-line react-hooks/exhaustive-deps

  const salir = () => { api.salir(); setYo(null); setEstado('ingreso'); };
  const ir = s => { location.hash = s; setSeccion(s); };

  if (estado === 'cargando') return <div className="ad ad-centro"><div style={{ width: 'min(420px, 90vw)' }}><Cargando /></div></div>;
  if (estado === 'ingreso') return <Ingreso api={api} alEntrar={() => setEstado('cargando')} />;
  if (yo.claveTemporal) return <div className="ad ad-centro"><div className="ad-login"><Marca /><CambiarClave api={api} temporal alListo={cargar} /><button type="button" className="ad-link" onClick={salir}>Salir</button></div></div>;

  return (
    <div className="ad ad-marco">
      <nav className="ad-menu" aria-label="Secciones">
        <Marca />
        {SECCIONES.map(([k, t, i]) => <button key={k} type="button" className={seccion === k ? 'on' : ''} aria-current={seccion === k ? 'page' : undefined} onClick={() => ir(k)}><Icono n={i} />{t}</button>)}
        <div className="ad-yo">
          <button type="button" onClick={() => setCuenta(true)}><Icono n="user" /><span><b>{yo.nombre}</b><small>Mi cuenta</small></span></button>
          <button type="button" className="ad-ico" onClick={salir} aria-label="Salir" title="Salir"><Icono n="out" /></button>
        </div>
      </nav>
      <main className="ad-main">
        {seccion === 'clientes' && <Clientes api={api} />}
        {seccion === 'codigos' && <Codigos api={api} />}
        {seccion === 'premios' && <Premios api={api} />}
        {seccion === 'sorteos' && <Sorteos api={api} costoNumero={reglas?.puntosPorNumeroSorteo} />}
        {seccion === 'notificaciones' && <Notificaciones api={api} />}
        {seccion === 'metricas' && <Metricas api={api} />}
        {seccion === 'campanas' && <Campanas api={api} />}
        {seccion === 'vitrina' && <Vitrina api={api} />}
        {seccion === 'encuesta' && <Encuesta api={api} puntos={reglas?.puntosEncuesta} />}
        {seccion === 'reglas' && <Reglas api={api} alCambiar={setReglas} />}
        {seccion === 'admins' && <Administradores api={api} yo={yo} />}
        {seccion === 'historial' && <Historial api={api} />}
      </main>
      {cuenta && <Dialogo titulo="Mi cuenta" alCerrar={() => setCuenta(false)}>
        <p>Usuario <code>{yo.usuario}</code></p>
        <CambiarClave api={api} alListo={() => setCuenta(false)} />
      </Dialogo>}
    </div>
  );
}

const Marca = () => <div className="ad-marca"><span>Club Cindy</span><small>Panel</small></div>;

function Ingreso({ api, alEntrar }) {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const { ocupado, error, correr } = useAccion();
  return (
    <div className="ad ad-centro">
      <form className="ad-login" onSubmit={e => { e.preventDefault(); correr(async () => { await api.ingresar(usuario, clave); alEntrar(); }); }}>
        <Marca />
        <h1>Ingresar al panel</h1>
        <label>Usuario<input value={usuario} onChange={e => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" required autoFocus /></label>
        <label>Contraseña<input type="password" value={clave} onChange={e => setClave(e.target.value)} autoComplete="current-password" required /></label>
        <Falla texto={error} />
        <button className="ad-btn ancho" disabled={ocupado}>Ingresar</button>
        <p className="ad-nota">¿Te olvidaste la contraseña? Pedile a otro administrador que te genere una nueva.</p>
      </form>
    </div>
  );
}

function CambiarClave({ api, temporal = false, alListo }) {
  const [d, setD] = useState({ actual: '', nueva: '', repetir: '' });
  const [hecho, setHecho] = useState(false);
  const { ocupado, error, correr } = useAccion();
  const campo = k => ({ value: d[k], onChange: e => setD({ ...d, [k]: e.target.value }) });
  return (
    <form className="ad-form" onSubmit={e => {
      e.preventDefault();
      correr(async () => {
        if (d.nueva !== d.repetir) throw new Error('Las contraseñas nuevas no coinciden.');
        await api.cambiarMiContrasena(d.actual, d.nueva);
        setHecho(true);
        setTimeout(alListo, temporal ? 0 : 900);
      });
    }}>
      {temporal && <><h1>Elegí tu contraseña</h1><p className="ad-nota">Entraste con una contraseña temporal. Cambiala para seguir.</p></>}
      <label>{temporal ? 'Contraseña temporal' : 'Contraseña actual'}<input type="password" {...campo('actual')} autoComplete="current-password" required /></label>
      <label>Contraseña nueva<input type="password" {...campo('nueva')} autoComplete="new-password" minLength={8} required /></label>
      <label>Repetila<input type="password" {...campo('repetir')} autoComplete="new-password" minLength={8} required /></label>
      <Falla texto={error} />
      {hecho && <p className="ad-ok">Contraseña cambiada.</p>}
      <div className="ad-pie"><button className="ad-btn" disabled={ocupado}>Cambiar contraseña</button></div>
    </form>
  );
}
