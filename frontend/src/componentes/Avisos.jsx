// Notificaciones del club: bandeja (campanita) y activar los avisos en este celular.
import { useCallback, useEffect, useState } from 'react';
import { Hoja, Icono } from './basicos.jsx';
import { estadoAvisos, activarAvisos, desactivarAvisos } from '../adaptadores/avisos-push.js';
import { fechaCorta } from '../nucleo/formato.js';

const ICONO = { general: 'bell', promociones: 'pct', sorteos: 'ticket' };
const DESCARTADO = 'club-avisos-descartado';

/** Estado de los avisos en este dispositivo, con activar y desactivar. */
export function useAvisosCelular(club) {
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const refrescar = useCallback(() => estadoAvisos().then(setEstado).catch(() => setEstado('no')), []);
  useEffect(() => { refrescar(); }, [refrescar]);
  const correr = fn => async () => {
    setOcupado(true); setError('');
    try { await fn(club); } catch (e) { setError(e.message); } finally { setOcupado(false); refrescar(); }
  };
  return { estado, error, ocupado, activar: correr(activarAvisos), desactivar: correr(desactivarAvisos) };
}

const TEXTOS = {
  inactivo: 'Activá los avisos y enterate al instante de sorteos, promociones y premios.',
  instalar: 'En iPhone, primero instalá la app: tocá Compartir y después "Agregar a inicio". Desde ahí vas a poder activar los avisos.',
  bloqueado: 'Bloqueaste las notificaciones del Club Cindy. Para recibirlas, habilitalas en la configuración del navegador.'
};

/** Recuadro para activar los avisos; no muestra nada si ya estan activos o el navegador no los permite. */
export function ActivarAvisos({ avisos, alDescartar }) {
  const { estado, error, ocupado, activar } = avisos;
  if (!TEXTOS[estado]) return null;
  return (
    <div className="c avc" role="region" aria-label="Avisos en el celular">
      <span className="ci"><Icono n="bell" /></span>
      <div className="tx">
        <b>{estado === 'inactivo' ? 'Recibí avisos en tu celular' : 'Avisos en el celular'}</b>
        <small>{TEXTOS[estado]}</small>
        {error && <small className="err" role="alert">{error}</small>}
        {(estado === 'inactivo' || alDescartar) && <div className="avb">
          {estado === 'inactivo' && <button className="b1" type="button" disabled={ocupado} onClick={activar}>{ocupado ? 'Activando...' : 'Activar avisos'}</button>}
          {alDescartar && <button className="b2" type="button" onClick={alDescartar}>Ahora no</button>}
        </div>}
      </div>
    </div>
  );
}

/** Tarjeta del inicio: invita a activar los avisos hasta que los active o toque "Ahora no". */
export function TarjetaAvisos({ avisos }) {
  const [descartada, setDescartada] = useState(() => { try { return localStorage.getItem(DESCARTADO) === '1'; } catch { return false; } });
  if (descartada || avisos.estado !== 'inactivo') return null;
  const descartar = () => { try { localStorage.setItem(DESCARTADO, '1'); } catch { /* sin almacenamiento */ } setDescartada(true); };
  return <ActivarAvisos avisos={avisos} alDescartar={descartar} />;
}

/** Bandeja de notificaciones. Al abrirla se marcan como leidas. */
export function BandejaAvisos({ abierta, club, avisos, alCerrar, alLeer }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!abierta) return;
    let vivo = true;
    setError('');
    club.notificaciones()
      .then(r => { if (!vivo) return; setLista(r.notificaciones); if (r.sinLeer) club.marcarLeidas().then(alLeer).catch(() => {}); })
      .catch(e => vivo && setError(e.message));
    return () => { vivo = false; };
  }, [abierta, club, alLeer]);

  return (
    <Hoja abierta={abierta} titulo="Avisos" alCerrar={alCerrar}>
      <ActivarAvisos avisos={avisos} />
      {error ? <p className="note">{error}</p>
        : !lista ? <p className="note">Cargando...</p>
        : !lista.length ? <p className="note">Todavía no tenés avisos. Acá vas a ver las novedades que te mande el club.</p>
        : lista.map(n => (
          <div className={'it avi' + (n.leida ? '' : ' nueva')} key={n.id}>
            <span className="ci"><Icono n={ICONO[n.tipo] ?? 'bell'} /></span>
            <span className="tx"><b>{n.titulo}</b><span className="avt">{n.cuerpo}</span><small>{fechaCorta(n.creadoEn)}</small></span>
          </div>
        ))}
    </Hoja>
  );
}
