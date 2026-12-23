-- 005: el cliente se registra e ingresa con su DNI (antes, con el celular).
-- La columna opcional dni_cuit pasa a ser `dni`: obligatoria, unica, 7 u 8 numeros, y no se
-- edita desde el perfil. El celular sigue obligatorio y unico, como contacto para los avisos.
-- Se aplico con la tabla vacia (0 clientes, 2026-12-23). Se puede correr de nuevo sin problema.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'clientes' and column_name = 'dni_cuit') then
    alter table public.clientes drop constraint if exists clientes_dni_cuit_check;
    alter table public.clientes rename column dni_cuit to dni;
  end if;
end $$;

alter table public.clientes drop constraint if exists clientes_dni_formato;
alter table public.clientes add constraint clientes_dni_formato check (dni ~ '^\d{7,8}$');
alter table public.clientes alter column dni set not null;
create unique index if not exists clientes_dni_unico on public.clientes (dni);
