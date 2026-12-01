# Puertas de liberación de producción

| ID | Gate | Evidencia requerida | Estado |
|---|---|---|---|
| REL-G01 | Responsable del tratamiento identificado | Identidad y datos de contacto institucionales | PENDIENTE |
| REL-G02 | Política de tratamiento aprobada | Política publicada y versionada | PENDIENTE |
| REL-G03 | Aviso de cuenta aprobado | Texto, finalidades, derechos, contacto, versión y hash | PENDIENTE |
| REL-G04 | Autorización de datos de salud aprobada | Texto específico, consentimiento explícito y evidencia | PENDIENTE |
| REL-G05 | Derechos del titular | Flujos de consulta, actualización, rectificación, supresión, revocación y respuesta | PENDIENTE |
| REL-G06 | Retención y eliminación | Matriz por categoría, periodo, bloqueo y disposición final | PENDIENTE |
| REL-G07 | Encargados y ubicación | Inventario de proveedores, subencargados, regiones de alojamiento y transferencias | PENDIENTE |
| REL-G08 | Contratos | Contratos y obligaciones de confidencialidad/seguridad aplicables | PENDIENTE |
| REL-G09 | Respuesta a incidentes | Plan, responsables, canales, registro y simulacro | PENDIENTE |
| REL-G10 | Seguridad de infraestructura | TLS, secretos gestionados, cifrado en reposo, backups, monitoreo y hardening | PENDIENTE |
| REL-G11 | Pruebas de aislamiento | Evidencia de IDOR y RLS con PostgreSQL real y múltiples titulares | PENDIENTE |
| REL-G12 | Revisión regulatoria | Análisis documentado de finalidad prevista y clasificación de software de salud | PENDIENTE |
| REL-G13 | Aprobación clínica | No necesaria mientras no haya funciones clínicas activas; obligatoria para futuras funciones | NO APLICA AL INCREMENTO 1 |
| REL-G14 | Aprobación final | Acta de liberación del responsable del producto y de seguridad/privacidad | PENDIENTE |
| REL-G15 | Evaluación regulatoria | Evaluación documentada de finalidad prevista y clasificación regulatoria del software de salud | PENDIENTE |
| REL-G16 | Evaluación de seguridad | Revisión independiente de arquitectura, autenticación, autorización, aislamiento, dependencias y pruebas | PENDIENTE |
| REL-G17 | Respaldo y recuperación | Respaldo cifrado, restauración ensayada y objetivos de recuperación aprobados | PENDIENTE |

La configuración de producción exige además activar `REGULATORY_REVIEW_APPROVED`, `SECURITY_ASSESSMENT_APPROVED` y `BACKUP_RECOVERY_TESTED`. Todos los gates pendientes deben cerrarse antes de despliegue productivo o incorporación de datos de salud reales.

| REL-G18 | Gateway de API preproducción | Llamadas directas a Render bloqueadas sin secreto y tráfico Vercel→Render aceptado | PENDIENTE DE ACEPTACIÓN REMOTA |
