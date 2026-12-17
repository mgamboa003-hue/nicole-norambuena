-- =====================================================================
--  Nicole Norambuena · Estudio de belleza
--  01_esquema.sql — tablas, seguridad, funciones y tareas automáticas
--  Pegar completo en Supabase > SQL Editor > New query > Run
--  (se puede volver a correr: no duplica datos)
-- =====================================================================

create extension if not exists pg_cron;

-- ---------------------------------------------------------------------
-- Administradores (Nicole y Mauricio). Solo ellos ven y editan el panel.
-- ---------------------------------------------------------------------
create table if not exists admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;

-- ---------------------------------------------------------------------
-- Ajustes públicos (los ve cualquiera) y privados (solo admins)
-- ---------------------------------------------------------------------
create table if not exists ajustes_publicos (
  id               int primary key default 1 check (id = 1),
  sitio_url        text not null default 'https://nicolenorambuena.cl',
  abono            int  not null default 5000 check (abono >= 0),
  comuna           text not null default 'Maipú, Santiago',
  instagram        text not null default 'nicolecnc_estilista',
  -- horario por día de la semana: índice 0 = domingo … 6 = sábado
  -- cada día es null (cerrado) o [apertura, cierre] en minutos desde las 00:00
  horario          jsonb not null default '[null,null,[600,1140],[600,1140],[600,1140],[600,1140],[600,1080]]',
  bloqueados       date[] not null default '{}',
  anticipacion_min int  not null default 120,  -- minutos mínimos entre ahora y la hora reservada
  dias_max         int  not null default 30,   -- hasta cuántos días adelante se puede reservar
  paso_min         int  not null default 30,   -- cada cuántos minutos se ofrecen horas
  plazo_abono_min  int  not null default 60,   -- tiempo para enviar el comprobante
  recomendaciones  text not null default '',
  politicas        text not null default ''
);

create table if not exists ajustes_privados (
  id            int primary key default 1 check (id = 1),
  whatsapp      text,   -- solo se muestra a quien ya reservó
  direccion     text,   -- solo se muestra con la hora confirmada
  banco         jsonb,  -- datos de transferencia, solo a quien ya reservó
  correo_aviso  text    -- correo donde a Nicole le llegan los avisos
);

-- ---------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------
create table if not exists servicios (
  id           uuid primary key default gen_random_uuid(),
  categoria    text not null default 'Cabello',
  nombre       text not null,
  varia_largo  boolean not null default false,
  precios      int[] not null check (array_length(precios, 1) = 4),  -- corto, medio, largo, extra largo
  minutos      int[] not null check (array_length(minutos, 1) = 4),
  primera_hora boolean not null default false,
  pide_foto    boolean not null default false,
  activo       boolean not null default true,
  orden        int not null default 0
);

create table if not exists trabajos (
  id        uuid primary key default gen_random_uuid(),
  titulo    text not null,
  categoria text not null,
  antes     text,   -- ruta en el almacenamiento o en el sitio
  despues   text,
  collage   text,
  orden     int not null default 0,
  creado    timestamptz not null default now(),
  check ((antes is not null and despues is not null) or collage is not null)
);

create table if not exists fotos_estudio (
  id          uuid primary key default gen_random_uuid(),
  foto        text not null,
  descripcion text,
  orden       int not null default 0
);

-- ---------------------------------------------------------------------
-- Reservas
-- ---------------------------------------------------------------------
create table if not exists reservas (
  id                  uuid primary key default gen_random_uuid(),
  token               uuid not null unique default gen_random_uuid(),  -- enlace privado de la clienta
  servicio_id         uuid references servicios(id) on delete set null,
  servicio_nombre     text not null,
  largo               smallint check (largo between 0 and 3),
  fecha               date not null,
  inicio              int  not null check (inicio between 0 and 1439),  -- minutos desde las 00:00
  duracion            int  not null check (duracion > 0),
  precio              int  not null,
  abono               int  not null,
  nombre              text not null,
  telefono            text not null,
  email               text not null,
  notas               text,
  foto_cabello        text,
  comprobante         text,
  estado              text not null default 'pendiente'
                      check (estado in ('pendiente','comprobante','confirmada','atendida','noasistio','cancelada','liberada')),
  pago_abono          text check (pago_abono in ('transferencia','efectivo','credito')),
  cancelada_por       text check (cancelada_por in ('clienta','nicole')),
  reagendada          boolean not null default false,
  recordatorio_wa     boolean not null default false,
  recordatorio_correo boolean not null default false,
  atendida_en         timestamptz,
  encuesta_enviada    boolean not null default false,
  notas_admin         text,
  creada              timestamptz not null default now()
);
create index if not exists reservas_fecha_activas on reservas (fecha)
  where estado in ('pendiente','comprobante','confirmada');

