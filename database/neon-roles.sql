-- Psiquikam Risk - bootstrap de roles para una base Neon VACÍA.
-- Ejecutar una sola vez desde Neon SQL Editor con el rol propietario.
-- Sustituir las dos contraseñas por secretos independientes de al menos 48
-- caracteres, generados con alfabeto URL-safe: A-Z a-z 0-9 _ -.
-- No guardar los valores reales en Git ni compartirlos en capturas.

CREATE ROLE psiquikam_migrator
  LOGIN PASSWORD 'REPLACE_WITH_RANDOM_URL_SAFE_MIGRATOR_SECRET'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;

CREATE ROLE psiquikam_app
  LOGIN PASSWORD 'REPLACE_WITH_DIFFERENT_RANDOM_URL_SAFE_APP_SECRET'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;

-- Neon normalmente llama neondb a la base por defecto. Cambiar el nombre
-- si se creó otra base antes de ejecutar este script.
GRANT CONNECT ON DATABASE neondb TO psiquikam_migrator, psiquikam_app;

-- Solo el rol de migración puede crear/alterar objetos de esquema.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO psiquikam_migrator;
GRANT USAGE ON SCHEMA public TO psiquikam_app;
REVOKE CREATE ON SCHEMA public FROM psiquikam_app;

-- Privilegios de runtime para las tablas que cree Alembic como migrator.
ALTER DEFAULT PRIVILEGES FOR ROLE psiquikam_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO psiquikam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE psiquikam_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO psiquikam_app;

-- El rol de aplicación no debe heredar privilegios administrativos.
REVOKE CREATE ON DATABASE neondb FROM psiquikam_app;
