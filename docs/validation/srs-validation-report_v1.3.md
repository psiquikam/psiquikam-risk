# Informe de validación de la Especificación de Requisitos de Software

| Control | Valor |
|---|---|
| Identificador | PR-VAL-SRS-001 |
| Versión del informe | 1.3 |
| Fecha | 24 de noviembre de 2026 |
| Documento revisado | PR-SRS-001, versión 0.5 |
| Línea base resultante | PR-SRS-001, versión 0.5 |
| Estado | Validación documental completada; validación de integración pendiente |

## 1. Objeto

Evaluar consistencia, verificabilidad, trazabilidad, alcance, privacidad, seguridad de la información y límites de seguridad clínica de la especificación de Psiquikam Risk antes de aceptar el Incremento 1 como demostración técnica.

## 2. Método

La validación comprende:

1. Inspección de requisitos funcionales, no funcionales, reglas de negocio, casos de uso, entidades, matriz de trazabilidad y contrato OpenAPI.
2. Contraste de requisitos con módulos Flask, modelos SQLAlchemy, migraciones Alembic y componentes React/PWA.
3. Revisión de la separación entre datos de cuenta y datos sensibles de salud.
4. Revisión de autenticación, rotación de refresh tokens, CSRF, limitación de intentos, aislamiento por titular, Row-Level Security (RLS), caché PWA y auditoría.
5. Contraste del alcance clínico con la guía IETS de hipertensión arterial, las tablas OMS para Central Latin America y las fuentes candidatas documentadas.
6. Ejecución de pruebas unitarias disponibles y validadores estructurales de artefactos.
7. Identificación explícita de pruebas no ejecutadas por ausencia de infraestructura o dependencias.

## 3. Hallazgos y acciones correctivas

| ID | Hallazgo | Riesgo | Acción incorporada | Estado |
|---|---|---|---|---|
| VAL-001 | Avisos de cuenta y de salud compartían versión y contenido. | Autorización de finalidad sensible insuficientemente diferenciada. | Avisos, versiones, hashes y eventos separados por ámbito. | CORREGIDO EN DISEÑO Y CÓDIGO |
| VAL-002 | Verificación de correo utilizaba token en query de solicitud GET. | Exposición del token en logs e historial. | Token en fragmento URL; consumo único mediante POST; logs de acceso sin query string. | CORREGIDO EN CÓDIGO; INTEGRACIÓN PENDIENTE |
| VAL-003 | CSRF no estaba vinculado a la sesión en servidor. | Solicitud autenticada por cookie susceptible de falsificación. | Comparación de cookie/cabecera y hash CSRF persistido en sesión. | CORREGIDO EN CÓDIGO; PRUEBA DE NAVEGADOR PENDIENTE |
| VAL-004 | Retiro de consentimiento podía confundirse con supresión. | Pérdida de claridad sobre conservación y derechos. | La retirada bloquea el acceso al expediente; supresión se define como procedimiento independiente. | CORREGIDO DOCUMENTALMENTE; FLUJO DE DERECHOS PENDIENTE |
| VAL-005 | No estaban cerradas condiciones mínimas de liberación. | Despliegue con política, derechos o responsables sin definir. | Puertas de liberación para responsable, avisos, derechos, retención, encargados, incidentes, revisión regulatoria, seguridad y recuperación. | CORREGIDO EN CONFIGURACIÓN; APROBACIONES PENDIENTES |
| VAL-006 | RLS podía eludirse mediante rol superusuario o `BYPASSRLS`. | Acceso cruzado entre titulares. | Rol `psiquikam_app` con `NOSUPERUSER`, `NOBYPASSRLS`; `ENABLE` y `FORCE ROW LEVEL SECURITY`. | IMPLEMENTADO; PRUEBA POSTGRESQL PENDIENTE |
| VAL-007 | Modelos de riesgo carecían de matriz formal de elegibilidad y desenlace. | Aplicar un modelo a población o finalidad incorrecta. | Registro de modelos con población, desenlace, exclusiones y condiciones de aprobación. Ningún modelo habilitado. | CORREGIDO DOCUMENTALMENTE |
| VAL-008 | Las pruebas unitarias podían confundirse con integración real. | Sobreestimar el grado de verificación. | Plan separa pruebas ejecutadas, omitidas y no ejecutadas; CI define PostgreSQL/RLS, migración y build. | CORREGIDO DOCUMENTALMENTE Y EN CI |
| VAL-009 | No se habían definido retención, supresión, proveedores, ubicación ni incidentes. | Incumplimiento de deberes de información, seguridad y atención de titulares. | Todos se mantienen como bloqueos de producción explícitos. | PENDIENTE DE APROBACIÓN INSTITUCIONAL |
| VAL-010 | Contrato OpenAPI y respuesta `ProfileOutput` podían contradecir `additionalProperties`. | Clientes generados podían rechazar respuestas válidas. | `ProfileOutput` declara propiedades propias y no hereda las restricciones del esquema de entrada. | CORREGIDO EN CONTRATO |
| VAL-011 | El contrato de observación no reflejaba el valor decimal serializado como texto. | Desacuerdo entre API, esquema y cliente. | `Observation.value` documentado como cadena decimal. | CORREGIDO EN CONTRATO |
| VAL-012 | La prueba de escritura cruzada RLS capturaba una excepción genérica. | Un error distinto de la violación RLS podía producir falso positivo. | La prueba exige `DBAPIError` y SQLSTATE PostgreSQL `42501`. | CORREGIDO EN PRUEBA; EJECUCIÓN POSTGRESQL PENDIENTE |
| VAL-013 | Las etiquetas `clinician_reported`, `laboratory_report_transcribed` y `device_recorded` podían interpretarse como verificación independiente de la fuente. | Confundir la procedencia declarada con autenticidad, validación profesional o calidad clínica. | El SRS y el diccionario de datos precisan que el origen es una atribución del titular no verificada; la interfaz debe mostrarlo. | CORREGIDO EN SRS, CONTRATO OPENAPI Y UI; BUILD Y PRUEBA DE NAVEGADOR PENDIENTES |

