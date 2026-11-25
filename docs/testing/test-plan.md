# Plan de pruebas - Psiquikam Risk

| Control | Valor |
|---|---|
| Identificador | PR-TP-001 |
| Versión | 1.1 |
| Fecha | 24 de noviembre de 2026 |
| Línea base | SRS PR-SRS-001, versión 0.5 |
| Alcance | Incremento 1: cuenta, autenticación, autorización de datos, expediente declarado y observaciones |
| Entornos previstos | Unitario, integración PostgreSQL, Docker Compose y navegador |

## 1. Objetivo

Definir los controles de verificación del Incremento 1 y registrar el estado real de ejecución. Se verifican la autenticación, las autorizaciones de tratamiento de datos, el aislamiento entre titulares, el perfil, los antecedentes declarados, las observaciones longitudinales, la PWA y el despliegue. No se prueban algoritmos clínicos porque no existe un modelo de riesgo habilitado.

## 2. Estrategia de pruebas

| Nivel | Herramienta | Cobertura | Estado de esta entrega |
|---|---|---|---|
| Unitario de dominio | pytest | Normalización y validación de entradas, perfil, observaciones y fechas | Ejecutado |
| Seguridad criptográfica | pytest | Hash Argon2id, tokens opacos, comparación CSRF y validación de secretos | Ejecutado |
| Contrato de privacidad | pytest | Separación de avisos, versión, finalidad y bloqueo de producción | Ejecutado |
| Modelos | SQLAlchemy/pytest | Restricciones y estructura portable de modelos | Ejecutado con SQLite para controles compatibles |
| Integración PostgreSQL | pytest + PostgreSQL 18 | Migraciones, rol restringido, políticas RLS, aislamiento por titular y rechazo de escrituras cruzadas | Implementado en CI; no ejecutado localmente |
| API extremo a extremo | Cliente HTTP de pruebas | Registro, correo, verificación, login, refresh, CSRF, logout, consentimiento y expediente | Pendiente de ejecución en contenedores |
| Frontend | TypeScript + Vite | Tipado, compilación y empaquetado | Configurado en CI; build no ejecutado localmente |
| PWA | Navegador | Manifest, instalación, service worker y exclusión de datos/API de caché | Pendiente de navegador |
| Infraestructura | Docker Compose | Inicio, healthchecks, migraciones, persistencia y red interna | Pendiente de ejecución local |
| Seguridad | Revisión de código y pruebas dinámicas | CSRF, IDOR, limitación de intentos, cabeceras, secretos y logs | Revisión estática; DAST pendiente |

## 3. Datos de prueba

Se emplean exclusivamente identidades ficticias y direcciones reservadas `example.test`, identificadores UUID generados para cada ejecución, mediciones artificiales y fechas sintéticas. No se incorporan datos personales ni documentos de personas reales.

## 4. Casos de prueba

