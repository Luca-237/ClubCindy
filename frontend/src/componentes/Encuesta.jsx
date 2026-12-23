import { useEffect, useState } from 'react';
import { Hoja, Icono } from './basicos.jsx';

/**
 * Encuesta corta despues de la primera compra. Las preguntas y los puntos de regalo los arma el panel.
 * "Ahora no" la guarda: no vuelve a saltar sola, pero queda en el perfil.
 */
export function Encuesta({ abierta, club, alCerrar, alResponder }) {
  const [datos, setDatos] = useState(null);
  const [resp, setResp] = useState({});
  const [estado, setEstado] = useState({ enviando: false, error: '', hecho: null });

  useEffect(() => {
    if (!abierta) return;
    setResp({}); setEstado({ enviando: false, error: '', hecho: null });
    club.encuesta().then(setDatos).catch(e => setEstado(s => ({ ...s, error: e.message })));
  }, [abierta, club]);

  const poner = (id, v) => setResp(r => ({ ...r, [id]: v }));
  const preguntas = datos?.preguntas ?? [];
  const completa = preguntas.every(p => p.tipo === 'texto' || resp[p.id] != null);

  async function enviar() {
    setEstado(s => ({ ...s, enviando: true, error: '' }));
    try { const r = await club.responderEncuesta(resp); setEstado({ enviando: false, error: '', hecho: r }); alResponder(r); }
    catch (e) { setEstado({ enviando: false, error: e.message, hecho: null }); }
  }
  async function ahoraNo() { await club.descartarEncuesta().catch(() => {}); alCerrar(); }

  if (estado.hecho) return <Hoja abierta={abierta} titulo="¡Gracias por responder!" alCerrar={alCerrar}>
    <div className="top enc-ok"><div className="badge"><Icono n="check" /></div>
      {estado.hecho.puntos > 0 && <p>Te sumamos <b>{estado.hecho.puntos} puntos</b>. Tu saldo ahora es {estado.hecho.saldo} pts.</p>}</div>
    <div className="foot"><button className="b1" type="button" onClick={alCerrar}>Listo</button></div>
  </Hoja>;

  return <Hoja abierta={abierta} titulo="¿Cómo te fue en tu compra?"
    subtitulo={datos?.puntos > 0 ? `Respondé ${preguntas.length === 1 ? 'una pregunta' : preguntas.length + ' preguntas'} y te regalamos ${datos.puntos} puntos.` : 'Nos ayuda a mejorar el club.'} alCerrar={alCerrar}>
    {!datos && !estado.error && <p className="note">Cargando...</p>}
    {preguntas.map(p => <fieldset className="enc" key={p.id}>
      <legend>{p.texto}</legend>
      {p.tipo === 'estrellas' && <div className="estrellas" role="radiogroup" aria-label={p.texto}>
        {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={resp[p.id] === n} aria-label={n + (n === 1 ? ' estrella' : ' estrellas')}
          className={resp[p.id] >= n ? 'on' : ''} onClick={() => poner(p.id, n)}><Icono n="star" /></button>)}
      </div>}
      {p.tipo === 'opciones' && <div className="opcs">
        {p.opciones.map(o => <button key={o} type="button" aria-pressed={resp[p.id] === o} onClick={() => poner(p.id, o)}>{o}</button>)}
      </div>}
      {p.tipo === 'texto' && <textarea rows="2" maxLength="300" placeholder="Opcional" value={resp[p.id] ?? ''} onChange={e => poner(p.id, e.target.value)} />}
    </fieldset>)}
    {estado.error && <p className="err" role="alert">{estado.error}</p>}
    <div className="foot">
      <button className="b1" type="button" disabled={!datos || !completa || estado.enviando} onClick={enviar}>{estado.enviando ? 'Enviando...' : 'Enviar respuestas'}</button>
      <button className="b2" type="button" onClick={ahoraNo}>Ahora no</button>
    </div>
  </Hoja>;
}

/** Aviso a primera vista cuando el cliente gano un sorteo. "Ver premio" muestra el detalle; al cerrar queda visto. */
export function PremioGanado({ premio, alCerrar }) {
  const [ver, setVer] = useState(false);
  return <Hoja abierta={!!premio} titulo={ver ? premio?.premio : '¡Ganaste el sorteo!'} subtitulo={ver ? '' : premio ? `Salió tu número ${premio.numero}.` : ''} alCerrar={alCerrar}>
    {premio && !ver && <>
      <div className="ganaste"><Icono n="trophy" /><div className="bignum">N° {premio.numero}</div></div>
      <div className="foot"><button className="b1" type="button" onClick={() => setVer(true)}>Ver premio</button></div>
    </>}
    {premio && ver && <>
      {premio.descripcion && <p className="note" style={{ fontSize: 14 }}>{premio.descripcion}</p>}
      <div className="kv" style={{ margin: '8px 0 0' }}>
        <div><span>Número ganador</span><b>{premio.numero}</b></div>
        <div><span>Cómo retirarlo</span><b>En el local, con tu DNI</b></div>
      </div>
      <p className="note">Te vamos a contactar para coordinar la entrega.</p>
      <div className="foot"><button className="b1" type="button" onClick={alCerrar}>Listo</button></div>
    </>}
  </Hoja>;
}
