# Versión alterna con servidor — despliegue sin costo

**Qué es esta guía.** La publicación predeterminada de Psiquikam Risk funciona en modo local (todo en el navegador). Esta guía describe cómo levantar la **versión alterna con base de datos y servidor**: la misma base de código, construida con `VITE_API_MODE=server`, donde la cuenta y el expediente se procesan en la API Flask y persisten en PostgreSQL. El resultado es multi-dispositivo: el mismo correo y contraseña funcionan desde cualquier navegador.

**Postura de liberación.** Igual que la preproducción de `preproduction-render-neon-vercel.md`: `APP_ENV=development`, gates de producción cerrados. Es un entorno de evaluación personal sin responsable institucional aprobado; los datos que registres son reales y persistentes en la base de datos, y su protección depende de ti (operador) y de los proveedores. No activar `APP_ENV=production` sin cerrar `production-release-gates.md`.

## 1. Arquitectura (todo en niveles gratuitos)

| Componente | Servicio gratuito | Función |
|---|---|---|
| Frontend PWA + gateway API | Vercel (Hobby) | React/Vite en `frontend/`; la función `frontend/api/[...path].js` reenvía `/api/*` al backend por HTTPS con el secreto de servicio |
| API Flask | Render (Free, Docker) | `render.yaml` define el servicio `psiquikam-risk-api-preprod`; migraciones Alembic en `entrypoint.sh` |
| PostgreSQL | Neon (Free) | Base `neondb` con roles `psiquikam_app` (RLS) y `psiquikam_migrator` |
| Redis | Opcional — Upstash (Free) o nada | Solo para Flask-Limiter; sin `REDIS_URL` el backend usa `memory://` (límites por instancia, suficiente para uso personal) |
| Correo transaccional | Brevo (Free) u otro SMTP | Verificación de cuenta y restablecimiento de contraseña |

Limitaciones esperadas de los niveles gratuitos (verifica los límites vigentes de cada proveedor): el servicio web de Render se suspende tras ~15 min sin tráfico (el primer acceso posterior tarda ~30-60 s en despertar); Neon suspende el cómputo inactivo (primer consulta ~1-5 s); no hay respaldos automáticos en todos los niveles — exporta periódicamente con `pg_dump` si los datos importan.

## 2. Preparar la base de datos (Neon)

1. Crea un proyecto Neon (plan Free) con una base vacía. Región cercana a Ohio (AWS US East) para minimizar la latencia con Render.
2. Sigue la sección 4 de `preproduction-render-neon-vercel.md`: ejecuta `database/neon-roles.sql` una sola vez y copia las dos cadenas de conexión (pooled con `psiquikam_app` → `DATABASE_URL`; directa con `psiquikam_migrator` → `MIGRATOR_DATABASE_URL`), cambiando el esquema a `postgresql+psycopg://`.

## 3. Levantar la API (Render)

1. En Render, crea un **Blueprint** desde el repositorio. `render.yaml` ya está adaptado: plan **free**, rama **main**, `healthCheckPath=/health/ready` y migraciones en `entrypoint.sh` (los servicios gratuitos no soportan `preDeployCommand`).
2. Completa los secretos `sync:false`:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Neon pooled con rol `psiquikam_app` |
| `MIGRATOR_DATABASE_URL` | Neon directa con rol `psiquikam_migrator` |
| `REDIS_URL` | (opcional) Upstash TCP `rediss://…` o dejar vacío para `memory://` |
| `PROXY_SHARED_SECRET` | Aleatorio de 48+ caracteres URL-safe (`python -c "import secrets; print(secrets.token_urlsafe(48))"`) |
| `PUBLIC_BASE_URL` | El dominio HTTPS del frontend en modo servidor (paso 4) — los enlaces de verificación y restablecimiento llegan ahí |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` / `MAIL_FROM` | SMTP de Brevo (Free) u otro proveedor; `MAIL_PORT=587`, `MAIL_USE_TLS=true` |

`APP_SECRET_KEY` y `JWT_SECRET_KEY` se generan automáticamente. Mantén `APP_ENV=development`, `ALLOW_SYNTHETIC_HEALTH_DATA=true` y los gates en `false`.

3. Anota el origen del servicio, p. ej. `https://psiquikam-risk-api-preprod.onrender.com`.

