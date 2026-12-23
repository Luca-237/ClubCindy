import { useState } from 'react';
import { Icono } from '../componentes/basicos.jsx';

/** Campo de contraseña con boton para mostrarla u ocultarla. */
export function CampoClave({ id, etiqueta, valor, alCambiar, nueva = false }) {
  const [ver, setVer] = useState(false);
  return <>
    <label htmlFor={id}>{etiqueta}</label>
    <span className="clave">
      <input id={id} type={ver ? 'text' : 'password'} autoComplete={nueva ? 'new-password' : 'current-password'}
        value={valor} onChange={e => alCambiar(e.target.value)} maxLength={200} />
      <button type="button" className="icb" onClick={() => setVer(v => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={ver}>
        <Icono n={ver ? 'eyeOff' : 'eye'} />
      </button>
    </span>
  </>;
}

function Marca() {
  return (
    <div className="top">
      <span className="spk" style={{ right: 28, top: 30 }} aria-hidden="true">&#10022;</span>
      <span className="spk" style={{ right: 70, top: 120, fontSize: 9 }} aria-hidden="true">&#10022;</span>
      <h2 className="logo" aria-label="Club Cindy"><span>Club</span><span>Cindy</span></h2>
      <p>Sumá puntos con tus facturas y canjealos por descuentos en el local.</p>
    </div>
  );
}


/**
 * Primera pantalla: elegir entre sumarse al club o ingresar, y los dos formularios.
 * @param {{alRegistrar:(d:object)=>Promise<void>, alIngresar:(d:object)=>Promise<void>}} p
 */
/** El DNI se manda solo con numeros (se aceptan puntos y espacios al escribirlo). */
const soloDni = v => v.replace(/[\s.\-]/g, '');

export function Acceso({ alRegistrar, alIngresar }) {
  const [modo, setModo] = useState('inicio'); // inicio | alta | ingreso
  const [f, setF] = useState({ nombre: '', dni: '', celular: '', contrasena: '', repetir: '', acepta: false });
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const cambiar = k => v => setF(x => ({ ...x, [k]: v }));
  const ir = m => { setModo(m); setError(''); setF(x => ({ ...x, contrasena: '', repetir: '' })); };

  async function enviar(e) {
    e.preventDefault();
    if (modo === 'alta') {
      if (!f.nombre.trim()) return setError('Completá tu nombre.');
      if (!/^\d{7,8}$/.test(soloDni(f.dni))) return setError('Revisá el DNI: tiene 7 u 8 números.');
      if (f.celular.replace(/\D/g, '').length < 8) return setError('Revisá el celular: tiene que tener al menos 8 números.');
      if (!f.contrasena) return setError('Escribí una contraseña.');
      if (f.contrasena !== f.repetir) return setError('Las contraseñas no coinciden.');
      if (!f.acepta) return setError('Para sumarte tenés que aceptar los términos del programa.');
    } else if (!f.dni.trim() || !f.contrasena) return setError('Completá tu DNI y tu contraseña.');
    setEnviando(true); setError('');
    try {
      if (modo === 'alta') await alRegistrar({ nombre: f.nombre, dni: soloDni(f.dni), celular: f.celular, contrasena: f.contrasena, aceptaTerminos: true });
      else await alIngresar({ dni: soloDni(f.dni), contrasena: f.contrasena });
    } catch (err) { setError(err.message); setEnviando(false); }
  }

  return (
    <div className="lg">
      <Marca />
      {modo === 'inicio' ? (
        <div className="acc">
          <h3>Te damos la bienvenida al club</h3>
          <p className="note">Si es tu primera vez, sumate con tu DNI. Si ya tenés cuenta, ingresá con tu DNI y tu contraseña.</p>
          <div className="foot" style={{ padding: '16px 0 0' }}>
            <button className="b1" type="button" onClick={() => ir('alta')}>Sumarme al club</button>
            <button className="b2" type="button" onClick={() => ir('ingreso')}>Ya tengo cuenta, ingresar</button>
          </div>
        </div>
      ) : (
        <form onSubmit={enviar} noValidate>
          <div className="seg2" role="tablist" aria-label="Acceso">
            <button type="button" role="tab" aria-selected={modo === 'alta'} onClick={() => ir('alta')}>Sumarme</button>
            <button type="button" role="tab" aria-selected={modo === 'ingreso'} onClick={() => ir('ingreso')}>Ingresar</button>
          </div>
          {modo === 'alta' && <>
            <label htmlFor="regNombre">Nombre</label>
            <input id="regNombre" autoComplete="given-name" value={f.nombre} onChange={e => cambiar('nombre')(e.target.value)} />
          </>}
          <label htmlFor="regDni">DNI</label>
          <input id="regDni" inputMode="numeric" autoComplete="username" placeholder="Sin puntos" maxLength={10} value={f.dni} onChange={e => cambiar('dni')(e.target.value)} />
          {modo === 'alta' && <>
            <label htmlFor="regCelular">Celular (WhatsApp)</label>
            <input id="regCelular" inputMode="tel" autoComplete="tel" value={f.celular} onChange={e => cambiar('celular')(e.target.value)} />
            <small className="note">Para avisarte de tus puntos, códigos y sorteos.</small>
          </>}
          <CampoClave id="regClave" etiqueta={modo === 'alta' ? 'Creá una contraseña' : 'Contraseña'} valor={f.contrasena} alCambiar={cambiar('contrasena')} nueva={modo === 'alta'} />
          {modo === 'alta' && <>
            <small className="note">La que quieras: la vas a usar para ingresar la próxima vez.</small>
            <CampoClave id="regRepetir" etiqueta="Repetí la contraseña" valor={f.repetir} alCambiar={cambiar('repetir')} nueva />
            <label className="chk"><input type="checkbox" checked={f.acepta} onChange={e => cambiar('acepta')(e.target.checked)} /> Acepto los términos del programa y la política de privacidad (Ley 25.326).</label>
          </>}
          <div className="err" role="status">{error}</div>
          <div className="foot" style={{ padding: '16px 0 0' }}>
            <button className="b1" type="submit" disabled={enviando}>{enviando ? 'Un momento...' : modo === 'alta' ? 'Crear mi cuenta' : 'Ingresar'}</button>
            <button className="b2" type="button" onClick={() => ir('inicio')}>Volver</button>
          </div>
        </form>
      )}
    </div>
  );
}
