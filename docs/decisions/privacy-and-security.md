# Decisión de arquitectura: privacidad, seguridad y protección de datos

| Control | Valor |
|---|---|
| Identificador | PR-DEC-PRV-001 |
| Versión | 1.0 |
| Fecha | 24 de noviembre de 2026 |
| Estado | Aprobado para demostración técnica; producción bloqueada |
| Alcance | Cuenta, autenticación, perfil, antecedentes y observaciones del Incremento 1 |

## 1. Clasificación de información

| Clase | Ejemplos | Tratamiento en el Incremento 1 |
|---|---|---|
| Datos personales de cuenta | Correo, UUID de cuenta, estado de verificación | Finalidades limitadas a creación y administración de cuenta, autenticación y seguridad. |
| Credenciales y secretos | Hash Argon2id, hash refresh, hash CSRF, hash de tokens de acción | Nunca se almacenan ni devuelven secretos en texto plano. |
| Datos personales sensibles | Fecha de nacimiento, perfil cardiovascular, condiciones, eventos y observaciones de salud | Tratamiento opcional, autorización explícita separada, acceso restringido y entorno de datos sintéticos. |
| Metadatos de auditoría | Actor, acción, tipo de recurso, resultado y fecha | Sin valores de laboratorio, notas clínicas, diagnósticos ni contenido de observaciones. |

Los datos relativos a la salud tienen carácter sensible conforme al artículo 5 de la Ley 1581 de 2012. Su tratamiento requiere analizar las reglas del artículo 6, la autorización previa, expresa e informada prevista en el artículo 9 y los derechos del titular del artículo 8, sin perjuicio de las excepciones legales aplicables a contextos distintos del producto personal. La aceptación de la cuenta no se utiliza como autorización de datos de salud.

## 2. Separación de avisos y autorizaciones

### 2.1 Aviso de cuenta

- Se presenta antes de crear la cuenta.
- Informa las finalidades de gestión de cuenta, autenticación, recuperación y seguridad.
- La aceptación se registra mediante `ConsentEvent.scope = account`.
- El registro conserva versión, hash SHA-256, finalidades, acción y fecha.
- No habilita acceso al expediente cardiovascular.

### 2.2 Aviso de datos de salud

- Se presenta después de autenticación y antes de habilitar el expediente.
- Informa que el dato de salud es sensible, que su entrega es opcional y que no se exige para crear la cuenta.
- Limita la finalidad del Incremento 1 al registro personal de perfil, antecedentes y observaciones.
- La autorización requiere acción afirmativa expresa; no se infiere del uso, silencio o aceptación del aviso de cuenta.
- Se registra mediante `ConsentEvent.scope = health`, con finalidad `personal_health_record`.
- La versión, texto y hash son independientes del aviso de cuenta.
- La retirada crea un evento inmutable `withdrawn` y bloquea endpoints de salud en solicitudes posteriores.

### 2.3 Efecto de la retirada

La retirada suspende la lectura, creación y modificación del expediente mediante la aplicación. No elimina automáticamente el historial almacenado. La supresión, conservación por obligación legal, bloqueo, anonimización o eliminación deben resolverse mediante un procedimiento de derechos del titular y una política de retención definida. Ese procedimiento no está implementado en el Incremento 1; por tanto, el entorno no se autoriza para datos reales.

## 3. Avisos de desarrollo

Los textos configurados en `.env.example` son avisos de demostración. No identifican un responsable real ni determinan proveedores, ubicación, retención o canales de derechos. No constituyen política ni aviso legal apto para producción.

La configuración de producción exige:

- responsable del tratamiento identificado y contacto real;
- política de tratamiento y avisos de cuenta y salud aprobados;
- finalidad y categorías de datos descritas de manera específica;
- mecanismo válido de autorización y constancia de su prueba;
- encargados, subencargados, ubicación y transferencias de datos documentados;
- procedimientos de consulta, actualización, rectificación, revocación y supresión;
- plazos de conservación y reglas de bloqueo/eliminación;
- canal y proceso de atención de titulares;
- plan de gestión de incidentes, seguridad y continuidad;
- análisis de finalidad prevista y evaluación regulatoria de software de salud.

