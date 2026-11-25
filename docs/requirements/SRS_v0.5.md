# Psiquikam Risk
## Especificación de Requisitos de Software (SRS)

| Control | Valor |
|---|---|
| Identificador | PR-SRS-001 |
| Versión | 0.5 |
| Fecha | 24 de noviembre de 2026 |
| Estado | Línea base documental y funcional del Incremento 1; integración de entorno pendiente |
| Producto | Psiquikam Risk |
| Repositorio previsto | `psiquikam/psiquikam-risk` |
| Arquitectura | React + TypeScript, Flask, PostgreSQL, Docker y PWA |
| Finalidad | Registro personal y seguimiento longitudinal de información cardiovascular |
| Uso previsto de esta versión | Demostración técnica con datos sintéticos; no apta para atención clínica |

## Control de cambios

| Versión | Fecha | Descripción |
|---|---|---|
| 0.1 | 24-11-2026 | Especificación y diseño preliminar de alcance amplio. |
| 0.2 | 24-11-2026 | Revisión de consistencia, reducción del alcance al expediente personal, separación de consentimientos, definición de límites clínicos y criterios de liberación. |
| 0.3 | 24-11-2026 | Validación de requisitos; separación de avisos de cuenta y salud; verificación por token de un solo uso mediante POST; cierre de controles de privacidad y seguridad; especificación del primer esqueleto ejecutable. |
| 0.4 | 24-11-2026 | Alineación de contrato OpenAPI con respuestas reales; precisión del registro de evidencia clínica; cierre de criterios del Incremento 1 y de puertas de liberación. |
| 0.5 | 24-11-2026 | Precisión de la procedencia declarada de antecedentes, eventos y observaciones; aclaración de que el origen no acredita validación profesional, documental ni clínica. |

## 1. Propósito

Este documento establece los requisitos verificables del primer incremento de Psiquikam Risk. La aplicación permite crear una cuenta personal, autenticar al titular, registrar las autorizaciones correspondientes al tratamiento de datos, administrar un perfil cardiovascular declarado y almacenar observaciones longitudinales.

El expediente personal constituye la base de información para futuras versiones. Los modelos de riesgo, las reglas de alertas, la biblioteca de conocimiento clínico y las funciones de asistencia automatizada permanecen fuera de la funcionalidad habilitada en esta versión.

## 2. Alcance del producto

### 2.1 Incluido en el Incremento 1

1. Registro de cuenta para personas adultas, con declaración expresa de mayoría de edad y aceptación del aviso de tratamiento de datos para la gestión de la cuenta.
2. Verificación del correo electrónico, inicio de sesión, renovación y cierre de sesión.
3. Contraseñas almacenadas mediante hash Argon2id.
4. Sesión de acceso de corta duración y token de renovación opaco, rotatorio y almacenado únicamente como hash.
5. Registro separado, opcional y explícito del consentimiento para el tratamiento de datos de salud.
6. Perfil cardiovascular individual con variables declaradas por el titular.
7. Registro de antecedentes y eventos cardiovasculares declarados, diferenciando el origen de la información.
8. Registro de observaciones de presión arterial, antropometría y laboratorio con valor, unidad original, fecha/hora y origen.
9. Consulta, ordenamiento y archivo lógico de observaciones.
10. Aislamiento de datos por usuario mediante autorización de aplicación y políticas PostgreSQL Row-Level Security (RLS).
11. Auditoría de operaciones sin incluir valores ni detalles clínicos en el contenido de auditoría.
12. PWA instalable con almacenamiento offline limitado al shell estático público.
13. Ejecución local con Docker Compose, PostgreSQL, Redis y Mailpit.

### 2.2 Excluido del Incremento 1

- Cálculo o visualización de porcentajes de riesgo cardiovascular.
- Diagnóstico, clasificación diagnóstica, predicción clínica o descarte de infarto, ACV, AIT o paro cardíaco.
- Alertas clínicas automatizadas, triaje o recomendación de atención a partir de umbrales.
- Inicio, suspensión, sustitución o ajuste de medicamentos o dosis.
- Asistente generativo, RAG, OCR o extracción automática de informes.
- Carga de documentos clínicos y almacenamiento de imágenes/PDF de laboratorio.
- Integración con dispositivos, wearables, aplicaciones de terceros o historias clínicas institucionales.
- Cálculos de recurrencia para prevención secundaria.
- Cuenta de cuidadores, perfiles familiares, profesionales asistenciales o administración clínica.
- Aplicaciones nativas Android/iOS independientes.
- Tratamiento de datos sanitarios reales, uso clínico autónomo o comercialización.

