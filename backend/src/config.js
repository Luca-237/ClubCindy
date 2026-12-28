// Configuracion leida del entorno, validada al arrancar: si falta algo, el servidor no levanta
// (mejor un error claro al iniciar que uno raro con clientes usandolo).

import { randomBytes } from 'node:crypto';

const lista = v => String(v ?? '').split(',').map(s => s.trim()).filter(Boolean);

export function leerConfig(env = process.env) {
  const produccion = env.NODE_ENV === 'production';
  const c = {
    produccion,
    puerto: Number(env.PUERTO ?? env.PORT ?? 3015),
    modoDatos: env.MODO_DATOS ?? (produccion ? 'supabase' : 'memoria'),   // supabase | memoria
    modoGestion: env.MODO_GESTION ?? (produccion ? 'pendiente' : 'demo'), // demo | qr | pendiente (manager/odoo cuando exista)
    // Firma de las sesiones. En desarrollo, si falta, se inventa una (las sesiones se pierden al reiniciar).
    sesionSecreto: env.SESION_SECRETO || (produccion ? '' : randomBytes(32).toString('base64url')),
    sesionDias: Number(env.SESION_DIAS ?? 30),
    supabaseUrl: env.SUPABASE_URL ?? '',
    supabaseClaveServicio: env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    cajaToken: env.CAJA_TOKEN ?? '',
    gestionToken: env.GESTION_TOKEN ?? '',
    tareasToken: env.TAREAS_TOKEN ?? '',   // lo usa la tarea diaria de Supabase (pg_cron)
    // Catalogo de Odoo para la vitrina (solo lectura). Sin clave, el buscador del panel avisa que falta conectarlo.
    odooUrl: (env.ODOO_URL || 'https://cindymayorista.odoo.com').replace(/\/+$/, ''),
    odooApiKey: env.ODOO_API_KEY ?? '',
    origenesPermitidos: lista(env.ORIGENES_PERMITIDOS ?? 'http://localhost:5195'),
    // Clave del administrador de prueba "admin" (solo con MODO_DATOS=memoria, nunca en produccion).
    adminLocalClave: env.ADMIN_LOCAL_CLAVE || 'admin-local-1234',
    // Avisos al celular (Web Push). Sin estas claves la app funciona igual, pero las notificaciones
    // solo quedan en la bandeja. Se generan con deploy\subir-funcion.ps1 -ClavesPush.
    vapidPublica: env.VAPID_PUBLICA ?? '',
    vapidPrivada: env.VAPID_PRIVADA ?? '',
    vapidContacto: env.VAPID_CONTACTO || 'https://clubcindy.bagsstore.com.ar'
  };

  const errores = [];
  if (!['supabase', 'memoria'].includes(c.modoDatos)) errores.push('MODO_DATOS debe ser supabase o memoria');
  if (!['demo', 'qr', 'pendiente'].includes(c.modoGestion)) errores.push('MODO_GESTION debe ser demo, qr o pendiente');
  if (c.sesionSecreto.length < 32) errores.push('SESION_SECRETO debe tener al menos 32 caracteres');
  if (!(c.sesionDias > 0 && c.sesionDias <= 365)) errores.push('SESION_DIAS debe estar entre 1 y 365');
  if (c.modoDatos === 'supabase' && (!c.supabaseUrl || !c.supabaseClaveServicio)) {
    errores.push('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY');
  }
  if (produccion) {
    // Piezas de prueba prohibidas en produccion.
    if (c.modoDatos === 'memoria') errores.push('En produccion MODO_DATOS no puede ser memoria');
    if (c.modoGestion === 'demo') errores.push('En produccion MODO_GESTION no puede ser demo (aceptaria facturas de ejemplo)');
    if (c.cajaToken.length < 24) errores.push('CAJA_TOKEN debe tener al menos 24 caracteres');
    if (c.gestionToken.length < 24) errores.push('GESTION_TOKEN debe tener al menos 24 caracteres');
  }
  if (Boolean(c.vapidPublica) !== Boolean(c.vapidPrivada)) errores.push('VAPID_PUBLICA y VAPID_PRIVADA van juntas (o ninguna)');
  if (!Number.isInteger(c.puerto) || c.puerto <= 0) errores.push('PUERTO invalido');
  if (errores.length) throw new Error('Configuracion invalida:\n- ' + errores.join('\n- '));
  return Object.freeze(c);
}
