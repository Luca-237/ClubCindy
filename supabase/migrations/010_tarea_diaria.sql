-- Tarea diaria del club: todos los dias a las 9 de Argentina (12 UTC) Supabase llama a POST /tareas/diarias.
-- Esa tarea vence codigos, regala puntos de cumpleaños, ofrece el bono a quien dejo de venir y recuerda
-- los codigos que vencen en una semana. Se puede correr de nuevo sin problema.
--
-- La clave (TAREAS_TOKEN) no esta aca: la guarda deploy\subir-funcion.ps1 -ClaveTareas en el Vault de
-- Supabase con el nombre club_tareas_token, y la misma clave como secreto de la funcion.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'club-tareas-diarias',
  '0 12 * * *',
  $$
  select net.http_post(
    url := 'https://axsywgcwnkszfvkgntyx.supabase.co/functions/v1/club/api/tareas/diarias',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'club_tareas_token')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
