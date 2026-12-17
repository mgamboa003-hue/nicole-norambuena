-- =====================================================================
--  03_admins.sql — quién puede entrar al panel
--  1) Crea los usuarios en Supabase > Authentication > Users > Add user
--     (con correo y contraseña, marcando "Auto Confirm User")
--  2) Cambia los correos de abajo por los que usaste y corre este archivo
-- =====================================================================

insert into admins (user_id)
select id from auth.users
where email in ('CORREO_DE_NICOLE@gmail.com', 'CORREO_DE_MAURICIO@gmail.com')
on conflict do nothing;

-- comprobar: debe mostrar los 2 correos
select u.email from admins a join auth.users u on u.id = a.user_id;
