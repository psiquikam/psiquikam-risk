# Psiquikam Risk

**Aplicación web para registro y seguimiento personal de información cardiovascular, con funcionamiento completamente local en el navegador.**

Versión de trabajo: **0.7.0-dev**. La aplicación publicada funciona sin servidor: cuentas, expediente y cálculos se procesan y persisten en el propio navegador (IndexedDB + Web Crypto), sin envío de datos. El repositorio incluye además una API Flask con PostgreSQL para autohospedaje con Docker Compose.

> **Uso informativo y educativo.** No es un dispositivo médico, no diagnostica, no prescribe tratamientos ni sustituye la valoración de un profesional de la salud. Los avisos de tratamiento de datos describen el funcionamiento de datos de la publicación: exclusivamente local en el modo predeterminado, o con servidor y base de datos en la versión alterna.

## Qué funciona en esta versión

- **Cuentas y expediente completamente locales**: registro con declaración de mayoría de edad y aviso de tratamiento de datos embebido (versión y SHA-256), inicio/cierre de sesión y restablecimiento de contraseña con token de un solo uso de 60 minutos. La contraseña se guarda solo como hash PBKDF2-SHA256 (sal de 128 bits, 210.000 iteraciones); la sesión usa token de 256 bits con ventana renovable de 14 días.
- **Versión alterna con servidor y base de datos (opcional)**: la misma base de código puede construirse en modo servidor (`VITE_API_MODE=server`): cuentas y expediente en PostgreSQL a través de la API Flask, con acceso multi-dispositivo, verificación por correo y supresión completa desde la aplicación (`DELETE /api/v1/me/account`, cubierto por pruebas). Guía de despliegue sin costo en [`docs/deployment/alternativa-servidor-gratuito.md`](docs/deployment/alternativa-servidor-gratuito.md).
- **Persistencia de memoria**: la cuenta, el perfil, las observaciones, las condiciones, los antecedentes, los consentimientos y el historial de cálculos se guardan en la base de datos IndexedDB del navegador (esquema versionado con diez almacenes) y sobreviven a recargas y cierres. Todo el expediente se puede eliminar desde la aplicación.
- Consentimiento explícito y separado para el expediente de datos de salud, con retiro que suspende el acceso, y registro versionado de cada aceptación.
- Perfil cardiovascular declarado: fecha de nacimiento, sexo de referencia, país, tabaquismo, hipertensión y tipo de hipertensión, diabetes y enfermedad renal crónica.
- Registro longitudinal de observaciones con fecha, unidad y procedencia atribuida por el titular.
- Tendencias descriptivas de hasta 12 observaciones por parámetro, sin interpretación clínica automática y sin mezclar unidades distintas.
- Exportación CSV independiente del historial de observaciones.
- Registro de condiciones de salud declaradas, estado modificable (activa/resuelta/no especificado) y trazabilidad de cambios.
- Registro de antecedentes cardiovasculares declarados.
- Motor experimental **SCORE2-PURE-CO v1.0.0** ejecutado en el navegador para su población delimitada, con cálculo a 10 años, resolución de mediciones desde el expediente, persistencia de la instantánea de entradas y consulta del historial.
- **Interpretación educativa de cada resultado, con plan profundo de recomendaciones**: junto al porcentaje, la aplicación explica qué significa (frecuencia esperada en 100 personas con el mismo perfil), cómo dimensionarlo (comparación calculada con el propio modelo para una persona de la misma edad y sexo, sin tabaquismo y con valores óptimos, porque la recalibración colombiana no tiene umbrales validados de categorías), los factores que influyen (modificables frente a no modificables, con cifras de referencia de guías internacionales), un resumen de primeros pasos y un **plan profundo de recomendaciones que se construye según los datos de cada resultado** (tarjetas de cesación del tabaco, presión arterial, lípidos, diabetes/prediabetes, peso, actividad física, estrés y sueño, salud renal y seguimiento profesional, cada una con por qué importa para ese perfil, pasos concretos y fuente citada), un **plan alimentario de 12 puntos basado en las guías AHA 2021 y ESC 2021**, y el marco de cómo organizan las guías internacionales la intensidad preventiva (presentado como contexto educativo, sin clasificar el puntaje recalibrado). Conceptos clave y señales de alarma completan el bloque. Presente en el cálculo SCORE2 del expediente (también en su informe PDF) y en los paneles PREVENT y OMS de la calculadora abierta; sin diagnóstico, categorización clínica del puntaje ni prescripción terapéutica. Fuentes del contenido educativo citadas en «Fuentes científicas».
- **Calculadora abierta sin registro**: ecuaciones PREVENT (AHA 2023) a 10 y 30 años por desenlace, percentiles de riesgo a 30 años y gráficos OMS 2019 (con y sin laboratorio, recalibración por región o país). Cálculo 100% local en el navegador, sin envío de datos, con puerta de mayoría de edad, aviso de tratamiento de datos y aviso médico. Documentada en [`docs/MOTOR_CALCULADORA_ABIERTA.md`](docs/MOTOR_CALCULADORA_ABIERTA.md) y validada numéricamente contra las fuentes publicadas ([`scripts/domain-validation`](scripts/domain-validation/README.md)).
- **Política de privacidad, avisos de datos y aviso médico visibles** en un modal accesible desde la aplicación y la calculadora, con las fuentes científicas de cada modelo.
- Recuperación de la última estimación guardada, consulta de resultados previos y exportación del historial a CSV.
- Impresión del informe de una estimación; desde el diálogo del navegador se puede seleccionar «Guardar como PDF».
- Carga guiada de un expediente sintético elegible, disponible solo con el expediente vacío, con nueve observaciones marcadas como sintéticas, sin eventos cardiovasculares y sin sobrescribir expedientes existentes. El expediente sintético puede retirarse en cualquier momento con «Vaciar expediente» (elimina perfil, observaciones, condiciones, antecedentes y estimaciones) sin borrar la cuenta ni el consentimiento; tras el vaciado la carga guiada vuelve a estar disponible.
- **Eliminación completa de la cuenta y del expediente desde la aplicación** (derecho de supresión local) y exportación del expediente.

