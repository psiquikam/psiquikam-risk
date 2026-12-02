# Psiquikam Risk

**Aplicación web demostrativa para registro y seguimiento personal de información cardiovascular.**

Versión de trabajo: **0.7.0-dev**. La aplicación reúne una PWA en React/TypeScript, una API Flask, PostgreSQL y Redis. Su ejecución local se realiza con Docker Compose.

> **Uso exclusivo con datos sintéticos.** Esta versión es demostrativa y experimental. No debe utilizarse para atención clínica, diagnóstico, decisiones terapéuticas ni para registrar información sanitaria real. El aviso de privacidad local y el consentimiento de prueba no autorizan tratamiento real de datos sensibles.

## Qué funciona en esta versión

- Registro de cuenta, verificación de correo, reenvío de enlaces vencidos, inicio/cierre de sesión y recuperación de contraseña.
- Sesión renovable con cookie `HttpOnly`, token de acceso de corta duración y protección CSRF.
- Consentimiento técnico de demostración para habilitar el expediente de datos sintéticos.
- Perfil cardiovascular declarado: fecha de nacimiento, sexo de referencia, país, tabaquismo, hipertensión y tipo de hipertensión, diabetes y enfermedad renal crónica.
- Registro longitudinal de observaciones con fecha, unidad y procedencia atribuida por el titular.
- Tendencias descriptivas de hasta 12 observaciones por parámetro, sin interpretación clínica automática y sin mezclar unidades distintas.
- Exportación CSV independiente del historial de observaciones.
- Registro de condiciones de salud declaradas, estado modificable (activa/resuelto/no especificado) y trazabilidad de cambios.
- Registro de antecedentes cardiovasculares declarados.
- Motor experimental **SCORE2-PURE-CO v1.0.0** para su población delimitada, con cálculo a 10 años, persistencia de la instantánea de entradas y consulta del historial.
- **Calculadora abierta sin registro**: ecuaciones PREVENT (AHA 2023) a 10 y 30 años por desenlace, percentiles de riesgo a 30 años y gráficos OMS 2019 (con y sin laboratorio, recalibración por región o país). Cálculo 100% local en el navegador, sin envío de datos, con puerta de mayoría de edad, aviso de tratamiento de datos y aviso médico. Documentada en [`docs/MOTOR_CALCULADORA_ABIERTA.md`](docs/MOTOR_CALCULADORA_ABIERTA.md) y validada numéricamente contra las fuentes publicadas ([`scripts/domain-validation`](scripts/domain-validation/README.md)).
- Recuperación de la última estimación guardada, consulta de resultados previos y exportación del historial a CSV.
- Impresión del informe de una estimación; desde el diálogo del navegador se puede seleccionar «Guardar como PDF».
- Carga guiada de un expediente sintético elegible, disponible solo en desarrollo/test, con nueve observaciones marcadas como sintéticas, sin eventos cardiovasculares y sin sobrescribir expedientes existentes.
- Separación de los roles PostgreSQL de migración y aplicación, aislamiento de registros por usuario y políticas Row-Level Security (RLS).

## Alcance clínico del motor disponible

El único motor habilitado en esta versión es SCORE2-PURE-CO, documentado en [`docs/MOTOR_SCORE2_PURE_CO.md`](docs/MOTOR_SCORE2_PURE_CO.md). La API comprueba país, edad, sexo de referencia, hipertensión primaria, ausencia declarada de diabetes y ausencia de eventos cardiovasculares previos. El resultado conserva la versión del modelo y una instantánea de las entradas.

**No están implementados ni habilitados ASCVD/Pooled Cohort Equations ni SCORE2-LAC.** No se deben presentar como funcionalidades disponibles. La adopción de otros modelos exige una decisión de versión y una revisión separada de población, desenlace, calibración, variables y casos de referencia. SCORE2-PURE-CO tampoco constituye validación clínica independiente ni autorización de uso asistencial.

El motor no produce diagnósticos, categorías terapéuticas ni recomendaciones automáticas. La enfermedad renal crónica y otros modificadores clínicos no se incorporan matemáticamente; la interfaz advierte esta limitación. El uso actual de estatinas se registra en la instantánea, pero no modifica el cálculo.

## Arquitectura

- `frontend/`: React 19, TypeScript, Vite, PWA y Nginx como proxy de mismo origen.
- `backend/`: Flask, SQLAlchemy 2, Alembic, Argon2id, JWT de acceso y refresh tokens opacos rotatorios.
- `database/`: inicialización/reconciliación de roles PostgreSQL.
- `docs/`: arquitectura, SRS, seguridad, decisiones clínicas y guía de demostración.
- `scripts/`: generación de secretos locales y utilidades operativas.

El rol `psiquikam_migrator` ejecuta Alembic. El backend opera con `psiquikam_app`, que no es propietario del esquema ni tiene `BYPASSRLS`. Los secretos locales se mantienen en archivos `.env` ignorados por Git y no deben incluirse en paquetes ni compartirse.

