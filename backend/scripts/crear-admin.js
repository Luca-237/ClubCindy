// Crea un administrador del panel (/admin) directo en la base de Supabase.
// Se usa para el primero; los demas se agregan desde el panel.
//
//   npm run crear-admin
//
// Pide usuario, nombre y contraseña en esta terminal (la contraseña no se ve al escribirla).
// A la base solo va el hash: la contraseña no queda guardada en ningun lado.
// Necesita la CLI de Supabase con sesion iniciada (npx supabase login).

import { createInterface } from 'node:readline';
import { spawnSync } from 'node:child_process';
import { writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crearCredenciales } from '../src/infraestructura/credenciales.js';
import { normalizarUsuario } from '../src/dominio/admin.js';
import { validarContrasena } from '../src/dominio/perfil.js';

const PROYECTO = process.env.SUPABASE_PROYECTO || 'axsywgcwnkszfvkgntyx';

function preguntar(texto, { oculta = false } = {}) {
  return new Promise(ok => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculta) {
      // no muestra lo que se escribe
      rl._writeToOutput = s => { if (s.includes(texto)) rl.output.write(s); };
    }
    rl.question(texto, r => { rl.close(); if (oculta) process.stdout.write('\n'); ok(r); });
  });
}

const sql = v => "'" + String(v).replace(/'/g, "''") + "'";

try {
  const usuario = normalizarUsuario(await preguntar('Usuario (ej. luca): '));
  const nombre = (await preguntar('Nombre para mostrar: ')).trim().slice(0, 60);
  if (!nombre) throw new Error('Falta el nombre.');
  const clave = validarContrasena(await preguntar('Contraseña (8 o más): ', { oculta: true }), 'contrasena');
  if (clave !== await preguntar('Repetila: ', { oculta: true })) throw new Error('Las contraseñas no coinciden.');

  const cred = crearCredenciales();
  const hash = await cred.hashear(clave);
  const consulta = `insert into public.admins (id, usuario, nombre, clave_hash, clave_temporal) values (${sql(cred.nuevoId())}, ${sql(usuario)}, ${sql(nombre)}, ${sql(hash)}, false) on conflict (usuario) do nothing returning usuario;`;
  // la consulta va en un archivo temporal (solo lleva el hash) que se borra enseguida
  const carpeta = mkdtempSync(join(tmpdir(), 'club-admin-'));
  const archivo = join(carpeta, 'admin.sql');
  writeFileSync(archivo, consulta);
  let r;
  try {
    r = spawnSync(`npx --yes supabase db query --remote=${PROYECTO} --yes -f "${archivo}"`, { encoding: 'utf8', shell: true });
  } finally { rmSync(carpeta, { recursive: true, force: true }); }
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'Falló la CLI de Supabase.').trim());
  if (!r.stdout.includes(usuario)) throw new Error(`Ya existía un administrador "${usuario}". No se cambió nada.`);
  console.log(`Listo: administrador "${usuario}" creado. Ingresá en https://clubcindy.bagsstore.com.ar/admin`);
} catch (e) {
  console.error('No se creó el administrador:', e.message);
  process.exit(1);
}
