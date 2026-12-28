// Raiz de composicion: el unico lugar que conoce todas las piezas y las conecta.
// Cambiar Supabase por otra base, o el sistema de gestion demo por Odoo, se hace solo aca.

import { crearCasosDeUso } from './aplicacion/casos-de-uso.js';
import { crearCasosAdmin } from './aplicacion/admin.js';
import { crearTareas } from './aplicacion/tareas.js';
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
import { crearWebPush } from './infraestructura/push/web-push.js';
import { crearCatalogoOdoo, crearCatalogoPendiente } from './infraestructura/odoo/catalogo-odoo.js';
import { crearCatalogoDemo } from './infraestructura/odoo/catalogo-demo.js';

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
  // Catalogo para la vitrina: Odoo si hay clave; sin clave, de ejemplo en desarrollo o "falta conectar" en produccion.
  const catalogo = extras.catalogo ?? (config.odooApiKey ? crearCatalogoOdoo({ url: config.odooUrl, clave: config.odooApiKey })
    : config.modoDatos === 'memoria' ? crearCatalogoDemo() : crearCatalogoPendiente());
  const credenciales = extras.credenciales ?? crearCredenciales();

  // Solo en desarrollo con datos en memoria: un administrador de prueba (usuario "admin").
  // En Supabase el primero se crea con `npm run crear-admin`.
  if (config.modoDatos === 'memoria' && !config.produccion && !extras.sinAdminLocal) {
    credenciales.hashear(config.adminLocalClave).then(claveHash =>
      datos.admin.crearAdmin({ id: credenciales.nuevoId(), usuario: 'admin', nombre: 'Administrador local', claveHash, ahora: new Date() })
        .then(a => datos.admin.actualizarAdmin(a.id, { claveTemporal: false })));
  }
  const identidad = crearSesiones({ secreto: config.sesionSecreto, dias: config.sesionDias, reloj });
  // Sesiones del panel: otra firma (un token de cliente nunca sirve como de administrador) y 12 horas.
  const identidadAdmin = crearSesiones({ secreto: config.sesionSecreto + ':admin', dias: 0.5, reloj });

  const puertos = {
    clientes: datos.clientes, cuentas: datos.cuentas, consultas: datos.consultas, premios: datos.premios,
    reglas: datos.reglas, sorteos: datos.sorteos, admin: datos.admin, auditoria: datos.auditoria, gestion,
    notificaciones: datos.notificaciones, suscripciones: datos.suscripciones,
    beneficios: datos.beneficios, campanas: datos.campanas, vitrina: datos.vitrina, encuesta: datos.encuesta, metricas: datos.metricas,
    catalogo, archivos: datos.archivos,
    push: extras.push ?? crearWebPush({ publica: config.vapidPublica, privada: config.vapidPrivada, contacto: config.vapidContacto, reloj }),
    credenciales,
    reloj, azar: extras.azar ?? azarSeguro
  };
  for (const [nombre, adaptador] of Object.entries(puertos)) verificarPuerto(nombre, adaptador);

  // Intentos de ingreso: en la base si hay Supabase (sirve con varias instancias), si no en memoria.
  const intentos = extras.intentos ?? (sb ? crearIntentosSupabase(sb) : crearLimitador());

  return { casos: crearCasosDeUso(puertos), casosAdmin: crearCasosAdmin(puertos), tareas: crearTareas(puertos), identidad, identidadAdmin, datos, intentos };
}
