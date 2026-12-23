// Punto de entrada en Node: lee la configuracion, arma las piezas y levanta el servidor.
// (En Supabase el punto de entrada es supabase/functions/club/index.js, con las mismas piezas.)
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { leerConfig } from './config.js';
import { armar } from './contenedor.js';
import { crearManejador } from './http/manejador.js';
import { crearServidorNode } from './http/nodo.js';

// Lee backend/.env (si existe), sin importar desde que carpeta se arranque.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const config = leerConfig();
const { casos, casosAdmin, tareas, identidad, identidadAdmin, intentos } = armar(config);
const servidor = crearServidorNode(crearManejador({ casos, casosAdmin, tareas, identidad, identidadAdmin, config, intentos }));

servidor.listen(config.puerto, () => {
  console.info(`Club de puntos escuchando en :${config.puerto} (datos: ${config.modoDatos}, gestion: ${config.modoGestion})`);
});

// Cada minuto se devuelven los puntos de los codigos vencidos. Un fallo se registra y se reintenta.
const tarea = setInterval(() => {
  casos.vencerCodigos().catch(e => console.error('vencerCodigos:', e?.causa ?? e));
}, 60_000);

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { clearInterval(tarea); servidor.close(() => process.exit(0)); });
process.on('unhandledRejection', e => console.error('Promesa sin manejar:', e));
