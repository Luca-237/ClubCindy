-- Intentos fallidos de ingreso, compartidos entre todas las instancias de la API
-- (la Edge Function no tiene memoria compartida). Solo la usa la API con la clave service_role.

create table if not exists public.intentos_ingreso (
  id bigint generated always as identity primary key,
  clave text not null check (length(clave) between 1 and 200),
  en timestamptz not null default now()
);
create index if not exists intentos_ingreso_clave_en on public.intentos_ingreso (clave, en);
alter table public.intentos_ingreso enable row level security;
-- Sin politicas y sin permisos: nadie con la clave publica puede leerla ni escribirla.
revoke all on table public.intentos_ingreso from anon, authenticated;

-- Cuenta los fallos recientes de una clave.
create or replace function public.intentos_recientes(p_clave text, p_minutos int default 15)
returns int language sql stable as $$
  select count(*)::int from public.intentos_ingreso
  where clave = p_clave and en > now() - make_interval(mins => p_minutos);
$$;

-- Registra un fallo y, de paso, borra los de mas de un dia.
create or replace function public.registrar_intento_fallido(p_clave text)
returns void language sql as $$
  delete from public.intentos_ingreso where en < now() - interval '1 day';
  insert into public.intentos_ingreso (clave) values (p_clave);
$$;

revoke execute on function public.intentos_recientes(text, int), public.registrar_intento_fallido(text) from public, anon, authenticated;
