# Registro de evidencia y gobierno de modelos cardiovasculares

| Control | Valor |
|---|---|
| Identificador | PR-CLN-REG-001 |
| Versión | 1.3 |
| Fecha | 2 de diciembre de 2026 |
| Estado | SCORE2-PURE-CO v1.0.0 implementado solo para demostración experimental; calculadora abierta local con PREVENT, percentiles y OMS 2019 con finalidad educativa; nada aprobado para uso asistencial |

## 1. Finalidad y estado funcional de la versión 0.3.0-dev

La aplicación registra información cardiovascular declarada, observaciones longitudinales y una estimación experimental mediante `SCORE2-PURE-CO` (versión de implementación `1.0.0`). El cálculo se limita a la población técnica descrita en `docs/MOTOR_SCORE2_PURE_CO.md`; las entradas y el resultado se persisten con una instantánea versionada y se consultan mediante un historial propio del usuario autenticado.

Desde la versión 0.7.0-dev existe además una **calculadora abierta** (documentada en `docs/MOTOR_CALCULADORA_ABIERTA.md`): una vista pública, sin cuenta y sin envío de datos, que ejecuta en el navegador las ecuaciones PREVENT (AHA 2023), los percentiles de riesgo a 30 años y los gráficos OMS 2019, con validación numérica reproducible contra las fuentes publicadas. Su finalidad es educativa y comparativa; no forma parte del expediente, no persiste resultados y no habilita uso asistencial de ninguno de esos modelos.

La habilitación de software no equivale a validación clínica independiente ni a autorización asistencial. Esta versión es exclusivamente demostrativa y debe utilizar datos sintéticos. No diagnostica, no descarta eventos agudos, no prioriza pacientes, no asigna categorías terapéuticas, no prescribe ni modifica tratamientos. La ruta de revisión de antecedentes impide aplicar automáticamente el modelo de primer evento a expedientes con eventos cardiovasculares declarados; no es un diagnóstico ni una clasificación clínica.

## 2. Decisiones clínicas cerradas para la versión 0.3.0-dev

1. Existe un endpoint de cálculo experimental `POST /api/v1/me/risk-calculations` y un endpoint de historial `GET /api/v1/me/risk-calculations`. Ambos requieren autenticación y consentimiento activo de datos de salud; el servidor aplica la elegibilidad y persiste el resultado asociado al usuario autenticado.
2. El único motor de riesgo habilitado en la aplicación demostrativa es `SCORE2-PURE-CO` v1.0.0. Su presencia técnica no lo convierte en un producto clínicamente aprobado.
3. La prevención primaria y la revisión de antecedentes se separan por presencia de eventos cardiovasculares declarados; esta distinción es operativa y no adjudica diagnósticos.
4. Los modelos de primer evento no se aplicarán a personas con antecedentes cardiovasculares establecidos ni fuera de su población de desarrollo/validación.
5. La diabetes, la enfermedad renal, la hipertensión y otras condiciones declaradas deben evaluarse como criterios de elegibilidad y modificadores de ruta, no como equivalentes de un evento previo.
6. La prevención secundaria no se reducirá a un porcentaje de riesgo de primer evento. En el Incremento 1 se limitará al registro y seguimiento de antecedentes declarados.
7. Los registros de observaciones conservan valor, unidad, fecha y origen; no se interpretan, comparan con umbrales ni convierten automáticamente.
8. No se habilitan alertas clínicas automáticas, triaje, diagnósticos ni recomendaciones farmacológicas.

## 3. Registro de modelos y candidatos

