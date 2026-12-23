-- 008: notificaciones del panel a los clientes.
--  * notificaciones: lo que se manda desde el panel (a todos o a un cliente). Queda en la bandeja de la app.
--  * suscripciones_push: los celulares que activaron los avisos (Web Push). Un celular es de un solo cliente.
--  * clientes.notif_vistas_en: hasta cuando vio la bandeja (lo posterior cuenta como sin leer).
-- Se puede correr de nuevo sin problema.

alter table public.clientes add column if not exists notif_vistas_en timestamptz;

create table if not exists public.notificaciones (
  id bigint generated always as identity primary key,
  titulo text not null check (length(titulo) between 1 and 60),
  cuerpo text not null check (length(cuerpo) between 1 and 240),
  tipo text not null default 'general' check (tipo in ('general', 'promociones', 'sorteos')),
  cliente_id uuid references public.clientes (id) on delete cascade,   -- null: para todos
  admin_id uuid references public.admins (id) on delete set null,
  enviados integer not null default 0,                                 -- celulares a los que llego
  fallidos integer not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists notificaciones_cliente on public.notificaciones (cliente_id, creado_en desc);
create index if not exists notificaciones_fecha on public.notificaciones (creado_en desc);

create table if not exists public.suscripciones_push (
  endpoint text primary key check (length(endpoint) <= 1000),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists suscripciones_push_cliente on public.suscripciones_push (cliente_id);

alter table public.notificaciones enable row level security;
alter table public.suscripciones_push enable row level security;
revoke all on table public.notificaciones, public.suscripciones_push from anon, authenticated;
grant select, insert, update, delete on table public.notificaciones, public.suscripciones_push to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Celulares a los que les corresponde un aviso: los de ese cliente (o de todos) y, salvo los generales,
-- solo si el cliente tiene prendido ese tipo de aviso en su perfil.
create or replace function public.suscripciones_para(p_cliente uuid, p_tipo text)
returns table (endpoint text, p256dh text, auth text)
language sql stable set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth
    from suscripciones_push s join clientes c on c.id = s.cliente_id
   where (p_cliente is null or s.cliente_id = p_cliente)
     and (p_tipo = 'general' or coalesce((c.avisos ->> p_tipo)::boolean, false))
$$;
revoke execute on function public.suscripciones_para(uuid, text) from public, anon, authenticated;
grant execute on function public.suscripciones_para(uuid, text) to service_role;
