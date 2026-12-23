// Copia el nucleo de la API (backend/src) dentro de la Edge Function, para subirla a Supabase.
// Uso: npm run preparar-funcion   (despues: npx supabase functions deploy club ...; ver DEPLOY.md)
import { cpSync, rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const origen = fileURLToPath(new URL('../src/', import.meta.url));
const destino = fileURLToPath(new URL('../../supabase/functions/club/nucleo/', import.meta.url));
// Lo que es solo de Node (punto de entrada y servidor HTTP de Node) no va.
const fuera = ['servidor.js', 'nodo.js'];

if (existsSync(destino)) rmSync(destino, { recursive: true });
cpSync(origen, destino, { recursive: true, filter: f => !fuera.some(n => f.endsWith(n)) });
console.info('Nucleo copiado en supabase/functions/club/nucleo');