La configuración bloquea el arranque productivo mientras no se activen las puertas explícitas de derechos, retención, encargados/ubicación, respuesta a incidentes, evaluación regulatoria de finalidad prevista, evaluación de seguridad, prueba de respaldo/recuperación y aprobación de liberación. Los indicadores de configuración no sustituyen la revisión jurídica ni la aprobación institucional.

## 4. Minimización y privacidad desde el diseño

- No se solicita número de documento, dirección física ni geolocalización.
- El registro está limitado a personas adultas y exige declaración de mayoría de edad.
- La fecha de nacimiento en el perfil es opcional.
- Los valores de observación se conservan con unidad, instante y origen de entrada.
- No hay carga de documentos, imágenes, PDF ni OCR en esta versión.
- No se habilita analítica publicitaria, perfilamiento comercial, envío a IA ni integración con terceros.
- No se almacenan tokens de acceso en `localStorage` o `sessionStorage`.
- El modo PWA sin conexión conserva únicamente el shell estático; se excluyen API, datos, cookies y tokens.

## 5. Controles de seguridad

| Área | Control implementado | Límite / validación pendiente |
|---|---|---|
| Contraseñas | Argon2id, 12-256 caracteres, parámetros de memoria/tiempo configurados | Prueba de carga y política de recuperación pendiente en integración. |
| Autenticación | Access JWT de 10 minutos; refresh opaco aleatorio de hasta 14 días, almacenado como hash y rotatorio | Revisión de threat model y pruebas dinámicas. |
| Cookies | Refresh HttpOnly, SameSite Lax, Secure obligatorio en producción | TLS y configuración real del dominio pendientes. |
| CSRF | Cookie y cabecera comparadas en tiempo constante; sesión autenticada vinculada por hash CSRF persistido | Prueba funcional completa con navegador y reverse proxy pendiente. |
| Tokens de acción | Hash SHA-256, propósito, expiración, consumo único | Enlaces llevan token en fragmento URL y la SPA remite por POST; no almacenar tokens en logs. |
| Rate limiting | Flask-Limiter con Redis en Docker Compose | Ajuste de límites según tráfico y abuso real pendiente. |
| Acceso a datos | Propiedad de usuario derivada del token, no de `user_id` del cliente | Prueba de IDOR en integración. |
| PostgreSQL RLS | `ENABLE` y `FORCE`; variable local `app.user_id`; rol aplicación `NOSUPERUSER NOBYPASSRLS` | Prueba con dos cuentas y rol real PostgreSQL pendiente. |
| Auditoría | Acción, recurso, actor, resultado y fecha; sin contenido clínico | Revisión de política de retención de logs pendiente. |
| Logs HTTP | Nginx y Gunicorn registran URI sin query string | Revisar cualquier agregador externo y APM antes de producción. |
| Headers | CSP restrictiva, X-Frame-Options DENY, nosniff, Referrer-Policy no-referrer | Prueba con navegador y revisión de subrecursos. |
| Caché | API `no-store`; service worker cachea solo shell estático | Inspección del almacenamiento del navegador. |
| Secretos | Variables `.env`, excluido de Git | Secret manager y rotación para producción. |

## 6. Aislamiento de datos por titular

Las tablas `consent_events`, `user_profiles`, `health_conditions`, `cardiovascular_events`, `observations` y `audit_events` están protegidas mediante Row-Level Security. La aplicación establece `app.user_id` como variable local a la transacción autenticada.

El backend se conecta con el rol `psiquikam_app`, creado con `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB` y `NOCREATEROLE`. El rol no debe sustituirse por `postgres` ni por un rol propietario con capacidad de eludir políticas. La migración crea las políticas y fuerza su aplicación a propietarios ordinarios de tabla.

La seguridad requiere prueba de integración sobre PostgreSQL real; la creación de tablas en SQLite no valida RLS.

## 7. Conservación y derechos del titular

