# Sube la API del Club Cindy a Supabase como Edge Function "club".
# Antes, una sola vez por PC:  npx supabase login   (se abre el navegador para iniciar sesion)
#
#   Primera vez:   powershell -ExecutionPolicy Bypass -File deploy\subir-funcion.ps1 -ClavesNuevas
#   Actualizar:    powershell -ExecutionPolicy Bypass -File deploy\subir-funcion.ps1
#   Avisos al celular (una sola vez):  ... deploy\subir-funcion.ps1 -ClavesPush
#
# -ClavesNuevas genera SESION_SECRETO, CAJA_TOKEN y GESTION_TOKEN al azar y los carga en Supabase sin
# mostrarlos. Ojo: cambiar SESION_SECRETO cierra la sesion de todos. CAJA_TOKEN y GESTION_TOKEN quedan
# ademas en backend\.env.produccion (no se sube al repo) para la caja y el sistema de gestion.
# -ClavesPush genera las claves VAPID de los avisos al celular y las carga sin mostrarlas. Ojo: cambiarlas
# despues desactiva los avisos de todos los celulares (cada cliente los tiene que volver a activar).
param([switch]$ClavesNuevas, [switch]$ClavesPush)
$ErrorActionPreference = 'Stop'
$ref = 'axsywgcwnkszfvkgntyx'
Set-Location (Split-Path $PSScriptRoot)

function Nueva-Clave([int]$bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

if ($ClavesNuevas) {
  $caja = Nueva-Clave 32; $gestion = Nueva-Clave 32
  $tmp = Join-Path $env:TEMP ('club-secretos-' + [guid]::NewGuid() + '.env')
  try {
    @(
      'SESION_SECRETO=' + (Nueva-Clave 48)
      'SESION_DIAS=30'
      'CAJA_TOKEN=' + $caja
      'GESTION_TOKEN=' + $gestion
      'MODO_GESTION=qr'
      'ORIGENES_PERMITIDOS=https://clubcindy.bagsstore.com.ar'
    ) | Set-Content -Path $tmp -Encoding ascii
    npx supabase secrets set --env-file $tmp --remote=$ref --yes
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron cargar los secretos.' }
  } finally { Remove-Item $tmp -ErrorAction SilentlyContinue }
  @('# Claves de produccion para la caja y el sistema de gestion. No compartir ni subir al repo.',
    'CAJA_TOKEN=' + $caja, 'GESTION_TOKEN=' + $gestion) | Set-Content -Path 'backend\.env.produccion' -Encoding ascii
  Write-Host 'Secretos cargados en Supabase (no se muestran).'
}

if ($ClavesPush) {
  $tmp = Join-Path $env:TEMP ('club-push-' + [guid]::NewGuid() + '.env')
  try {
    node backend\scripts\claves-push.js $tmp
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron generar las claves de push.' }
    npx supabase secrets set --env-file $tmp --remote=$ref --yes
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron cargar las claves de push.' }
  } finally { Remove-Item $tmp -ErrorAction SilentlyContinue }
  Write-Host 'Claves de push cargadas en Supabase (no se muestran).'
}

# Migraciones de la base que necesita la funcion (se pueden correr de nuevo sin problema).
foreach ($m in @("003_intentos_ingreso.sql", "004_permisos_service_role.sql", "005_dni_identificador.sql", "006_reglas_1_por_ciento.sql", "007_panel_admin.sql", "008_notificaciones.sql")) {
  npx supabase db query --remote=$ref -f "supabase\migrations\$m" --yes
  if ($LASTEXITCODE -ne 0) { throw "No se pudo aplicar la migracion $m." }
}

npm --prefix backend test
if ($LASTEXITCODE -ne 0) { throw 'Fallaron las pruebas: no se sube.' }
npm --prefix backend run preparar-funcion
npx supabase functions deploy club --remote=$ref --use-api --no-verify-jwt --yes
if ($LASTEXITCODE -ne 0) { throw 'Fallo la subida de la funcion.' }
Write-Host ''
Write-Host "Listo: https://$ref.supabase.co/functions/v1/club/api/salud"
