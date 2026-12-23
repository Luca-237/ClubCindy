import { useEffect, useRef, useState } from 'react';
import { Icono } from '../componentes/basicos.jsx';
import { iniciarLector } from '../adaptadores/lector-qr.js';
import { pesos } from '../nucleo/formato.js';

/** Camara a pantalla completa. Al leer un QR lo manda y muestra el resultado. */
export function Escaner({ abierta, alCerrar, alLeer, resultado, alOtra, alInicio, modoDev }) {
  const video = useRef(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [texto, setTexto] = useState('');

  useEffect(() => {
    if (!abierta || resultado) return;
    let detener = null, cancelado = false;
    setError('');
    iniciarLector(video.current, async qr => {
      if (cancelado) return;
      setEnviando(true);
      try { await alLeer(qr); } finally { setEnviando(false); }
    }).then(d => { if (cancelado) d(); else detener = d; })
      .catch(() => setError('No pudimos usar la cámara. Revisá los permisos del navegador.'));
    return () => { cancelado = true; detener?.(); };
  }, [abierta, resultado, alLeer]);

  return (
    <div className={'camL' + (abierta ? ' on' : '')} aria-hidden={!abierta}>
      {!resultado ? (
        <div className="cam">
          <button className="icb camX" type="button" onClick={alCerrar} aria-label="Cerrar"><Icono n="x" /></button>
          <h2>Escaneá tu factura</h2>
          <p>Apuntá al QR que está al pie de la factura de Cindy.</p>
          <div className="frame"><video ref={video} muted playsInline /><b /><b /><b /><b /><u /></div>
          {error && <p style={{ color: '#ffb4a6' }}>{error}</p>}
          <p className="aim">{enviando ? 'Validando la factura...' : 'Mantené el celular quieto'}</p>
          {modoDev && (
            <details className="manual">
              <summary>Pegar el texto de un QR (solo en desarrollo)</summary>
              <textarea value={texto} onChange={e => setTexto(e.target.value)} placeholder="https://www.arca.gob.ar/fe/qr/?p=..." />
              <button className="b1" type="button" disabled={!texto.trim() || enviando} onClick={() => alLeer(texto.trim())}>Validar</button>
            </details>
          )}
        </div>
      ) : (
        <div className="done">
          <div className="top">
            <div className={'badge' + (resultado.ok ? '' : ' bad')}><Icono n={resultado.ok ? 'check' : 'x'} /></div>
            <h2>{resultado.ok ? `¡Sumaste ${resultado.puntos} puntos!` : 'No pudimos sumar esta factura'}</h2>
            <p>{resultado.ok ? `Tu saldo ahora es ${resultado.saldo} pts.` : resultado.mensaje}</p>
            {resultado.ok && resultado.multiplicador > 1 && <span className="chip">Puntos x{String(resultado.multiplicador).replace('.', ',')}: eran {resultado.puntosBase} pts</span>}
          </div>
          {resultado.comprobante && (
            <div className="kv">
              <div><span>Comprobante</span><b>{resultado.comprobante}</b></div>
              {resultado.importe != null && <div><span>Importe</span><b>{pesos(resultado.importe)}</b></div>}
            </div>
          )}
          <div className="foot">
            <button className="b1" type="button" onClick={alInicio}>Ir al inicio</button>
            <button className="b2" type="button" onClick={alOtra}>Escanear otra</button>
          </div>
        </div>
      )}
    </div>
  );
}
