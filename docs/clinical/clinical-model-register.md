# Registro de evidencia y gobierno de modelos cardiovasculares

| Control | Valor |
|---|---|
| Identificador | PR-CLN-REG-001 |
| Versión | 1.1 |
| Fecha | 24 de noviembre de 2026 |
| Estado | Modelos candidatos; ninguno habilitado |

## 1. Finalidad clínica del Incremento 1

El Incremento 1 almacena información cardiovascular declarada y observaciones longitudinales. No estima riesgo, no diagnostica, no descarta eventos agudos, no prioriza pacientes, no prescribe ni modifica tratamientos. La ruta de revisión de antecedentes impide que una futura ecuación de primer evento se aplique automáticamente a un expediente con eventos cardiovasculares declarados. Esa ruta no es un diagnóstico ni una clasificación de riesgo.

## 2. Decisiones clínicas cerradas para el Incremento 1

1. No existe algoritmo de riesgo cardiovascular activo ni endpoint de cálculo.
2. La prevención primaria y la revisión de antecedentes se separan por presencia de eventos cardiovasculares declarados; esta distinción es operativa y no adjudica diagnósticos.
3. Los modelos de primer evento no se aplicarán a personas con antecedentes cardiovasculares establecidos ni fuera de su población de desarrollo/validación.
4. La diabetes, la enfermedad renal, la hipertensión y otras condiciones declaradas deben evaluarse como criterios de elegibilidad y modificadores de ruta, no como equivalentes de un evento previo.
5. La prevención secundaria no se reducirá a un porcentaje de riesgo de primer evento. En el Incremento 1 se limitará al registro y seguimiento de antecedentes declarados.
6. Los registros de observaciones conservan valor, unidad, fecha y origen; no se interpretan, comparan con umbrales ni convierten automáticamente.
7. No se habilitan alertas clínicas automáticas, triaje, diagnósticos ni recomendaciones farmacológicas.

## 3. Registro de modelos candidatos

| Modelo / fuente | Población y desenlace documentados | Variables y condiciones conocidas | Aplicación posible | Estado |
|---|---|---|---|---|
| SCORE2-PURE, recalibrado para Colombia (IETS) | Adultos con hipertensión arterial primaria en Colombia. La GPC indica funcionamiento adecuado entre 40 y 69 años; para >70 años requiere valoración geriátrica y juicio clínico; en <40 años requiere valoración clínica integral. | La GPC informa factores de ajuste diferenciados por sexo (0,75 mujeres; 0,61 hombres). La especificación completa, entradas, coeficientes y tabla/calculadora de referencia deben documentarse desde las fuentes oficiales. | Candidato principal para el subgrupo con hipertensión arterial primaria, conforme a la GPC colombiana. | NO HABILITADO |
| NL-IHRS recalibrado para Colombia | Alternativa sin perfil lipídico para el contexto descrito por la GPC IETS. | Requiere identificar versión, factor de recalibración, variables, definición de desenlace y casos de referencia. | Alternativa condicionada cuando no se dispone de perfil lipídico. | NO HABILITADO |
| HEARTS OMS/OPS | Herramienta de estimación de riesgo en las Américas; la GPC IETS la reconoce como alternativa cuando no se dispone de perfil lipídico. | Se requiere fijar la herramienta/versión exacta, país, variables y reglas de interpretación. | Alternativa por contexto y disponibilidad de datos; no reemplaza la selección individual del modelo. | NO HABILITADO |
| SCORE2-LAC (2026) | Estimación a 10 años en personas de 40-69 años sin ECV previa ni diabetes. Recalibrado para cuatro regiones de riesgo de América Latina y el Caribe; validación externa en 11 cohortes de siete países, incluida la cohorte Fundación Santa Fe de Bogotá (Colombia). | Recalibración por riesgo regional, sexo y factores de riesgo. La publicación informa C-index agrupado de 0,740 (IC 95% 0,716-0,763). La región de Colombia, coeficientes/tabla, entradas, categorías y documentación suplementaria deben verificarse antes de implementación. | Candidato regional para prevención primaria en personas elegibles; no sustituye automáticamente la recomendación IETS para hipertensión primaria. | NO HABILITADO |
| Tablas OMS 2019 - Central Latin America, con laboratorio | Tablas para la región que incluye Colombia. Presentan paneles para personas con y sin diabetes. Estiman riesgo cardiovascular a 10 años según las tablas OMS. | Edad, sexo, tabaquismo, presión arterial sistólica y colesterol total; la tabla separa paneles con/sin diabetes. Deben verificarse rango de edad, versión, celdas y unidades (mmol/L) desde la fuente completa. | Referencia comparativa y posible modelo alternativo sujeto a guía local, condiciones de uso y doble transcripción. | NO HABILITADO |
| Tablas OMS 2019 - Central Latin America, sin laboratorio | Tabla regional para personas de Colombia y otros países de Centroamérica/Latinoamérica. | Edad, sexo, tabaquismo, presión arterial sistólica e IMC. No incluye perfil lipídico ni una división explícita de paneles por diabetes en el gráfico no laboratorial aportado. No se considerará equivalente a la tabla de laboratorio. | Alternativa para escenarios de ausencia de laboratorio solo después de confirmar la población prevista y la recomendación local aplicable. | NO HABILITADO |
| PREVENT AHA (2024) | Desarrollado y validado en adultos de Estados Unidos de 30-79 años sin ASCVD ni insuficiencia cardíaca conocidas al inicio; estima CVD total y subtipos. | Modelo estadounidense. La transportabilidad a Colombia no se presume. | Comparador metodológico/investigativo; requiere evaluación de transportabilidad y aprobación clínica antes de un uso poblacional local. | NO HABILITADO |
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
