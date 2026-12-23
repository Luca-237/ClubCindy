# Despliegue del Club Cindy (clubcindy.cindy.ar)

Decisión (Luca, 2026-12-23): se publica en **Ferozo**, con la API como **Edge Function de Supabase**. Sale como **prueba interna**: escanear no suma puntos hasta que esté el conector con Manager/Odoo (`MODO_GESTION=pendiente`). No difundir a clientes todavía.

## Dónde va cada cosa

| Pieza | Dónde |
|---|---|
| App (pantallas compiladas) | Ferozo, `public_html/clubcindy` (GIT, repo `Luca-237/ClubCindy`, rama `main`). Solo se sirve la carpeta `publicado/` (lo hace el `.htaccess` de la raíz). |
| API | Supabase, Edge Function `club`: `https://axsywgcwnkszfvkgntyx.supabase.co/functions/v1/club/api` |
| Base de datos | Supabase `axsywgcwnkszfvkgntyx` (migraciones 001, 002 y 003) |
| DNS | Ferozo, zona `cindy.ar`: `clubcindy.cindy.ar` A `200.58.112.97` (el hosting) |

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

El script aplica la migración 003, corre las pruebas, copia el núcleo y sube la función con `--no-verify-jwt`, porque el club usa su propio token de sesión.

## Primera puesta en marcha (orden)
1. Subir la API (arriba; también aplica la migración 003) y comprobar `.../functions/v1/club/api/salud` -> `{"ok":true}`.
2. Publicar la app (arriba).
3. DNS en Ferozo, zona `cindy.ar`:
   - borrar los CNAME `clubcindy.cindy.ar` y `www.clubcindy.cindy.ar` (apuntan a `cindy.ar`, que hoy es un CNAME a SparkPost);
   - crear el A `clubcindy.cindy.ar` -> `200.58.112.97`, con el nombre completo.
4. Certificado SSL. **Bloqueado:** el wildcard `*.cindy.ar` de Ferozo venció el 21/09/2024 y no se renueva. Ferozo marca el dominio como "Dns Externo", porque la raíz `cindy.ar` es un CNAME a `sparkpostmail.com`. El panel solo genera certificados por dominio, no por subdominio. Se destraba sacando ese CNAME de la raíz (ver la pregunta pendiente sobre el correo de cindy.ar) y regenerando el certificado de `cindy.ar`. Sin HTTPS la app abre por http, pero la cámara del escáner no funciona.

## Probar
- `https://clubcindy.cindy.ar` abre la pantalla de acceso.
- `https://clubcindy.cindy.ar/backend/package.json` tiene que dar 404 (el código no se sirve).
- Crear una cuenta, salir e ingresar de nuevo.
- Escanear desde un celular: la cámara tiene que pedir permiso. Por ahora la factura no suma puntos (modo `pendiente`).
- 6 contraseñas mal seguidas para el mismo celular: la sexta responde "Probaste muchas veces".

## Diferencias con correr la API en un servidor propio
- **Vencimiento de códigos:** no hay tarea "cada minuto". Los códigos vencidos se devuelven aprovechando los pedidos que llegan, como mucho una vez por minuto.
- **Límite de intentos:** vive en la base (tabla `intentos_ingreso`) y no en memoria. Se cuenta por celular (5 en 15 minutos) y por IP (30).

## Pendiente
- Conector con Manager/Odoo para validar facturas reales (hasta entonces `MODO_GESTION=pendiente`).
- Recuperación de contraseña y pantalla de caja.
- Confirmar que los artículos de la vitrina estén en Cindy Minorista.
