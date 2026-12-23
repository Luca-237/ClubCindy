import { useEffect, useRef, useState } from 'react';
import { VITRINA } from '../nucleo/contenido.js';

// Busca el contenedor que scrollea (en celular el panel de Inicio; en computadora la pagina larga).
function contenedorConScroll(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return window;
}

const Tarjeta = ({ p, i }) => (
  <figure className="vt" style={{ '--d': `${(i % 6) * -0.7}s` }}>
    <span className="vtf"><img src={p.foto} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable="false" />{p.nuevo && <em className="vtn">Nuevo</em>}</span>
    <figcaption>{p.titulo}</figcaption>
  </figure>
);

/**
 * Dos filas de articulos. Se mueven de costado (en sentidos opuestos) a medida que se scrollea hacia abajo,
 * y ademas se pueden correr a mano: con el dedo, la rueda/trackpad o arrastrando con el mouse.
 * Lo que la persona corre a mano se suma al movimiento del scroll (no se pisa).
 */
export function Vitrina({ club }) {
  const caja = useRef(null), filas = useRef([]);
  // La arma el panel; si la API no responde, queda la seleccion de siempre.
  const [items, setItems] = useState(VITRINA);
  useEffect(() => { club?.vitrina().then(v => { if (v?.length) setItems(v); }).catch(() => {}); }, [club]);
  useEffect(() => {
    const el = caja.current, cont = contenedorConScroll(el);
    const extra = [0, 0];      // cuanto corrio la persona cada fila a mano
    const puesto = [null, null]; // ultimo scrollLeft que puso el codigo (para distinguirlo del manual)
    let pedido = 0;

    const base = (f, i) => {
      const r = el.getBoundingClientRect();
      const alto = cont === window ? innerHeight : cont.clientHeight;
      const arriba = cont === window ? 0 : cont.getBoundingClientRect().top;
      const p = Math.max(0, Math.min(1, (arriba + alto - r.top) / (alto + r.height)));
      const sobra = Math.max(0, f.scrollWidth - f.clientWidth);
      return i % 2 ? sobra * (1 - p) : sobra * p;
    };
    const mover = () => {
      pedido = 0;
      filas.current.forEach((f, i) => {
        if (!f) return;
        const sobra = f.scrollWidth - f.clientWidth;
        const x = Math.round(Math.max(0, Math.min(sobra, base(f, i) + extra[i])));
        if (Math.abs(f.scrollLeft - x) >= 1) { puesto[i] = x; f.scrollLeft = x; }
      });
    };
    const pedir = () => { if (!pedido) pedido = requestAnimationFrame(mover); };

    // Scroll manual de cada fila: guarda la diferencia con la posicion que le toca por el scroll vertical.
    const alCorrer = filas.current.map((f, i) => () => {
      if (puesto[i] !== null && Math.abs(f.scrollLeft - puesto[i]) <= 1) { puesto[i] = null; return; }
      puesto[i] = null;
      extra[i] = f.scrollLeft - base(f, i);
    });

    // Arrastre con el mouse (en tactil ya lo resuelve el navegador).
    const arrastres = filas.current.map(f => {
      let x0 = 0, s0 = 0, movio = false, activo = false;
      const abajo = e => { if (e.pointerType !== 'mouse' || e.button !== 0) return; activo = true; movio = false; x0 = e.clientX; s0 = f.scrollLeft; f.classList.add('arr'); };
      const mueve = e => { if (!activo) return; const d = e.clientX - x0; if (Math.abs(d) > 3) movio = true; f.scrollLeft = s0 - d; };
      const suelta = () => { if (!activo) return; activo = false; f.classList.remove('arr'); };
      const clic = e => { if (movio) { e.preventDefault(); e.stopPropagation(); movio = false; } };
      f.addEventListener('pointerdown', abajo);
      window.addEventListener('pointermove', mueve);
      window.addEventListener('pointerup', suelta);
      f.addEventListener('click', clic, true);
      return () => { f.removeEventListener('pointerdown', abajo); window.removeEventListener('pointermove', mueve); window.removeEventListener('pointerup', suelta); f.removeEventListener('click', clic, true); };
    });

    mover();
    filas.current.forEach((f, i) => f.addEventListener('scroll', alCorrer[i], { passive: true }));
    cont.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    return () => {
      cancelAnimationFrame(pedido);
      filas.current.forEach((f, i) => f?.removeEventListener('scroll', alCorrer[i]));
      arrastres.forEach(q => q());
      cont.removeEventListener('scroll', pedir); window.removeEventListener('resize', pedir);
    };
  }, [items]);

  const mitad = Math.ceil(items.length / 2);
  const otra = [...items.slice(mitad), ...items.slice(0, mitad)];
  return <section className="vit" ref={caja} aria-label="Elegidos de Cindy">
    <div className="vith"><h3>Elegidos de Cindy</h3><p>Marroquinería que encontrás en el local.</p></div>
    {[items, otra].map((lista, f) => (
      <div className="vitr" key={f} ref={n => { filas.current[f] = n; }} tabIndex={0} aria-label={`Fila ${f + 1} de artículos, se puede deslizar`}>
        <div className="vitc">{lista.map((p, i) => <Tarjeta p={p} i={i + f * 3} key={(p.id ?? p.titulo) + '-' + i} />)}</div>
      </div>
    ))}
  </section>;
}