## Alcance clínico del motor disponible

El único motor habilitado en esta versión es SCORE2-PURE-CO, documentado en [`docs/MOTOR_SCORE2_PURE_CO.md`](docs/MOTOR_SCORE2_PURE_CO.md). La API comprueba país, edad, sexo de referencia, hipertensión primaria, ausencia declarada de diabetes y ausencia de eventos cardiovasculares previos. El resultado conserva la versión del modelo y una instantánea de las entradas.

**No están implementados ni habilitados ASCVD/Pooled Cohort Equations ni SCORE2-LAC.** No se deben presentar como funcionalidades disponibles. La adopción de otros modelos exige una decisión de versión y una revisión separada de población, desenlace, calibración, variables y casos de referencia. SCORE2-PURE-CO tampoco constituye validación clínica independiente ni autorización de uso asistencial.

El motor no produce diagnósticos, categorías terapéuticas ni recomendaciones automáticas. La enfermedad renal crónica y otros modificadores clínicos no se incorporan matemáticamente; la interfaz advierte esta limitación. El uso actual de estatinas se registra en la instantánea, pero no modifica el cálculo.

## Arquitectura

- `frontend/`: React 19, TypeScript, Vite y PWA. La aplicación publicada funciona **sin servidor**: la capa de datos vive en `src/local/` (IndexedDB versionado en `db.ts`, criptografía en `crypto.ts`, avisos embebidos en `notices.ts`, SCORE2 en `score2.ts` y la API local con aislamiento por cuenta en `localApi.ts`); `src/api.ts` expone la superficie pública y selecciona en build la implementación local o, con `VITE_API_MODE=server`, el cliente HTTP `src/serverApi.ts` a través del gateway `api/[...path].js`. Los textos legales compartidos están en `src/legal/content.ts` (con política específica para cada modo).
- `backend/`: Flask, SQLAlchemy 2, Alembic, Argon2id, JWT de acceso y refresh tokens opacos rotatorios. Se mantiene para autohospedaje con Docker Compose; el despliegue público no lo utiliza.
- `database/`: inicialización/reconciliación de roles PostgreSQL (autohospedaje).
- `docs/`: arquitectura, SRS, seguridad, decisiones clínicas, notas de versión y guía de demostración.
- `scripts/`: generación de secretos locales, utilidades operativas y el paquete de validación numérica de los modelos (`scripts/domain-validation/`).

En el autohospedaje con Docker, el rol `psiquikam_migrator` ejecuta Alembic y el backend opera con `psiquikam_app`, que no es propietario del esquema ni tiene `BYPASSRLS`. Los secretos locales se mantienen en archivos `.env` ignorados por Git y no deben incluirse en paquetes ni compartirse.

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
5. Para verificar la cuenta, reenviar un enlace vencido o recuperar la contraseña, consulta el correo de demostración en `http://localhost:8025` (Mailpit local). En la pantalla de inicio de sesión puedes usar «Reenviar verificación» con el correo de la cuenta pendiente. Tras otorgar el consentimiento de demostración, un expediente vacío puede usar «Cargar expediente sintético elegible» para poblar datos ficticios de prueba; esta operación solo funciona en desarrollo/test sobre expedientes vacíos y puede revertirse con «Vaciar expediente» sin eliminar la cuenta.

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

La publicación predeterminada (Vercel, `frontend/vercel.json`) funciona **en modo local**: cuenta y expediente en el navegador, sin envío de datos. La **versión alterna con servidor y base de datos** se activa en el mismo despliegue con una sola variable de entorno (`DATABASE_URL`, PostgreSQL gratuito de Neon): la API serverless de `frontend/api/[...path].js` (`frontend/server/`) procesa y persiste cuenta, expediente y cálculos en PostgreSQL, con detección en tiempo de ejecución vía `/api/config` que nunca bloquea la publicación, modo recordado en el navegador (un despliegue con base de datos nunca deriva en silencio al almacenamiento local) y retorno al modo local en cualquier momento. Guía paso a paso en `docs/deployment/alternativa-servidor-gratuito.md`; pruebas automatizadas de la API con `node server/test/e2e.mjs` (95 comprobaciones). La ruta alternativa con backend Flask propio (Render) sigue documentada en `docs/deployment/preproduction-render-neon-vercel.md`, y la liberación de producción real permanece bloqueada hasta cerrar los gates de `docs/deployment/production-release-gates.md`.
