-- Fotos de la vitrina copiadas desde Odoo: bucket publico de Storage (solo lectura para todos;
-- sube solo la funcion con la clave service_role). Se puede correr de nuevo sin problema.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vitrina', 'vitrina', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
