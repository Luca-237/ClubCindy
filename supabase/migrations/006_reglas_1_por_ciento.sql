-- 006: puntos = 1 % de la compra y, por ahora, suman todas las facturas de Cindy.
--  * 1 punto cada $ 100 ($ 500 = 5 puntos).
--  * dias_para_escanear pasa a ser opcional: null = sin plazo.
--  * fecha_desde (nueva): si tiene fecha, solo suman las facturas emitidas desde ese dia.
--    Para que solo cuenten las facturas desde el 24/12/2026:
--      update public.reglas set fecha_desde = '2026-12-24', actualizado_en = now() where id = 1;
--  * puntos_de_venta vacio = participan todos.
-- Las reglas se cambian solo la primera vez (cuando se crea fecha_desde): el script de subida
-- vuelve a correr las migraciones y no tiene que pisar lo que se configure despues.
alter table public.reglas alter column pesos_por_punto set default 100;
alter table public.reglas alter column dias_para_escanear drop not null;
alter table public.reglas alter column dias_para_escanear drop default;
alter table public.reglas alter column puntos_de_venta set default '{}';

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'reglas' and column_name = 'fecha_desde') then
    alter table public.reglas add column fecha_desde date;
    update public.reglas
       set pesos_por_punto = 100, dias_para_escanear = null, puntos_de_venta = '{}', actualizado_en = now()
     where id = 1;
  end if;
end $$;
