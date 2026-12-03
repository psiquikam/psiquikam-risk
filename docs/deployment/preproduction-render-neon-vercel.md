# Despliegue privado de preproducción — Psiquikam Risk 0.6.0-dev

**Clasificación:** PREPRODUCCIÓN PRIVADA · SOLO DATOS SINTÉTICOS · NO USO ASISTENCIAL
**No es una liberación de producción real.** La configuración deliberadamente deja `APP_ENV=development`, `ALLOW_SYNTHETIC_HEALTH_DATA=true` y todos los gates de liberación en `false`.

## 1. Arquitectura

- **Vercel:** PWA React/Vite y función Node `frontend/api/[...path].js`. La función recibe `/api/*`, reenvía las solicitudes al backend Render por HTTPS, añade un secreto de servicio que no llega al navegador y conserva `Set-Cookie` (refresh y CSRF). El navegador usa siempre rutas relativas del mismo origen.
- **Render:** API Flask/Gunicorn en Docker. `entrypoint.sh` escucha el `PORT` asignado por Render. El backend rechaza llamadas directas a `/api/*` que no incluyan `X-Psiquikam-Proxy-Key`. Render ejecuta `alembic upgrade head` en el `preDeployCommand`.
- **Neon:** PostgreSQL administrado. El backend usa el rol restringido `psiquikam_app` mediante URL pooled; Alembic usa `psiquikam_migrator` mediante URL directa.
- **Upstash:** Redis TCP/RESP con TLS (`rediss://`), porque Flask-Limiter utiliza `redis-py`; no usar la URL HTTP/REST.
- **SMTP:** proveedor transaccional con dominio/remitente verificado y STARTTLS por el puerto 587. Mailpit permanece solo en el entorno local.

## 2. Por qué se mantiene en preproducción

La aplicación y `docs/deployment/production-release-gates.md` mantienen pendientes la identificación del responsable, avisos y autorizaciones reales, derechos del titular, retención/eliminación, inventario y contratos de encargados, respuesta a incidentes, seguridad independiente, revisión regulatoria, respaldo/recuperación y acta de liberación. SCORE2-PURE-CO v1.0.0 permanece experimental y no aprobado para uso asistencial.

Por ello, el Blueprint configura un servicio etiquetado `preprod`, no acepta datos reales y mantiene todos los flags de aprobación desactivados. No cambiar estas variables para forzar una publicación:

- `APP_ENV=production`
- `ALLOW_SYNTHETIC_HEALTH_DATA=false`
- `PRIVACY_NOTICE_APPROVED=true`
- `PRODUCTION_RELEASE_APPROVED=true`
- `RIGHTS_WORKFLOW_IMPLEMENTED=true`
- `RETENTION_POLICY_APPROVED=true`
- `PROCESSORS_AND_LOCATION_APPROVED=true`
- `INCIDENT_RESPONSE_APPROVED=true`
- `REGULATORY_REVIEW_APPROVED=true`
- `SECURITY_ASSESSMENT_APPROVED=true`
- `BACKUP_RECOVERY_TESTED=true`

El propio backend bloquea `APP_ENV=production` mientras falte cualquiera de las condiciones obligatorias.

## 3. Repositorio privado requerido

Render Blueprints y Vercel Git Integration necesitan poder leer el repositorio Git remoto. El repositorio `psiquikam/psiquikam-risk` ya está publicado en GitHub y conectado a Vercel; si aún no conectas Render, autoriza el acceso al mismo repositorio desde el dashboard de Render. La versión alterna con despliegue gratuito (Vercel + Render Free + Neon) se describe en `alternativa-servidor-gratuito.md`, que reutiliza los pasos de Neon de la sección 4.

Antes de desplegar:

1. Verifica que `git status` no muestre `.env`, `.env.migrate`, `.env.test`, `.env.test.migrate`, tokens, contraseñas, dumps, archivos de pacientes ni respaldos.
2. Comprueba que `.gitignore` excluya secretos y artefactos locales.
3. Usa la rama `main` como rama de despliegue.
4. No incluyas ningún `.patch`, archivo `.sha256`, bundle de entrega, base de datos, `node_modules` ni carpeta `.vercel`.

No cambies la visibilidad del repositorio a público.

## 4. Neon: base y roles

