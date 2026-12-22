-- Club de puntos Cindy: esquema inicial.
-- Toda escritura pasa por el backend con la clave service_role. Las tablas tienen RLS
-- activado y sin politicas: desde el navegador (clave anon) no se puede leer ni escribir nada.
-- Las operaciones de saldo son funciones: cada una corre en una sola transaccion.

create extension if not exists pgcrypto;

-- ---------- Tablas ----------

create table public.reglas (
  id smallint primary key default 1 check (id = 1),
  pesos_por_punto integer not null default 1000 check (pesos_por_punto > 0),
  dias_para_escanear integer not null default 7 check (dias_para_escanear > 0),
  facturas_por_dia integer not null default 3 check (facturas_por_dia > 0),
  minutos_codigo integer not null default 30 check (minutos_codigo > 0),
  puntos_por_numero_sorteo integer not null default 50 check (puntos_por_numero_sorteo > 0),
  cuit_emisor text not null default '30714559261' check (cuit_emisor ~ '^\d{11}$'),
  puntos_de_venta integer[] not null default '{12}',
  actualizado_en timestamptz not null default now()
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique references auth.users (id) on delete set null,
  nombre text not null check (length(nombre) between 1 and 60),
  apellido text check (length(apellido) <= 60),
  celular text not null unique check (celular ~ '^\d{8,15}$'),
  email text check (length(email) <= 120),
  dni_cuit text check (dni_cuit ~ '^(\d{7,8}|\d{11})$'),
  nacimiento date,
  avisos jsonb not null default '{"puntos":true,"sorteos":true,"codigos":true,"promociones":false}',
  saldo integer not null default 0,
  acepta_terminos_en timestamptz not null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.premios (
  id text primary key,
  nombre text not null,
  descripcion text not null default '',
  puntos integer not null check (puntos > 0),
  activo boolean not null default true,
  orden integer not null default 0
);

-- Una fila por factura que sumo puntos. La clave primaria garantiza el "un solo uso".
-- Si el cliente se da de baja, la fila queda (sin cliente) para que el QR no se pueda reutilizar.
create table public.facturas_usadas (
  clave text primary key,                  -- cuit-ptoVta-tipoCmp-nroCmp
  cliente_id uuid references public.clientes (id) on delete set null,
  cuit text not null,
  pto_vta integer not null,
  tipo_cmp integer not null,
  nro_cmp bigint not null,
  fecha date not null,
  importe numeric(14, 2) not null,
  cae text not null,
  puntos integer not null,
  usada_en timestamptz not null default now(),
  revertida_en timestamptz
);
create index facturas_usadas_cliente_dia on public.facturas_usadas (cliente_id, usada_en);

create table public.movimientos (
  id bigint generated always as identity primary key,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  tipo text not null check (tipo in ('factura', 'canje', 'vencimiento', 'sorteo', 'devolucion', 'ajuste')),
  detalle text not null,
  puntos integer not null,
  referencia text,
  creado_en timestamptz not null default now()
);
create index movimientos_cliente on public.movimientos (cliente_id, id desc);

create table public.codigos_canje (
  codigo text primary key check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  premio_id text not null references public.premios (id),
  premio_nombre text not null,
  premio_descripcion text not null default '',
  puntos integer not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'usado', 'vencido')),
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null,
  usado_en timestamptz
);
create index codigos_pendientes on public.codigos_canje (vence_en) where estado = 'pendiente';
create index codigos_cliente on public.codigos_canje (cliente_id, creado_en desc);

create table public.numeros_sorteo (
  id bigint generated always as identity primary key,
  sorteo timestamptz not null,
  numero char(4) not null check (numero ~ '^\d{4}$' and numero <> '0000'),
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  puntos integer not null,
  creado_en timestamptz not null default now(),
  unique (sorteo, numero)
);
create index numeros_cliente on public.numeros_sorteo (cliente_id, sorteo);

-- Auditoria de escaneos (incluye los rechazados) para detectar abuso.
create table public.intentos_escaneo (
  id bigint generated always as identity primary key,
  cliente_id uuid references public.clientes (id) on delete set null,
  clave text,
  ok boolean not null,
  control_fallido text,
  pasos jsonb not null,
  creado_en timestamptz not null default now()
);
create index intentos_cliente on public.intentos_escaneo (cliente_id, creado_en desc);

