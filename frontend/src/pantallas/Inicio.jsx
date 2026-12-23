import { useEffect, useRef, useState } from 'react';
import { Icono, Accion, CuentaRegresiva } from '../componentes/basicos.jsx';
import { condicionFactura, diaMes, fechaCorta, fechaHora, iconoMovimiento, pesos, veces } from '../nucleo/formato.js';
import { Vitrina } from '../componentes/Vitrina.jsx';
import { TarjetaAvisos } from '../componentes/Avisos.jsx';

export function FilasMovimientos({ movimientos }) {
  if (!movimientos.length) return <p className="note" style={{ padding: '0 16px 16px' }}>Todavía no hay movimientos.</p>;
  return movimientos.map(m => (
    <div className="it" key={m.id}>
      <span className="ci"><Icono n={iconoMovimiento(m.tipo)} /></span>
      <span className="tx"><b>{m.detalle}</b><small>{fechaCorta(m.creadoEn)}</small></span>
      <span className={'am ' + (m.puntos < 0 ? 'minus' : 'plus')}>{m.puntos > 0 ? '+' : ''}{m.puntos} pts</span>
    </div>
  ));
}

/** Lo que hoy le conviene saber: campaña activa, bono personal, cumpleaños y como sumar. */
function novedadesDe(r, abrirPerfil, ir) {
  const n = [];
  if (r.campana) n.push({ titulo: `Puntos ${veces(r.campana.multiplicador)}: ${r.campana.nombre}`, texto: `Tus facturas suman ${veces(r.campana.multiplicador)} hasta el ${diaMes(r.campana.hasta)}.`, color: '#e84e1b', accion: () => ir('escaner'), boton: 'Escanear factura' });
  if (r.bono && (!r.campana || r.bono.multiplicador > r.campana.multiplicador)) n.push({ titulo: `Te extrañamos: ${veces(r.bono.multiplicador)} en tu próxima compra`, texto: `Válido hasta el ${fechaCorta(r.bono.venceEn)}. Se usa en la próxima factura que escanees.`, color: '#8a2d0f', accion: () => ir('escaner'), boton: 'Escanear factura' });
  if (r.reglas.puntosCumpleanos > 0) n.push(r.cliente.nacimiento
    ? { titulo: 'Tu cumple suma', texto: `El día de tu cumpleaños te regalamos ${r.reglas.puntosCumpleanos} puntos.`, color: '#141414' }
    : { titulo: `Tu cumple suma ${r.reglas.puntosCumpleanos} pts`, texto: 'Cargá tu fecha de nacimiento y te los regalamos ese día.', color: '#141414', accion: abrirPerfil, boton: 'Cargar mi cumpleaños' });
  n.push({ titulo: 'Cada compra suma', texto: `1 punto cada ${pesos(r.reglas.pesosPorPunto)}. Escaneá el QR de tu factura.`, color: r.campana ? '#141414' : '#e84e1b' });
  return n;
}

function Novedades({ lista }) {
  const NOVEDADES = lista;
  const ref = useRef(null);
  const [actual, setActual] = useState(0);
  useEffect(() => {
    const n = ref.current; if (!n) return;
    const alMover = () => { const paso = n.firstElementChild.offsetWidth + 8; setActual(Math.round(n.scrollLeft / paso)); };
    n.addEventListener('scroll', alMover, { passive: true });
    return () => n.removeEventListener('scroll', alMover);
  }, []);
  return <div className="newsw">
    <div className="news" ref={ref}>{NOVEDADES.map(n => <article key={n.titulo} style={{ background: n.color }}><h3>{n.titulo}</h3><p>{n.texto}</p>
      {n.accion && <button type="button" className="newsb" onClick={n.accion}>{n.boton} <Icono n="chev" /></button>}</article>)}</div>
    <div className="dots" aria-hidden="true">{NOVEDADES.map((n, i) => <i key={n.titulo} className={i === actual ? 'on' : ''} />)}</div>
  </div>;
}

