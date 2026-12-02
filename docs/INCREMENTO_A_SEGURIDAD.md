# Incremento A — Seguridad de ejecución y robustez de API

## Objetivo

Separar los privilegios de migración de los privilegios de ejecución de la API, endurecer la validación de cuerpos JSON y reforzar el ciclo de renovación y recuperación de credenciales.

## Roles de PostgreSQL

- `psiquikam_migrator`: propietario del esquema y de los objetos creados por Alembic. No es superusuario y no tiene `BYPASSRLS`.
- `psiquikam_app`: rol de ejecución. Dispone de `USAGE` sobre `public` y DML sobre las tablas de aplicación, pero no de `CREATE` sobre la base de datos o el esquema. No es propietario de tablas y no puede modificar políticas RLS.
- Las contraseñas de PostgreSQL administrador y de `psiquikam_app` solo llegan al servicio efímero `db-roles`; en producción este servicio exige secretos de al menos 32 caracteres. El backend valida la contraseña incluida en su `DATABASE_URL` restringida y no necesita conocer las credenciales administrativas.
- Alembic se ejecuta en el servicio de una sola ejecución `migrate` (o `migrate-test`) con `MIGRATOR_DATABASE_URL`.
- El contenedor persistente `backend` recibe la configuración de aplicación desde `.env` y `DATABASE_URL` del rol `psiquikam_app`; Compose vacía explícitamente las variables de contraseña administrativa, contraseña redundante del rol de aplicación y credenciales/URL de migración. No recibe `MIGRATOR_DB_PASSWORD`.

## Compatibilidad con volúmenes existentes

`db-roles` y `db-test-roles` ejecutan el script idempotente `database/init-app-role.sh` después de que PostgreSQL esté saludable, tanto con volúmenes nuevos como existentes. Los contenedores persistentes `db` y `db-test` no reciben el secreto del migrador ni montan el script administrativo; `db-test` tampoco recibe credenciales de aplicación innecesarias. El script crea/ajusta los roles, transfiere los objetos antiguos de `psiquikam_app` a `psiquikam_migrator`, revoca `CREATE` al rol de aplicación y aplica privilegios DML y privilegios por defecto.

No se elimina ni recrea ningún volumen. No se usa `docker compose down -v`.

## Secretos locales

Generar `.env.migrate` y `.env.test.migrate` (si no existen):

```bash
python scripts/setup-migration-env.py
```

El script genera dos contraseñas URL-safe independientes y no las muestra. Ambos archivos quedan excluidos por `.gitignore`. El script de roles exige que el secreto del migrador tenga al menos 32 caracteres, sea URL-safe y que las contraseñas de aplicación, migrador y administrador sean distintas. En producción también exige al menos 32 caracteres para la contraseña de aplicación y la administrativa.

## Arranque normal

```bash
docker compose up --build -d
```

Orden esperado: PostgreSQL → reconciliación de roles → Alembic con `psiquikam_migrator` → backend con `psiquikam_app` → frontend.

## Pruebas automatizadas

```bash
docker compose --profile testing build test migrate-test
docker compose --profile testing run --rm test
```

El perfil de pruebas usa `db-test`, `db-test-roles` y `migrate-test`; el proceso pytest recibe la configuración de `.env.test`, pero Compose vacía las variables de contraseñas administrativas y de migración. La conexión se realiza exclusivamente mediante `DATABASE_URL`/`TEST_DATABASE_URL` del rol restringido `psiquikam_app`.

## Endurecimiento adicional de autenticación y solicitudes

- Los cuerpos JSON de endpoints de escritura deben ser objetos; JSON malformado, vacío o con tipos de nivel superior distintos de objeto responde con error 400 controlado.
- El login utiliza una verificación Argon2 ficticia para cuentas inexistentes y devuelve la misma respuesta genérica para cuenta inexistente, contraseña incorrecta y cuenta no activa, reduciendo enumeración de cuentas por respuesta y diferencias gruesas de tiempo.
- Las solicitudes concurrentes de restablecimiento se serializan mediante bloqueo de la fila del usuario. Un reset consume los demás enlaces pendientes y revoca todas las sesiones activas.
- La renovación verifica CSRF mediante comparación en tiempo constante y rechaza cuentas deshabilitadas.

## Migraciones futuras

Las migraciones deben ejecutarse a través del servicio `migrate` en el entorno normal y `migrate-test` en pruebas. No ejecutar Alembic desde el proceso web ni usando `DATABASE_URL`.

## Límites del cambio

La separación de roles reduce el impacto de una toma de control del proceso web y evita que el rol de ejecución modifique el esquema o las políticas RLS. No sustituye la prevención de inyección SQL ni convierte por sí sola el GUC `app.user_id` en una identidad criptográficamente inmutable: la aplicación sigue siendo responsable de establecer el contexto de usuario correctamente.
