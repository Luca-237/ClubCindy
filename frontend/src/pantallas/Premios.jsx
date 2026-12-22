import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Icono } from '../componentes/basicos.jsx';
import { estadoCodigo } from '../nucleo/formato.js';

export function Premios({ saldo, premios, alElegir }) {
  return <div className="pw">
    <div className="ph"><h2>Premios</h2><span className="chip">{saldo} pts disponibles</span></div>
    <div className="pgrid">{premios.map(p => {
      const falta = p.puntos - saldo, ok = falta <= 0;
      return (
        <button key={p.id} className="c rw" type="button" aria-disabled={!ok} onClick={() => ok && alElegir(p)}>
          <span className="ci"><Icono n={p.id.startsWith('d') ? 'pct' : 'rewards'} /></span>
          <span className="tx"><b>{p.nombre}</b><small>{p.descripcion}</small>
            {!ok && <><span className="mm"><i style={{ width: Math.max(0, saldo / p.puntos * 100) + '%' }} /></span><small>Te faltan {falta} pts</small></>}
          </span>
          <span className="pt">{p.puntos} pts</span>
        </button>
      );
    })}</div>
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
