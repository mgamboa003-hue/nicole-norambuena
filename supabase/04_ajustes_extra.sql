-- =====================================================================
--  04_ajustes_extra.sql — enlace a la ficha de Google para pedir reseñas
--  Pegar en Supabase > SQL Editor > Run (se puede repetir sin problema)
-- =====================================================================
alter table ajustes_publicos add column if not exists google_url text;
