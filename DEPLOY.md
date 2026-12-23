# Despliegue del Club Cindy (https://clubcindy.bagsstore.com.ar)

Decisión (Luca, 2026-12-23): se publica en **Ferozo**, con la API como **Edge Function de Supabase**. Sale como **prueba interna**. No difundir a clientes todavía.

Reglas de la prueba (Luca, 2026-12-23), en la tabla `reglas`:
- 1 punto cada $ 100 (el 1 %; $ 500 = 5 puntos, se redondea para abajo).
- Suman **todas** las facturas de Cindy (CUIT 30714559261): cualquier punto de venta (`puntos_de_venta` vacío), sin plazo (`dias_para_escanear` null) y sin fecha de inicio (`fecha_desde` null).
- `MODO_GESTION=qr`: como todavía no está el conector con Manager/Odoo, el importe se toma del QR de la factura. El QR de ARCA no tiene firma, así que se podría inventar una factura. Lo frenan solo el CUIT de Cindy, que cada factura sume una vez y el límite de 3 por día.
- **Cuando Luca lo pida**, para que solo sumen las facturas desde el 24/12/2026, correr en la base:
  `update public.reglas set fecha_desde = '2026-12-24', actualizado_en = now() where id = 1;`
  La app y la API lo toman solas, sin volver a subir nada.

## Dónde va cada cosa

| Pieza | Dónde |
|---|---|
| App (pantallas compiladas) | Ferozo, `public_html/clubcindy` (GIT, repo `Luca-237/ClubCindy`, rama `main`). Solo se sirve la carpeta `publicado/` (lo hace el `.htaccess` de la raíz). |
| API | Supabase, Edge Function `club`: `https://axsywgcwnkszfvkgntyx.supabase.co/functions/v1/club/api` |
| Base de datos | Supabase `axsywgcwnkszfvkgntyx` (migraciones 001, 002 y 003) |
| Dirección | **`https://clubcindy.bagsstore.com.ar`**: subdominio de Ferozo hacia la carpeta `clubcindy`, con el certificado wildcard `*.bagsstore.com.ar` (válido hasta el 26/02/2027, renovación automática). |
| Dirección vieja | `clubcindy.cindy.ar` (A `200.58.112.97`): el `.htaccess` la redirige a la oficial. No tiene certificado vigente (ver abajo). |

La API es el mismo código que en desarrollo: `backend/src` se copia dentro de la función con `npm run preparar-funcion`. En la PC sigue andando `npm run dev` con Node.

## Publicar una versión nueva de la app
1. `npm --prefix frontend run publicar` (compila en `publicado/`, apuntando a la función por `frontend/.env.production`).
2. Commit y push a `main` (incluye `publicado/`).
3. Ferozo -> Mi Sitio Web -> GIT -> fila `ClubCindy` -> Desplegar.

## Subir la API (Edge Function)
Una vez por PC: `npx supabase login` (abre el navegador para iniciar sesión en Supabase).

- **Primera vez:** `powershell -ExecutionPolicy Bypass -File deploy\subir-funcion.ps1 -ClavesNuevas`
  - Genera las claves (`SESION_SECRETO`, `CAJA_TOKEN`, `GESTION_TOKEN`) al azar y las carga como secretos de Supabase sin mostrarlas.
  - Las de caja y gestión quedan además en `backend\.env.produccion`, que no se sube.
- **Actualizar:** el mismo comando sin `-ClavesNuevas`. Ojo: volver a generar `SESION_SECRETO` cierra la sesión de todos.

El script aplica las migraciones 003, 004 y 005, corre las pruebas, copia el núcleo y sube la función con `--no-verify-jwt`, porque el club usa su propio token de sesión.

## Primera puesta en marcha
- [x] App publicada en Ferozo y subdominio `clubcindy.bagsstore.com.ar` creado (2026-12-23).
- [x] `http` y `clubcindy.cindy.ar` redirigen a `https://clubcindy.bagsstore.com.ar` (2026-12-23).
- [x] API subida como Edge Function `club` y migraciones 003 y 004 aplicadas (2026-12-23). `.../functions/v1/club/api/salud` devuelve `{"ok":true}`.
  - La CLI busca `index.ts` como punto de entrada: `supabase/functions/club/index.ts` solo importa `index.js`.
  - La migración 004 le da permisos a `service_role`. Los proyectos nuevos de Supabase ya no los dan solos; sin ella, todo lo que usa la base da 503 (`permission denied`).
  - Errores de la función: `npx supabase logs --remote=axsywgcwnkszfvkgntyx --service functions --level error --since 1h`. El `id` que devuelve un 503 aparece al principio del mensaje.

- [x] Panel de administración en `/admin` y migración 007 (administradores, sorteos programados e historial) aplicada (2026-12-23). El sorteo del 31/12 a las 20 h quedó cargado con el premio de ejemplo: cambiarlo desde el panel.
- [ ] Crear el primer administrador: `npm --prefix backend run crear-admin` (pide usuario y contraseña en la terminal; solo guarda el hash). Los demás se agregan desde el panel.

Sobre `cindy.ar`: su wildcard `*.cindy.ar` venció el 21/09/2024 y Ferozo no lo renueva. Lo marca como "Dns Externo" porque la raíz es un CNAME a `sparkpostmail.com`. Por eso el club usa bagsstore. Si algún día se arregla, alcanza con sacar la regla de redirección del `.htaccess` y sumar el origen en `ORIGENES_PERMITIDOS`.

## Probar
- `https://clubcindy.bagsstore.com.ar` abre la pantalla de acceso.
- `https://clubcindy.bagsstore.com.ar/backend/package.json` tiene que dar 404 (el código no se sirve).
- Crear una cuenta, salir e ingresar de nuevo.
- Escanear desde un celular: la cámara tiene que pedir permiso. Una factura de Cindy suma el 1 % de su importe.
- 6 contraseñas mal seguidas para el mismo DNI: la sexta responde "Probaste muchas veces".
- `https://clubcindy.bagsstore.com.ar/admin` abre el ingreso del panel. Con un token de cliente, `/api/admin/...` responde 401.

## Diferencias con correr la API en un servidor propio
- **Vencimiento de códigos:** no hay tarea "cada minuto". Los códigos vencidos se devuelven aprovechando los pedidos que llegan, como mucho una vez por minuto.
- **Límite de intentos:** vive en la base (tabla `intentos_ingreso`) y no en memoria. Se cuenta por DNI (5 en 15 minutos) y por IP (30).

## Pendiente
- Conector con Manager/Odoo para validar facturas reales (hasta entonces `MODO_GESTION=qr`, que confía en el QR).
- Recuperación de contraseña y pantalla de caja.
- Confirmar que los artículos de la vitrina estén en Cindy Minorista.
