-- 002: ingreso propio con celular y contraseña.
-- La sesion la firma el backend; auth_id deja de apuntar a auth.users (Supabase Auth no se usa)
-- y pasa a ser un identificador propio del cliente para las sesiones.

do $$
declare r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_class t on t.oid = con.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public' and t.relname = 'clientes' and con.contype = 'f'
      and con.confrelid = 'auth.users'::regclass
  loop
    execute format('alter table public.clientes drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.clientes alter column auth_id set default gen_random_uuid();
alter table public.clientes alter column auth_id set not null;

-- Hash scrypt de la contraseña (nunca la contraseña). Formato: scrypt$N$r$p$sal$hash
alter table public.clientes add column clave_hash text check (clave_hash is null or clave_hash like 'scrypt$%');
