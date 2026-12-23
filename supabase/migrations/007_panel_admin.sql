-- 007: panel de administracion.
--  * admins: cada administrador con su usuario y contraseña (hash scrypt, igual que los clientes).
--  * sorteos: se programan desde el panel (antes era siempre el ultimo dia del mes a las 20 h).
--    Los numeros vendidos (numeros_sorteo.sorteo) se siguen identificando por la fecha del sorteo.
--  * acciones_admin: historial de lo que hace cada administrador.
--  * Funciones atomicas: ajustar puntos, cancelar un sorteo (devuelve los puntos) y sortear.
-- Se puede correr de nuevo sin problema.

create table if not exists public.admins (
  id uuid primary key,
  usuario text not null unique check (usuario ~ '^[a-z0-9._-]{3,40}$'),
  nombre text not null check (length(nombre) between 1 and 60),
  clave_hash text not null,
  activo boolean not null default true,
  clave_temporal boolean not null default true,   -- tiene que cambiarla en el primer ingreso
  creado_en timestamptz not null default now(),
  ultimo_ingreso timestamptz
);

create table if not exists public.sorteos (
  id bigint generated always as identity primary key,
  fecha timestamptz not null,
  premio text not null check (length(premio) between 1 and 80),
  descripcion text not null default '' check (length(descripcion) <= 200),
  estado text not null default 'programado' check (estado in ('programado', 'sorteado', 'cancelado')),
  numero_ganador char(4),
  ganador_id uuid references public.clientes (id) on delete set null,
  ganador_nombre text,                              -- queda aunque el cliente se de de baja
  sorteado_en timestamptz,
  sorteado_por uuid references public.admins (id) on delete set null,
  creado_en timestamptz not null default now()
);
create unique index if not exists sorteos_fecha_vigente on public.sorteos (fecha) where estado <> 'cancelado';

create table if not exists public.acciones_admin (
  id bigint generated always as identity primary key,
  admin_id uuid references public.admins (id) on delete set null,
  accion text not null,
  cliente_id uuid references public.clientes (id) on delete set null,
  detalle jsonb not null default '{}',
  creado_en timestamptz not null default now()
);
create index if not exists acciones_admin_fecha on public.acciones_admin (creado_en desc);

alter table public.admins enable row level security;
alter table public.sorteos enable row level security;
alter table public.acciones_admin enable row level security;
revoke all on table public.admins, public.sorteos, public.acciones_admin from anon, authenticated;
grant select, insert, update, delete on table public.admins, public.sorteos, public.acciones_admin to service_role;
grant usage, select on all sequences in schema public to service_role;

-- El sorteo que ya estaba anunciado (fin de diciembre, 20 h): queda programado para editarlo desde el panel.
insert into public.sorteos (fecha, premio)
select '2026-12-31 23:00:00+00', 'Valija de cabina (ejemplo)'
where not exists (select 1 from public.sorteos);

-- Dar o quitar puntos a mano. Devuelve el saldo nuevo (puede quedar negativo).
create or replace function public.ajustar_puntos(
  p_cliente uuid, p_puntos integer, p_detalle text, p_referencia text, p_ahora timestamptz
) returns integer
language plpgsql set search_path = public as $$
declare v_saldo integer;
begin
  update clientes set saldo = saldo + p_puntos where id = p_cliente returning saldo into v_saldo;
  if not found then raise exception 'CLIENTE_INEXISTENTE'; end if;
  insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
  values (p_cliente, 'ajuste', p_detalle, p_puntos, p_referencia, p_ahora);
  return v_saldo;
end $$;

-- Cancela un sorteo programado y devuelve los puntos de cada numero vendido. Devuelve los puntos devueltos.
create or replace function public.cancelar_sorteo(p_sorteo bigint, p_ahora timestamptz) returns integer
language plpgsql set search_path = public as $$
declare v_fecha timestamptz; r record; v_total integer := 0;
begin
  update sorteos set estado = 'cancelado' where id = p_sorteo and estado = 'programado' returning fecha into v_fecha;
  if not found then return 0; end if;
  for r in select cliente_id, numero, puntos from numeros_sorteo where sorteo = v_fecha loop
    update clientes set saldo = saldo + r.puntos where id = r.cliente_id;
    insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
    values (r.cliente_id, 'sorteo', 'Sorteo cancelado: devolución del N° ' || r.numero, r.puntos, r.numero, p_ahora);
    v_total := v_total + r.puntos;
  end loop;
  return v_total;
end $$;

-- Elige el ganador entre los numeros vendidos. p_azar en [0, 1) lo pone el backend (azar criptografico).
-- Devuelve el sorteo como jsonb, o null si ya no estaba programado. Sin numeros vendidos queda sin ganador.
create or replace function public.sortear(p_sorteo bigint, p_azar double precision, p_admin uuid, p_ahora timestamptz) returns jsonb
language plpgsql set search_path = public as $$
declare v sorteos%rowtype; v_total integer; v_numero char(4); v_cliente uuid; v_nombre text;
begin
  select * into v from sorteos where id = p_sorteo and estado = 'programado' for update;
  if not found then return null; end if;
  select count(*) into v_total from numeros_sorteo where sorteo = v.fecha;
  if v_total > 0 then
    select n.numero, n.cliente_id, trim(c.nombre || ' ' || coalesce(c.apellido, ''))
      into v_numero, v_cliente, v_nombre
      from numeros_sorteo n join clientes c on c.id = n.cliente_id
     where n.sorteo = v.fecha order by n.id offset least(v_total - 1, floor(p_azar * v_total)::integer) limit 1;
  end if;
  update sorteos set estado = 'sorteado', numero_ganador = v_numero, ganador_id = v_cliente,
         ganador_nombre = v_nombre, sorteado_en = p_ahora, sorteado_por = p_admin
   where id = p_sorteo returning * into v;
  return to_jsonb(v);
end $$;

-- Busqueda de clientes por nombre, apellido, email, DNI o celular. Sin importar mayusculas ni tildes.
create or replace function public.llano(t text) returns text
language sql immutable set search_path = public as $$
  select translate(lower(coalesce(t, '')), 'áéíóúüàèìòùâêîôûäëïöñç', 'aeiouuaeiouaeiouaeionc')
$$;
create or replace function public.buscar_clientes(p_texto text, p_limite integer) returns setof public.clientes
language sql stable set search_path = public as $$
  select * from clientes
   where coalesce(p_texto, '') = ''
      or strpos(llano(nombre || ' ' || coalesce(apellido, '') || ' ' || coalesce(email, '')), llano(p_texto)) > 0
      or (regexp_replace(p_texto, '\D', '', 'g') <> '' and (dni like '%' || regexp_replace(p_texto, '\D', '', 'g') || '%'
          or celular like '%' || regexp_replace(p_texto, '\D', '', 'g') || '%'))
   order by nombre, apellido
   limit least(greatest(p_limite, 1), 200)
$$;

revoke execute on function
  public.ajustar_puntos(uuid, integer, text, text, timestamptz),
  public.cancelar_sorteo(bigint, timestamptz),
  public.sortear(bigint, double precision, uuid, timestamptz),
  public.buscar_clientes(text, integer),
  public.llano(text)
from public, anon, authenticated;
grant execute on function
  public.ajustar_puntos(uuid, integer, text, text, timestamptz),
  public.cancelar_sorteo(bigint, timestamptz),
  public.sortear(bigint, double precision, uuid, timestamptz),
  public.buscar_clientes(text, integer),
  public.llano(text)
to service_role;
