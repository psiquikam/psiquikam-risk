# Notas de versión — Psiquikam Risk 0.4.0-dev

**Tipo de entrega:** incremento funcional del expediente cardiovascular y seguimiento longitudinal.
**Base:** 0.3.3-dev.

## Funcionalidades incorporadas

- Módulo de condiciones de salud declaradas conectado a `GET /api/v1/me/conditions` y `POST /api/v1/me/conditions`.
- Actualización del estado de una condición mediante `PATCH /api/v1/me/conditions/<id>`, con filtro por propietario, consentimiento activo y registro de auditoría.
- Prueba API que verifica que otra cuenta no pueda modificar una condición ajena y que el titular sí pueda actualizar el estado.
- Panel de resumen del expediente y navegación por secciones.
- Gráfica SVG de hasta 12 observaciones cronológicas por parámetro. La gráfica selecciona la unidad de la observación más reciente y no mezcla unidades.
- Presentación descriptiva: número de puntos, valor más reciente y diferencia entre primera y última observación; no se asigna significado clínico a la dirección del cambio.
- Exportación CSV independiente de observaciones con código, nombre, valor, unidad, fecha y origen.
- Actualización del service worker: precache de archivos existentes, caché de recursos estáticos versionada y estrategia network-first para navegación; las rutas API y de salud quedan fuera de caché.
- Guía de demostración ampliada con aceptación de condiciones, tendencias y autorización entre cuentas.

## Seguridad y límites

- No se agregan permisos para consultar o modificar datos de otras cuentas.
- Los cambios de estado de condiciones se auditan con estado anterior y nuevo.
- Las condiciones se muestran como declaradas y no verificadas.
- La gráfica no interpreta tendencias ni genera recomendaciones.
- Se mantiene el alcance de uso exclusivo con datos sintéticos.
- El único motor implementado sigue siendo SCORE2-PURE-CO v1.0.0. No se incorporan ASCVD ni SCORE2-LAC en este incremento.

## Validación pendiente en entorno de ejecución

La prueba de autorización del endpoint PATCH y la compilación del frontend deben ejecutarse en Docker sobre el repositorio local. Las funcionalidades visuales requieren aceptación manual en navegador.
