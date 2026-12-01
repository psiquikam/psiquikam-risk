# Notas de versión — Psiquikam Risk 0.3.0-dev

**Tipo de entrega:** MVP demostrativo, exclusivamente con datos sintéticos.
**Rama de origen:** `feat/user-data-isolation`.

## Recorrido funcional incorporado

- Registro, verificación de correo, inicio/cierre de sesión y recuperación de cuenta.
- Consentimiento explícito para habilitar el expediente demostrativo.
- Perfil cardiovascular declarado, incluido el tipo de hipertensión.
- Registro longitudinal de mediciones con valor, unidad, fecha y procedencia atribuida.
- Estimación experimental SCORE2-PURE-CO v1.0.0, con restricciones de elegibilidad en servidor.
- Persistencia de cada estimación con instantánea de variables y versión del modelo.
- Historial autenticado, recuperación del último resultado, selección de estimaciones anteriores, exportación CSV e impresión del informe como PDF.
- Separación de roles PostgreSQL y controles de aislamiento por usuario presentes en el proyecto.

## Cambios técnicos de este incremento

- Se corrigió la invocación de Alembic en los servicios `migrate` y `migrate-test` de Docker Compose. La instrucción completa se entrega a `/bin/sh -e -c`, evitando la ejecución aislada de `export`.
- Se ajustó la imagen frontend para instalar dependencias con `npm ci` a partir de `package-lock.json`.
- Se corrigió el valor inicial de fecha/hora local del registro de observaciones.
- Se completaron acciones de consulta y exportación del historial de estimaciones.
- Se actualizaron README, contrato OpenAPI, registro de modelos y decisión de seguridad clínica para reflejar los endpoints y el motor que realmente existen.
- Se incorporó `docs/GUIA_DEMOSTRACION.md` con casos de aceptación positivos y negativos.

## Verificación ejecutada sobre las fuentes

- 39 pruebas de dominio, validación, seguridad, configuración y modelos: aprobadas.
- Compilación de tipos TypeScript (`tsc -b`): aprobada.
- Parseo YAML de Docker Compose y OpenAPI: aprobado.
- `git apply --check` del parche incremental contra el estado exacto del repositorio recibido: aprobado.

La construcción completa de Vite y las pruebas de integración Flask/PostgreSQL no se certifican desde este entorno de empaquetado: aquí no está disponible Docker y los `node_modules` incluidos en el RAR pertenecen a Windows, por lo que no contienen el binario opcional de Rollup para Linux. El Dockerfile actualizado usa `npm ci` dentro de la imagen Linux. La prueba integral debe ejecutarse en el equipo de desarrollo con Docker Compose, siguiendo el README.

## Límites clínicos y de uso

- El único motor implementado es `SCORE2-PURE-CO` v1.0.0. ASCVD/Pooled Cohort Equations y SCORE2-LAC no están implementados ni habilitados en esta versión.
- El motor es experimental para demostración; su implementación técnica y las pruebas de software no equivalen a validación clínica independiente ni a autorización de uso asistencial.
- El uso actual de estatinas queda registrado, pero no ajusta matemáticamente la estimación.
- La enfermedad renal crónica y otros modificadores no se incorporan al cálculo.
- No se producen diagnósticos, categorías terapéuticas, alertas clínicas, triaje ni prescripciones.
- No introducir datos de pacientes ni información sanitaria real.

## Configuración y secretos

Los paquetes de fuentes no incluyen `.env`, contraseñas, tokens ni credenciales locales. Se incluyen únicamente plantillas `.env*.example`. La configuración local debe generarse nuevamente en el equipo receptor. Cualquier credencial que haya sido expuesta debe rotarse en el servicio correspondiente y en el archivo local que la suministra.