El Incremento 1 no define el plazo legal/operativo de conservación ni implementa las operaciones de acceso, rectificación, actualización, supresión o portabilidad. Tampoco se ha definido si el expediente se conservaría después de retirar el consentimiento, durante cuánto tiempo ni con qué base legal. Estos puntos deben resolverse antes de producción.

La revocación técnica no sustituye la atención de una solicitud de supresión. La administración de la cuenta no incluye todavía un procedimiento automatizado de cierre definitivo, exportación o eliminación de todos los datos vinculados.

## 8. Regla de liberación

`APP_ENV=production` debe fallar al inicio si cualquiera de las siguientes condiciones no se cumple:

1. secretos aleatorios con longitud suficiente;
2. PostgreSQL mediante psycopg;
3. cookies Secure;
4. aviso y política formalmente aprobados y versionados;
5. responsable y contacto real;
6. responsable y contacto incluidos en ambos avisos;
7. flujo de derechos implementado y probado;
8. política de retención aprobada;
9. encargados, ubicación y transferencias aprobados;
10. respuesta a incidentes aprobada;
11. autorización formal de liberación;
12. almacenamiento sintético deshabilitado.

## 9. Referencias normativas

- Colombia. Ley Estatutaria 1581 de 2012, artículos 4-6, 8-12 y 17. https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981
- Colombia. Decreto 1377 de 2013, compilado en el Decreto 1074 de 2015, disposiciones sobre autorización, prueba, revocación/supresión, política y aviso de privacidad. https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=53646
- Superintendencia de Industria y Comercio. Tratamiento de datos sensibles relativos a la salud. https://sedeelectronica.sic.gov.co/publicaciones/boletin-juridico/concepto/tratamiento-de-datos-sensibles-relativos-la-salud
- Corte Constitucional. Sentencia C-748 de 2011, revisión del proyecto estatutario de protección de datos personales. https://www.corteconstitucional.gov.co/relatoria/2011/c-748-11.htm


## 5. Base normativa y criterios de cumplimiento

La Ley 1581 de 2012 clasifica los datos relativos a la salud como sensibles (artículo 5). El tratamiento está sometido a las condiciones del artículo 6; para el producto se adopta como regla de diseño la autorización explícita del titular, salvo que una excepción legal debidamente analizada resulte aplicable. El artículo 12 exige informar finalidades, carácter facultativo de la respuesta frente a datos sensibles, derechos del titular e identificación y contacto del responsable, y conservar prueba de la información suministrada. Los artículos 8 y 9 regulan los derechos del titular y la autorización previa e informada.

El artículo 2.2.2.25.2.3 del Decreto 1074 de 2015 (incorporación del artículo 6 del Decreto 1377 de 2013) exige informar que el titular no está obligado a autorizar el tratamiento de datos sensibles y comunicar de forma previa y explícita cuáles datos sensibles se tratarán y para qué finalidad, obteniendo consentimiento expreso.

La aceptación del aviso de cuenta no autoriza el tratamiento de datos de salud. El consentimiento de salud se implementa como una acción afirmativa, opcional, independiente y trazable. La revisión jurídica definitiva deberá definir si la arquitectura de cuenta y el expediente requieren avisos y autorizaciones adicionales, y aprobar texto, canales y pruebas de autorización para el responsable real.

La retirada de autorización y la solicitud de supresión son operaciones jurídicamente distintas. La retirada bloquea nuevas operaciones de salud en la aplicación; la conservación, bloqueo, supresión o anonimización deben resolverse conforme a la finalidad, deberes legales, política de retención, derechos y excepciones aplicables. No se presume una supresión automática ni una facultad de borrado irrestricto.

## 6. Puertas de liberación

La producción permanece bloqueada mientras no existan responsable y contacto definidos; política y avisos aprobados; inventario y contratos de encargados/subencargados; país y ubicación de alojamiento; reglas de transferencias internacionales, si aplican; finalidad y minimización; procedimiento de consultas y reclamos; gestión de revocatoria y solicitudes de supresión conforme a ley; política de retención, bloqueo y eliminación; respaldos y destrucción segura; gestión de incidentes y continuidad; evaluación de riesgos; pruebas de seguridad; y análisis regulatorio de la finalidad prevista del software.
