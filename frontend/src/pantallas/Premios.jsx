import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Icono } from '../componentes/basicos.jsx';
import { estadoCodigo, fechaHora } from '../nucleo/formato.js';

/** Barra y "Te faltan X pts" debajo de cada premio que todavia no alcanza. */
const Falta = ({ saldo, puntos }) => (saldo >= puntos ? null : <>
  <span className="mm"><i style={{ width: Math.max(0, saldo / puntos * 100) + '%' }} /></span>
  <small className="falta">Te faltan {puntos - Math.max(0, saldo)} pts</small>
</>);

function Premio({ p, saldo, alElegir }) {
  const ok = saldo >= p.puntos;
  return (
    <button className="c rw" type="button" aria-disabled={!ok} onClick={() => ok && alElegir(p)}>
      {p.imagen
        ? <span className="ci cimg"><img src={p.imagen} alt="" loading="lazy" referrerPolicy="no-referrer" /></span>
        : <span className="ci"><Icono n={p.id.startsWith('d') ? 'pct' : 'rewards'} /></span>}
      <span className="tx"><b>{p.nombre}</b><small>{p.descripcion}</small><Falta saldo={saldo} puntos={p.puntos} /></span>
      <span className="pt">{p.puntos} pts</span>
    </button>
  );
}

export function Premios({ saldo, premios, sorteo, alElegir, alSorteo }) {
  // Agrupados por marca: primero los del club (sin marca), despues cada marca en orden de aparicion.
  const grupos = [];
  for (const p of premios) {
    const k = p.marca || '';
    let g = grupos.find(x => x.marca === k);
    if (!g) grupos.push(g = { marca: k, lista: [] });
    g.lista.push(p);
  }
  grupos.sort((a, b) => (a.marca ? 1 : 0) - (b.marca ? 1 : 0));
  const hayMarcas = grupos.some(g => g.marca);
  return <div className="pw">
    <div className="ph"><h2>Premios</h2><span className="chip">{saldo} pts disponibles</span></div>
    {grupos.map(g => <section key={g.marca || 'club'}>
      {hayMarcas && <h3 className="pgt">{g.marca || 'Del club'}</h3>}
      <div className="pgrid">{g.lista.map(p => <Premio key={p.id} p={p} saldo={saldo} alElegir={alElegir} />)}</div>
    </section>)}
    {sorteo && <section>
      <h3 className="pgt">Sorteo</h3>
      <div className="pgrid">
        <button className="c rw" type="button" aria-disabled={saldo < sorteo.costo} onClick={() => saldo >= sorteo.costo && alSorteo()}>
          <span className="ci"><Icono n="ticket" /></span>
          <span className="tx"><b>Número para el sorteo: {sorteo.premio}</b><small>Se sortea el {fechaHora(sorteo.fecha)}</small><Falta saldo={saldo} puntos={sorteo.costo} /></span>
          <span className="pt">{sorteo.costo} pts</span>
        </button>
      </div>
    </section>}
  </div>;
}

export function CodigoCanje({ codigo, alVolver }) {
  const lienzo = useRef(null);
  const [, tic] = useState(0);
  useEffect(() => { QRCode.toCanvas(lienzo.current, codigo.codigo, { width: 320, margin: 1 }).catch(() => {}); }, [codigo.codigo]);
  useEffect(() => { const t = setInterval(() => tic(x => x + 1), 15000); return () => clearInterval(t); }, []);
  const e = estadoCodigo(codigo);
  return <>
    <div className="hd2"><button className="icb" type="button" onClick={alVolver} aria-label="Volver"><Icono n="back" /></button><b>Tu código</b></div>
    <div className="c codec codw">
      <small>{codigo.premioNombre}</small>
      <div className="code">{codigo.codigo}</div>
      <div className="cqr"><canvas ref={lienzo} /></div>
      <span className={'tm ' + e.clase}><Icono n="clock" />{e.texto}</span>
      <p className="note">Mostralo en la caja del local antes de pagar.</p>
    </div>
  </>;
}
