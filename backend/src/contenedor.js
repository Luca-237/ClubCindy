// Raiz de composicion: el unico lugar que conoce todas las piezas y las conecta.
// Cambiar Supabase por otra base, o el sistema de gestion demo por Odoo, se hace solo aca.

import { crearCasosDeUso } from './aplicacion/casos-de-uso.js';
import { verificarPuerto } from './aplicacion/puertos.js';
import { crearMemoria } from './infraestructura/memoria/memoria.js';
import { crearSupabase, crearClienteSupabase } from './infraestructura/supabase/supabase.js';
import { crearIntentosSupabase } from './infraestructura/supabase/intentos.js';
import { crearLimitador } from './http/limitador.js';
import { crearCredenciales } from './infraestructura/credenciales.js';
import { crearSesiones } from './infraestructura/sesiones.js';
import { crearGestionDemo } from './infraestructura/gestion/gestion-demo.js';
import { crearGestionQr } from './infraestructura/gestion/gestion-qr.js';
import { crearGestionPendiente } from './infraestructura/gestion/gestion-pendiente.js';
import { relojSistema, azarSeguro } from './infraestructura/sistema.js';

export function armar(config, extras = {}) {
  const sb = config.modoDatos === 'supabase'
    ? crearClienteSupabase({ url: config.supabaseUrl, claveServicio: config.supabaseClaveServicio })
    : null;

  const datos = config.modoDatos === 'supabase' ? crearSupabase(sb) : crearMemoria();
  const gestion = extras.gestion ?? (
    config.modoGestion === 'demo' ? crearGestionDemo()
    : config.modoGestion === 'qr' ? crearGestionQr()
    : crearGestionPendiente('Manager/Odoo'));
  const reloj = extras.reloj ?? relojSistema;
  const identidad = crearSesiones({ secreto: config.sesionSecreto, dias: config.sesionDias, reloj });

  const puertos = {
    clientes: datos.clientes, cuentas: datos.cuentas, consultas: datos.consultas, premios: datos.premios,
    reglas: datos.reglas, auditoria: datos.auditoria, gestion,
    credenciales: extras.credenciales ?? crearCredenciales(),
    reloj, azar: extras.azar ?? azarSeguro
  };
  for (const [nombre, adaptador] of Object.entries(puertos)) verificarPuerto(nombre, adaptador);

  // Intentos de ingreso: en la base si hay Supabase (sirve con varias instancias), si no en memoria.
  const intentos = extras.intentos ?? (sb ? crearIntentosSupabase(sb) : crearLimitador());

  return { casos: crearCasosDeUso(puertos), identidad, datos, intentos };
}