### 2.3 Principio de separación funcional y procedencia de los datos

El perfil, antecedentes, eventos y observaciones son registros declarados por el titular. Los campos `source` describen exclusivamente la procedencia que el titular atribuye al dato (por ejemplo, autodeclarado, informado como procedente de un profesional, transcrito de un informe o registrado desde un dispositivo). La selección de `clinician_reported`, `laboratory_report_transcribed` o `device_recorded` no acredita la identidad de un profesional, la autenticidad del documento, la integridad del dispositivo ni la veracidad o validez clínica del dato. El sistema no verifica de forma independiente tales atribuciones en el Incremento 1.

El almacenamiento no equivale a validar un diagnóstico, confirmar una enfermedad o determinar el riesgo clínico. La aplicación no transforma un valor aislado en una interpretación clínica.

## 3. Actores

| Actor | Descripción | Permisos en el Incremento 1 |
|---|---|---|
| Visitante | Persona que no ha creado o verificado una cuenta. | Consultar el aviso público, registrarse, verificar correo e iniciar recuperación de contraseña. |
| Titular | Persona adulta con cuenta verificada. | Administrar la sesión, aceptar o retirar el consentimiento de salud, consultar y modificar su perfil, registrar/consultar/archivar sus observaciones y registrar antecedentes propios. |
| Servicio de correo | Componente SMTP. | Entregar enlaces de verificación y recuperación; no recibe datos clínicos. |
| Administrador técnico | Operador de infraestructura. | Mantener la plataforma; no dispone de interfaz de consulta rutinaria de expedientes. |

No se implementan roles de profesional sanitario, cuidador o representante en el Incremento 1.

## 4. Supuestos y restricciones

- La población de referencia prevista es adulta y residente en Colombia; el registro exige declaración de mayoría de edad. La fecha de nacimiento del perfil, si se proporciona, se valida como correspondiente a una persona adulta.
- Se utiliza un único titular por cuenta.
- El correo electrónico es el identificador de cuenta; no se solicita número de documento, dirección domiciliaria ni geolocalización.
- La aceptación del aviso de tratamiento de datos para la cuenta y la autorización explícita para tratar datos de salud son finalidades separadas.
- La ausencia de consentimiento de salud no impide utilizar las funciones de cuenta que no requieren información sanitaria.
- La instancia de desarrollo solo debe operar con datos sintéticos.
- El aviso de privacidad de desarrollo es una fixture técnica y no es válido para producción.
- El despliegue de producción exige HTTPS, secretos aleatorios, responsable del tratamiento identificado, política y aviso aprobados, finalidades específicas, contacto de privacidad, proveedores y ubicación de datos definidos, contratos pertinentes, retención, procedimientos para derechos del titular y respuesta a incidentes.
- El SRS y la trazabilidad ADSO deben contrastarse con los resultados de aprendizaje y el instrumento oficial de evaluación del SENA.
- La autorización para datos de salud es independiente del aviso/aceptación de cuenta, es opcional y se registra con versión, finalidad, hash del texto y marca temporal.
- La retirada de autorización bloquea nuevas operaciones de salud desde la aplicación; no equivale a supresión automática ni resuelve por sí sola conservación, bloqueo o eliminación.
- La operación con datos reales queda prohibida hasta implementar y aprobar el procedimiento de derechos del titular, la política de retención, los encargados y ubicaciones, la gestión de incidentes y el aviso/política definitivos.
- Los modelos de riesgo permanecen deshabilitados; su habilitación exige revisión clínica, aprobación de la especificación matemática y resultados conformes a casos de referencia independientes.

## 5. Reglas de negocio