-- ---------- Seguridad: nada accesible desde el navegador ----------

alter table public.reglas enable row level security;
alter table public.clientes enable row level security;
alter table public.premios enable row level security;
alter table public.facturas_usadas enable row level security;
alter table public.movimientos enable row level security;
alter table public.codigos_canje enable row level security;
alter table public.numeros_sorteo enable row level security;
alter table public.intentos_escaneo enable row level security;

-- ---------- Operaciones atomicas ----------

-- Suma los puntos de una factura. Errores: FACTURA_USADA, LIMITE_DIARIO.
create or replace function public.acreditar_factura(
  p_cliente uuid, p_clave text, p_cuit text, p_pto_vta integer, p_tipo_cmp integer, p_nro_cmp bigint,
  p_fecha date, p_importe numeric, p_cae text, p_puntos integer, p_detalle text,
  p_ahora timestamptz, p_desde_dia timestamptz, p_maximo_diario integer
) returns integer
language plpgsql set search_path = public as $$
declare v_hoy integer; v_saldo integer;
begin
  -- bloquea al cliente: dos escaneos suyos a la vez se ordenan y el limite diario se respeta
  perform 1 from clientes where id = p_cliente for update;
  if not found then raise exception 'CLIENTE_INEXISTENTE'; end if;

  select count(*) into v_hoy from facturas_usadas where cliente_id = p_cliente and usada_en >= p_desde_dia;
  if v_hoy >= p_maximo_diario then raise exception 'LIMITE_DIARIO'; end if;

  begin
    insert into facturas_usadas (clave, cliente_id, cuit, pto_vta, tipo_cmp, nro_cmp, fecha, importe, cae, puntos, usada_en)
    values (p_clave, p_cliente, p_cuit, p_pto_vta, p_tipo_cmp, p_nro_cmp, p_fecha, p_importe, p_cae, p_puntos, p_ahora);
  exception when unique_violation then
    raise exception 'FACTURA_USADA';
  end;

  insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
  values (p_cliente, 'factura', p_detalle, p_puntos, p_clave, p_ahora);
  update clientes set saldo = saldo + p_puntos where id = p_cliente returning saldo into v_saldo;
  return v_saldo;
end $$;

-- Canjea un premio. Devuelve el saldo nuevo, o null si el codigo ya existia (el backend prueba otro).
-- Error: SALDO_INSUFICIENTE.
create or replace function public.canjear_premio(
  p_cliente uuid, p_premio text, p_codigo text, p_vence_en timestamptz, p_ahora timestamptz
) returns integer
language plpgsql set search_path = public as $$
declare v_premio premios%rowtype; v_saldo integer;
begin
  select * into v_premio from premios where id = p_premio and activo;
  if not found then raise exception 'PREMIO_INEXISTENTE'; end if;
  if exists (select 1 from codigos_canje where codigo = p_codigo) then return null; end if;

  update clientes set saldo = saldo - v_premio.puntos
   where id = p_cliente and saldo >= v_premio.puntos
   returning saldo into v_saldo;
  if not found then raise exception 'SALDO_INSUFICIENTE'; end if;

  insert into codigos_canje (codigo, cliente_id, premio_id, premio_nombre, premio_descripcion, puntos, creado_en, vence_en)
  values (p_codigo, p_cliente, v_premio.id, v_premio.nombre, v_premio.descripcion, v_premio.puntos, p_ahora, p_vence_en);
  insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
  values (p_cliente, 'canje', 'Canje: ' || v_premio.nombre, -v_premio.puntos, p_codigo, p_ahora);
  return v_saldo;
end $$;

-- Marca vencidos los codigos sin usar y devuelve sus puntos. Devuelve cuantos vencio.
create or replace function public.vencer_codigos(p_ahora timestamptz) returns integer
language plpgsql set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    update codigos_canje set estado = 'vencido'
     where estado = 'pendiente' and vence_en < p_ahora
     returning codigo, cliente_id, puntos
  loop
    update clientes set saldo = saldo + r.puntos where id = r.cliente_id;
    insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
    values (r.cliente_id, 'vencimiento', 'Código ' || r.codigo || ' vencido, puntos devueltos', r.puntos, r.codigo, p_ahora);
    n := n + 1;
  end loop;
  return n;
