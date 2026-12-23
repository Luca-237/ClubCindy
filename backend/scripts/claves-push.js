// Genera las claves VAPID para los avisos al celular y las escribe en el archivo indicado
// (formato .env) para cargarlas como secretos. No las muestra: la privada es secreta.
// Uso: node scripts/claves-push.js <archivo.env>   (lo usa deploy\subir-funcion.ps1 -ClavesPush)
import { appendFileSync } from 'node:fs';
import { generarClavesVapid } from '../src/infraestructura/push/web-push.js';

const destino = process.argv[2];
if (!destino) { console.error('Falta el archivo de destino.'); process.exit(1); }
const { publica, privada } = await generarClavesVapid();
appendFileSync(destino, `VAPID_PUBLICA=${publica}\nVAPID_PRIVADA=${privada}\n`, { encoding: 'ascii' });
console.info('Claves VAPID generadas.');