| ID | Regla |
|---|---|
| BR-001 | Solo una persona adulta puede crear una cuenta en este incremento. |
| BR-002 | La cuenta requiere verificación del correo antes de iniciar sesión. |
| BR-003 | El aviso de tratamiento de datos de cuenta se presenta y su aceptación expresa queda registrada con versión, finalidad, hash y fecha. |
| BR-004 | El tratamiento de información de salud es opcional y requiere un evento separado de autorización explícita. |
| BR-005 | Si el último evento de consentimiento de salud está retirado o no existe, los endpoints de perfil, antecedentes y observaciones responden con acceso denegado. |
| BR-006 | Cada registro de salud se asocia a un único titular y se consulta solo dentro del contexto autenticado de ese titular. |
| BR-007 | Los antecedentes, eventos y observaciones son declarados por el titular; el origen describe la procedencia atribuida por este y no es verificada de forma independiente. |
| BR-008 | La ruta `primary_prevention_tracking` o `cardiovascular_history_review` es una regla de navegación técnica, no un diagnóstico ni una categoría de riesgo. |
| BR-009 | La presencia de un evento cardiovascular declarado impide considerar automáticamente el expediente como ausencia de antecedentes para un futuro modelo de primer evento. |
| BR-010 | El valor y la unidad de una observación se almacenan como fueron ingresados; no se realizan conversiones implícitas en este incremento. |
| BR-011 | Un parámetro solo acepta las unidades enumeradas en el catálogo técnico. |
| BR-012 | Los eventos de auditoría no almacenan valores, diagnósticos, notas clínicas, unidades ni texto libre de observaciones. |
| BR-013 | La PWA no almacena expedientes, observaciones, cookies, tokens ni respuestas de API en caché local. |
| BR-014 | No existe endpoint de cálculo de riesgo ni de alerta clínica automática en este incremento. |
| BR-015 | Los datos sintéticos son obligatorios en pruebas, demos, capturas de pantalla y evidencias de evaluación. |
| BR-016 | La etiqueta de origen no constituye verificación de identidad profesional, autenticidad documental, integridad de dispositivo ni validación clínica. |

## 6. Requisitos funcionales

### 6.1 Cuenta y autenticación

| ID | Requisito | Prioridad | Criterio de aceptación |
|---|---|---|---|
| FR-ACC-001 | El sistema debe registrar una cuenta con correo normalizado, contraseña y declaración de mayoría de edad. | MUST | Rechaza correo inválido, declaración ausente o falsa y contraseña menor de 12 caracteres. |
| FR-ACC-002 | El sistema debe exigir aceptación explícita del aviso de tratamiento de datos de la cuenta. | MUST | La solicitud sin aceptación expresa responde 400 y no crea cuenta. |
| FR-ACC-003 | El sistema debe almacenar la contraseña como hash Argon2id. | MUST | No existe contraseña en texto plano en tablas, logs ni respuestas. |
| FR-ACC-004 | El sistema debe enviar enlace de verificación de correo de un solo uso y vigencia limitada. | MUST | Token aleatorio almacenado como hash; el enlace lo transporta en fragmento URL y el frontend lo remite mediante POST; vencido o consumido no se acepta. |
| FR-ACC-005 | El sistema debe permitir inicio de sesión solo a cuentas activas y verificadas. | MUST | Cuenta pendiente no obtiene token de acceso. |
| FR-ACC-006 | El sistema debe emitir token de acceso de corta duración y token de renovación opaco. | MUST | El token de acceso expira; el refresh se almacena como hash y rota al renovarse. |
| FR-ACC-007 | El sistema debe proteger la renovación y el cierre de sesión frente a CSRF. | MUST | Cookie de refresh HttpOnly y validación de token CSRF en cabecera. |
| FR-ACC-008 | El sistema debe permitir revocar una sesión individual y revocar todas las sesiones al restablecer contraseña. | MUST | La sesión revocada no obtiene renovación ni acceso a endpoints protegidos. |
| FR-ACC-009 | El sistema debe limitar intentos de autenticación y recuperación. | MUST | Se aplican límites por IP y endpoint mediante Flask-Limiter/Redis. |
| FR-ACC-010 | El sistema debe responder de forma no enumerativa a solicitudes de restablecimiento. | MUST | La respuesta pública no confirma si el correo existe. |

### 6.2 Consentimiento y privacidad