end $$;

-- La caja aplica un codigo. Solo pasa de pendiente a usado una vez.
create or replace function public.aplicar_codigo(p_codigo text, p_ahora timestamptz) returns jsonb
language plpgsql set search_path = public as $$
declare v codigos_canje%rowtype; v_aplicado boolean := false; v_nombre text;
begin
  update codigos_canje set estado = 'usado', usado_en = p_ahora
   where codigo = p_codigo and estado = 'pendiente' and vence_en >= p_ahora
   returning * into v;
  if found then v_aplicado := true;
  else
    select * into v from codigos_canje where codigo = p_codigo;
    if not found then return jsonb_build_object('estado', 'inexistente'); end if;
  end if;
  select nombre into v_nombre from clientes where id = v.cliente_id;
  return to_jsonb(v) || jsonb_build_object('aplicado_ahora', v_aplicado, 'cliente_nombre', v_nombre);
end $$;

-- Compra un numero de sorteo. Errores: SALDO_INSUFICIENTE, NUMERO_OCUPADO.
create or replace function public.comprar_numero_sorteo(
  p_cliente uuid, p_sorteo timestamptz, p_numero text, p_costo integer, p_ahora timestamptz
) returns integer
language plpgsql set search_path = public as $$
declare v_saldo integer;
begin
  update clientes set saldo = saldo - p_costo
   where id = p_cliente and saldo >= p_costo
   returning saldo into v_saldo;
  if not found then raise exception 'SALDO_INSUFICIENTE'; end if;
  begin
    insert into numeros_sorteo (sorteo, numero, cliente_id, puntos, creado_en)
    values (p_sorteo, p_numero, p_cliente, p_costo, p_ahora);
  exception when unique_violation then
    raise exception 'NUMERO_OCUPADO';  -- deshace tambien el descuento
  end;
  insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
  values (p_cliente, 'sorteo', 'Número de sorteo N° ' || p_numero, -p_costo, p_numero, p_ahora);
  return v_saldo;
end $$;

-- Nota de credito sobre una factura que ya sumo: descuenta esos puntos (el saldo puede quedar negativo).
-- Devuelve los puntos descontados (0 si la factura no habia sumado o ya estaba revertida).
create or replace function public.revertir_factura(p_clave text, p_detalle text, p_ahora timestamptz) returns integer
language plpgsql set search_path = public as $$
declare v_cliente uuid; v_puntos integer;
begin
  update facturas_usadas set revertida_en = p_ahora
   where clave = p_clave and revertida_en is null and cliente_id is not null
   returning cliente_id, puntos into v_cliente, v_puntos;
  if not found then return 0; end if;
  update clientes set saldo = saldo - v_puntos where id = v_cliente;
  insert into movimientos (cliente_id, tipo, detalle, puntos, referencia, creado_en)
  values (v_cliente, 'devolucion', p_detalle, -v_puntos, p_clave, p_ahora);
  return v_puntos;
end $$;

-- Solo el backend (service_role) puede ejecutar estas funciones.
revoke execute on function
  public.acreditar_factura(uuid, text, text, integer, integer, bigint, date, numeric, text, integer, text, timestamptz, timestamptz, integer),
  public.canjear_premio(uuid, text, text, timestamptz, timestamptz),
  public.vencer_codigos(timestamptz),
  public.aplicar_codigo(text, timestamptz),
  public.comprar_numero_sorteo(uuid, timestamptz, text, integer, timestamptz),
  public.revertir_factura(text, text, timestamptz)
from public, anon, authenticated;

-- ---------- Datos iniciales ----------

insert into public.reglas (id) values (1);

insert into public.premios (id, nombre, descripcion, puntos, orden) values
  ('d10', '10% de descuento', 'En una compra, hasta $ 15.000.', 100, 1),
  ('d20', '20% de descuento', 'En una compra, hasta $ 40.000.', 250, 2),
  ('reg', 'Producto de regalo', 'Elegís uno de una selección del local.', 400, 3);
