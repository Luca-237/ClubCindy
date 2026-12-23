-- 009: herramientas para que los clientes vuelvan.
--  * Regalos: puntos de bienvenida y de cumpleaños (uno por año), configurables en reglas.
--  * Campañas de puntos: multiplicador por rango de días (ej. x2 del 1 al 15/02).
--  * Bono por inactividad: quien no compra hace N dias recibe un multiplicador para su proxima compra.
--  * Codigos de canje por dias (antes minutos) y aviso una semana antes de que venzan.
--  * Aviso al ganador del sorteo, visible en la app hasta que lo ve.
--  * Vitrina editable, marca e imagen en los premios, encuesta despues de la primera compra.
--  * Metricas y ranking para el panel.
-- Se puede correr de nuevo sin problema.

-- ---- Reglas nuevas ----
alter table public.reglas add column if not exists dias_codigo integer not null default 30 check (dias_codigo between 1 and 365);
alter table public.reglas add column if not exists puntos_bienvenida integer not null default 500 check (puntos_bienvenida >= 0);
alter table public.reglas add column if not exists puntos_cumpleanos integer not null default 500 check (puntos_cumpleanos >= 0);
alter table public.reglas add column if not exists dias_inactivo integer not null default 35 check (dias_inactivo between 1 and 3650);
alter table public.reglas add column if not exists multiplicador_inactivo numeric(4, 2) not null default 2 check (multiplicador_inactivo between 1 and 10);
alter table public.reglas add column if not exists dias_bono integer not null default 30 check (dias_bono between 1 and 365);
alter table public.reglas add column if not exists puntos_encuesta integer not null default 50 check (puntos_encuesta >= 0);

-- ---- Clientes ----
alter table public.clientes add column if not exists nacimiento_cargado_en timestamptz;
alter table public.clientes add column if not exists bono_multiplicador numeric(4, 2);
alter table public.clientes add column if not exists bono_vence_en timestamptz;
alter table public.clientes add column if not exists bono_ofrecido_en timestamptz;
alter table public.clientes add column if not exists encuesta_estado text check (encuesta_estado in ('respondida', 'descartada'));
-- los que ya tenian fecha de nacimiento cargada cuentan como cargada al aplicar esta migracion
update public.clientes set nacimiento_cargado_en = now() where nacimiento is not null and nacimiento_cargado_en is null;

-- tipos de movimiento nuevos: regalos (bienvenida, cumpleaños, encuesta)
alter table public.movimientos drop constraint if exists movimientos_tipo_check;
alter table public.movimientos add constraint movimientos_tipo_check
  check (tipo in ('factura', 'canje', 'vencimiento', 'sorteo', 'devolucion', 'ajuste', 'regalo'));

-- notificaciones automaticas: tambien de codigos y de puntos
alter table public.notificaciones drop constraint if exists notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('general', 'promociones', 'sorteos', 'codigos', 'puntos'));

alter table public.codigos_canje add column if not exists recordado_en timestamptz;
alter table public.sorteos add column if not exists ganador_visto_en timestamptz;
alter table public.premios add column if not exists marca text check (length(marca) <= 40);
alter table public.premios add column if not exists imagen text check (length(imagen) <= 500);

-- Un regalo de cada tipo por cliente y por año (bienvenida usa el año del alta).
create table if not exists public.regalos (
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  tipo text not null check (tipo in ('bienvenida', 'cumpleanos', 'encuesta')),
  anio integer not null,
  puntos integer not null,
  creado_en timestamptz not null default now(),
  primary key (cliente_id, tipo, anio)
);

create table if not exists public.campanas (
  id bigint generated always as identity primary key,
  nombre text not null check (length(nombre) between 1 and 60),
  desde date not null,
  hasta date not null,
  multiplicador numeric(4, 2) not null check (multiplicador > 1 and multiplicador <= 10),
  activa boolean not null default true,
  creado_en timestamptz not null default now(),
  check (hasta >= desde)
);

create table if not exists public.vitrina (
  id bigint generated always as identity primary key,
  titulo text not null check (length(titulo) between 1 and 80),
  foto text not null check (foto ~ '^https://' and length(foto) <= 500),
  marca text check (length(marca) <= 40),
  nuevo boolean not null default false,
  activo boolean not null default true,
  orden integer not null default 0
);

create table if not exists public.encuesta_preguntas (
  id bigint generated always as identity primary key,
  texto text not null check (length(texto) between 1 and 140),
  tipo text not null check (tipo in ('estrellas', 'opciones', 'texto')),
  opciones jsonb not null default '[]',
  orden integer not null default 0,
  activa boolean not null default true
);

create table if not exists public.encuesta_respuestas (
  cliente_id uuid primary key references public.clientes (id) on delete cascade,
  respuestas jsonb not null,   -- [{pregunta, texto, valor}]
  creado_en timestamptz not null default now()
);

