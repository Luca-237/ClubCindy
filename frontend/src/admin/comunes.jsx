// Piezas compartidas por las secciones del panel.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icono } from '../componentes/basicos.jsx';
import { p2 } from '../nucleo/formato.js';

export { Icono };

export const numero = n => Number(n ?? 0).toLocaleString('es-AR');
export const fechaHoraCorta = t => {
  if (!t) return '';
  const d = new Date(t);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
/** Para un <input type="datetime-local"> (hora de esta computadora). */
export const aInputFechaHora = t => {
  const d = new Date(t);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

/** Carga datos con estado de espera y error; `recargar` vuelve a pedir. */
export function useCarga(pedir, deps = []) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const vez = useRef(0);
  const recargar = useCallback(async () => {
    const n = ++vez.current;
    setError('');
    try { const d = await pedir(); if (n === vez.current) setDatos(d); } catch (e) { if (n === vez.current) setError(e.message); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { recargar(); }, [recargar]);
  return { datos, error, recargar, setDatos };
}

/** Ejecuta una accion mostrando el error que devuelva y bloqueando el boton mientras tanto. */
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const correr = async (fn) => {
    setOcupado(true); setError('');
    try { return await fn(); } catch (e) { setError(e.message); return undefined; } finally { setOcupado(false); }
  };
  return { ocupado, error, setError, correr };
}

export function Cabecera({ titulo, detalle, children }) {
  return <header className="ad-cab"><div><h1>{titulo}</h1>{detalle && <p>{detalle}</p>}</div>{children && <div className="ad-cab-acc">{children}</div>}</header>;
}

export const Falla = ({ texto }) => (texto ? <p className="ad-error" role="alert">{texto}</p> : null);
export const Vacio = ({ texto }) => <p className="ad-vacio">{texto}</p>;
export const Cargando = () => <div className="sk ad-sk" aria-busy="true"><p className="skt" role="status">Cargando</p>
  {['70%', '55%', '62%', '48%'].map((w, i) => <div key={i}><i className="skl" style={{ width: w }} /><i className="skl" style={{ width: '30%' }} /></div>)}</div>;

export function Estado({ valor }) {
  const t = { pendiente: 'Pendiente', usado: 'Usado', vencido: 'Vencido', programado: 'Programado', terminada: 'Terminada', sorteado: 'Sorteado', cancelado: 'Cancelado', activo: 'Activo', inactivo: 'Inactivo' }[valor] ?? valor;
  return <span className={'ad-estado ' + valor}>{t}</span>;
}

/** Ventana centrada para confirmar o mostrar un resultado. Escape o el fondo la cierran. */
export function Dialogo({ titulo, children, alCerrar, ancho = 460 }) {
  useEffect(() => {
    const tecla = e => { if (e.key === 'Escape') alCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [alCerrar]);
  return (
    <div className="ad-dlg" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) alCerrar(); }}>
      <div className="ad-dlg-c" role="dialog" aria-modal="true" aria-label={titulo} style={{ maxWidth: ancho }}>
        <div className="ad-dlg-t"><h2>{titulo}</h2><button type="button" className="ad-ico" onClick={alCerrar} aria-label="Cerrar"><Icono n="x" /></button></div>
        {children}
      </div>
    </div>
  );
}

/** Contraseña temporal: se muestra una sola vez, con boton para copiarla. */
export function ClaveUnaVez({ clave, para, alCerrar }) {
  const [copiada, setCopiada] = useState(false);
  const copiar = async () => { try { await navigator.clipboard.writeText(clave); setCopiada(true); } catch { /* sin portapapeles */ } };
  return (
    <Dialogo titulo="Contraseña temporal" alCerrar={alCerrar}>
      <p>Pasásela a <b>{para}</b>. Es la única vez que se muestra: si se pierde, generá otra.</p>
      <div className="ad-clave"><code>{clave}</code><button type="button" className="ad-btn sec" onClick={copiar}><Icono n={copiada ? 'check' : 'copy'} />{copiada ? 'Copiada' : 'Copiar'}</button></div>
      <p className="ad-nota">Después puede cambiarla en Configuración.</p>
      <div className="ad-pie"><button type="button" className="ad-btn" onClick={alCerrar}>Listo</button></div>
    </Dialogo>
  );
}

export function Confirmar({ titulo, children, texto = 'Confirmar', peligro = false, alConfirmar, alCerrar }) {
  const { ocupado, error, correr } = useAccion();
  return (
    <Dialogo titulo={titulo} alCerrar={alCerrar}>
      {children}
      <Falla texto={error} />
      <div className="ad-pie">
        <button type="button" className="ad-btn sec" onClick={alCerrar}>Cancelar</button>
        <button type="button" className={'ad-btn' + (peligro ? ' peligro' : '')} disabled={ocupado} onClick={() => correr(async () => { await alConfirmar(); alCerrar(); })}>{texto}</button>
      </div>
    </Dialogo>
  );
}