## 4. Publicar el frontend en modo servidor (Vercel)

Recomendado: **proyecto Vercel separado** para la versión alterna, de modo que la publicación local siga disponible en su URL actual.

1. En Vercel, **Add New → Project** e importa el mismo repositorio. Root Directory: `frontend`; Framework: Vite; Build: `npm run build`; Output: `dist`; Node 22.
2. Variables de entorno (Production y Preview):
   - `VITE_API_MODE` = `server`
   - `BACKEND_ORIGIN` = `https://<tu-servicio>.onrender.com` (sin `/` final)
   - `PSIQUIKAM_BACKEND_PROXY_SECRET` = el mismo valor de `PROXY_SHARED_SECRET` (secreto de servidor; sin prefijo `VITE_`)
3. Despliega y anota el dominio (p. ej. `https://psiquikam-risk-server.vercel.app`); ese es el `PUBLIC_BASE_URL` de Render.
4. Si en cambio prefieres convertir el proyecto existente: añade esas tres variables al proyecto actual y redespliega; la URL actual pasará a modo servidor y dejará de usar IndexedDB (los expedientes locales de los navegadores ya registrados no se migran automáticamente).

## 5. Pruebas de aceptación

1. `GET https://<render>/health/ready` → 200 (tras el primer arranque o despertar).
2. `GET https://<render>/api/v1/auth/privacy-notice` directo, sin secreto gateway → 404.
3. `GET https://<vercel-servidor>/api/v1/auth/privacy-notice` → aviso vigente de la publicación.
4. Registro desde el frontend servidor: llega el correo de verificación, el enlace abre `/verify-email#token=…` y verifica la cuenta.
5. Inicio de sesión, consentimiento de salud, perfil, observaciones y cálculo funcionan; **recarga y segundo dispositivo** conservan el expediente (persistencia en PostgreSQL).
6. «Eliminar cuenta y datos» borra del servidor la cuenta y todo el expediente (endpoint `DELETE /api/v1/me/account`, cubierto por `backend/tests/test_api_account_deletion.py`).
7. Restablecimiento de contraseña por correo completo.

## 6. Operación y retorno al modo local

- Actualizaciones: el Blueprint de Render tiene `autoDeployTrigger: off`; despliega manualmente desde el dashboard tras cada cambio que quieras probar. Vercel redespliega automáticamente en cada push a la rama configurada.
- Respaldos: programa `pg_dump` de la base Neon si los datos son valiosos.
- **Rollback:** elimina `VITE_API_MODE` (o ponlo a `local`) en Vercel y redespliega — la publicación vuelve al modo 100% local sin tocar la base de datos. Los datos del servidor permanecen en PostgreSQL hasta que los elimines desde la aplicación o con SQL.

## 7. Diferencias funcionales frente al modo local

| Aspecto | Modo local (predeterminado) | Modo servidor (alterno) |
|---|---|---|
| Almacenamiento | IndexedDB del navegador | PostgreSQL (Neon) |
| Multi-dispositivo | No | Sí, con correo y contraseña |
| Verificación de cuenta | No requiere correo | Enlace de un solo uso por SMTP |
| Restablecimiento | Enlace generado en el navegador | Enlace enviado al correo |
| Exportación | CSV + JSON del expediente | CSV de observaciones |
| Aviso de datos | Embebido (`LOCAL-ACCOUNT-1.0.0`, aprobado) | Servido por la API con la versión configurada en Render |
| Sin costo y sin servidor | Total | Depende de los niveles gratuitos de Vercel/Render/Neon/SMTP |
