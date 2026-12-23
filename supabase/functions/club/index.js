// Edge Function "club": la API del Club Cindy corriendo en Supabase (Deno).
// Usa las mismas piezas que el servidor de Node (dominio, casos de uso, adaptadores y manejador HTTP),
// copiadas en ./nucleo por `npm run preparar-funcion` (backend/scripts/preparar-funcion.js) antes de subirla.
//
// Variables (Supabase > Edge Functions > Secrets): SESION_SECRETO, CAJA_TOKEN, GESTION_TOKEN,
// ORIGENES_PERMITIDOS y MODO_GESTION. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
// Se sube sin verificacion de JWT de Supabase: el club usa su propio token de sesion.

import { leerConfig } from './nucleo/config.js';
import { armar } from './nucleo/contenedor.js';
import { crearManejador } from './nucleo/http/manejador.js';

const config = leerConfig({ ...Deno.env.toObject(), NODE_ENV: 'production', MODO_DATOS: 'supabase' });
const { casos, casosAdmin, tareas, identidad, identidadAdmin, intentos } = armar(config);
const manejar = crearManejador({ casos, casosAdmin, tareas, identidad, identidadAdmin, config, intentos });

// Sin servidor permanente no hay "cada minuto": los codigos vencidos se devuelven
// aprovechando los pedidos, como mucho una vez por minuto por instancia.
let ultimoVencimiento = 0;
function vencerSiToca() {
  const ahora = Date.now();
  if (ahora - ultimoVencimiento < 60_000) return;
  ultimoVencimiento = ahora;
  const tarea = casos.vencerCodigos().catch(e => console.error('vencerCodigos:', e?.causa ?? e));
  try { globalThis.EdgeRuntime?.waitUntil(tarea); } catch { /* fuera de Supabase */ }
}

Deno.serve((req, info) => {
  vencerSiToca();
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || info?.remoteAddr?.hostname || '';
  return manejar(req, { ip });
});