| Modelo / fuente | Población y desenlace documentados | Variables y condiciones conocidas | Aplicación posible | Estado |
|---|---|---|---|---|
| SCORE2-PURE-CO v1.0.0, recalibrado para Colombia (IETS/PURE-Colombia) | La implementación restringe el cálculo a personas de 40–69 años, con hipertensión primaria declarada, sin diabetes ni ECV previa, país CO, sexo de referencia femenino/masculino y tabaquismo conocido. | El código implementa coeficientes SCORE2, transformación de región de alto riesgo y factores 0,75 (mujeres) y 0,61 (hombres); documenta límites técnicos y conserva snapshot/versionado. El uso de estatinas se registra, pero no altera matemáticamente el resultado. | Disponible en la aplicación para demostración con datos sintéticos; requiere revisión independiente del algoritmo, casos de referencia, validación clínica y aprobación antes de uso asistencial. | IMPLEMENTADO EN DEMO — NO APROBADO PARA USO ASISTENCIAL |
| NL-IHRS recalibrado para Colombia | Alternativa sin perfil lipídico para el contexto descrito por la GPC IETS. | Requiere identificar versión, factor de recalibración, variables, definición de desenlace y casos de referencia. | Alternativa condicionada cuando no se dispone de perfil lipídico. | NO HABILITADO |
| HEARTS OMS/OPS | Herramienta de estimación de riesgo en las Américas; la GPC IETS la reconoce como alternativa cuando no se dispone de perfil lipídico. | Se requiere fijar la herramienta/versión exacta, país, variables y reglas de interpretación. | Alternativa por contexto y disponibilidad de datos; no reemplaza la selección individual del modelo. | NO HABILITADO |
| SCORE2-LAC (2026) | Estimación a 10 años en personas de 40-69 años sin ECV previa ni diabetes. Recalibrado para cuatro regiones de riesgo de América Latina y el Caribe; validación externa en 11 cohortes de siete países, incluida la cohorte Fundación Santa Fe de Bogotá (Colombia). | Recalibración por riesgo regional, sexo y factores de riesgo. La publicación informa C-index agrupado de 0,740 (IC 95% 0,716-0,763). La región de Colombia, coeficientes/tabla, entradas, categorías y documentación suplementaria deben verificarse antes de implementación. | Candidato regional para prevención primaria en personas elegibles; no sustituye automáticamente la recomendación IETS para hipertensión primaria. | NO HABILITADO |
| Tablas OMS 2019 - Central Latin America, con laboratorio | Tablas para la región que incluye Colombia. Presentan paneles para personas con y sin diabetes. Estiman riesgo cardiovascular a 10 años según las tablas OMS. | Edad, sexo, tabaquismo, presión arterial sistólica y colesterol total; la tabla separa paneles con/sin diabetes. Implementación de los modelos Cox del artículo con recalibración cloglog por región (gráficos publicados) o país, año 2017, validada contra 201 casos de referencia Stata de los autores. | Calculadora abierta educativa; la región por defecto es América Latina central (Colombia). Uso asistencial requiere confirmación de recomendación local. | IMPLEMENTADO EN CALCULADORA ABIERTA (EDUCATIVO) — NO APROBADO PARA USO ASISTENCIAL |
| Tablas OMS 2019 - Central Latin America, sin laboratorio | Tabla regional para personas de Colombia y otros países de Centroamérica/Latinoamérica. | Edad, sexo, tabaquismo, presión arterial sistólica e IMC. No incluye perfil lipídico ni diabetes (limitación advertida en la interfaz). Implementación validada contra los mismos casos de referencia. | Alternativa educativa para escenarios de ausencia de laboratorio en la calculadora abierta. | IMPLEMENTADO EN CALCULADORA ABIERTA (EDUCATIVO) — NO APROBADO PARA USO ASISTENCIAL |
| PREVENT AHA (2024) | Desarrollado y validado en adultos de Estados Unidos de 30-79 años sin ASCVD ni insuficiencia cardíaca conocidas al inicio; estima CVD total y subtipos. | Modelo estadounidense. La transportabilidad a Colombia no se presume. Implementación local con coeficientes oficiales (erratum HbA1c 2026-10-14) validada numéricamente contra los casos publicados del paquete preventr; modelos base, UACR, HbA1c y completo. | Calculadora abierta educativa sin envío de datos. Uso poblacional local sigue requiriendo evaluación de transportabilidad y aprobación clínica. | IMPLEMENTADO EN CALCULADORA ABIERTA (EDUCATIVO) — NO APROBADO PARA USO ASISTENCIAL |
| Percentiles de riesgo PREVENT a 30 años (Khan Lab, 2025) | Distribuciones por edad (30-59) y sexo derivadas de la población de EE. UU. (NHANES) para riesgo ECV/ASCVD/HF a 30 años. | Comparación relativa con población de EE. UU.; no es calibración local. Tablas oficiales transcritas y verificadas. | Contexto interpretativo de la estimación PREVENT en la calculadora abierta. | IMPLEMENTADO EN CALCULADORA ABIERTA (EDUCATIVO) — NO APROBADO PARA USO ASISTENCIAL |
| SCORE2 / SCORE2-OP europeo | Modelos ESC destinados a poblaciones/regiones europeas y grupos de edad definidos por la guía. | Las calibraciones europeas no se trasladan automáticamente a Colombia. | Referencia metodológica; no utilizar tablas europeas directamente para estimar el riesgo de usuarios colombianos. | NO HABILITADO |

## 4. Criterios de elegibilidad y exclusión

- **Prevención primaria, sin diabetes ni ECV previa:** evaluar modelos regionales cuya población, desenlace y calibración correspondan. SCORE2-LAC es candidato para 40-69 años; la asignación de Colombia a una de sus cuatro regiones debe verificarse en el material suplementario antes de cualquier programación.
- **Hipertensión arterial primaria en Colombia:** la GPC IETS recomienda SCORE2-PURE como herramienta principal para adultos de 40-69 años. La GPC describe alternativas NL-IHRS recalibrado para Colombia o HEARTS de OMS/OPS cuando no se dispone de perfil lipídico; dichas alternativas requieren su propia ficha de especificación.
- **Diabetes:** SCORE2-LAC no se utilizará porque su población de validación externa excluyó diabetes. Las tablas OMS con laboratorio contienen panel diferenciado para personas con diabetes; cualquier uso debe confirmar elegibilidad y recomendación local.
- **ECV previa o antecedente cardiovascular establecido:** no se utilizará un modelo de primer evento para representar riesgo de recurrencia. Requiere diseño clínico secundario separado.
- **Edad fuera del rango aplicable:** no se extrapolará ni se interpolará fuera de la población autorizada sin evidencia y aprobación explícitas.
- **Pertenencia étnico-racial afrodescendiente:** la GPC IETS indica que el desempeño diferenciado de SCORE2-PURE no se conoce debido a ausencia de análisis estratificado; se documentará esta limitación.