| ID | Requisito | Escenario | Resultado esperado | Nivel |
|---|---|---|---|---|
| AUTH-001 | FR-ACC-001 | Registrar correo válido, contraseña válida y declaración de mayoría de edad | Cuenta pendiente de verificación creada | API |
| AUTH-002 | FR-ACC-001 | Declaración de mayoría de edad ausente o falsa | HTTP 400; no se crea cuenta | API |
| AUTH-003 | FR-ACC-002 | Omitir aceptación del aviso de cuenta | HTTP 400; no se crea cuenta | API |
| AUTH-004 | FR-ACC-003 | Registrar y consultar usuario | Hash Argon2id almacenado; contraseña en claro ausente de respuesta, registros y base de datos | Unitario/API |
| AUTH-005 | FR-ACC-004 | Reutilizar token de verificación consumido | HTTP 400; segundo uso rechazado | API |
| AUTH-006 | FR-ACC-005 | Iniciar sesión con cuenta no verificada | HTTP 403; no se genera sesión | API |
| AUTH-007 | FR-ACC-006 | Ejecutar login y refresh | Refresh rota; hash previo deja de autenticar; cookie mantiene atributos configurados | API |
| AUTH-008 | FR-ACC-007 | Ejecutar logout con CSRF diferente o no ligado a sesión | HTTP 403; sesión no revocada por solicitud inválida | API |
| AUTH-009 | FR-ACC-008 | Restablecer contraseña | Se consume el token y se revocan sesiones activas | API |
| AUTH-010 | FR-ACC-010 | Solicitar reset para correo existente y no existente | Respuesta pública equivalente y no enumerativa | API |
| PRIV-001 | FR-CON-001 | Consultar avisos de cuenta y salud | Versiones, textos, hashes y finalidades independientes | API |
| PRIV-002 | FR-CON-003 | Consultar perfil sin autorización de salud | HTTP 403; no se entrega información | API |
| PRIV-003 | FR-CON-004 | Retirar autorización y consultar expediente | Evento `withdrawn`; acceso posterior bloqueado | API |
| PRIV-004 | FR-CON-005 | Consultar eventos de consentimiento | Historial de eventos conservado y ordenado por fecha | API |
| PRIV-005 | NFR-PRV-004 | Activar service worker y consultar API | Recursos API y salud no aparecen en Cache Storage | Navegador |
| PROF-001 | FR-PRO-001 | Enviar `user_id` ajeno en payload | Campo rechazado o ignorado; propietario derivado del token | API |
| PROF-002 | FR-PRO-002 | Registrar fecha futura o perfil incompatible con mayoría de edad declarada | HTTP 400 | Unitario/API |
| PROF-003 | FR-PRO-003 | Declarar hipertensión, diabetes y enfermedad renal como sí/no/no informado | Valores persistidos sin inferencia | API |
| PROF-004 | FR-PRO-004 | Registrar antecedente cardiovascular declarado | Tipo, fecha y origen declarados conservados | API |
| PROF-005 | FR-PRO-005 | Registrar evento previo y consultar perfil | Ruta informativa de revisión de antecedentes; no diagnóstico | API |
| PROF-006 | FR-PRO-006 | Listar condiciones del titular | Solo condiciones propias | API |
| DAT-001 | NFR-DAT-001 | Consultar antecedentes y observaciones con origen `clinician_reported` o `laboratory_report_transcribed` | La interfaz muestra que la procedencia es atribuida por el titular y no está verificada | Navegador |
| OBS-001 | FR-OBS-001 | Registrar observación con zona horaria | Instante normalizado a UTC; valor y unidad originales conservados | Unitario/API |
| OBS-002 | FR-OBS-002 | Usar código/unidad no permitidos | HTTP 400 | Unitario/API |
| OBS-003 | FR-OBS-003 | Registrar valores en mg/dL y mmol/L | No se convierten las unidades | API |
| OBS-004 | FR-OBS-004 | Enviar valor negativo, no numérico, infinito, fuera de rango o fecha futura | HTTP 400 | Unitario/API |
| OBS-005 | FR-OBS-005 | Listar observaciones | Orden descendente; no se devuelven observaciones archivadas ni ajenas | API |
| OBS-006 | FR-OBS-006 | Archivar observación propia | `archived_at` registrado; desaparece del listado activo | API |
| DB-001 | NFR-SEC-004 | Inspeccionar rol PostgreSQL de aplicación | Rol sin superusuario ni `BYPASSRLS` | PostgreSQL |
| DB-002 | FR-AUD-002 | Titular A consulta identificador de observación de titular B | No se obtiene el contenido de B | PostgreSQL/API |
| DB-003 | FR-AUD-002 | Ejecutar SELECT sin `app.user_id` como rol de aplicación | RLS no devuelve registros protegidos | PostgreSQL |
| DB-004 | FR-AUD-001 | Crear observación y revisar auditoría | Auditoría no contiene valor, unidad ni texto de observación | PostgreSQL |
| PWA-001 | FR-PWA-001 | Instalar PWA | Manifest e iconos válidos | Navegador |
| PWA-002 | FR-PWA-002 | Navegar sin conexión | Shell público disponible; expediente y API no se cachean | Navegador |
| REL-001 | NFR-REL-001 | Consultar liveness/readiness | Liveness 200; readiness 200 solo con DB disponible | Docker |
| REL-002 | NFR-REL-002 | Iniciar backend con esquema vacío | Alembic migra antes de iniciar Gunicorn | Docker/PostgreSQL |
| CLN-001 | NFR-CLN-001 | Inspeccionar rutas y módulos | No existen cálculos, alertas clínicas, triaje ni prescripción | Código/CI |

