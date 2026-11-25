# Psiquikam Risk

**Plataforma personal de registro y seguimiento de información cardiovascular.**

Repositorio de desarrollo del primer incremento técnico: registro de cuenta, autenticación, consentimiento explícito para datos de salud, perfil cardiovascular declarado y observaciones longitudinales. La distribución se realiza como PWA instalable mediante una interfaz React/TypeScript, API Flask y PostgreSQL, con ejecución local reproducible mediante Docker Compose.

> **Entorno de demostración:** la configuración incluida está destinada exclusivamente a pruebas con datos sintéticos. No introduzca información sanitaria real. El aviso de privacidad local es una fixture de desarrollo, no un aviso aprobado ni una autorización válida para tratar datos reales.

## Alcance de esta versión

Incluye:

- Registro, verificación de correo, inicio y cierre de sesión.
- Sesión renovable mediante cookie `HttpOnly`, token de acceso de corta duración y protección CSRF para operaciones autenticadas por cookie.
- Hash de contraseñas Argon2id y limitación de intentos.
- Registro versionado de consentimiento explícito para el tratamiento de datos sensibles.
- Perfil personal y antecedentes declarados por el usuario.
- Observaciones de presión arterial, antropometría y laboratorio, con unidad, fecha y procedencia atribuida por el titular (no verificada).
- Aislamiento de registros por usuario en la API y políticas PostgreSQL Row-Level Security.
- Auditoría de operaciones sin copiar valores clínicos a los metadatos de auditoría.
- Pruebas unitarias y CI.

No incluye ni activa: cálculo de riesgo cardiovascular, diagnóstico, triaje, umbrales de alertas clínicas, prescripción, modificación de tratamientos, OCR, carga de documentos, asistente generativo, wearables ni integración con historias clínicas.

## Arquitectura

- `frontend/`: React, TypeScript, Vite, PWA estática y Nginx como proxy de mismo origen.
- `backend/`: Flask, SQLAlchemy 2, Alembic, PostgreSQL, Argon2id, JWT de acceso y refresh tokens opacos rotatorios.
- `database`: las migraciones Alembic definen el esquema y habilitan RLS forzado en tablas con datos de salud. El rol de ejecución `psiquikam_app` se inicializa como `NOSUPERUSER NOBYPASSRLS`; el backend no utiliza el superusuario de mantenimiento.
- `docs/`: SRS v0.5 validado para el primer incremento, decisiones clínicas y de privacidad, arquitectura, plan de pruebas y despliegue.

## Requisitos de ejecución

- Docker Engine y Docker Compose v2.
- Git.

## Inicio local

1. Copiar `.env.example` a `.env`.
2. Cambiar `APP_SECRET_KEY`, `JWT_SECRET_KEY` y la contraseña local de PostgreSQL por valores aleatorios antes de iniciar.
3. Ejecutar `docker compose up --build`.
4. Abrir `http://localhost:8080`.
5. Consultar los correos de verificación y recuperación en `http://localhost:8025` (Mailpit local).
6. La API se publica en el mismo origen bajo `/api/v1`; PostgreSQL y Redis no se exponen al host.

La imagen del backend ejecuta `alembic upgrade head` antes de iniciar Gunicorn. El volumen de PostgreSQL conserva el estado entre reinicios. Para borrar completamente la base de datos local de demostración: `docker compose down -v`.

## Verificación automatizada

Con Python 3.12+ y Node 22+ instalados:

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\\Scripts\\Activate.ps1
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
pytest -q
```

```bash
cd frontend
npm install
npm run build
```

La prueba completa de integración requiere Docker y PostgreSQL. Las pruebas locales de dominio no sustituyen la prueba de migraciones, RLS, cookies o correo contra los contenedores reales.

Para comprobar el estado de migraciones y los servicios una vez iniciado Compose:

```bash
docker compose ps
docker compose logs --tail=200 backend
docker compose exec backend alembic current
docker compose exec backend alembic history
```

Para ejecutar pruebas de integración RLS desde un entorno con Python y PostgreSQL disponibles, configurar `TEST_DATABASE_URL` con una conexión del rol restringido `psiquikam_app`, ejecutar primero las migraciones y luego `pytest -q`. Las pruebas comprueban que el rol no es superusuario, que no tiene `BYPASSRLS`, que las políticas están forzadas, que no existe visibilidad sin contexto del titular y que dos titulares no pueden leer ni escribir observaciones entre sí.

## Decisiones clínicas

El primer incremento solo registra datos declarados. Las etiquetas de procedencia reflejan lo declarado por el titular y no autentican profesionales, informes o dispositivos ni validan el contenido clínico. No ejecuta modelos de riesgo ni produce alertas clínicas automáticas. SCORE2-PURE, SCORE2-LAC, HEARTS/OMS y tablas OMS regionales permanecen como candidatos documentados, no como funcionalidades activas. Antes de habilitar un modelo deberán aprobarse finalidad, población, variables, coeficientes o tablas autorizadas, calibración aplicable a Colombia, vectores de referencia y revisión clínica.

## Privacidad y seguridad

El procesamiento real de datos de salud está bloqueado hasta que se aprueben el responsable del tratamiento, aviso y política de privacidad, finalidades, versión de consentimiento, contacto, proveedor y ubicación del alojamiento, contratos de transmisión, retención, derechos de titulares, respuesta a incidentes y evaluación regulatoria. El modo `development` está destinado a datos ficticios.

No se almacenan tokens de acceso en `localStorage` ni `sessionStorage`. La PWA almacena únicamente el shell público estático; no almacena API, perfiles, observaciones, documentos, cookies ni tokens en caché. No se habilita analítica de datos clínicos ni envío a servicios de IA.

## Estructura

```text
backend/       API, modelos, dominio, migraciones y pruebas
frontend/      PWA React/TypeScript y configuración Nginx
 docs/         SRS, decisiones, arquitectura, seguridad y pruebas
.github/       Integración continua
scripts/       utilidades locales
```

## Estado de liberación

Versión de esqueleto: `0.1.0-dev`. Línea base documental: SRS `0.5`; informe de validación `1.3`. Validación documental y estructural completada; 25 pruebas aprobadas localmente; 3 pruebas de integración PostgreSQL omitidas por ausencia de `TEST_DATABASE_URL`. La ejecución con PostgreSQL, Docker, Mailpit, build frontend y navegador permanece pendiente de CI/entorno integrado. No apta para uso clínico, producción ni tratamiento de información sanitaria real.

## Publicación en GitHub

La publicación se realiza desde una estación con Git, GitHub CLI (`gh`) y una sesión válida (`gh auth login`). El repositorio remoto se crea privado por defecto y el script se detiene si el nombre ya existe. Coloque `Psiquikam_Risk_git_bundle_v0.5.1.bundle` en la raíz del proyecto y ejecute:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\publish-to-github.ps1
```

Para publicar expresamente como público, utilice `-Public`. No se sobrescribe un remoto existente. Los repositorios históricos `riesgo_api_php` y `cardiovascular-risk-calculator` no forman parte de este repositorio y permanecen independientes.