| ID | Requisito | Prioridad | Criterio de aceptación |
|---|---|---|---|
| FR-CON-001 | El sistema debe publicar separadamente versión, texto y hash del aviso de cuenta y del aviso de tratamiento de datos de salud. | MUST | GET `/api/v1/auth/privacy-notice` presenta el aviso de cuenta y GET `/api/v1/auth/health-data-notice` presenta el aviso de salud; ambos devuelven su propia versión y SHA-256. |
| FR-CON-002 | El sistema debe registrar por separado el consentimiento de la cuenta y el consentimiento de salud. | MUST | Los eventos quedan asociados a su ámbito (`account` o `health`), con avisos, versiones y hashes independientes. |
| FR-CON-003 | El consentimiento de salud debe ser explícito, opcional y limitado a la finalidad declarada. | MUST | La aceptación requiere casilla expresa; no se acepta por defecto ni por silencio. |
| FR-CON-004 | El titular debe poder retirar el consentimiento de salud. | MUST | El sistema registra retiro y bloquea el acceso a endpoints de salud. |
| FR-CON-005 | El sistema debe conservar versión, hash del aviso, finalidad, acción, ámbito y fecha del consentimiento. | MUST | Los eventos son consultables y no se sobrescriben. |
| FR-CON-006 | El sistema debe impedir operación de producción cuando el aviso no esté aprobado o falten datos obligatorios del responsable. | MUST | El servicio falla al iniciar si faltan controles de liberación. |

### 6.3 Perfil y antecedentes

| ID | Requisito | Prioridad | Criterio de aceptación |
|---|---|---|---|
| FR-PRO-001 | El titular debe consultar y actualizar su propio perfil cardiovascular. | MUST | El identificador del titular se deriva del token; no se acepta user_id enviado por el cliente. |
| FR-PRO-002 | El perfil debe permitir fecha de nacimiento, sexo para referencia futura, país y tabaquismo. | MUST | Campos opcionales se validan y no se infieren. |
| FR-PRO-003 | El perfil debe permitir declarar hipertensión, diabetes y enfermedad renal crónica. | MUST | Cada condición acepta sí, no o no informado. |
| FR-PRO-004 | El sistema debe permitir registrar antecedentes y eventos cardiovasculares declarados. | MUST | Se conserva tipo, fecha opcional, origen atribuido por el titular y detalle limitado; el origen no se verifica. |
| FR-PRO-005 | El sistema debe diferenciar ruta de seguimiento primaria y revisión por antecedente declarado. | MUST | La ruta se deriva del historial y se presenta como regla informativa, no diagnóstico. |
| FR-PRO-006 | El sistema debe permitir consultar condiciones declaradas. | MUST | Cada consulta aplica propiedad de usuario y consentimiento activo. |

### 6.4 Observaciones longitudinales

| ID | Requisito | Prioridad | Criterio de aceptación |
|---|---|---|---|
| FR-OBS-001 | El titular debe registrar una observación mediante código, valor, unidad, fecha/hora y origen. | MUST | Cada observación se asocia al titular autenticado; el origen indica una atribución del titular y no una comprobación de autenticidad. |
| FR-OBS-002 | El catálogo inicial debe incluir presión arterial, peso, talla, lípidos, glucosa, HbA1c, creatinina, TFGe y relación albúmina/creatinina. | MUST | El backend valida código y unidad contra el catálogo. |
| FR-OBS-003 | El sistema debe conservar unidad y valor originales sin conversión implícita. | MUST | La respuesta devuelve el mismo valor y unidad almacenados. |
| FR-OBS-004 | El sistema debe impedir valores no numéricos, negativos, superiores al límite técnico de 1.000.000 y fechas futuras. | MUST | El endpoint responde 400 con error por campo/regla. |
| FR-OBS-005 | El titular debe listar observaciones ordenadas por fecha descendente. | MUST | Solo se devuelven registros propios no archivados. |
| FR-OBS-006 | El titular debe archivar lógicamente una observación propia. | MUST | Se marca `archived_at`; no se devuelve en el listado ordinario. |

### 6.5 Auditoría y PWA

