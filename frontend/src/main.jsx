// Raiz de composicion del frontend: elige los adaptadores y monta la app.
import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import { App } from './App.jsx';
import { crearClubHttp } from './adaptadores/club-http.js';
import { crearSesionLocal } from './adaptadores/sesion-local.js';
import { verificarClub } from './nucleo/puerto-club.js';
import './estilos.css';

const modoDev = import.meta.env.DEV;
const base = import.meta.env.VITE_API_URL ?? '/api';
const raiz = createRoot(document.getElementById('raiz'));

// /admin: el panel de administracion. Se descarga aparte, asi la app de clientes no lo carga.
if (/^\/admin(\/|$)/.test(location.pathname)) {
  const Admin = lazy(() => import('./admin/Admin.jsx'));
  raiz.render(<Suspense fallback={null}><Admin base={base} /></Suspense>);
} else {
  const identidad = crearSesionLocal();
  const club = verificarClub(crearClubHttp({ base, sesion: identidad }));
  raiz.render(<App club={club} identidad={identidad} modoDev={modoDev} />);
}

// El service worker solo en la version publicada: en desarrollo guardaria archivos viejos.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