## 4. Decisiones clínicas validadas para el Incremento 1

1. El incremento no estima riesgo, no diagnostica, no descarta eventos agudos, no emite alertas clínicas automáticas, no hace triaje, no prescribe ni modifica tratamientos.
2. La información del perfil, condiciones y eventos se registra como declarada por el titular; no constituye diagnóstico verificado.
3. La procedencia de condiciones, eventos y observaciones es una atribución del titular y no constituye verificación independiente. La ruta de revisión de antecedentes sirve exclusivamente para no aplicar en el futuro un modelo de primer evento sin comprobar elegibilidad. No equivale a prevención secundaria clínicamente validada.
4. No se habilita algoritmo alguno hasta documentar fuente, población, desenlace, región, variables, unidades, coeficientes/tablas, reglas de elegibilidad, vectores de referencia y aprobación profesional.
5. La GPC IETS para hipertensión primaria reconoce SCORE2-PURE recalibrado para Colombia como herramienta principal para adultos de 40 a 69 años y contempla NL-IHRS recalibrado o HEARTS como alternativas cuando no se dispone de perfil lipídico. Las entradas y coeficientes completos deben verificarse en las fuentes de especificación antes de programar.
6. SCORE2-LAC 2026 es candidato para personas de 40 a 69 años sin ECV previa ni diabetes. La región de riesgo aplicable a Colombia y los parámetros completos deben verificarse en el material suplementario antes de cualquier habilitación.
7. Las tablas OMS para Central Latin America identifican expresamente a Colombia. La tabla de laboratorio distingue paneles con y sin diabetes; la tabla no laboratorial emplea IMC y no se considerará equivalente a la versión de laboratorio.
8. Los modelos AHA PREVENT y las tablas SCORE2 europeas no se trasladarán directamente a Colombia sin análisis de transportabilidad y aprobación.

## 5. Decisiones de privacidad y seguridad validadas

- Los datos relativos a la salud son datos sensibles conforme al artículo 5 de la Ley 1581 de 2012. La autorización y las excepciones deben analizarse conforme al artículo 6, junto con los artículos 8 a 12 y 17.
- Para el tratamiento de datos sensibles, el titular debe ser informado de que no está obligado a autorizarlo, debe identificarse la categoría de dato y su finalidad, y debe obtenerse autorización explícita cuando corresponda. El artículo 2.2.2.25.2.3 del Decreto 1074 de 2015 recoge estas exigencias en el régimen reglamentario.
- La aceptación del aviso de cuenta no habilita el expediente de salud. La autorización para el expediente es opcional, separada, expresa, versionada y con finalidades delimitadas.
- La retirada bloquea operaciones de salud posteriores. No implica por sí misma eliminación ni resuelve la retención legal/operativa.
- La PWA conserva únicamente recursos públicos de interfaz; no almacena información de salud, respuestas API ni tokens en caché o almacenamiento web.
- Las políticas RLS protegen las tablas personales. El backend debe operar con rol no privilegiado y definir contexto del titular en la transacción.
- Los datos reales permanecen prohibidos en el entorno de demostración. La configuración de producción falla si no se aprueban las puertas de privacidad, regulación y seguridad.

## 6. Resultado de revisión por atributo