| ID | Requisito | Prioridad | Criterio de aceptación |
|---|---|---|---|
| FR-AUD-001 | El sistema debe registrar operaciones relevantes de cuenta, consentimiento, perfil, antecedentes y observaciones. | MUST | El registro incluye actor, acción, recurso, resultado y fecha, sin valor clínico. |
| FR-AUD-002 | El sistema debe impedir consulta cruzada de registros entre titulares en API y base de datos. | MUST | Las pruebas de propiedad y políticas RLS impiden el acceso. |
| FR-PWA-001 | La aplicación debe ofrecer manifiesto e iconos para instalación como PWA. | MUST | Auditoría de manifest y prueba de instalación en navegador compatible. |
| FR-PWA-002 | El modo sin conexión debe limitarse al shell estático. | MUST | No se cachean rutas API, datos de salud, cookies ni tokens. |
| FR-PWA-003 | La aplicación debe informar si el servicio de datos no está disponible sin simular éxito. | MUST | Los errores de red se presentan explícitamente. |

## 7. Requisitos no funcionales

| ID | Categoría | Requisito / criterio |
|---|---|---|
| NFR-SEC-001 | Seguridad | El backend usa Argon2id para credenciales y tokens opacos aleatorios de refresh. |
| NFR-SEC-002 | Seguridad | Access token de 10 minutos; refresh token rotatorio con vigencia configurable. |
| NFR-SEC-003 | Seguridad | Cookies HttpOnly/SameSite para refresh; Secure obligatorio en producción; CSRF por token doble. |
| NFR-SEC-004 | Seguridad | El rol de aplicación PostgreSQL será `NOSUPERUSER` y `NOBYPASSRLS`; RLS será ENABLE y FORCE en tablas de salud. |
| NFR-SEC-005 | Seguridad | Los secretos se inyectan por variables/secret manager; no se incluyen en Git ni logs. |
| NFR-SEC-006 | Seguridad | Respuestas de API no se almacenan en caché; el tamaño máximo de solicitud es 16 KiB en este incremento. |
| NFR-PRV-001 | Privacidad | La aceptación de tratamiento de datos de salud es separada y opcional respecto de las funciones de cuenta. |
| NFR-PRV-002 | Privacidad | No se habilitan analítica publicitaria, perfiles de terceros ni envío de datos clínicos a IA. |
| NFR-PRV-003 | Privacidad | Las pruebas y demostraciones usan datos sintéticos. |
| NFR-PRV-004 | Privacidad | El modo offline no persiste datos personales o sensibles. |
| NFR-PRV-005 | Privacidad | La liberación de producción depende de la aprobación del aviso, responsables, proveedores, alojamiento, retención, derechos, contratos y gestión de incidentes. |
| NFR-CLN-001 | Seguridad clínica | No se ejecutan cálculos de riesgo, diagnósticos, triaje ni alertas clínicas en el Incremento 1. |
| NFR-CLN-002 | Seguridad clínica | Las rutas derivadas de antecedentes declarados son informativas y no diagnósticas. |
| NFR-CLN-003 | Seguridad clínica | No se prescriben, suspenden ni modifican medicamentos o dosis. |
| NFR-DAT-001 | Calidad de datos | Las etiquetas de origen son metadatos declarativos no verificados; la interfaz debe evitar presentarlas como certificación profesional o documental. |
| NFR-REL-001 | Fiabilidad | El backend expone `/health/live` y `/health/ready`. |
| NFR-REL-002 | Fiabilidad | Las migraciones se ejecutan con Alembic antes de iniciar Gunicorn. |
| NFR-MNT-001 | Mantenibilidad | Dominio, API, persistencia y UI se mantienen separados. |
| NFR-MNT-002 | Mantenibilidad | Los cambios de esquema requieren una nueva revisión Alembic versionada. |
| NFR-TEST-001 | Pruebas | Las reglas de dominio y seguridad tienen pruebas unitarias automatizadas. |
| NFR-ACC-001 | Accesibilidad | Formularios tienen etiquetas; foco visible; contraste y uso por teclado se revisan en pruebas manuales. |
| NFR-PORT-001 | Portabilidad | Entorno reproducible mediante Docker Compose y PWA de mismo origen. |
| NFR-PERF-001 | Rendimiento | Objetivo posterior de respuesta API p95 < 500 ms en entorno de referencia; requiere medición, no se declara validado en este entorno. |

### 7.1 Procedencia declarada de la información

