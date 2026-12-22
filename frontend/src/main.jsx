// Raiz de composicion del frontend: elige los adaptadores y monta la app.
import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { crearClubHttp } from './adaptadores/club-http.js';
import { crearIdentidadDev } from './adaptadores/identidad-dev.js';
import { verificarClub } from './nucleo/puerto-club.js';
import './estilos.css';

const modoDev = import.meta.env.DEV;
// Hoy solo existe la identidad de desarrollo. La real (Supabase Auth) se enchufa aca.
const identidad = crearIdentidadDev();
const club = verificarClub(crearClubHttp({ base: import.meta.env.VITE_API_URL ?? '/api', token: identidad.token }));

createRoot(document.getElementById('raiz')).render(<App club={club} identidad={identidad} modoDev={modoDev} />);
