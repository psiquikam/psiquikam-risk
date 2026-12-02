# Plan de pruebas - Psiquikam Risk

| Control | Valor |
|---|---|
| Identificador | PR-TP-001 |
| Versión | 1.2 |
| Fecha | 30 de noviembre de 2026 |
| Línea base | SRS PR-SRS-001, versión 0.5 |
| Alcance | Incrementos 1–6: autenticación, privacidad, expediente, condiciones, observaciones, motor experimental, resultados, historial y exportación |
| Entornos previstos | Unitario, integración PostgreSQL, Docker Compose y navegador |

## 1. Objetivo

Definir los controles de verificación de la versión 0.6.0-dev y registrar el estado real de ejecución. Se cubren autenticación, consentimiento, aislamiento entre titulares, perfil y condiciones declaradas, observaciones longitudinales, tendencias descriptivas, cálculo experimental SCORE2-PURE-CO, selección de observaciones propias, trazabilidad de mediciones, historial, exportación, PWA y despliegue. Las pruebas de software no constituyen validación clínica del motor.

## 2. Estrategia de pruebas

| Nivel | Herramienta | Cobertura | Estado de esta entrega |
|---|---|---|---|
| Unitario de dominio | pytest | Normalización y validación de entradas, perfil, observaciones y fechas | Ejecutado |
| Seguridad criptográfica | pytest | Hash Argon2id, tokens opacos, comparación CSRF y validación de secretos | Ejecutado |
| Contrato de privacidad | pytest | Separación de avisos, versión, finalidad y bloqueo de producción | Ejecutado |
| Modelos | SQLAlchemy/pytest | Restricciones y estructura portable de modelos | Ejecutado con SQLite para controles compatibles |
| Integración PostgreSQL | pytest + PostgreSQL 18 | Migraciones, rol restringido, políticas RLS, aislamiento por titular y rechazo de escrituras cruzadas | Implementado en CI; no ejecutado localmente |
| API extremo a extremo | Cliente HTTP de pruebas | Registro, correo, verificación/reenvío, login, refresh, CSRF, logout, consentimiento, condiciones, observaciones, cálculo, historial y aislamiento | Ejecutar en Docker PostgreSQL |
| Frontend | TypeScript + Vite | Tipado, compilación, registro de condiciones, gráfica SVG, CSV e informe | Build y aceptación en navegador pendientes en el entorno local |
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
| COND-001 | FR-CON-006 | Titular A actualiza estado de condición propia | Estado actualizado y evento de auditoría con estado previo/nuevo | API/PostgreSQL |
| COND-002 | FR-AUD-002 | Titular B intenta modificar UUID de condición de A | HTTP 404; condición de A permanece intacta | API/PostgreSQL |
| CLN-002 | NFR-CLN-002 | Perfil declara ERC solo mediante condición de salud | Instantánea del cálculo conserva ERC declarada y la interfaz presenta precaución; no altera el porcentaje | API/navegador |
| CALC-001 | FR-CAL-001 | Expediente elegible ejecuta SCORE2-PURE-CO | Respuesta incluye resultado, código/versión y snapshot de entradas | API |
| CALC-002 | FR-CAL-002 | Expediente con condición excluyente intenta calcular | Solicitud rechazada con código de elegibilidad; no se persiste cálculo | API |
| CALC-003 | FR-CAL-003 | Consultar historial como titular A y titular B | Cada titular obtiene únicamente sus estimaciones | PostgreSQL/API |
| OBS-007 | FR-OBS-007 | Registrar varias observaciones con unidades diferentes | La gráfica no mezcla unidades en una misma serie | Navegador |
| OBS-008 | NFR-CLN-003 | Inspeccionar tendencia longitudinal | Presentación descriptiva sin etiquetas de mejoría/empeoramiento ni recomendación | Navegador |
| OBS-009 | FR-OBS-008 | Exportar observaciones | CSV contiene solo observaciones autorizadas del titular | Navegador/API |
| REP-001 | FR-REP-001 | Generar informe de una estimación histórica | PDF usa snapshot persistido, identifica algoritmo/versión y advierte límites | Navegador |
| PWA-001 | FR-PWA-001 | Instalar PWA | Manifest e iconos válidos | Navegador |
| PWA-002 | FR-PWA-002 | Navegar sin conexión | Shell público disponible; expediente y API no se cachean | Navegador |
| REL-001 | NFR-REL-001 | Consultar liveness/readiness | Liveness 200; readiness 200 solo con DB disponible | Docker |
| REL-002 | NFR-REL-002 | Iniciar backend con esquema vacío | Alembic migra antes de iniciar Gunicorn | Docker/PostgreSQL |
| CLN-001 | NFR-CLN-001 | Inspeccionar rutas y módulos | Solo se expone SCORE2-PURE-CO experimental; no existen diagnósticos, alertas clínicas, triaje ni prescripción | Código/CI |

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
| Línea base 0.3.3-dev en Docker (ejecución informada por el titular del proyecto) | EJECUTADO | 79 pruebas aprobadas; imágenes backend/frontend/migrador construidas y servicios principales saludables. |
| Sintaxis Python de la fuente 0.4.0-dev | EJECUTADO EN ENTORNO DE TRABAJO | `compileall` sin errores. |
| Pruebas puras de dominio/algoritmo | EJECUTADO EN ENTORNO DE TRABAJO | 26 pruebas aprobadas. No sustituyen las pruebas API/RLS. |
| Sintaxis y tipado estático TypeScript del conjunto modificado | EJECUTADO EN ENTORNO DE TRABAJO | Transpilación y comprobación de tipos con declaraciones React auxiliares sin errores; build Vite completo pendiente. |
| Service worker | EJECUTADO EN ENTORNO DE TRABAJO | `node --check` sin errores. |
| Contrato OpenAPI | PENDIENTE DE VALIDACIÓN LOCAL | Actualizado a 0.4.0-dev; validar parseo y consistencia en CI/local. |
| Integración PostgreSQL/RLS y actualización de condiciones | PENDIENTE EN DOCKER DEL PROYECTO | Ejecutar la nueva prueba de autorización de PATCH y el conjunto completo. |
| Snapshot de cálculo con ERC registrada como condición | PENDIENTE EN DOCKER DEL PROYECTO | Ejecutar la nueva prueba API. |
| Build TypeScript/Vite del contenedor | PENDIENTE EN DOCKER DEL PROYECTO | El entorno de trabajo no dispone de paquetes npm completos ni Docker Engine. |
| Aceptación visual de tendencias, condiciones y CSV | PENDIENTE EN NAVEGADOR | Seguir `docs/GUIA_DEMOSTRACION.md`. |
| Aceptación del informe PDF y del flujo de dos cuentas | PENDIENTE EN NAVEGADOR | Usar exclusivamente identidades y datos sintéticos. |