Los valores admitidos en los campos de origen (`self_reported`, `clinician_reported`, `manual`, `laboratory_report_transcribed` y `device_recorded`) se almacenan como declaraciones del titular. El sistema no autentica al profesional, no valida la firma o emisor de un informe, no se conecta al dispositivo ni comprueba su integridad. La interfaz y los informes deberán mostrar una leyenda equivalente a «procedencia declarada por el titular; no verificada por Psiquikam Risk».

## 8. Casos de uso

### UC-01. Crear cuenta y verificar correo

**Actor:** visitante.

**Precondiciones:** el aviso de tratamiento está disponible.

**Flujo principal:**
1. El visitante ingresa correo y contraseña.
2. Declara ser mayor de 18 años.
3. Consulta y acepta el aviso de tratamiento de datos para la gestión de la cuenta.
4. El sistema normaliza el correo, valida la contraseña y crea una cuenta pendiente de verificación.
5. El sistema registra la autorización de cuenta y envía un enlace de verificación de un solo uso.
6. El visitante abre el enlace seguro con token en fragmento URL (`#token=`); el frontend extrae el token y lo envía mediante POST. El sistema valida y consume el token de un solo uso, activa la cuenta y registra la verificación.

**Alternativas:** datos inválidos; correo ya existente con respuesta no enumerativa; falla de SMTP; token vencido o consumido.

**Postcondición:** cuenta activa tras verificación del correo.

### UC-02. Autenticarse y cerrar sesión

**Actor:** titular con cuenta activa.

**Flujo principal:** credenciales; verificación Argon2id; creación de sesión; entrega de access token; cookie refresh HttpOnly; renovación rotatoria; cierre de sesión con revocación.

**Postcondición:** sesión activa o revocada según la operación.

### UC-03. Otorgar o retirar consentimiento de salud

**Actor:** titular autenticado.

**Flujo principal:** consulta el texto y finalidades; acepta expresamente o retira la autorización; el sistema conserva evento inmutable con ámbito, versión, hash, finalidad y fecha.

**Alternativa:** sin consentimiento activo, endpoints de perfil y observaciones permanecen bloqueados.

### UC-04. Crear o actualizar perfil

**Actor:** titular con consentimiento de salud activo.

**Flujo principal:** ingresa campos opcionales; el servidor valida tipos, fecha y categorías; persiste el perfil propio; registra auditoría sin valores clínicos.

### UC-05. Registrar antecedente cardiovascular

**Actor:** titular con consentimiento de salud activo.

**Flujo principal:** selecciona tipo, fecha opcional, fuente y detalle; el servidor valida catálogo; almacena como información declarada; deriva una ruta de revisión para impedir que un futuro modelo de primer evento ignore el antecedente.

### UC-06. Registrar observación

**Actor:** titular con consentimiento de salud activo.

**Flujo principal:** selecciona parámetro, valor, unidad, fecha/hora y origen; el servidor valida catálogo/unidad/rango técnico; persiste sin conversión ni interpretación; retorna identificador.

### UC-07. Consultar y archivar observaciones

**Actor:** titular con consentimiento de salud activo.

**Flujo principal:** consulta registros propios ordenados por fecha y archiva uno propio.

## 9. Modelo de información

| Entidad | Propósito | Datos principales | Clasificación |
|---|---|---|---|
| User | Identidad de cuenta | UUID, correo, hash de contraseña, estado, verificación | Personal |
| AuthSession | Control de sesión | UUID, usuario, hash refresh, hash CSRF, expiración, revocación | Seguridad |
| EmailActionToken | Verificación y recuperación | Hash de token, propósito, expiración, consumo | Seguridad |
| ConsentEvent | Evidencia de autorizaciones | Ámbito, acción, versión, finalidades, explicitud, hash, fecha | Privacidad |
| UserProfile | Perfil individual | Fecha de nacimiento, referencia de sexo, país, tabaquismo, condiciones declaradas | Sensible |
| HealthCondition | Condiciones declaradas | Código, nombre, estado, origen y fecha de inicio | Sensible |
| CardiovascularEvent | Antecedentes cardiovasculares | Tipo, fecha, origen y detalle declarado | Sensible |
| Observation | Registro longitudinal | Código, valor, unidad, fecha, origen y archivo lógico | Sensible |
| AuditEvent | Trazabilidad | Actor, acción, recurso, resultado, fecha y metadatos seguros | Personal/seguridad |