| Atributo | Resultado | Evidencia |
|---|---|---|
| Completitud del alcance Incremento 1 | ACEPTABLE | SRS v0.5, secciones 2 y 3 |
| Separación de finalidades | ACEPTABLE PARA DEMOSTRACIÓN | Avisos independientes y eventos por ámbito |
| Verificabilidad de requisitos | ACEPTABLE A NIVEL DOCUMENTAL | Requisitos, criterios y plan de pruebas |
| Trazabilidad | DEFINIDA | Matriz requisito-prueba-competencia-artefacto |
| Autenticación y protección de sesión | IMPLEMENTADA PARCIALMENTE | Argon2id, JWT de acceso, refresh rotatorio, cookies y CSRF |
| Aislamiento entre titulares | DISEÑADO E IMPLEMENTADO EN MIGRACIÓN | Rol restringido y RLS; prueba PostgreSQL pendiente |
| Privacidad para producción | NO APROBADA | Avisos de desarrollo, derechos y retención pendientes |
| Seguridad clínica | CONFORME AL LÍMITE DEL INCREMENTO | Sin cálculo, alerta clínica, triaje o prescripción |
| Despliegue reproducible | CONFIGURADO; NO EJECUTADO | Docker Compose, healthchecks, migración y manual |
| Integridad documental OpenAPI | VALIDADA ESTRUCTURALMENTE | Rutas, referencias locales, esquemas y exclusiones |

## 7. Resultado de pruebas técnicas

| Actividad | Estado | Resultado |
|---|---|---|
| Compilación sintáctica de módulos Python | EJECUTADO | Sin errores |
| Pytest backend | EJECUTADO | 25 aprobadas; 3 omitidas por ausencia de `TEST_DATABASE_URL` |
| Validador de artefactos | EJECUTADO | OpenAPI, referencias, rutas, Compose, rol de aplicación, RLS, PWA y secretos validados |
| Sintaxis de scripts shell | EJECUTADO | Sin errores |
| Migración Alembic sobre PostgreSQL | NO EJECUTADO LOCALMENTE | PostgreSQL/Docker no disponibles |
| Prueba RLS con dos titulares | NO EJECUTADO LOCALMENTE | Prueba incluida en CI; requiere `TEST_DATABASE_URL` |
| API HTTP con ciclo de correo | NO EJECUTADO | Requiere Flask, Redis y Mailpit en contenedores |
| Build TypeScript/Vite | NO EJECUTADO LOCALMENTE | Dependencias NPM no instaladas en el entorno de construcción; build definido en CI |
| Navegador/PWA | NO EJECUTADO | Requiere navegador y servidor desplegado |
| Docker Compose end-to-end | NO EJECUTADO LOCALMENTE | Docker Engine no disponible |

El resultado de pruebas locales no constituye aceptación integral del incremento. El workflow de CI define la ejecución pendiente sobre PostgreSQL 18, creación del rol restringido, migraciones, pruebas RLS, build frontend y validación de infraestructura. La aprobación depende de que esas ejecuciones finalicen sin fallos y de la revisión de navegador correspondiente.

## 8. Decisión de validación

La especificación PR-SRS-001, versión 0.5, se acepta como línea base documental para continuar la construcción del Incremento 1 en un entorno de demostración con datos sintéticos. La validación documental no equivale a aprobación de integración, producción, tratamiento de datos de salud reales, validación clínica, certificación de seguridad o autorización regulatoria.

La aceptación técnica del incremento requiere completar las pruebas PostgreSQL/RLS, migraciones, flujo de correo y autenticación, build frontend, inicio Docker Compose, healthchecks y escenarios de navegador. La liberación productiva permanece bloqueada hasta cerrar todas las puertas REL-G01 a REL-G17 aplicables.

## 9. Referencias

1. Colombia. Ley Estatutaria 1581 de 2012, artículos 5, 6, 8-12 y 17. https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981
2. Colombia. Decreto 1074 de 2015, artículo 2.2.2.25.2.3 y disposiciones concordantes sobre tratamiento de datos sensibles. https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=76608
3. IETS. Guía de Práctica Clínica de Hipertensión Arterial Primaria, recomendaciones 40 y 41. https://herramientas.iets.org.co/guias/gpc_hta/
4. Sánchez-Vallejo CA et al. SCORE2-LAC. European Heart Journal. 2026. DOI: 10.1093/eurheartj/ehag698.
5. OMS. WHO cardiovascular disease risk charts, Central Latin America, tablas con laboratorio y sin laboratorio. Documentos soporte del proyecto.
6. Khan SS et al. PREVENT Equations. Circulation. 2024;149:430-449. DOI: 10.1161/CIRCULATIONAHA.123.067626.
