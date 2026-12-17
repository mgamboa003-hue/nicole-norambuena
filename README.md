# Nicole Norambuena · Estudio de belleza

Sitio web con reservas en línea, galería de antes y después, valoraciones y panel de administración.

- **Web:** HTML + JavaScript sin dependencias de compilación (`index.html`, `app.js`).
- **Datos:** Supabase (tablas, reglas de seguridad y tareas automáticas en `supabase/`).
- **Panel:** `https://nicolenorambuena.cl/#panel` (solo usuarios administradores).

Los datos personales (WhatsApp, dirección, datos bancarios) **no** están en este repositorio:
se guardan en la tabla privada `ajustes_privados` de Supabase y se editan desde el panel.