## 10. Arquitectura

- **Frontend:** React + TypeScript + Vite. PWA instalable servida por Nginx.
- **Backend:** Flask como monolito modular; SQLAlchemy 2 para persistencia; Alembic para migraciones; Gunicorn como servidor WSGI.
- **Base de datos:** PostgreSQL. El backend conecta con rol sin privilegios de superusuario ni `BYPASSRLS`.
- **RLS:** políticas de aislamiento por `user_id` con `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`. El backend establece `app.user_id` como variable local a la transacción autenticada.
- **Sesiones:** access token firmado de corta duración en memoria del frontend; refresh token opaco rotatorio en cookie HttpOnly; CSRF doble.
- **Correo:** SMTP; Mailpit solo para desarrollo local.
- **Infraestructura:** Docker Compose; Redis para límites de solicitud; PostgreSQL persistente.

## 11. Contrato de API

| Método | Ruta | Propósito | Protección |
|---|---|---|---|
| GET | `/api/v1/auth/privacy-notice` | Obtener aviso y versión | Pública |
| POST | `/api/v1/auth/register` | Crear cuenta y registrar aviso de cuenta | Pública + rate limit |
| POST | `/api/v1/auth/verify-email` | Verificar correo por token de un uso enviado desde fragmento URL | Token de acción |
| GET | `/api/v1/auth/health-data-notice` | Obtener aviso opcional de datos de salud y versión | Pública |
| POST | `/api/v1/auth/login` | Autenticar | Pública + rate limit |
| POST | `/api/v1/auth/refresh` | Rotar refresh y emitir access token | Cookie + CSRF |
| POST | `/api/v1/auth/logout` | Revocar sesión | Bearer + CSRF |
| POST | `/api/v1/auth/request-password-reset` | Solicitar enlace | Pública + rate limit |
| POST | `/api/v1/auth/reset-password` | Restablecer contraseña | Token de acción + rate limit |
| GET | `/api/v1/me` | Consultar identidad autenticada | Bearer |
| GET/POST | `/api/v1/me/consents` | Consultar/registrar consentimiento de salud | Bearer |
| GET/PUT | `/api/v1/me/profile` | Consultar/actualizar perfil | Bearer + consentimiento salud |
| GET/POST | `/api/v1/me/events` | Consultar/registrar eventos | Bearer + consentimiento salud |
| GET/POST | `/api/v1/me/conditions` | Consultar/registrar condiciones | Bearer + consentimiento salud |
| GET/POST | `/api/v1/me/observations` | Consultar/registrar observaciones | Bearer + consentimiento salud |
| DELETE | `/api/v1/me/observations/{id}` | Archivar observación | Bearer + consentimiento salud |

No se publica ninguna ruta `/risk-assessments`, `/risk-models`, `/alerts`, `/triage` ni `/prescriptions` en esta versión.

## 12. Criterios de aceptación del incremento

1. Registro con correo normalizado, contraseña de política mínima, declaración de mayoría de edad y aceptación del aviso de cuenta.
2. Los avisos de cuenta y de salud tienen versiones y hashes independientes; la autorización de salud permanece opcional.
3. Verificación de correo mediante token de un uso en POST; el token no se envía en la solicitud GET ni se escribe en logs de acceso. Las cuentas no verificadas no inician sesión.
4. Inicio/cierre/renovación de sesión; rotación y revocación de refresh; validación CSRF vinculada al hash almacenado de la sesión.
5. Consentimiento de salud opcional y separado del consentimiento de cuenta.
6. Endpoints de salud bloqueados sin consentimiento activo.
7. Perfil y antecedentes solo son visibles para su titular.
8. Observación con valor, unidad y fecha originales; no hay conversión automática.
9. El rol de aplicación PostgreSQL no es superusuario ni tiene `BYPASSRLS`.
10. RLS se encuentra forzado en las tablas de salud y auditoría.
11. La PWA cachea únicamente el shell estático.
12. No existe código de cálculo de riesgo ni motor de alertas clínicas.
13. Las pruebas unitarias disponibles pasan; las pruebas de integración PostgreSQL/Docker, build frontend y navegador se ejecutan antes de aceptar el despliegue.

## 13. Mapeo con competencias ADSO

