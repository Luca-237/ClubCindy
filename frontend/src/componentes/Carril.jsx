import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { Icono } from './basicos.jsx';

// Carril de dos pantallas (Inicio y Premios) que se desliza con el dedo,
// y barra inferior que acompaña el movimiento (rayita que se estira y colores que cambian).

const suave = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const Carril = forwardRef(function Carril({ paginas, barra, alCambiar }, ref) {
  const pista = useRef(null), nav = useRef(null), anim = useRef(0);

  const marcar = useCallback(() => {
    const v = pista.current; if (!v?.clientWidth) return;
    const f = Math.max(0, Math.min(1, v.scrollLeft / v.clientWidth));
    nav.current?.style.setProperty('--f', f.toFixed(3));
    nav.current?.style.setProperty('--w', Math.abs(Math.sin(2 * Math.PI * f)).toFixed(3));
  }, []);

  const aterrizar = () => { const n = nav.current; if (!n) return; n.classList.remove('land'); void n.offsetWidth; n.classList.add('land'); };

  useImperativeHandle(ref, () => ({
    /** Va a la pagina i con una animacion de 0,75 s. */
    ir(i) {
      const v = pista.current; if (!v) return;
      cancelAnimationFrame(anim.current);
      const desde = v.scrollLeft, hasta = i * v.clientWidth, d = hasta - desde;
      if (Math.abs(d) < 1 || sinMovimiento()) { v.scrollLeft = hasta; return; }
      v.style.scrollSnapType = 'none';
      const t0 = performance.now();
      const paso = ahora => {
        const k = Math.min(1, (ahora - t0) / 750);
        v.scrollLeft = desde + d * suave(k);
        if (k < 1) anim.current = requestAnimationFrame(paso);
        else { v.style.scrollSnapType = ''; aterrizar(); }
      };
      anim.current = requestAnimationFrame(paso);
    }
  }), []);

  useEffect(() => {
    const v = pista.current; let t;
    const alDesplazar = () => { marcar(); clearTimeout(t); t = setTimeout(() => alCambiar(Math.round(v.scrollLeft / v.clientWidth)), 90); };
    v.addEventListener('scroll', alDesplazar, { passive: true });
    window.addEventListener('resize', marcar);
    return () => { v.removeEventListener('scroll', alDesplazar); window.removeEventListener('resize', marcar); };
  }, [marcar, alCambiar]);

  return <>
    <div className="stg"><div className="track" ref={pista}>{paginas}</div></div>
    <nav className="nav" ref={nav}>{barra}</nav>
  </>;
});

/** Botones de la barra inferior (van dentro del <nav> del carril). */
export function Navegacion({ actual, alTocar }) {
  const b = (k, cls, texto, icono) => (
    <button type="button" className={cls} aria-current={actual === k} onClick={() => alTocar(k)}>
      {k === 'escaner' ? <i><Icono n="scan" /></i> : <Icono n={icono} />}<span>{texto}</span>
    </button>
  );
  return <>{b('inicio', 'nh', 'Inicio', 'home')}{b('escaner', 'qr', 'Escanear')}{b('premios', 'nr', 'Premios', 'rewards')}</>;
}
