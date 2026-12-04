# Versión alterna con servidor — despliegue sin costo

**Qué es esta guía.** La publicación predeterminada de Psiquikam Risk funciona en modo local (todo en el navegador, sin envío de datos). Esta guía describe cómo activar la **versión alterna con base de datos y servidor**: el mismo despliegue de Vercel, con la cuenta, el expediente y los cálculos procesados en la API serverless de la propia publicación y persistidos en PostgreSQL. El resultado es multi-dispositivo: el mismo correo y contraseña funcionan desde cualquier navegador.

**Todo sucede dentro del despliegue de Vercel**: no hay que levantar ni mantener un backend separado. La API (cuentas, expediente, validación y cálculo SCORE2-PURE) vive en la función `frontend/api/[...path].js` (código en `frontend/server/`), y la base de datos es PostgreSQL administrado en el nivel gratuito de Neon. La activación es una sola variable de entorno y **es reversible**: sin ella, la publicación vuelve al modo 100% local sin romperse nunca.

**Postura de liberación.** Entorno de evaluación personal sin responsable institucional aprobado: los datos que registres son reales y persistentes en la base de datos, y su protección depende de ti (operador) y de los proveedores. No registres datos de salud de terceros.

## 1. Arquitectura (todo en niveles gratuitos)

| Componente | Servicio gratuito | Función |
|---|---|---|
| Frontend PWA + API serverless | Vercel (Hobby) | React/Vite en `frontend/`; la función `frontend/api/[...path].js` sirve `/api/*` con `frontend/server/router.js`: cuentas, expediente, consentimientos, validación y cálculo SCORE2 |
| PostgreSQL | Neon (Free) | Base `neondb`; el esquema se auto-migra en el arranque de cada instancia (`CREATE TABLE IF NOT EXISTS`), sin migraciones manuales |

Limitaciones esperadas de los niveles gratuitos (verifica los límites vigentes de cada proveedor): Neon suspende el cómputo inactivo (la primera consulta tras una pausa tarda ~1-5 s); sin SMTP no hay verificación por correo (ver §5); no hay respaldo automático — exporta periódicamente con `pg_dump` si los datos importan.

## 2. Preparar la base de datos (Neon)

