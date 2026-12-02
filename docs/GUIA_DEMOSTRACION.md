# Guía de demostración y aceptación — Psiquikam Risk 0.5.0-dev

## Propósito

Comprobar el recorrido principal de la aplicación con cuentas y datos enteramente sintéticos: autenticación → consentimiento de demostración → perfil → condiciones declaradas → observaciones → tendencias → cálculo → resultado → historial → exportación.

**No usar datos reales ni información de pacientes.** Esta guía acredita comportamiento de software en un entorno de demostración; no valida clínicamente el modelo ni autoriza uso asistencial.

## Preparación

1. Completar la configuración local descrita en el README.
2. Ejecutar `docker compose up --build -d`.
3. Verificar que los servicios `db`, `db-roles`, `migrate`, `redis`, `backend` y `frontend` estén saludables o hayan finalizado correctamente según su función.
4. Abrir `http://localhost:8080` y `http://localhost:8025`.

## Caso DEMO-01 — Registro, verificación y autenticación

1. Crear una cuenta con una dirección de correo sintética y una contraseña de al menos 12 caracteres.
2. Abrir el mensaje de verificación en Mailpit y utilizar el enlace.
3. Iniciar sesión con la cuenta verificada.

**Aceptación:** el usuario puede autenticarse; una cuenta no verificada no debe habilitar el acceso normal al expediente. El mensaje no debe revelar si una cuenta arbitraria existe.

## Caso DEMO-02 — Consentimiento de demostración

1. Iniciar sesión con la cuenta de prueba.
2. Revisar el aviso que la aplicación identifica como no aprobado para producción.
3. Aceptar expresamente el consentimiento de demostración.
4. Retirar el consentimiento y comprobar que el expediente deja de estar accesible; volver a otorgarlo para continuar la demostración.

**Aceptación:** el expediente requiere consentimiento activo. La interfaz debe mantener visible el aviso de uso exclusivo con datos sintéticos.

## Caso DEMO-03 — Perfil sintético elegible

Registrar, por ejemplo, estos datos ficticios:

| Campo | Valor de demostración |
|---|---|
| Fecha de nacimiento | 1971-01-01 (ajustar para mantener edad entre 40 y 69 años al ejecutar) |
| Sexo de referencia | Femenino |
| País | CO |
| Tabaquismo | Actual |
| Hipertensión | Sí, primaria |
| Diabetes | No |
| Enfermedad renal crónica | No |
| Antecedente cardiovascular | Ninguno registrado |

Guardar el perfil.

**Aceptación:** el perfil se conserva después de recargar. El formulario diferencia hipertensión primaria, secundaria y no determinada. El perfil no se presenta como verificado clínicamente.

## Caso DEMO-04 — Observaciones y unidades

Registrar con fecha actual o anterior:

| Observación | Valor sintético | Unidad |
|---|---:|---|
| Presión arterial sistólica | 140 | mmHg |
| Colesterol total | 212.7 | mg/dL |
| Colesterol HDL | 46.4 | mg/dL |

**Aceptación:** las observaciones aparecen en el historial con valor, unidad, fecha y procedencia atribuida. La aplicación no transforma silenciosamente el valor original registrado.

## Caso DEMO-05 — Cálculo SCORE2-PURE-CO

1. Ir al módulo de riesgo cardiovascular.
2. Confirmar que el sistema precargó PAS, colesterol total y HDL desde las observaciones más recientes; comprobar que las unidades sean correctas.
3. Declarar si existe uso actual de estatinas.
4. Calcular el riesgo.

**Aceptación:** la API valida nuevamente los criterios de elegibilidad; devuelve una estimación a 10 años, identificador, código y versión del modelo, variables utilizadas y factor de recalibración. La respuesta queda guardada en PostgreSQL y se añade al historial. La interfaz no presenta categorías ni recomendaciones terapéuticas automáticas.

## Caso DEMO-06 — Recuperación de historial y exportación

1. Recargar la página o cerrar sesión y volver a ingresar.
2. Confirmar que la última estimación aparece de nuevo.
3. Seleccionar una fila histórica con «Ver resultado».
4. Descargar el historial CSV.
5. Utilizar «Imprimir / Guardar PDF» y elegir «Guardar como PDF» en el diálogo del navegador.

**Aceptación:** el historial proviene de la API autenticada; la selección histórica muestra la instantánea guardada, no un nuevo cálculo. Los archivos exportados contienen las variables del cálculo y su versión.

## Casos negativos imprescindibles

| Caso | Resultado esperado |
|---|---|
| Consentimiento retirado | La API rechaza consulta/cálculo del expediente (403) |
| Edad fuera de 40–69 años | El cálculo se bloquea en interfaz y API |
| País distinto de CO | El cálculo se rechaza |
| Sexo de referencia no definido | El cálculo se rechaza |
| Sin hipertensión primaria declarada | El cálculo se rechaza |
| Diabetes declarada o no descartada | El cálculo se rechaza |
| Evento cardiovascular previo | El cálculo se rechaza como modelo de prevención primaria |
| PAS fuera de 90–200 mmHg | El motor rechaza la entrada |
| Colesterol total fuera de 115–347 mg/dL equivalentes | El motor rechaza la entrada |
| HDL igual o mayor que colesterol total | El motor rechaza la entrada |
| Petición sin autenticación | La API responde 401 |