-- abonos a favor (por cancelar con más de 24 h); se asocian al teléfono
create table if not exists creditos (
  telefono_key text primary key,
  cantidad     int not null default 0 check (cantidad >= 0)
);

create table if not exists valoraciones (
  id              uuid primary key default gen_random_uuid(),
  reserva_id      uuid unique references reservas(id) on delete set null,
  estrellas       smallint not null check (estrellas between 1 and 5),
  comentario      text check (char_length(comentario) <= 400),
  publicar        boolean not null default false,  -- la clienta autorizó publicar su comentario
  estado          text not null default 'pendiente' check (estado in ('pendiente','publicada','oculta')),
  nombre_publico  text not null,
  servicio_nombre text not null,
  creada          timestamptz not null default now()
);

-- bandeja de salida: el script de Gmail (etapa 3) lee de aquí y envía
create table if not exists correos (
  id         bigserial primary key,
  para       text not null,
  asunto     text not null,
  cuerpo     text not null,
  tipo       text not null,
  reserva_id uuid references reservas(id) on delete cascade,
  creado     timestamptz not null default now(),
  enviado    timestamptz,
  error      text
);

-- ---------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------
create or replace function ahora_cl() returns timestamp
language sql stable as $$ select (now() at time zone 'America/Santiago') $$;

create or replace function fecha_txt(d date) returns text
language sql immutable as $$
  select (array['domingo','lunes','martes','miércoles','jueves','viernes','sábado'])[extract(dow from d)::int + 1]
      || ' ' || extract(day from d)::int || ' de '
      || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from d)::int]
$$;