1. Crea un proyecto Neon y una base vacía. Para reducir latencia, selecciona una región cercana a Render Ohio; por ejemplo AWS US East 2 si está disponible.
2. En Neon SQL Editor, con el rol propietario, revisa `database/neon-roles.sql`, sustituye los dos marcadores por contraseñas distintas, aleatorias, de al menos 48 caracteres y URL-safe (`A-Z a-z 0-9 _ -`), y ejecuta el script una sola vez sobre la base nueva.
3. En Connect, copia dos cadenas distintas:
   - `psiquikam_app`: **pooled**, host con sufijo `-pooler`; se asignará a `DATABASE_URL`.
   - `psiquikam_migrator`: **directa**, sin `-pooler`; se asignará a `MIGRATOR_DATABASE_URL`.
4. Conserva `sslmode=require` (y `channel_binding=require` si la versión de Psycopg utilizada lo admite). Cambia el esquema de URL de `postgresql://` a `postgresql+psycopg://`.

Forma ilustrativa; no son credenciales reales:

```text
postgresql+psycopg://psiquikam_app:<APP_SECRET>@<ENDPOINT>-pooler.<REGION>.aws.neon.tech/neondb?sslmode=require
postgresql+psycopg://psiquikam_migrator:<MIGRATOR_SECRET>@<ENDPOINT>.<REGION>.aws.neon.tech/neondb?sslmode=require
```

La aplicación opera con el rol `psiquikam_app`, sin privilegios DDL ni `BYPASSRLS`. Alembic opera con el rol `psiquikam_migrator`. No uses la URL pooled para migraciones: Neon PgBouncer opera en transaction pooling y las migraciones deben usar conexión directa.

## 5. Upstash Redis

Crea una base Redis TCP/RESP en una región cercana a Render Ohio. Copia la **TCP connection string**, con TLS. Debe tener forma `rediss://default:<TOKEN>@<HOST>:<PORT>/0`. No uses `UPSTASH_REDIS_REST_URL` ni una URL `https://`.

## 6. Orden de creación de servicios

### 6.1 Vercel: crear primero el frontend privado

1. Importa el repositorio privado `psiquikam/psiquikam-risk`.
2. Configura **Root Directory**: `frontend`.
3. Framework: Vite; Install Command: `npm ci`; Build Command: `npm run build`; Output Directory: `dist`; Node.js: 22.x.
4. Crea el proyecto como entorno de preproducción. No asignes todavía un dominio público personalizado.
5. En **Security → Deployment Protection**, selecciona **Vercel Authentication → All Deployments** y limita miembros/invitados al equipo de demostración.
6. Anota el dominio HTTPS exacto asignado por Vercel; será el `PUBLIC_BASE_URL` de Render. La función de API mostrará 503 hasta que configuremos el backend; eso es esperado durante este paso.

### 6.2 Render: crear la API con Blueprint

1. En Render, crea un Blueprint desde el mismo repositorio privado y revisa `render.yaml` antes de sincronizar.
2. Confirma servicio `psiquikam-risk-api-preprod`, runtime Docker, región Ohio, plan `0.5c-512mb`, `healthCheckPath=/health/ready`, `preDeployCommand=alembic upgrade head` y `autoDeployTrigger=off`.
3. **Costo:** `preDeployCommand` solo está disponible en web services de pago, private services y workers. El plan `0.5c-512mb` es de pago; confirma tarifas en el dashboard antes de crear el servicio.
4. Completa estos secretos/valores (`sync:false` en el Blueprint):

| Variable Render | Valor |
|---|---|
| `DATABASE_URL` | Neon pooled con rol `psiquikam_app` |
| `MIGRATOR_DATABASE_URL` | Neon directa con rol `psiquikam_migrator` |
| `REDIS_URL` | Upstash TCP `rediss://` |
| `PROXY_SHARED_SECRET` | Secreto aleatorio de 48+ caracteres URL-safe |
| `PUBLIC_BASE_URL` | Dominio HTTPS exacto de Vercel obtenido en 6.1 |
| `MAIL_HOST` | Host SMTP del proveedor contratado/verificado |
| `MAIL_PORT` | `587` |
| `MAIL_USERNAME` | Usuario SMTP del proveedor |
| `MAIL_PASSWORD` | Clave SMTP del proveedor; nunca token expuesto al navegador |
| `MAIL_FROM` | Remitente del dominio verificado |

