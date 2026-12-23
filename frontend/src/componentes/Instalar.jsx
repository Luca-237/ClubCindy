// Sugerencia para instalar la app en el celular cuando se entra desde el navegador.
// Android (Chrome, Edge, Samsung): boton que abre el instalador del sistema.
// iPhone y iPad: no hay instalador, se explica como agregarla a la pantalla de inicio.
import { useEffect, useState } from 'react';
import { Icono } from './basicos.jsx';

const CLAVE = 'club.instalar.cerrado';
const DIAS_SIN_MOSTRAR = 3;

const instalada = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const esIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const esCelular = () => window.matchMedia('(pointer: coarse)').matches;
const cerradaHace = () => {
  const t = Number(localStorage.getItem(CLAVE) || 0);
  return t && Date.now() - t < DIAS_SIN_MOSTRAR * 864e5;
};

export function Instalar() {
  const [evento, setEvento] = useState(null);   // pedido de instalacion de Android
  const [modo, setModo] = useState(null);       // null | 'android' | 'ios'

  useEffect(() => {
    if (instalada() || !esCelular() || cerradaHace()) return;
    if (esIos()) { setModo('ios'); return; }
    const alPedir = e => { e.preventDefault(); setEvento(e); setModo('android'); };
    const alInstalar = () => setModo(null);
    window.addEventListener('beforeinstallprompt', alPedir);
    window.addEventListener('appinstalled', alInstalar);
    return () => { window.removeEventListener('beforeinstallprompt', alPedir); window.removeEventListener('appinstalled', alInstalar); };
  }, []);

  if (!modo) return null;

  const cerrar = () => { localStorage.setItem(CLAVE, String(Date.now())); setModo(null); };
  const instalar = async () => {
    evento.prompt();
    const { outcome } = await evento.userChoice;
    setEvento(null);
    if (outcome === 'accepted') setModo(null); else cerrar();
  };

  return (
    <div className="inst" role="dialog" aria-label="Instalar la app">
      <img src="/iconos/icono-192.png" alt="" width="48" height="48" />
      <div className="instt">
        <b>Instalá el Club Cindy</b>
        {modo === 'android'
          ? <span>Tenelo en tu pantalla de inicio y abrilo como una app, sin buscarlo en el navegador.</span>
          : <span>Tocá <Icono n="share" /> <b>Compartir</b> y después <b>Agregar a inicio</b> <Icono n="plusSq" />.</span>}
        {modo === 'android' && <button className="b1" type="button" onClick={instalar}><Icono n="download" /> Instalar</button>}
      </div>
      <button className="icb instx" type="button" onClick={cerrar} aria-label="Ahora no"><Icono n="x" /></button>
    </div>
  );
}
