# Notas de versión — Psiquikam Risk 0.5.0-dev

**Tipo de entrega:** consolidación del recorrido de evaluación con trazabilidad de mediciones.
**Base:** 0.4.0-dev.

## Funcionalidades

- El formulario SCORE2-PURE-CO permite elegir para PAS, colesterol total y HDL entre una observación del expediente o un dato manual específico de la evaluación.
- La lista de observaciones ofrece la última observación compatible y registros anteriores propios que conservan la unidad esperada.
- Al seleccionar una observación, la interfaz muestra su fecha y origen atribuido y bloquea la edición directa del valor/unidad. Para cambiar el dato, se selecciona ingreso manual.
- La API acepta IDs de observaciones, consulta cada registro bajo el propietario autenticado, verifica código, estado no archivado y unidad compatible y utiliza el valor/unidad almacenados en PostgreSQL. No confía en el valor equivalente enviado por el cliente.
- La instantánea de `RiskCalculation` incorpora `measurement_sources` para las tres variables. Las fuentes manuales quedan identificadas como tales; las observaciones conservan ID, fecha, origen atribuido, valor y unidad.
- El resultado en pantalla describe la procedencia; el CSV de historial añade las columnas de procedencia; el PDF independiente imprime la fuente y la fecha desde la instantánea histórica.
- La selección de una fila histórica sigue mostrando y exportando el cálculo seleccionado, sin recalcularlo con valores actuales.
- Se actualizan el contrato OpenAPI, las notas y la guía de demostración. Se versiona el frontend y el caché del service worker como 0.5.0-dev.

## Validaciones y seguridad

- Los IDs se resuelven siempre con filtro por `user_id` autenticado y `archived_at IS NULL`.
- Un ID inexistente, ajeno, archivado, de otro parámetro o con unidad incompatible produce un error controlado y no crea una estimación.
- Las observaciones seleccionadas no se modifican ni se convierten dentro del historial del expediente.
- La procedencia no se presenta como certificación clínica de la medición.
- Se mantiene el único motor SCORE2-PURE-CO v1.0.0 y el límite de uso demostrativo con datos sintéticos. No se incorporan ASCVD ni SCORE2-LAC.

## Pruebas añadidas

- Instantánea de procedencia manual en el cálculo.
- Resolución de valores desde observaciones propias con valores manipulados en la solicitud, para comprobar que prevalece el registro del servidor.
- Rechazo de observación cuyo propietario es otro usuario.
- Rechazo de observaciones archivadas o con código no coincidente.

## Estado de validación de esta entrega

Las pruebas nuevas de integración PostgreSQL/Docker y la compilación Vite deben ejecutarse sobre el repositorio local actualizado. La aceptación en navegador debe confirmar selección de fuentes, visualización del historial y PDF/CSV.
