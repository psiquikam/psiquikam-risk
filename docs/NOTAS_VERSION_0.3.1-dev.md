# Notas de versión — Psiquikam Risk 0.3.1-dev

**Tipo de entrega:** corrección funcional incremental para demostración con datos sintéticos.
**Base:** `0.3.0-dev`.

## Correcciones

- Cualquier antecedente guardado en el módulo de antecedentes cardiovasculares, incluido `other` (otro evento no especificado), deriva a revisión de antecedentes y bloquea el motor SCORE2-PURE de prevención primaria.
- La misma regla se aplica en interfaz, ruta informativa del backend y control de elegibilidad del endpoint de cálculo; la protección no depende exclusivamente del navegador.
- Se rotula el resultado mostrado como última estimación guardada y se aclara que conserva su instantánea de entrada. Los valores visibles en el formulario pueden ser distintos y no modifican el resultado histórico hasta ejecutar un nuevo cálculo.
- Se hace explícito en la lista que “otro evento” es un antecedente cardiovascular no especificado.

## Pruebas añadidas

- Prueba de ruta informativa para el tipo `other`.
- Prueba del endpoint para rechazar un cálculo de prevención primaria cuando existe un antecedente `other`.

## Verificación en el entorno de empaquetado

- `tests/test_domain_validation.py` y `tests/test_score2_pure.py`: 26 aprobadas.
- `npx tsc -b`: aprobado.
- Las pruebas Flask/API y la construcción integral con Docker no se ejecutaron en este entorno porque no tiene Docker ni las dependencias Python del backend. Deben ejecutarse en el equipo donde está levantado el proyecto.

## Limitación

Esta corrección mejora la coherencia de elegibilidad y trazabilidad de la interfaz; no constituye validación clínica del algoritmo ni habilita uso asistencial.