## 5. Condiciones obligatorias para aprobar cualquier modelo

1. Identificación inequívoca del modelo, fuente primaria, publicación, versión y fecha.
2. Finalidad y desenlace: primer evento, ECV total, ASCVD, insuficiencia cardíaca o recurrencia, sin mezclar resultados.
3. Población de desarrollo y validación, país/región, edad, sexo, exclusiones y condiciones clínicas.
4. Horizonte temporal y definición del desenlace, incluidos componentes fatales/no fatales.
5. Variables obligatorias y opcionales, unidades, transformaciones, rangos y datos faltantes.
6. Ecuaciones, coeficientes o tablas obtenidos de fuente oficial íntegra y con uso permitido.
7. Calibración geográfica y temporal documentada; justificación del uso en Colombia.
8. Categorías y umbrales exactamente como los define la fuente aplicable.
9. Vectores de referencia independientes con datos de entrada, salida esperada y tolerancia definida.
10. Pruebas de límites, valores extremos, unidades, edades, diabetes, ECV previa y antecedentes discordantes.
11. Comparación de dos implementaciones independientes o contraste contra calculadora oficial de referencia, cuando exista.
12. Revisión y aprobación documentada por profesional competente en prevención cardiovascular.
13. Revisión de seguridad, privacidad, licencias, finalidad prevista y requisitos regulatorios.
14. Versionado del modelo y control de cambios; cualquier cambio de coeficientes, población o fuente invalida la aprobación anterior hasta repetir los controles afectados.

El estado de cada modelo se administrará como `draft`, `under_review`, `approved`, `deprecated` o `disabled`. Solo un modelo `approved`, con pruebas de referencia aprobadas y una versión desplegada explícitamente, podrá exponerse en una versión posterior.

## 6. Catálogo de observaciones - alcance técnico

| Código | Unidad admitida | Propósito del registro |
|---|---|---|
| `systolic_blood_pressure` | mmHg | Medición ingresada por el titular. |
| `diastolic_blood_pressure` | mmHg | Medición ingresada por el titular. |
| `body_weight` | kg | Medición antropométrica. |
| `body_height` | cm | Medición antropométrica. |
| `total_cholesterol` | mg/dL, mmol/L | Resultado transcrito. |
| `ldl_cholesterol` | mg/dL, mmol/L | Resultado transcrito. |
| `hdl_cholesterol` | mg/dL, mmol/L | Resultado transcrito. |
| `triglycerides` | mg/dL, mmol/L | Resultado transcrito. |
| `fasting_glucose` | mg/dL, mmol/L | Resultado transcrito. |
| `hba1c` | %, mmol/mol | Resultado transcrito. |
| `serum_creatinine` | mg/dL, umol/L | Resultado transcrito. |
| `egfr` | mL/min/1.73m2 | Resultado transcrito. |
| `urine_albumin_creatinine_ratio` | mg/g, mg/mmol | Resultado transcrito. |

La lista de unidades es un contrato de almacenamiento, no un conjunto de rangos de referencia ni de valores objetivo. No se ejecuta conversión de unidades ni comparación con valores clínicos de referencia.

## 7. Liberación clínica

El desarrollo de un algoritmo o la aprobación de pruebas de software no equivalen a validación clínica. Cada capacidad posterior requiere expediente de evidencia, revisión clínica, aprobación de privacidad y seguridad y evaluación regulatoria acorde con la finalidad prevista.

## 8. Fuentes

1. IETS. Guía de Práctica Clínica de Hipertensión Arterial Primaria, recomendaciones 40 y 41: https://herramientas.iets.org.co/guias/gpc_hta/ (consulta: 24-11-2026).
2. Sánchez-Vallejo CA et al. Development and external validation of the SCORE2 models in Latin America and the Caribbean (SCORE2-LAC). European Heart Journal. Publicado 29-08-2026. DOI: 10.1093/eurheartj/ehag698.
3. OMS. WHO cardiovascular disease risk charts, laboratory-based and non-laboratory-based, Central Latin America. Documentos de soporte del proyecto.
4. Khan SS et al. Development and Validation of the American Heart Association's PREVENT Equations. Circulation. 2024;149:430-449. DOI: 10.1161/CIRCULATIONAHA.123.067626.
5. Visseren FLJ et al. 2021 ESC Guidelines on cardiovascular disease prevention in clinical practice. European Heart Journal. 2021;42:3227-3337. DOI: 10.1093/eurheartj/ehab484.