Los rangos de PAS y colesterol total son límites de aplicación derivados de la población de referencia documentada; no son umbrales diagnósticos ni terapéuticos.

## Caso DEMO-07 — Aislamiento entre cuentas

1. Crear dos cuentas sintéticas distintas y registrar un perfil, observaciones y cálculo en la primera.
2. Cerrar sesión e ingresar con la segunda.
3. Consultar perfil, observaciones, eventos e historial de riesgo.

**Aceptación:** la segunda cuenta no puede consultar ni modificar registros de la primera. Repetir la verificación mediante las pruebas automatizadas RLS/API incluidas en `backend/tests/`.

## Límites que deben declararse durante la presentación

- Solo está implementado SCORE2-PURE-CO v1.0.0 para la población delimitada documentada. ASCVD/Pooled Cohort Equations y SCORE2-LAC no están habilitados en esta versión.
- El uso de estatinas se registra, pero no modifica matemáticamente el resultado.
- La enfermedad renal crónica y otros modificadores no se incorporan al cálculo.
- El resultado es una estimación poblacional experimental; no es diagnóstico ni recomendación terapéutica.
- Esta versión solo admite datos sintéticos y no está autorizada para uso asistencial o productivo.

### Recuperación de verificación de correo

Si el enlace de verificación vence (vigencia de 30 minutos), regrese a la pantalla de inicio de sesión, escriba el correo de la cuenta pendiente y seleccione **Reenviar verificación**. El sistema emite un enlace nuevo, invalida los enlaces anteriores y muestra una respuesta genérica que no revela si la cuenta existe. Abra el mensaje más reciente en Mailpit.

## Caso DEMO-08 — Condiciones declaradas y tendencias longitudinales

1. En el módulo «Condiciones de salud declaradas», agregar una condición sintética, indicar nombre, estado y fecha opcional de inicio.
2. Cambiar el estado de la condición (activa, resuelta o no especificado) y guardar.
3. Registrar al menos tres observaciones del mismo parámetro, con la misma unidad y fechas distintas.
4. Abrir «Tendencia de observaciones» y seleccionar ese parámetro.
5. Descargar el CSV de observaciones.

**Aceptación:** la condición aparece como autodeclarada, conserva su código y fecha, y el estado actualizado persiste al recargar. La gráfica presenta puntos y fechas de las observaciones, excluye unidades diferentes de la serie visible y no asigna etiquetas de mejoría/empeoramiento ni interpreta clínicamente la variación. El CSV incluye código, nombre del parámetro, valor, unidad, fecha y origen.

## Caso DEMO-09 — Autorización para modificar condiciones

1. Con la cuenta A, crear una condición sintética.
2. Ingresar con la cuenta B e intentar modificar el identificador de la condición de A mediante la API.
3. Volver con la cuenta A y cambiar el estado de su condición.

**Aceptación:** B recibe 404 para el identificador de A; A puede modificar su propia condición. La batería automatizada incorpora una prueba de esta separación de propietarios.


## Caso DEMO-10 — Procedencia de mediciones utilizadas en el cálculo

1. Con una cuenta sintética y consentimiento activo, registrar al menos una observación de presión sistólica, colesterol total y HDL.
2. Abrir el módulo SCORE2-PURE-CO. En cada variable, seleccionar una observación del expediente o «Introducir dato manualmente».
3. Para una variable desde observación, confirmar que el valor y la unidad aparecen bloqueados y que se muestra fecha y procedencia del registro.
4. Para una variable manual, introducir un valor y unidad para esa evaluación sin crear una observación nueva en el historial.
5. Calcular y consultar la instantánea del resultado.
6. Abrir el informe PDF y exportar el historial CSV.

**Aceptación:** si se selecciona una observación, la API recupera valor, unidad y fecha desde la base de datos usando el identificador y el titular autenticado; ignora valores/unidades de navegador para esa variable. No acepta observaciones archivadas, de otro usuario, de otro parámetro o con unidad incompatible. La instantánea guarda `measurement_sources` para PAS, colesterol total y HDL. El informe PDF y el CSV indican si cada medición fue manual o procedió de una observación, su fecha cuando aplica y su procedencia atribuida. La fuente no se presenta como verificada clínicamente.


## Caso DEMO-11 — Carga guiada de expediente sintético

1. Crear/verificar/iniciar sesión con una cuenta de demostración nueva.
2. Otorgar consentimiento solo para datos sintéticos.
3. En el expediente vacío, seleccionar «Cargar expediente sintético elegible».
4. Comprobar el perfil ficticio, la condición declarada y nueve observaciones en tres fechas.
5. En el módulo de evaluación, seleccionar las observaciones o mantener la opción de última observación compatible; revisar su etiqueta sintética.
6. Seleccionar explícitamente el uso actual de estatinas y ejecutar el cálculo.
7. Revisar la procedencia en resultado, CSV e informe PDF.

**Aceptación:** la carga solo se ofrece en desarrollo/test con datos sintéticos habilitados; exige consentimiento activo; no sobrescribe expedientes; el segundo intento devuelve 409; el cálculo se ejecuta solo mediante acción explícita del usuario y la procedencia sintética permanece visible. No introducir información real.
