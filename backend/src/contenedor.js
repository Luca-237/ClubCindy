// Raiz de composicion: el unico lugar que conoce todas las piezas y las conecta.
// Cambiar Supabase por otra base, o el sistema de gestion demo por Odoo, se hace solo aca.

import { crearCasosDeUso } from './aplicacion/casos-de-uso.js';
import { verificarPuerto } from './aplicacion/puertos.js';
import { crearMemoria } from './infraestructura/memoria/memoria.js';
import { crearSupabase, crearClienteSupabase, crearIdentidadSupabase } from './infraestructura/supabase/supabase.js';
import { crearGestionDemo } from './infraestructura/gestion/gestion-demo.js';
import { crearGestionPendiente } from './infraestructura/gestion/gestion-pendiente.js';
import { relojSistema, azarSeguro } from './infraestructura/sistema.js';

// Identidad de desarrollo: el token ES el id del usuario (ej. "Bearer cliente-demo").
// config.js impide usarla en produccion.
const identidadDev = { async usuarioDeToken(t) { return /^[\w-]{3,64}$/.test(t) ? { authId: t } : null; } };

export function armar(config, extras = {}) {
  const sb = config.modoDatos === 'supabase' || config.modoIdentidad === 'supabase'
    ? crearClienteSupabase({ url: config.supabaseUrl, claveServicio: config.supabaseClaveServicio })
    : null;

  const datos = config.modoDatos === 'supabase' ? crearSupabase(sb) : crearMemoria();
  const gestion = extras.gestion ?? (config.modoGestion === 'demo' ? crearGestionDemo() : crearGestionPendiente('Manager/Odoo'));
  const identidad = config.modoIdentidad === 'supabase' ? crearIdentidadSupabase(sb) : identidadDev;

  const puertos = {
    clientes: datos.clientes, cuentas: datos.cuentas, consultas: datos.consultas, premios: datos.premios,
    reglas: datos.reglas, auditoria: datos.auditoria, gestion,
    reloj: extras.reloj ?? relojSistema, azar: extras.azar ?? azarSeguro
  };
  for (const [nombre, adaptador] of Object.entries(puertos)) verificarPuerto(nombre, adaptador);

  return { casos: crearCasosDeUso(puertos), identidad, datos };
}