La línea base confirmada por el usuario para 0.4.0-dev es de 81 pruebas aprobadas en Docker. Este incremento agrega tres escenarios de integración para procedencia de mediciones; el resultado esperado es que todos los casos de la suite pasen, pero el total y la compilación final deben confirmarse ejecutando los comandos de aceptación sobre 0.5.0-dev.

## 8. Criterios de aceptación funcional de 0.5.0-dev

- Crear y actualizar una condición declarada sin modificar recursos de otros titulares.
- Incluir las condiciones declaradas pertinentes en la ruta informativa y en la instantánea de estimaciones, sin inferir diagnósticos ni alterar el cálculo por variables que el modelo no incorpora.
- Registrar y consultar observaciones cronológicas con valor y unidad originales.
- Representar tendencias sin combinar unidades y sin interpretar clínicamente el sentido del cambio.
- Exportar observaciones en CSV.
- Calcular y recuperar el historial SCORE2-PURE-CO únicamente cuando el expediente supera las reglas de elegibilidad de servidor.
- Mantener las puertas de uso productivo cerradas hasta completar validación clínica, privacidad, seguridad, recuperación y aprobaciones aplicables.


## 9. Nuevos controles de aceptación 0.5.0-dev

| ID | Escenario | Resultado esperado | Nivel |
|---|---|---|---|
| RISK-SOURCE-001 | Calcular con las tres variables introducidas manualmente | La instantánea identifica cada variable con `source_type=manual`, valor y unidad | API |
| RISK-SOURCE-002 | Seleccionar observaciones propias de PAS, colesterol total y HDL | El servidor toma valor, unidad y fecha desde PostgreSQL, los usa en el cálculo y los conserva en `measurement_sources` | API/PostgreSQL |
| RISK-SOURCE-003 | Enviar el ID de una observación de otro titular | HTTP 400 genérico `invalid_score2_observation_source`; no se revela ni se utiliza el registro ajeno | API/RLS |
| RISK-SOURCE-004 | Seleccionar observación archivada, de parámetro incompatible o unidad no admitida | HTTP 400 controlado; no se crea cálculo | API |
| RISK-REPORT-005 | Consultar cálculo histórico y generar PDF/CSV | Los dos formatos reflejan la procedencia que quedó congelada en la instantánea | Navegador |

La procedencia indica el origen técnico/autodeclarado del dato. No certifica su autenticidad, vigencia clínica ni validación independiente.


## Incremento 0.6.0-dev — carga de demostración

- Verificar que la ruta de carga requiere sesión autenticada y consentimiento de salud activo.
- Verificar que solo responde en `development`/`test` con `ALLOW_SYNTHETIC_HEALTH_DATA=true`.
- Verificar que expone nueve observaciones con `synthetic_demo=true`, un perfil ficticio elegible y una condición declarada.
- Verificar que la acción no crea un cálculo automáticamente.
- Verificar que el segundo intento responde 409 sin insertar duplicados ni modificar registros.
- Verificar que la etiqueta sintética persiste en la instantánea de mediciones utilizadas.


La línea base confirmada para 0.5.0-dev es de 84 pruebas aprobadas en Docker. La versión 0.6.0-dev agrega tres pruebas de carga guiada de expediente sintético y dos controles de entorno/consentimiento; el total esperado es 88 pruebas, sujeto a ejecución de la batería completa en Docker.