## 5. Criterios de entrada

- Dependencias instaladas a partir de los archivos de requisitos y manifiestos versionados.
- `.env` generado a partir de `.env.example` y completado con secretos exclusivos de desarrollo.
- PostgreSQL y Redis saludables para integración.
- Rol `psiquikam_app` inicializado con privilegios restringidos.
- Base limpia y migraciones aplicadas.
- Datos de prueba sintéticos.

## 6. Criterios de salida

- Todas las pruebas unitarias y de contrato críticas aprobadas.
- Ningún defecto crítico o alto abierto en autenticación, autorización, consentimiento o aislamiento.
- Pruebas RLS aprobadas con PostgreSQL real y al menos dos titulares.
- Build de TypeScript/Vite satisfactorio.
- Docker Compose inicia, aplica migraciones y supera healthchecks.
- Pruebas de correo, refresh, CSRF, logout y revocación aprobadas.
- No existen funcionalidades clínicas no autorizadas.
- Puertas de producción permanecen cerradas hasta aprobar requisitos jurídicos, regulatorios, de seguridad, privacidad, respaldo y recuperación.

## 7. Estado de ejecución de esta entrega

| Actividad | Estado | Resultado |
|---|---|---|
| `python -m compileall -q backend/app backend/migrations backend/tests scripts` | EJECUTADO | Sin errores de sintaxis Python. |
| `python -m pytest -q` en `backend/` | EJECUTADO | 25 aprobadas; 3 omitidas por ausencia de `TEST_DATABASE_URL`. |
| `python scripts/validate_artifacts.py` | EJECUTADO | Referencias locales OpenAPI, rutas requeridas, servicios Compose, rol PostgreSQL, RLS forzado, exclusión API en PWA e higiene de secretos validados. |
| `sh -n database/init-app-role.sh backend/entrypoint.sh` | EJECUTADO | Sintaxis POSIX shell válida. |
| Integración PostgreSQL/RLS | NO EJECUTADO LOCALMENTE | Docker Engine, `psql` y PostgreSQL no disponibles. Pruebas incluidas en CI. |
| Migraciones Alembic sobre PostgreSQL | NO EJECUTADO LOCALMENTE | Requiere instancia PostgreSQL. |
| API HTTP con correo Mailpit | NO EJECUTADO | Requiere dependencias Flask y servicios en contenedores. |
| Build TypeScript/Vite | NO EJECUTADO LOCALMENTE | Dependencias NPM no instaladas; la resolución desde el registro no estuvo disponible en el entorno. Build definido en CI. |
| Navegador y PWA | NO EJECUTADO | Requiere navegador y servidor desplegado. |
| Docker Compose end-to-end | NO EJECUTADO LOCALMENTE | Docker Engine no disponible. Validación estructural YAML ejecutada. |

El resultado local de 25 pruebas aprobadas y 2 omitidas no representa una aceptación integral del incremento. Las pruebas de integración PostgreSQL/RLS, correo, API HTTP, navegador, Docker y build frontend deben completarse mediante CI y un entorno de despliegue verificable.

## 8. Automatización continua

El workflow `.github/workflows/ci.yml` define:

1. PostgreSQL 18, creación del rol restringido, migración Alembic y pruebas unitarias/RLS.
2. Instalación de dependencias Node, comprobación TypeScript y build Vite.
3. Validación `docker compose config`, validación OpenAPI y sintaxis de scripts shell.

El resultado de CI debe registrarse como evidencia independiente. La existencia del workflow no se interpreta como ejecución aprobada.