## Requisitos

- Docker Engine y Docker Compose v2.
- Git (opcional para ejecutar, necesario para aplicar cambios versionados).

## Inicio local en Windows / Git Bash

1. Desde la raíz del repositorio, crea `.env` copiando `.env.example` y configura secretos locales fuertes.
2. Genera los secretos independientes para los roles de migración:

   ```bash
   python scripts/setup-migration-env.py
   ```

   El script crea `.env.migrate` y `.env.test.migrate` si no existen y no imprime sus valores.
3. Construye e inicia la aplicación:

   ```bash
   docker compose up --build -d
   ```
4. Abre la aplicación en `http://localhost:8080`.
5. Para verificar la cuenta, reenviar un enlace vencido o recuperar la contraseña, consulta el correo de demostración en `http://localhost:8025` (Mailpit local). En la pantalla de inicio de sesión puedes usar «Reenviar verificación» con el correo de la cuenta pendiente. Tras otorgar el consentimiento de demostración, un expediente vacío puede usar «Cargar expediente sintético elegible» para poblar datos ficticios de prueba; esta operación es irreversible desde la interfaz y solo funciona en desarrollo/test sobre expedientes vacíos.

PostgreSQL y Redis no se publican en puertos del host. La API se consume desde el mismo origen bajo `/api/v1`.

### Pruebas automatizadas con PostgreSQL

```bash
# Construir las imágenes de pruebas y migración
docker compose --profile testing build test migrate-test

# Ejecutar las migraciones y las pruebas del perfil testing
docker compose --profile testing run --rm test
```

El servicio `test` depende de `migrate-test`; por tanto, Compose levanta PostgreSQL de pruebas, prepara roles, aplica Alembic y después ejecuta pytest. Para una inspección posterior:

```bash
docker compose --profile testing ps -a
docker compose --profile testing logs --tail=150 migrate-test
```

En Git Bash de Windows, para comandos `docker compose run` que incluyan rutas absolutas Unix como `/bin/sh`, antepón `MSYS_NO_PATHCONV=1` para evitar que MSYS convierta la ruta. No es necesario para `docker compose up`.

## Recorrido de demostración

1. Crear una cuenta con correo de prueba y contraseña de al menos 12 caracteres.
2. Abrir Mailpit, confirmar la dirección y regresar a la aplicación para iniciar sesión.
3. Aceptar el consentimiento únicamente para el expediente de demostración.
4. Registrar un perfil sintético elegible: país CO, edad de 40 a 69 años, sexo femenino o masculino para referencia, hipertensión primaria, ausencia declarada de diabetes, estado de tabaquismo conocido y sin eventos cardiovasculares previos.
5. Registrar presión sistólica, colesterol total y HDL con sus unidades y fechas.
6. Ejecutar la estimación, revisar las limitaciones, consultar el resultado guardado y el historial.
7. Recargar la página para comprobar que el resultado se recupera desde PostgreSQL; descargar CSV o imprimir/guardar el informe como PDF.

Los criterios detallados y los casos negativos están en [`docs/GUIA_DEMOSTRACION.md`](docs/GUIA_DEMOSTRACION.md).

## Carga guiada de expediente sintético

La acción `POST /api/v1/me/demo-data/seed` está habilitada únicamente cuando `APP_ENV` es `development` o `test` y `ALLOW_SYNTHETIC_HEALTH_DATA=true`. Requiere autenticación y consentimiento de salud activo. Solo acepta expedientes sin perfil, observaciones, antecedentes, condiciones ni cálculos; bloquea ejecuciones posteriores con HTTP 409 y nunca combina ni sobrescribe información existente. Crea un perfil ficticio elegible de 55 años y nueve observaciones en tres fechas, marcadas en el contexto de base de datos y en la procedencia del cálculo como datos sintéticos. No crea un cálculo automáticamente. La ruta devuelve 404 fuera de los entornos permitidos.

## Estado y límites de liberación

Esta es una versión **0.6.0-dev para demostración técnica con datos sintéticos**. Antes de cualquier despliegue real deben completarse revisión clínica independiente del motor, validación con vectores de referencia, aprobación institucional y regulatoria que corresponda, política/aviso de privacidad aprobado, gestión de derechos de titulares, retención, contratos y ubicación del alojamiento, copias de seguridad y pruebas de recuperación, monitoreo y evaluación de seguridad. Las pruebas de software no reemplazan estas aprobaciones.

## Despliegue remoto

La configuración actual preparada en `render.yaml` y `frontend/vercel.json` corresponde a **preproducción privada con datos sintéticos**, no a producción asistencial. Sigue `docs/deployment/preproduction-render-neon-vercel.md`. La liberación de producción real permanece bloqueada hasta cerrar los gates de `docs/deployment/production-release-gates.md`.