create or replace function hm(m int) returns text
language sql immutable as $$ select lpad((m / 60)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0') $$;

create or replace function clp(n int) returns text
language sql immutable as $$ select '$' || replace(to_char(n, 'FM999,999,999'), ',', '.') $$;

create or replace function tel_key(t text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 8) $$;

create or replace function nombre_corto(n text) returns text
language sql immutable as $$
  select split_part(trim(n), ' ', 1)
      || case when split_part(trim(n), ' ', 2) <> '' then ' ' || left(split_part(trim(n), ' ', 2), 1) || '.' else '' end
$$;

create or replace function encolar(p_para text, p_asunto text, p_cuerpo text, p_tipo text, p_reserva uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into correos (para, asunto, cuerpo, tipo, reserva_id)
  select p_para, p_asunto, p_cuerpo, p_tipo, p_reserva where coalesce(p_para, '') <> ''
$$;

create or replace function aviso_nicole(p_asunto text, p_cuerpo text, p_reserva uuid default null)
returns void language sql security definer set search_path = public as $$
  select encolar((select correo_aviso from ajustes_privados where id = 1), p_asunto, p_cuerpo, 'aviso_nicole', p_reserva)
$$;

create or replace function link_reserva(r reservas) returns text
language sql stable security definer set search_path = public as $$
  select (select sitio_url from ajustes_publicos where id = 1) || '/?r=' || r.token || '#mi-reserva'
$$;

create or replace function correo_confirmacion(r reservas) returns void
language plpgsql security definer set search_path = public as $$
declare p ajustes_privados;
begin
  select * into p from ajustes_privados where id = 1;
  perform encolar(r.email,
    'Tu hora está confirmada · ' || fecha_txt(r.fecha) || ' ' || hm(r.inicio),
    'Hola ' || split_part(r.nombre, ' ', 1) || ' 💗' || E'\n\n'
    || 'Tu hora de ' || r.servicio_nombre || ' quedó confirmada para el ' || fecha_txt(r.fecha) || ' a las ' || hm(r.inicio) || '.' || E'\n\n'
    || 'Total: ' || clp(r.precio) || E'\n'
    || 'Abono: ' || clp(r.abono) || case when r.pago_abono = 'credito' then ' (abono a favor de una reserva anterior)' else '' end || E'\n'
    || 'Pagas en el estudio: ' || clp(r.precio - r.abono) || E'\n\n'
    || coalesce('Dirección: ' || p.direccion || E'\n', '')
    || coalesce('¿Dudas con tu reserva? Escríbeme al WhatsApp ' || p.whatsapp || E'\n', '')
    || E'\nVer o cambiar tu reserva: ' || link_reserva(r) || E'\n\n'
    || 'Nos vemos 🤗' || E'\nNicole Norambuena · Estudio de belleza',
    'confirmacion', r.id);
end $$;

-- ---------------------------------------------------------------------
-- Funciones públicas (las usa la web sin iniciar sesión)
-- ---------------------------------------------------------------------

-- horas ocupadas: solo fecha y horario, nunca datos de clientas
create or replace function horas_ocupadas(desde date, hasta date)
returns table (fecha date, inicio int, duracion int)
language sql stable security definer set search_path = public as $$
  select r.fecha, r.inicio, r.duracion
  from reservas r
  where r.fecha between desde and hasta
    and r.estado in ('pendiente','comprobante','confirmada')
    and not (r.estado = 'pendiente'
             and r.creada < now() - make_interval(mins => (select plazo_abono_min from ajustes_publicos where id = 1)))
$$;

create or replace function crear_reserva(
  p_servicio uuid, p_largo int, p_fecha date, p_inicio int,
  p_nombre text, p_telefono text, p_email text,
  p_notas text default null, p_foto text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  s servicios; a ajustes_publicos; h jsonb; dur int; pr int; r reservas;
  k text; cr int; est text; ahora timestamp := ahora_cl(); lg int := p_largo;
begin
  select * into s from servicios where id = p_servicio and activo;
  if not found then raise exception 'Este servicio ya no está disponible.'; end if;
  if not s.varia_largo then lg := 0; end if;
  if lg is null or lg < 0 or lg > 3 then raise exception 'Elige el largo de tu cabello.'; end if;
  select * into a from ajustes_publicos where id = 1;
  dur := s.minutos[lg + 1];
  pr  := s.precios[lg + 1];

  if length(trim(coalesce(p_nombre, ''))) < 2 then raise exception 'Ingresa tu nombre.'; end if;
  if coalesce(p_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Ingresa un correo válido.'; end if;
  k := tel_key(p_telefono);
  if length(k) < 8 then raise exception 'Ingresa un número de WhatsApp válido.'; end if;

  if p_fecha < ahora::date or p_fecha > ahora::date + a.dias_max then raise exception 'Esa fecha no está disponible.'; end if;
  if p_fecha = any (a.bloqueados) then raise exception 'Ese día no hay atención.'; end if;
  h := a.horario -> extract(dow from p_fecha)::int;
  if h is null or jsonb_typeof(h) <> 'array' then raise exception 'Ese día no hay atención.'; end if;
  if p_inicio < (h->>0)::int or p_inicio + dur > (h->>1)::int
     or (p_inicio - (h->>0)::int) % a.paso_min <> 0 then
    raise exception 'Ese horario no está disponible.';
  end if;
  if s.primera_hora and p_inicio <> (h->>0)::int then raise exception 'Este servicio se agenda solo a primera hora.'; end if;
  if p_fecha + make_interval(mins => p_inicio) < ahora + make_interval(mins => a.anticipacion_min) then
    raise exception 'Esa hora ya no se puede reservar.';
  end if;

  -- evita que dos personas tomen la misma hora al mismo tiempo
  perform pg_advisory_xact_lock(hashtext('reservas-' || p_fecha::text));
  if exists (select 1 from horas_ocupadas(p_fecha, p_fecha) o
             where p_inicio < o.inicio + o.duracion and o.inicio < p_inicio + dur) then
    raise exception 'Esa hora acaba de ocuparse, elige otra.';
  end if;

  select cantidad into cr from creditos where telefono_key = k for update;
  est := case when coalesce(cr, 0) > 0 then 'confirmada' else 'pendiente' end;

  insert into reservas (servicio_id, servicio_nombre, largo, fecha, inicio, duracion, precio, abono,
                        nombre, telefono, email, notas, foto_cabello, estado, pago_abono)
  values (s.id, s.nombre, case when s.varia_largo then lg end, p_fecha, p_inicio, dur, pr, a.abono,
          trim(p_nombre), trim(p_telefono), lower(trim(p_email)), nullif(trim(p_notas), ''), p_foto, est,
          case when est = 'confirmada' then 'credito' end)
  returning * into r;

  if est = 'confirmada' then
    update creditos set cantidad = cantidad - 1 where telefono_key = k;
    perform correo_confirmacion(r);
  else
    perform encolar(r.email, 'Recibimos tu reserva · ' || fecha_txt(r.fecha) || ' ' || hm(r.inicio),
      'Hola ' || split_part(r.nombre, ' ', 1) || ' 💗' || E'\n\n'
      || 'Recibí tu reserva de ' || r.servicio_nombre || ' para el ' || fecha_txt(r.fecha) || ' a las ' || hm(r.inicio) || '.' || E'\n\n'
      || 'Para confirmarla tienes ' || a.plazo_abono_min || ' minutos para enviar el comprobante del abono de ' || clp(r.abono)
      || ' o coordinar el pago en efectivo. Si no, la hora se libera automáticamente.' || E'\n\n'
      || 'Datos de transferencia y subir comprobante: ' || link_reserva(r) || E'\n\n'
      || 'Nicole Norambuena · Estudio de belleza',
      'recibida', r.id);
  end if;
  perform aviso_nicole('Nueva reserva · ' || r.nombre,
    r.nombre || ' reservó ' || r.servicio_nombre || ' para el ' || fecha_txt(r.fecha) || ' a las ' || hm(r.inicio)
    || '.' || E'\nEstado: ' || case when est = 'confirmada' then 'confirmada con abono a favor' else 'esperando abono' end, r.id);

  return json_build_object('token', r.token, 'estado', r.estado);
end $$;

-- lo que ve la clienta en su enlace privado
create or replace function ver_reserva(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare r reservas; a ajustes_publicos; p ajustes_privados; activa boolean; restante int; horas numeric;
begin
  select * into r from reservas where token = p_token;
  if not found then return null; end if;
  select * into a from ajustes_publicos where id = 1;
  select * into p from ajustes_privados where id = 1;
  activa := r.estado in ('pendiente','comprobante','confirmada');
  restante := greatest(0, a.plazo_abono_min * 60 - extract(epoch from now() - r.creada)::int);
  horas := extract(epoch from ((r.fecha + make_interval(mins => r.inicio)) - ahora_cl())) / 3600;
  return json_build_object(
    'nombre', split_part(r.nombre, ' ', 1),
    'servicio', r.servicio_nombre, 'largo', r.largo,
    'fecha', r.fecha, 'inicio', r.inicio, 'duracion', r.duracion,
    'precio', r.precio, 'abono', r.abono, 'pago_abono', r.pago_abono,
    'estado', case when r.estado = 'pendiente' and restante = 0 then 'liberada' else r.estado end,
    'segundos_restantes', case when r.estado = 'pendiente' then restante end,
    'banco', case when r.estado = 'pendiente' and restante > 0 then p.banco end,
    'whatsapp', case when activa then p.whatsapp end,
    'direccion', case when r.estado = 'confirmada' then p.direccion end,
    'puede_cambiar', activa and not r.reagendada and horas >= 24,
    'reagendada', r.reagendada);
end $$;

-- la clienta avisa que subió su comprobante (la imagen va a almacenamiento privado)
create or replace function marcar_comprobante(p_token uuid, p_ruta text) returns json
language plpgsql security definer set search_path = public as $$
declare r reservas;
begin
  if p_ruta not like 'comprobantes/' || p_token::text || '/%' then raise exception 'Archivo no válido.'; end if;
  update reservas set estado = 'comprobante', comprobante = p_ruta, pago_abono = 'transferencia'
   where token = p_token and estado = 'pendiente'
     and creada > now() - make_interval(mins => (select plazo_abono_min from ajustes_publicos where id = 1))
  returning * into r;
  if not found then raise exception 'Esta reserva ya no está esperando el abono.'; end if;
  perform aviso_nicole('Comprobante recibido · ' || r.nombre,
    r.nombre || ' envió el comprobante del abono para ' || r.servicio_nombre || ' el ' || fecha_txt(r.fecha)
    || ' a las ' || hm(r.inicio) || '. Revísalo en el panel y marca "Abono OK".', r.id);
  return json_build_object('estado', r.estado);
end $$;

-- página para valorar
create or replace function datos_encuesta(p_token uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('nombre', split_part(r.nombre, ' ', 1), 'nombre_publico', nombre_corto(r.nombre),
                           'servicio', r.servicio_nombre, 'fecha', r.fecha, 'inicio', r.inicio,
                           'puede', r.estado = 'atendida' and v.id is null)
  from reservas r left join valoraciones v on v.reserva_id = r.id
  where r.token = p_token
$$;

create or replace function enviar_valoracion(p_token uuid, p_estrellas int, p_comentario text, p_publicar boolean)
returns void language plpgsql security definer set search_path = public as $$
declare r reservas;
begin
  select * into r from reservas where token = p_token and estado = 'atendida';
  if not found then raise exception 'Este enlace no está disponible.'; end if;
  if exists (select 1 from valoraciones where reserva_id = r.id) then raise exception 'Ya valoraste esta atención. ¡Gracias!'; end if;
  if p_estrellas not between 1 and 5 then raise exception 'Elige de 1 a 5 estrellas.'; end if;
  insert into valoraciones (reserva_id, estrellas, comentario, publicar, nombre_publico, servicio_nombre)
  values (r.id, p_estrellas, nullif(left(trim(coalesce(p_comentario, '')), 400), ''), coalesce(p_publicar, false),
          nombre_corto(r.nombre), r.servicio_nombre);
  perform aviso_nicole('Nueva valoración · ' || repeat('★', p_estrellas),
    r.nombre || ' valoró su ' || r.servicio_nombre || ' con ' || p_estrellas || ' de 5 estrellas. Revísala en el panel.', r.id);
end $$;

-- promedio de TODAS las valoraciones (publicadas o no)
create or replace function resumen_valoraciones() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('promedio', round(avg(estrellas)::numeric, 1), 'cantidad', count(*)) from valoraciones
$$;

-- comentarios publicados (solo los autorizados y aprobados)
create or replace function valoraciones_publicadas()
returns table (estrellas smallint, comentario text, nombre text, servicio text, creada timestamptz)
language sql stable security definer set search_path = public as $$
  select estrellas, comentario, nombre_publico, servicio_nombre, creada
  from valoraciones
  where estado = 'publicada' and publicar and comentario is not null
  order by creada desc limit 30
$$;

-- ---------------------------------------------------------------------
-- Reglas automáticas al cambiar una reserva desde el panel
-- ---------------------------------------------------------------------
create or replace function trg_reservas() returns trigger
language plpgsql security definer set search_path = public as $$
declare horas numeric; nombre1 text := split_part(new.nombre, ' ', 1); p ajustes_privados;
begin
  select * into p from ajustes_privados where id = 1;

  -- confirmación
  if new.estado = 'confirmada' and old.estado in ('pendiente','comprobante') then
    if new.pago_abono is null then new.pago_abono := 'transferencia'; end if;
    perform correo_confirmacion(new);
  end if;

  -- atendida: se programa la encuesta (sale 2 h después)
  if new.estado = 'atendida' and old.estado <> 'atendida' then
    new.atendida_en := now();
  end if;

  -- cancelaciones
  if new.estado = 'cancelada' and old.estado <> 'cancelada' then
    horas := extract(epoch from ((old.fecha + make_interval(mins => old.inicio)) - ahora_cl())) / 3600;
    if new.cancelada_por = 'nicole' then
      perform encolar(new.email, 'Tu hora del ' || fecha_txt(old.fecha) || ' fue cancelada',
        'Hola ' || nombre1 || ', lo siento mucho 💗 Tuve que cancelar tu hora de ' || new.servicio_nombre
        || ' del ' || fecha_txt(old.fecha) || ' a las ' || hm(old.inicio) || '.' || E'\n\n'
        || 'Puedes elegir entre reagendar para otra fecha o la devolución completa de tu abono. '
        || 'Respóndeme por WhatsApp' || coalesce(' al ' || p.whatsapp, '') || ' y lo coordinamos.' || E'\n\nNicole',
        'cancelada_nicole', new.id);
    elsif old.estado = 'pendiente' then
      null;  -- no había abono pagado
    elsif horas >= 24 then
      insert into creditos (telefono_key, cantidad) values (tel_key(new.telefono), 1)
      on conflict (telefono_key) do update set cantidad = creditos.cantidad + 1;
      new.notas_admin := concat_ws(' · ', new.notas_admin, 'Abono queda a favor');
      perform encolar(new.email, 'Tu hora fue cancelada · tu abono queda a favor',
        'Hola ' || nombre1 || ', cancelamos tu hora del ' || fecha_txt(old.fecha) || ' a las ' || hm(old.inicio) || '.' || E'\n\n'
        || 'Como avisaste con más de 24 horas, tu abono queda disponible para tu próxima reserva: '
        || 'al reservar con este mismo número de WhatsApp se aplica solo.' || E'\n\nNicole',
        'cancelada_credito', new.id);
    else
      new.notas_admin := concat_ws(' · ', new.notas_admin, 'Canceló con menos de 24 h: abono perdido');
      perform encolar(new.email, 'Tu hora fue cancelada',
        'Hola ' || nombre1 || ', cancelamos tu hora del ' || fecha_txt(old.fecha) || ' a las ' || hm(old.inicio) || '.' || E'\n\n'
        || 'Como fue con menos de 24 horas de anticipación, según las políticas de reserva el abono no se devuelve.' || E'\n\nNicole',
        'cancelada_perdida', new.id);
    end if;
  end if;

  -- reagendamiento (cambio de día u hora)
  if (new.fecha <> old.fecha or new.inicio <> old.inicio) and new.estado in ('pendiente','comprobante','confirmada') then
    new.reagendada := true;
    new.recordatorio_correo := false;
    new.recordatorio_wa := false;
    perform encolar(new.email, 'Tu hora cambió · ' || fecha_txt(new.fecha) || ' ' || hm(new.inicio),
      'Hola ' || nombre1 || ' 💗 Tu hora de ' || new.servicio_nombre || ' quedó cambiada para el '
      || fecha_txt(new.fecha) || ' a las ' || hm(new.inicio) || '.' || E'\n'
      || 'Recuerda que este era tu único cambio para esta reserva.' || E'\n\nVer tu reserva: ' || link_reserva(new) || E'\n\nNicole',
      'reagendada', new.id);
  end if;
  return new;
end $$;

drop trigger if exists reservas_cambios on reservas;
create trigger reservas_cambios before update on reservas
for each row execute function trg_reservas();

-- ---------------------------------------------------------------------
-- Tareas automáticas (cada 10 minutos)
-- ---------------------------------------------------------------------
create or replace function tareas_programadas() returns void
language plpgsql security definer set search_path = public as $$
declare r reservas; a ajustes_publicos; ahora timestamp := ahora_cl();
begin
  select * into a from ajustes_publicos where id = 1;

  -- 1) liberar horas sin abono
  for r in
    update reservas set estado = 'liberada'
     where estado = 'pendiente' and creada < now() - make_interval(mins => a.plazo_abono_min)
    returning *
  loop
    perform encolar(r.email, 'Tu hora fue liberada',
      'Hola ' || split_part(r.nombre, ' ', 1) || ', como no recibimos el abono dentro del plazo, tu hora del '
      || fecha_txt(r.fecha) || ' a las ' || hm(r.inicio) || ' quedó liberada.' || E'\n\n'
      || 'Puedes volver a reservar cuando quieras: ' || a.sitio_url || E' 💗\n\nNicole',
      'liberada', r.id);
  end loop;

  -- 2) recomendaciones el día anterior, desde las 10:00
  if extract(hour from ahora) >= 10 then
    for r in
      update reservas set recordatorio_correo = true
       where estado = 'confirmada' and not recordatorio_correo and fecha = ahora::date + 1
      returning *
    loop
      perform encolar(r.email, 'Mañana es tu hora · ' || hm(r.inicio),
        'Hola ' || split_part(r.nombre, ' ', 1) || ' 💗 Te espero mañana ' || fecha_txt(r.fecha) || ' a las ' || hm(r.inicio)
        || ' para tu ' || r.servicio_nombre || '.' || E'\n\n' || a.recomendaciones
        || E'\n\nVer tu reserva: ' || link_reserva(r),
        'recordatorio', r.id);
    end loop;
  end if;

  -- 3) encuesta 2 horas después de la atención
  for r in
    update reservas set encuesta_enviada = true
     where estado = 'atendida' and not encuesta_enviada and atendida_en < now() - interval '2 hours'
    returning *
  loop
    perform encolar(r.email, '¿Cómo te fue con tu ' || lower(r.servicio_nombre) || '?',
      'Hola ' || split_part(r.nombre, ' ', 1) || ' 💗 Gracias por venir.' || E'\n\n'
      || '¿Cómo te fue? Toca las estrellas para contarme, toma 10 segundos:' || E'\n'
      || '★★★★★ ' || a.sitio_url || '/?v=' || r.token || '&e=5#valorar' || E'\n'
      || '★★★★ '  || a.sitio_url || '/?v=' || r.token || '&e=4#valorar' || E'\n'
      || '★★★ '   || a.sitio_url || '/?v=' || r.token || '&e=3#valorar' || E'\n'
      || '★★ '    || a.sitio_url || '/?v=' || r.token || '&e=2#valorar' || E'\n'
      || '★ '     || a.sitio_url || '/?v=' || r.token || '&e=1#valorar' || E'\n\nNicole',
      'encuesta', r.id);
  end loop;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'tareas-nicole';
select cron.schedule('tareas-nicole', '*/10 * * * *', 'select public.tareas_programadas()');

-- ---------------------------------------------------------------------
-- Seguridad (RLS): el público solo lee catálogo y ajustes públicos
-- ---------------------------------------------------------------------
alter table admins           enable row level security;
alter table ajustes_publicos enable row level security;
alter table ajustes_privados enable row level security;
alter table servicios        enable row level security;
alter table trabajos         enable row level security;
alter table fotos_estudio    enable row level security;
alter table reservas         enable row level security;
alter table creditos         enable row level security;
alter table valoraciones     enable row level security;
alter table correos          enable row level security;

do $$
declare t text;
begin
  -- limpiar políticas anteriores para poder volver a correr el archivo
  for t in select unnest(array['admins','ajustes_publicos','ajustes_privados','servicios','trabajos',
                               'fotos_estudio','reservas','creditos','valoraciones','correos']) loop
    execute format('drop policy if exists lectura_publica on %I', t);
    execute format('drop policy if exists solo_admin on %I', t);
  end loop;
  -- lectura pública
  execute 'create policy lectura_publica on ajustes_publicos for select using (true)';
  execute 'create policy lectura_publica on trabajos         for select using (true)';
  execute 'create policy lectura_publica on fotos_estudio    for select using (true)';
  execute 'create policy lectura_publica on servicios        for select using (activo or es_admin())';
  -- todo lo demás: solo administradores
  for t in select unnest(array['admins','ajustes_publicos','ajustes_privados','servicios','trabajos',
                               'fotos_estudio','reservas','creditos','valoraciones','correos']) loop
    execute format('create policy solo_admin on %I for all using (es_admin()) with check (es_admin())', t);
  end loop;
end $$;

-- funciones internas: nadie de afuera puede llamarlas
revoke execute on function encolar(text, text, text, text, uuid)  from public, anon, authenticated;
revoke execute on function aviso_nicole(text, text, uuid)         from public, anon, authenticated;
revoke execute on function correo_confirmacion(reservas)          from public, anon, authenticated;
revoke execute on function link_reserva(reservas)                 from public, anon, authenticated;
revoke execute on function tareas_programadas()                   from public, anon, authenticated;
revoke execute on function trg_reservas()                         from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Almacenamiento de archivos
--   publico: fotos de trabajos y del estudio (se ven en la web)
--   privado: comprobantes y fotos del cabello (solo admins)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('publico', 'publico', true,  5242880, array['image/jpeg','image/png','image/webp']),
  ('privado', 'privado', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

drop policy if exists publico_admin   on storage.objects;
drop policy if exists privado_subir   on storage.objects;
drop policy if exists privado_admin   on storage.objects;
create policy publico_admin on storage.objects for all
  using (bucket_id = 'publico' and public.es_admin())
  with check (bucket_id = 'publico' and public.es_admin());
create policy privado_subir on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'privado' and (storage.foldername(name))[1] in ('comprobantes','cabello'));
create policy privado_admin on storage.objects for all
  using (bucket_id = 'privado' and public.es_admin())
  with check (bucket_id = 'privado' and public.es_admin());

-- ---------------------------------------------------------------------
-- Datos iniciales (todo editable después desde el panel)
-- ---------------------------------------------------------------------
insert into ajustes_publicos (id, recomendaciones, politicas) values (1,
$t$𝓡ecomendaciones para asistir a tu cita ✨

* Prefiere el pago en efectivo 💸
* Asiste siempre con tu cabello limpio y seco 🙌🎀
* En invierno evita asistir con cuellos altos tipo Beatles o gorros muy abultados, puede ser incómodo al momento de lavar el cabello y corres el riesgo de mojarte 🧖‍♀️🚿
* Puntualidad 🕒 no llegues antes de tu hora indicada ❌ máximo 15 min de atraso, de lo contrario perderás tu cita y abono❗️

Saludos nos vemos 🤗💖$t$,
$t$POLÍTICAS DE RESERVA Y ABONO 💗
Para confirmar y asegurar tu hora de atención, se solicita un abono de $5.000, el cual será descontado del valor total del servicio.

1. MEDIOS DE PAGO
El abono puede realizarse mediante transferencia bancaria (los datos aparecen al momento de reservar). También puedes realizar el pago en efectivo, previa coordinación.

2. CONFIRMACIÓN DE LA RESERVA
Una vez realizada la reserva en la página web, tendrás un plazo máximo de 1 hora para realizar el abono y enviar el comprobante de transferencia o coordinar el pago en efectivo.
Si transcurrido este plazo no se recibe el comprobante ni se confirma el pago, la hora será liberada automáticamente y quedará disponible para otras clientas.

3. REAGENDAMIENTO
Si necesitas cambiar tu hora, deberás solicitar el reagendamiento con un mínimo de 24 horas de anticipación, sujeto a disponibilidad de agenda.
Se permitirá un solo reagendamiento por reserva. El nuevo horario deberá ser coordinado directamente con el centro de belleza.

4. CANCELACIONES Y PÉRDIDA DEL ABONO
• Si cancelas tu hora con al menos 24 horas de anticipación, podrás solicitar que tu abono quede disponible para una futura reserva.
• Si cancelas con menos de 24 horas de anticipación, no asistes a tu cita o solicitas un cambio fuera del plazo establecido, perderás el abono.
• El abono no será transferible a otra persona.

5. ATRASOS
Se establece una tolerancia máxima de 15 minutos de atraso.
Una vez superado este tiempo, el centro de belleza se reserva el derecho de reducir el tiempo de atención o cancelar la cita, dependiendo de la disponibilidad de agenda y del servicio solicitado. En caso de no poder realizar la atención, se considerará como inasistencia y se aplicará la política de abono correspondiente.

6. CANCELACIONES POR PARTE DEL CENTRO DE BELLEZA
Si por algún motivo el centro de belleza necesita cancelar o modificar una reserva, la clienta podrá elegir entre:
• Reagendar su hora para otra fecha, sujeto a disponibilidad.
• Solicitar la devolución íntegra del abono realizado.

7. RESPONSABILIDAD DE LA CLIENTA
Es responsabilidad de cada clienta revisar los datos de su reserva, respetar los horarios acordados y realizar el pago dentro del plazo establecido.
Al realizar una reserva, se entiende que aceptas estas condiciones.
¡Muchas gracias por tu comprensión, confianza y preferencia! 💗$t$)
on conflict (id) do nothing;

insert into ajustes_privados (id) values (1) on conflict (id) do nothing;

-- servicios de ejemplo (Nicole los cambia desde el panel)
insert into servicios (categoria, nombre, varia_largo, precios, minutos, primera_hora, pide_foto, orden)
select * from (values
  ('Cabello',    'Corte y brushing',     true,  array[15000,17000,19000,22000],  array[60,60,90,90],     false, false, 1),
  ('Cabello',    'Color completo',       true,  array[35000,40000,45000,52000],  array[120,120,150,180], false, false, 2),
  ('Cabello',    'Balayage',             true,  array[70000,80000,90000,105000], array[240,270,300,360], true,  true,  3),
  ('Cabello',    'Matizado',             true,  array[18000,20000,23000,26000],  array[60,60,90,90],     false, false, 4),
  ('Cabello',    'Alisado con keratina', true,  array[40000,45000,55000,65000],  array[120,150,180,210], false, true,  5),
  ('Cabello',    'Botox capilar',        true,  array[30000,33000,38000,43000],  array[90,90,120,150],   false, false, 6),
  ('Estética',   'Limpieza facial',      false, array[25000,25000,25000,25000],  array[60,60,60,60],     false, false, 7),
  ('Estética',   'Diseño de cejas',      false, array[8000,8000,8000,8000],      array[30,30,30,30],     false, false, 8),
  ('Estética',   'Lifting de pestañas',  false, array[18000,18000,18000,18000],  array[60,60,60,60],     false, false, 9),
  ('Maquillaje', 'Maquillaje social',    false, array[25000,25000,25000,25000],  array[60,60,60,60],     false, false, 10),
  ('Maquillaje', 'Maquillaje de novia',  false, array[55000,55000,55000,55000],  array[120,120,120,120], true,  false, 11)
) v where not exists (select 1 from servicios);

-- trabajos reales (fotos que van con el sitio)
insert into trabajos (titulo, categoria, antes, despues, orden)
select * from (values
  ('Cobrizo con alisado',          'Color',    'img/p1-antes.jpg', 'img/p1-despues.jpg', 1),
  ('Balayage castaño con ondas',   'Balayage', 'img/p2-antes.jpg', 'img/p2-despues.jpg', 2),
  ('Rubio beige con ondas',        'Mechas',   'img/p3-antes.jpg', 'img/p3-despues.jpg', 3),
  ('Reflejos caramelo',            'Mechas',   'img/p4-antes.jpg', 'img/p4-despues.jpg', 4),
  ('Balayage caramelo',            'Balayage', 'img/p5-antes.jpg', 'img/p5-despues.jpg', 5),
  ('Iluminación rubia con ondas',  'Mechas',   'img/p6-antes.jpg', 'img/p6-despues.jpg', 6)
) v where not exists (select 1 from trabajos);