1. Crea una cuenta en [neon.tech](https://neon.tech) (plan Free) y un proyecto con una base vacía (región cercana a la de tu despliegue de Vercel para minimizar la latencia).
2. En **Dashboard → Connection Details**, elige el **connection string pooled** (el host contiene `-pooler`) con el usuario por defecto y copia la cadena. Debe verse así (con `?sslmode=require`):
   `postgresql://usuario:contraseña@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`

El plan Free incluye 0,5 GB de almacenamiento y suspensión de cómputo inactivo: suficiente para evaluación personal prolongada.

**Base con el esquema heredado de Flask/Alembic.** Si en esa base Neon ya ejecutaste antes la guía de preproducción (roles + migraciones Alembic), el arranque de la API lo detecta por la firma de la tabla `users` y lo reconstruye de forma quirúrgica: elimina solo las tablas que colisionan con el esquema del modo servidor (y el metadato `alembic_version`) **solo si están vacías**; el resto de tablas que haya en la base — datos tuyos ajenos a la aplicación, p. ej. `playing_with_neon` del tutorial de Neon — no se tocan en ningún caso. Si una tabla que colisiona contiene datos, la API falla de forma controlada con instrucciones explícitas y no elimina nada. El arranque también se serializa entre instancias con `pg_advisory_lock` para evitar carreras de `CREATE TABLE` cuando dos arranques en frío coinciden, y `/api/config` responde siempre (describe la configuración del despliegue, no la salud de la base).

## 3. Activar el modo servidor (Vercel)

1. En tu proyecto de Vercel: **Settings → Environment Variables → Add**.
   - Name: `DATABASE_URL`
   - Value: la cadena pooled de Neon (del paso anterior)
   - Environments: **Production** (y Preview si quieres probarlo antes)
2. **Deployments → ⋯ → Redeploy** (sin la variable, el despliegue actual ya sirve el código nuevo en modo local; con ella, el redeploy arranca en modo servidor).
3. Verifica: `GET https://<tu-app>/api/config` → `{"mode":"server",...}`. Sin la variable responde `{"mode":"local"}`.

## 4. Pruebas de aceptación

1. `GET /api/config` → `mode: server`.
2. `GET /api/v1/auth/privacy-notice` → aviso de cuenta `SERVER-ACCOUNT-1.0.0` con SHA-256; `GET /api/v1/notices/health-data` → `SERVER-HEALTH-1.0.0`.
3. Registro desde la publicación: la cuenta nace activa (no se requiere verificación por correo).
4. Inicio de sesión, consentimiento de salud, perfil, observaciones, condiciones, antecedentes y cálculo SCORE2 funcionan; **recarga y segundo dispositivo** conservan el expediente (persistencia en PostgreSQL).
5. El cálculo usa observaciones propias cuando las seleccionas: el valor se resuelve en el servidor desde el expediente, nunca desde el navegador.
6. «Eliminar cuenta y datos» borra del servidor la cuenta y todo el expediente (transacción completa).
7. Restablecimiento de contraseña: la aplicación entrega el enlace de un solo uso (60 minutos) y revoca todas las sesiones.

## 5. Diferencias funcionales frente al modo local

| Aspecto | Modo local (predeterminado) | Modo servidor (alterno) |
|---|---|---|
| Almacenamiento | IndexedDB del navegador | PostgreSQL (Neon) |
| Multi-dispositivo | No | Sí, con correo y contraseña |
| Verificación de cuenta | No requiere correo | No requiere correo (sin SMTP en el nivel gratuito) |
| Restablecimiento | Enlace generado en el navegador | Enlace de un solo uso entregado en la respuesta (60 min) |
| Exportación | CSV + JSON del expediente | CSV de observaciones |
| Avisos de datos | Embebidos (`LOCAL-ACCOUNT-1.0.0`, `LOCAL-HEALTH-1.0.0`) | Servidos por la API (`SERVER-ACCOUNT-1.0.0`, `SERVER-HEALTH-1.0.0`) |
| Calculadora abierta | 100% local, sin envío de datos | Igual: 100% local, sin envío de datos |

Seguridad del modo servidor: contraseñas con hash scrypt (parámetros de la guía OWASP, comparación en tiempo constante y retraso uniforme frente a correos inexistentes), sesiones con tokens opacos de 256 bits guardados solo como SHA-256 (ventana renovable de 14 días, revocación al cerrar sesión o restablecer), doble comprobación CSRF en las escrituras, cookie de refresco `HttpOnly` limitada a `/api/v1/auth`, HTTPS/TLS en todo el canal, aislamiento por cuenta aplicado en la capa de acceso (toda consulta filtra por titular) y auditoría de acciones sin copiar valores clínicos. Sin limitación de tasa distribuida (nivel gratuito) — es un entorno de evaluación personal.

## 6. Operación y retorno al modo local

- Actualizaciones: cada push a `main` redespliega automáticamente; la variable persiste entre despliegues.
- Respaldos: programa `pg_dump` de la base Neon si los datos son valiosos.
- **Rollback:** elimina `DATABASE_URL` en Vercel y redespliega — la publicación vuelve al modo 100% local (la API responde 503 y `/api/config` informa `local`; la interfaz ni siquiera la consume). Los datos del servidor permanecen en PostgreSQL hasta que los elimines con la propia aplicación (reactivando el modo) o con SQL.

## 7. Pruebas automatizadas de la API

El código de la API se prueba sin red ni PostgreSQL instalado, sobre pg-mem (el mismo router que despliega Vercel):

```bash
cd frontend
npm install
node server/test/e2e.mjs          # 84 comprobaciones: SCORE2 dorado + flujo completo + seguridad
node server/test/db-bootstrap.mjs # 3 casos: esquema heredado vacío (reconstrucción) / con datos (aborto seguro) / base nueva
node server/test/entry-smoke.mjs  # Selección de arquitectura (local / proxy / base de datos)
```

## 8. Alternativa heredada: backend Flask propio

Si prefieres un backend Flask completo (Verificación por correo con SMTP, limitación de tasa con Redis, migraciones Alembic), el gateway mantiene el modo proxy: define `BACKEND_ORIGIN` y `PSIQUIKAM_BACKEND_PROXY_SECRET` en Vercel y sigue `preproduction-render-neon-vercel.md` (Render Free + Neon). Esa ruta requiere mantener el servicio de Render despierto; la ruta serverless de esta guía no.
