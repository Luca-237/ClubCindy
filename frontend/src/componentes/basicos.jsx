import { useEffect, useRef, useState } from 'react';
import { ICONOS } from '../nucleo/iconos.js';
import { partesRestantes } from '../nucleo/formato.js';

export function Icono({ n }) {
  return <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONOS[n] ?? '' }} />;
}

/** Hoja inferior que se cierra tocando el fondo o arrastrando hacia abajo. */
export function Hoja({ abierta, titulo, subtitulo, alCerrar, children }) {
  const sh = useRef(null), arrastre = useRef(null);
  useEffect(() => { if (sh.current) sh.current.style.transform = ''; }, [abierta]);
  useEffect(() => {
    if (!abierta) return;
    const tecla = e => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierta, alCerrar]);
  const abajo = e => { if (matchMedia('(min-width: 768px)').matches) return; arrastre.current = { y: e.clientY, h: sh.current.offsetHeight }; sh.current.style.transition = 'none'; e.currentTarget.setPointerCapture(e.pointerId); };
  const mover = e => { const a = arrastre.current; if (!a) return; sh.current.style.transform = `translateY(${Math.max(0, e.clientY - a.y)}px)`; };
  const soltar = e => {
    const a = arrastre.current; if (!a) return; arrastre.current = null;
    sh.current.style.transition = ''; sh.current.style.transform = '';
    if (e.clientY - a.y > a.h * 0.25) alCerrar();
  };
  return (
    <div className={'sheet' + (abierta ? ' on' : '')} aria-hidden={!abierta}>
      <div className="bk" onClick={alCerrar} />
      <div className="sh" ref={sh} role="dialog" aria-label={titulo}>
        <div className="grab" onPointerDown={abajo} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
          <h3>{titulo}</h3>{subtitulo && <p>{subtitulo}</p>}
        </div>
        <div className="sbody">{children}</div>
      </div>
    </div>
  );
}

export function CuentaRegresiva({ hasta }) {
  const [, tic] = useState(0);
  useEffect(() => { const t = setInterval(() => tic(x => x + 1), 1000); return () => clearInterval(t); }, []);
  return <div className="cd">{partesRestantes(hasta).map(p => <div key={p.etiqueta}><b>{p.valor}</b><span>{p.etiqueta}</span></div>)}</div>;
}

/** Boton redondo del inicio, con respuesta naranja al tocarlo. */
export function Accion({ icono, texto, onClick }) {
  return <button className="act" type="button" onClick={onClick}><i><Icono n={icono} /></i>{texto}</button>;
}
