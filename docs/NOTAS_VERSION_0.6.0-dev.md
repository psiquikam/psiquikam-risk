# Psiquikam Risk 0.6.0-dev

## Expediente sintético de demostración

- Se incorpora `POST /api/v1/me/demo-data/seed`, solo disponible en `development`/`test` con `ALLOW_SYNTHETIC_HEALTH_DATA=true`.
- Requiere autenticación y consentimiento activo.
- Rechaza con 409 los expedientes que ya contienen perfil, observaciones, condiciones, eventos o cálculos; no sobrescribe ni combina datos.
- Crea un perfil ficticio elegible (55 años, Colombia, hipertensión primaria declarada, sin diabetes declarada), una condición de hipertensión y nueve observaciones (tres fechas para PAS, colesterol total y HDL).
- Las observaciones se marcan con `context.synthetic_demo` y esta marca se conserva en el listado, instantánea de mediciones, historial CSV y PDF.
- La carga no calcula el riesgo: el usuario debe revisar y ejecutar expresamente el cálculo.
- Se añaden pruebas de carga completa, persistencia, cálculo trazable, idempotencia/no sobrescritura y bloqueo en producción o con datos sintéticos deshabilitados.

No se requiere una migración de base de datos: se utiliza la columna JSON `observations.context` ya existente.

## Límites

La carga es exclusivamente sintética y técnica. No constituye un perfil clínico real, una recomendación ni una validación del motor.
