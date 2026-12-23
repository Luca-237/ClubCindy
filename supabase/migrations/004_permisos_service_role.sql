-- La API (Edge Function `club`) usa el rol service_role. Los proyectos nuevos de Supabase ya no le
-- dan permisos automaticos sobre las tablas de public, y las migraciones anteriores le quitaron a
-- `public` la ejecucion de las funciones. Se le dan explicitamente, solo a service_role:
-- anon y authenticated siguen sin acceso (RLS activo y sin politicas).
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Lo que se cree mas adelante en public tambien queda para service_role.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
