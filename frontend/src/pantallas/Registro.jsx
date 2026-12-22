import { useState } from 'react';

export function Registro({ alRegistrar }) {
  const [nombre, setNombre] = useState('');
  const [celular, setCelular] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    if (!nombre.trim()) return setError('Completá tu nombre.');
    if (celular.replace(/\D/g, '').length < 8) return setError('Revisá el celular: tiene que tener al menos 8 números.');
    if (!acepta) return setError('Para sumarte tenés que aceptar los términos del programa.');
    setEnviando(true); setError('');
    try { await alRegistrar({ nombre, celular, aceptaTerminos: true }); }
    catch (err) { setError(err.message); }
    finally { setEnviando(false); }
  }

  return (
    <div className="lg">
      <div className="top">
        <span className="spk" style={{ right: 28, top: 30 }} aria-hidden="true">&#10022;</span>
        <span className="spk" style={{ right: 70, top: 120, fontSize: 9 }} aria-hidden="true">&#10022;</span>
        <h2 className="logo" aria-label="Club Cindy"><span>Club</span><span>Cindy</span></h2>
        <p>Sumá puntos con tus facturas y canjealos por descuentos en el local.</p>
      </div>
      <form onSubmit={enviar} noValidate>
        <label htmlFor="regNombre">Nombre</label>
        <input id="regNombre" autoComplete="given-name" value={nombre} onChange={e => setNombre(e.target.value)} />
        <label htmlFor="regCelular">Celular</label>
        <input id="regCelular" inputMode="tel" autoComplete="tel" value={celular} onChange={e => setCelular(e.target.value)} />
        <label className="chk"><input type="checkbox" checked={acepta} onChange={e => setAcepta(e.target.checked)} /> Acepto los términos del programa y la política de privacidad (Ley 25.326).</label>
        <div className="err" role="status">{error}</div>
        <div className="foot" style={{ padding: '16px 0 0' }}><button className="b1" type="submit" disabled={enviando}>{enviando ? 'Un momento...' : 'Continuar'}</button></div>
      </form>
    </div>
  );
}