| Competencia | Evidencia técnica del proyecto |
|---|---|
| Implementar la solución de software de acuerdo con los requisitos de operación y modelos de referencia | Docker Compose, Dockerfiles, migraciones Alembic, backend Flask, PWA React y manual de despliegue. |
| Controlar la calidad del servicio de software de acuerdo con los estándares técnicos | Plan de pruebas, pruebas unitarias, CI, validaciones de dominio, pruebas de migración/RLS e informe de defectos. |
| Establecer requisitos de la solución de software de acuerdo con estándares y procedimiento técnico | Este SRS, requisitos funcionales/no funcionales, historias y criterios de aceptación. |
| Estructurar propuesta técnica de servicio de tecnología de la información según requisitos técnicos y normativa | Alcance, arquitectura, decisiones de seguridad, privacidad, cronograma y riesgos. |
| Utilizar herramientas informáticas de acuerdo con las necesidades de manejo de información | Git, GitHub, Python, TypeScript, PostgreSQL, Docker, CSV, OpenAPI y documentos técnicos. |
| Evaluar requisitos de la solución de software de acuerdo con metodologías de análisis y estándares | Reglas de negocio, escenarios de aceptación, revisión de elegibilidad y matriz de trazabilidad. |
| Diseñar la solución de software de acuerdo con procedimientos y requisitos técnicos | Arquitectura, modelo de datos, contrato OpenAPI, diagramas y decisiones de diseño. |

## 14. Riesgos y límites de la versión

| Riesgo | Control |
|---|---|
| La finalidad de producción puede ser considerada software dispositivo médico según finalidad y funciones futuras. | Evaluación regulatoria de finalidad prevista antes de liberación. |
| El aviso de desarrollo no satisface requisitos legales de producción. | Bloqueo de startup en producción si no está aprobado y versionado. |
| RLS es eludido por superusuario o rol `BYPASSRLS`. | Rol `psiquikam_app` creado como `NOSUPERUSER NOBYPASSRLS`; no usar el rol administrador en el backend. |
| Fuga de datos entre titulares. | Filtro de propiedad en API, RLS forzado, pruebas negativas y revisión de permisos. |
| Modelo clínico inaplicable o mal implementado. | Ningún cálculo en esta versión; posterior aprobación de modelo y vectores de referencia. |
| Interpretación de datos declarados como diagnósticos. | Etiquetas de origen y texto explícito de no diagnóstico. |
| Persistencia offline de datos sensibles. | Service worker restringido a shell estático; API excluida del caché. |
| Alcance funcional excesivo. | Incrementos separados; documentación de diferidos. |

## 15. Estado de liberación

`0.1.0-dev` es un esqueleto técnico para pruebas con datos sintéticos. La aceptación académica de los artefactos no equivale a autorización para tratar datos de salud reales. No se autoriza el tratamiento de datos sanitarios reales, la atención clínica, el uso autónomo ni la comercialización. La aceptación de este SRS como evidencia académica no equivale a validación clínica, certificación de seguridad o autorización regulatoria. La ruta de producción permanece bloqueada hasta que se implementen y aprueben el flujo de derechos del titular, la política de retención, la relación con encargados y ubicación de datos, y el plan de respuesta a incidentes.

## 16. Referencias normativas y científicas

1. Colombia. Ley Estatutaria 1581 de 2012, especialmente artículos 4 a 6, 8 a 12 y 17. Gestor Normativo de Función Pública: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981
2. Superintendencia de Industria y Comercio. Tratamiento de datos sensibles relativos a la salud. https://sedeelectronica.sic.gov.co/publicaciones/boletin-juridico/concepto/tratamiento-de-datos-sensibles-relativos-la-salud
3. IETS. Guía de Práctica Clínica - Hipertensión Arterial Primaria. Recomendaciones 40 y 41 sobre estimación de riesgo cardiovascular en Colombia. https://herramientas.iets.org.co/guias/gpc_hta/
4. Sánchez-Vallejo CA et al. Development and external validation of the SCORE2 models in Latin America and the Caribbean (SCORE2-LAC). European Heart Journal. 2026; DOI: 10.1093/eurheartj/ehag698.
5. World Health Organization. WHO cardiovascular disease risk charts, laboratory-based and non-laboratory-based, Central Latin America. Documentos de soporte del proyecto.
