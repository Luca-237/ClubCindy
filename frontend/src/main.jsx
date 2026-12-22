// Raiz de composicion del frontend: elige los adaptadores y monta la app.
import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { crearClubHttp } from './adaptadores/club-http.js';
import { crearSesionLocal } from './adaptadores/sesion-local.js';
import { verificarClub } from './nucleo/puerto-club.js';
import './estilos.css';

const modoDev = import.meta.env.DEV;
const identidad = crearSesionLocal();
const club = verificarClub(crearClubHttp({ base: import.meta.env.VITE_API_URL ?? '/api', sesion: identidad }));

createRoot(document.getElementById('raiz')).render(<App club={club} identidad={identidad} modoDev={modoDev} />);
