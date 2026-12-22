// Simula la caja del local mientras no exista su pantalla.
// Uso: npm run caja -- CODIGO            (consulta)
//      npm run caja -- CODIGO aplicar    (lo marca como usado)
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const [codigo, accion] = process.argv.slice(2);
if (!codigo) { console.log('Uso: npm run caja -- CODIGO [aplicar]'); process.exit(1); }
const base = `http://localhost:${process.env.PUERTO ?? 3015}/api/caja/codigos/${encodeURIComponent(codigo)}`;
const r = await fetch(base + (accion === 'aplicar' ? '/aplicar' : ''), {
  method: accion === 'aplicar' ? 'POST' : 'GET',
  headers: { Authorization: 'Bearer ' + (process.env.CAJA_TOKEN ?? '') }
});
console.log(r.status, JSON.stringify(await r.json(), null, 2));