export function Inicio({ r, club, ir, abrirHoja, abrirPerfil, abrirAvisos, avisos, tema, escritorio = false }) {
  const sinLeer = r.notificacionesSinLeer ?? 0;
  const { cliente, saldo, proximoPremio: nx, sorteo } = r;
  const pc = nx ? Math.max(0, Math.min(100, saldo / nx.puntos * 100)) : 0;
  const msg = saldo < 0 ? 'Saldo negativo por una devolución. Se compensa con tus próximas compras.'
    : !nx ? '' : saldo >= nx.puntos ? `Ya podés canjear ${nx.nombre}.` : `Te faltan ${nx.puntos - saldo} pts para ${nx.nombre}.`;
  const alcanza = sorteo && saldo >= sorteo.costo;

  return <>
    <div className="hd"><div className="hdi">
      {escritorio
        ? <span className="av" aria-hidden="true">{(cliente.nombre[0] || '?').toUpperCase()}</span>
        : <button className="av" type="button" onClick={abrirPerfil} aria-label="Perfil y configuración">{(cliente.nombre[0] || '?').toUpperCase()}</button>}
      <span className="hi"><span className="hl">Club Cindy</span><small>Hola, {cliente.nombre}</small></span>
      <button className="icb" type="button" onClick={tema.alternar} aria-label={tema.oscuro ? 'Pasar a tema claro' : 'Pasar a tema oscuro'}><Icono n={tema.oscuro ? 'sun' : 'moon'} /></button>
      <button className="icb campana" type="button" onClick={abrirAvisos} aria-label={sinLeer ? `Avisos, ${sinLeer} sin leer` : 'Avisos'}>
        <Icono n="bell" />{sinLeer > 0 && <i className="badge" aria-hidden="true">{sinLeer > 9 ? '9+' : sinLeer}</i>}
      </button>
      {escritorio && <button className="icb engr" type="button" onClick={abrirPerfil} aria-label="Configuración"><Icono n="settings" /></button>}
    </div></div>
    <div className="ini">
    <div className="c bal">
      <div className="in"><small>Tus puntos</small><div className="num">{saldo}<span>pts</span></div><div className="meter"><i style={{ width: pc + '%' }} /></div><p>{msg}</p></div>
      <button className="lnk" type="button" onClick={() => ir('premios')}>Ver premios <Icono n="chev" /></button>
    </div>
    <div className="acts">
      <Accion icono="scan" texto="Escanear factura" onClick={() => ir('escaner')} />
      <Accion icono="rewards" texto="Premios" onClick={() => ir('premios')} />
      <Accion icono="ticket" texto="Mis códigos" onClick={() => abrirHoja('codigos')} />
      <Accion icono="help" texto="Cómo funciona" onClick={() => abrirHoja('como')} />
    </div>
    <TarjetaAvisos avisos={avisos} />
    <Novedades lista={novedadesDe(r, abrirPerfil, ir)} />
    {sorteo ? <div className="c rf">
      <div className="rfh"><span className="ci"><Icono n="ticket" /></span><div className="tx"><b>Próximo sorteo</b><small>Premio: {sorteo.premio}</small></div></div>
      {sorteo.descripcion && <p className="rfd">{sorteo.descripcion}</p>}
      <p className="rfd">Se sortea el <b>{fechaHora(sorteo.fecha)}</b></p>
      <CuentaRegresiva hasta={sorteo.fecha} />
      <div className="rfn">{sorteo.numeros.length
        ? <>Tus números: {sorteo.numeros.slice(-6).map(n => <span className="nm" key={n}>{n}</span>)}{sorteo.numeros.length > 6 && ` y ${sorteo.numeros.length - 6} más`}</>
        : 'Todavía no tenés números para este sorteo.'}</div>
      <button className="lnk" type="button" disabled={!alcanza} onClick={() => abrirHoja('sorteo')}>
        {alcanza ? `Canjear ${sorteo.costo} pts por un número` : `Te faltan ${sorteo.costo - saldo} pts para un número`} <Icono n="chev" />
      </button>
    </div> : <div className="c rf">
      <div className="rfh"><span className="ci"><Icono n="ticket" /></span><div className="tx"><b>Sorteos</b><small>Ahora no hay ningún sorteo programado.</small></div></div>
      <p className="rfd">Te avisamos cuando se abra el próximo.</p>
    </div>}
    <div className="c actv">
      <div className="sec"><h3>Actividad</h3><button type="button" onClick={() => abrirHoja('actividad')}>Ver todo</button></div>
      <FilasMovimientos movimientos={r.movimientos.slice(0, 4)} />
    </div>
    <p className="note nota">Sumás 1 punto cada {pesos(r.reglas.pesosPorPunto)} de compra escaneando el QR de tu factura{condicionFactura(r.reglas) ? ' ' + condicionFactura(r.reglas) : ''}.</p>
    </div>
    <Vitrina club={club} />
  </>;
}