alter table public.regalos enable row level security;
alter table public.campanas enable row level security;
alter table public.vitrina enable row level security;
alter table public.encuesta_preguntas enable row level security;
alter table public.encuesta_respuestas enable row level security;
revoke all on table public.regalos, public.campanas, public.vitrina, public.encuesta_preguntas, public.encuesta_respuestas from anon, authenticated;
grant select, insert, update, delete on table public.regalos, public.campanas, public.vitrina, public.encuesta_preguntas, public.encuesta_respuestas to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Valores iniciales (solo si estan vacias).
insert into public.encuesta_preguntas (texto, tipo, opciones, orden)
select * from (values
  ('¿Cómo fue tu experiencia en el local?', 'estrellas', '[]'::jsonb, 1),
  ('¿Cómo conociste el Club Cindy?', 'opciones', '["En el local", "Instagram", "Un amigo o familiar", "Otro"]'::jsonb, 2),
  ('¿Qué te gustaría encontrar en el club?', 'texto', '[]'::jsonb, 3)
) v where not exists (select 1 from public.encuesta_preguntas);

insert into public.vitrina (titulo, foto, orden)
select * from (values
  ('Mini cartera Trendy', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/1226-4a4b5ea60e4bce127117908699597271-480-0.webp', 1),
  ('Mochila Clio Bagcherry', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/44721-bd7ffdcbd25d50abc417914902397900-480-0.webp', 2),
  ('Bandolera Butterfly Dream Chimola', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/27702-909bd00da4aa101f8c17973409060325-480-0.webp', 3),
  ('Bolso viajero Ona Saez', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/44804-257635cf5a672fa89a17953267814700-480-0.webp', 4),
  ('Billetera Soft Rainbow Chimola', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/29102-1cfae3c39689a3599817969197922213-480-0.webp', 5),
  ('Portacosméticos Skora Cherry', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/44142-dfb6b389621e7be3c317948418578778-480-0.webp', 6),
  ('Cartera Amayra negra', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/46007-657fae2b2a17c0e33917952906951384-480-0.webp', 7),
  ('Mochila urbana LSYD 16"', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/17708-0d4e59a29239b01bdb17912371949720-480-0.webp', 8),
  ('Morral Trendy', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/1575-a954a50fd1ac0169c417908761621474-480-0.webp', 9),
  ('Portafolio LSYD con puerto USB', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/41180-c055308dd9e6f47b6117912723500230-480-0.webp', 10),
  ('Billetera Unicross', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/46018-08fdc1756114f1e6ec17975065075951-480-0.webp', 11),
  ('Cartera Trendy', 'https://acdn-us.mitiendanube.com/stores/008/128/903/products/1231-153e615eed11eab79017953324508106-480-0.webp', 12)
) v where not exists (select 1 from public.vitrina);

-- ---- Funciones ----

-- Regalo de puntos: una vez por cliente, tipo y año. Devuelve el saldo nuevo, o null si ya lo tenia.
create or replace function public.regalar_puntos(
  p_cliente uuid, p_tipo text, p_anio integer, p_puntos integer, p_detalle text, p_ahora timestamptz
) returns integer
language plpgsql set search_path = public as $$
declare v_saldo integer;
begin
  insert into regalos (cliente_id, tipo, anio, puntos, creado_en) values (p_cliente, p_tipo, p_anio, p_puntos, p_ahora)
  on conflict do nothing;
  if not found then return null; end if;
  update clientes set saldo = saldo + p_puntos where id = p_cliente returning saldo into v_saldo;
  if not found then raise exception 'CLIENTE_INEXISTENTE'; end if;
  insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
  values (p_cliente, 'regalo', p_detalle, p_puntos, p_tipo || ':' || p_anio, p_ahora);
  return v_saldo;
end $$;

-- Respuesta de la encuesta: se guarda una sola vez y suma los puntos del regalo. Devuelve el saldo, o null si ya respondio.
create or replace function public.responder_encuesta(
  p_cliente uuid, p_respuestas jsonb, p_puntos integer, p_anio integer, p_ahora timestamptz
) returns integer
language plpgsql set search_path = public as $$
declare v_saldo integer;
begin
  insert into encuesta_respuestas (cliente_id, respuestas, creado_en) values (p_cliente, p_respuestas, p_ahora)
  on conflict do nothing;
  if not found then return null; end if;
  update clientes set encuesta_estado = 'respondida' where id = p_cliente;
  if p_puntos > 0 then
    v_saldo := regalar_puntos(p_cliente, 'encuesta', p_anio, p_puntos, 'Regalo por responder la encuesta', p_ahora);
  end if;
  select saldo into v_saldo from clientes where id = p_cliente;
  return v_saldo;
end $$;

-- Cumpleañeros del dia (mes y dia de Argentina). El 29/02 festeja el 28/02 en los años no bisiestos.
-- Solo si cargaron la fecha antes de `p_cargado_antes` y todavia no recibieron el regalo de ese año.
create or replace function public.cumpleaneros(p_mes integer, p_dia integer, p_anio integer, p_cargado_antes timestamptz)
returns setof public.clientes
language sql stable set search_path = public as $$
  select c.* from clientes c
   where c.nacimiento is not null and c.nacimiento_cargado_en <= p_cargado_antes
     and (
       (extract(month from c.nacimiento) = p_mes and extract(day from c.nacimiento) = p_dia)
       or (p_mes = 2 and p_dia = 28 and extract(month from c.nacimiento) = 2 and extract(day from c.nacimiento) = 29
           and not (p_anio % 4 = 0 and (p_anio % 100 <> 0 or p_anio % 400 = 0)))
     )
     and not exists (select 1 from regalos r where r.cliente_id = c.id and r.tipo = 'cumpleanos' and r.anio = p_anio)
$$;

-- Clientes que compraron alguna vez pero no desde `p_antes`, y a los que no se les ofrecio el bono despues de su ultima compra.
create or replace function public.clientes_inactivos(p_antes timestamptz, p_limite integer)
returns setof public.clientes
language sql stable set search_path = public as $$
  select c.* from clientes c
    join (select cliente_id, max(usada_en) ultima from facturas_usadas where cliente_id is not null and revertida_en is null group by cliente_id) f
      on f.cliente_id = c.id
   where f.ultima < p_antes and (c.bono_ofrecido_en is null or c.bono_ofrecido_en < f.ultima)
   order by f.ultima
   limit least(greatest(p_limite, 1), 5000)
$$;

-- Ranking: quienes mas vinieron al local (dias distintos con factura) y mas facturas escanearon desde `p_desde`.
create or replace function public.ranking_clientes(p_desde timestamptz, p_limite integer)
returns table (id uuid, nombre text, apellido text, dni text, saldo integer, visitas bigint, facturas bigint, importe numeric, ultima timestamptz)
language sql stable set search_path = public as $$
  select c.id, c.nombre, c.apellido, c.dni, c.saldo,
         count(distinct (f.usada_en at time zone 'America/Argentina/Buenos_Aires')::date) visitas,
         count(*) facturas, sum(f.importe) importe, max(f.usada_en) ultima
    from facturas_usadas f join clientes c on c.id = f.cliente_id
   where f.usada_en >= p_desde and f.revertida_en is null
   group by c.id
   order by visitas desc, facturas desc, importe desc
   limit least(greatest(p_limite, 1), 200)
$$;

-- Numeros para el tablero del panel.
create or replace function public.metricas_panel(p_desde timestamptz, p_inactivo_antes timestamptz)
returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'clientes', (select count(*) from clientes),
    'nuevos', (select count(*) from clientes where acepta_terminos_en >= p_desde),
    'activos', (select count(distinct cliente_id) from facturas_usadas where usada_en >= p_desde and cliente_id is not null),
    'inactivos', (select count(*) from (select cliente_id from facturas_usadas where cliente_id is not null group by cliente_id having max(usada_en) < p_inactivo_antes) x),
    'sinCompras', (select count(*) from clientes c where not exists (select 1 from facturas_usadas f where f.cliente_id = c.id)),
    'facturas', (select count(*) from facturas_usadas where usada_en >= p_desde and revertida_en is null),
    'importe', (select coalesce(sum(importe), 0) from facturas_usadas where usada_en >= p_desde and revertida_en is null),
    'puntosDados', (select coalesce(sum(puntos), 0) from movimientos where creado_en >= p_desde and puntos > 0 and tipo in ('factura', 'regalo', 'ajuste')),
    'puntosUsados', (select coalesce(-sum(puntos), 0) from movimientos where creado_en >= p_desde and tipo in ('canje', 'sorteo') and puntos < 0),
    'canjes', (select count(*) from codigos_canje where creado_en >= p_desde),
    'canjesUsados', (select count(*) from codigos_canje where creado_en >= p_desde and estado = 'usado'),
    'conAvisos', (select count(distinct cliente_id) from suscripciones_push),
    'encuestas', (select count(*) from encuesta_respuestas where creado_en >= p_desde),
    'porDia', (select coalesce(jsonb_agg(jsonb_build_object('dia', d, 'facturas', n) order by d), '[]'::jsonb) from (
      select (usada_en at time zone 'America/Argentina/Buenos_Aires')::date d, count(*) n
        from facturas_usadas where usada_en >= p_desde and revertida_en is null group by 1) x)
  )
$$;

revoke execute on function
  public.regalar_puntos(uuid, text, integer, integer, text, timestamptz),
  public.responder_encuesta(uuid, jsonb, integer, integer, timestamptz),
  public.cumpleaneros(integer, integer, integer, timestamptz),
  public.clientes_inactivos(timestamptz, integer),
  public.ranking_clientes(timestamptz, integer),
  public.metricas_panel(timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function
  public.regalar_puntos(uuid, text, integer, integer, text, timestamptz),
  public.responder_encuesta(uuid, jsonb, integer, integer, timestamptz),
  public.cumpleaneros(integer, integer, integer, timestamptz),
  public.clientes_inactivos(timestamptz, integer),
  public.ranking_clientes(timestamptz, integer),
  public.metricas_panel(timestamptz, timestamptz)
to service_role;
