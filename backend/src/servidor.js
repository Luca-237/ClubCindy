// Punto de entrada: lee la configuracion, arma las piezas y levanta el servidor.
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { leerConfig } from './config.js';
import { armar } from './contenedor.js';
import { crearApp } from './http/app.js';

// Lee backend/.env (si existe), sin importar desde que carpeta se arranque.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const config = leerConfig();
const { casos, identidad } = armar(config);
const app = crearApp({ casos, identidad, config });

const servidor = app.listen(config.puerto, () => {
  console.info(`Club de puntos escuchando en :${config.puerto} (datos: ${config.modoDatos}, gestion: ${config.modoGestion}, identidad: ${config.modoIdentidad})`);
});

// Cada minuto se devuelven los puntos de los codigos vencidos. Un fallo se registra y se reintenta.
const tarea = setInterval(() => {
  casos.vencerCodigos().catch(e => console.error('vencerCodigos:', e?.causa ?? e));
}, 60_000);

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { clearInterval(tarea); servidor.close(() => process.exit(0)); });
process.on('unhandledRejection', e => console.error('Promesa sin manejar:', e));
