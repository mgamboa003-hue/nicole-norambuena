-- =====================================================================
-- 05 · Envío de correos desde el Gmail de Nicole (Google Apps Script)
--
-- El script de Google no usa la llave secreta de Supabase: solo puede
-- llamar a estas dos funciones, y solo si trae la clave guardada en
-- ajustes_privados.clave_correo. Si esa clave se filtrara, lo único que
-- se podría hacer es leer la cola de correos; se cambia con un UPDATE.
-- =====================================================================

alter table ajustes_privados add column if not exists clave_correo text;
alter table correos          add column if not exists intentos int not null default 0;

-- correos por enviar (los más antiguos primero, máximo 20 por vuelta).
-- No envía correos con más de 2 días de antigüedad ni los que fallaron 3 veces.
create or replace function correos_por_enviar(p_clave text)
returns table (id bigint, para text, asunto text, cuerpo text)
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_clave, '') = '' or p_clave is distinct from (select clave_correo from ajustes_privados where ajustes_privados.id = 1) then
    raise exception 'clave incorrecta';
  end if;
  return query
    select c.id, c.para, c.asunto, c.cuerpo
    from correos c
    where c.enviado is null
      and c.intentos < 3
      and c.creado > now() - interval '2 days'
    order by c.creado
    limit 20;
end $$;

-- resultado de cada envío: sin error = enviado; con error = suma un intento
create or replace function correo_resultado(p_clave text, p_id bigint, p_error text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_clave, '') = '' or p_clave is distinct from (select clave_correo from ajustes_privados where id = 1) then
    raise exception 'clave incorrecta';
  end if;
  if p_error is null then
    update correos set enviado = now(), error = null where id = p_id;
  else
    update correos set intentos = intentos + 1, error = left(p_error, 500) where id = p_id;
  end if;
end $$;

revoke execute on function correos_por_enviar(text)            from public;
revoke execute on function correo_resultado(text, bigint, text) from public;
grant  execute on function correos_por_enviar(text)            to anon, authenticated;
grant  execute on function correo_resultado(text, bigint, text) to anon, authenticated;