`APP_SECRET_KEY` y `JWT_SECRET_KEY` se generan por Render. Mantén `MAIL_USE_TLS=true`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=Lax`, `APP_ENV=development`, `ALLOW_SYNTHETIC_HEALTH_DATA=true` y todos los gates `*_APPROVED=false`.

5. En el primer deploy, Render ejecutará Alembic con la URL directa. El `entrypoint.sh` elimina `MIGRATOR_DATABASE_URL` y `MIGRATOR_DB_PASSWORD` del entorno de Gunicorn después de las tareas de predeploy.
6. Anota el origen HTTPS de Render, por ejemplo `https://psiquikam-risk-api-preprod.onrender.com` (usa el host que realmente asigne Render).

### 6.3 Vercel: conectar el gateway API

En las variables de entorno **Preview y Production** del proyecto Vercel (o, preferiblemente, crea un entorno específico `preproduction` si está disponible):

- `BACKEND_ORIGIN`: origen HTTPS exacto del servicio Render, sin `/` final.
- `PSIQUIKAM_BACKEND_PROXY_SECRET`: exactamente el mismo valor que `PROXY_SHARED_SECRET` en Render.

No prefijes `PSIQUIKAM_BACKEND_PROXY_SECRET` con `VITE_` ni `NEXT_PUBLIC_`; es secreto de servidor. No lo guardes en Git. Vuelve a desplegar Vercel para que la función Node reciba las variables nuevas.

## 7. Pruebas de aceptación de preproducción

Realiza estas pruebas solamente con cuentas y datos sintéticos:

1. `GET https://<render-host>/health/ready` devuelve 200.
2. `GET https://<render-host>/api/v1/auth/privacy-notice` directo a Render, sin secreto gateway, devuelve 404.
3. `GET https://<vercel-host>/api/v1/auth/privacy-notice` pasa por Vercel y devuelve el aviso de demostración.
4. Registro, SMTP, verificación, reenvío, login, refresh, logout y CSRF funcionan a través del mismo origen Vercel.
5. Consentimiento y carga sintética solo funcionan en preproducción; la carga repetida debe rechazarse sin sobrescribir el expediente.
6. Dos cuentas distintas no comparten perfil, antecedentes, condiciones, observaciones ni cálculos.
7. Selección de mediciones guarda instantánea, procedencia, fecha, unidad e identificador de observación; el PDF/CSV coincide con la instantánea.
8. El cálculo SCORE2-PURE-CO se mantiene rotulado como experimental y exclusivamente demostrativo.
9. Vercel Deployment Protection protege todos los despliegues. No desactivar la protección para compartir públicamente la demo.

## 8. Paso a producción real

No convertir esta configuración a `APP_ENV=production` ni activar flags de aprobación por conveniencia. Cerrar cada gate de `docs/deployment/production-release-gates.md` con evidencia y aprobación del responsable. La liberación real exige además definir finalidad prevista del software y completar revisión clínica/regulatoria antes de cualquier uso asistencial. SCORE2-PURE-CO v1.0.0 no está aprobado para decisiones clínicas.

## 9. Preflight local antes de publicar

Desde Git Bash en la raíz del repositorio, ejecuta el validador agrupado:

```bash
bash scripts/preproduction-preflight.sh
```

El script comprueba sintaxis Python, la función gateway Node, YAML/JSON, configuración Compose, construye backend y pruebas, ejecuta toda la batería pytest del perfil `testing` y construye las imágenes locales. No imprime secretos ni cambia la configuración remota.

## 10. Publicación GitHub privada desde Windows

Con GitHub CLI autenticado (`gh auth status`) y luego de revisar el staging:

```bash
cd ~/Downloads/Psiquikam-Risk/psiquikam-risk-git

git status --short
# Revisar explícitamente archivos staged y confirmar que no hay .env reales, tokens, dumps ni datos personales.
git add -A
git diff --cached --check
git diff --cached --stat
```

Si el repositorio privado aún no existe y la revisión del staging es correcta:

```bash
git branch -M main
gh repo create psiquikam/psiquikam-risk --private --source . --remote origin --push
```

Si ya existe, no ejecutes `gh repo create`; verifica el remoto con `git remote -v`, agrega `origin` solamente si no existe y publica la rama aprobada con `git push -u origin main` (o abre un PR desde la rama de trabajo). La rama que Render Blueprint indica en `render.yaml` es `main`.
