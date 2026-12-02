# Decisión clínica y gobierno de modelos

| Control | Valor |
|---|---|
| Identificador | PR-DEC-CLN-001 |
| Versión | 0.3 |
| Fecha | 27 de noviembre de 2026 |
| Estado | Aprobado para demostración técnica con datos sintéticos; motor predictivo experimental, no aprobado para uso asistencial |

## 1. Finalidad prevista del Incremento 1

La versión 0.3.0-dev registra información cardiovascular autodeclarada y observaciones longitudinales, y ofrece una estimación experimental mediante SCORE2-PURE-CO v1.0.0 para una población delimitada. Es una aplicación de demostración con datos sintéticos; no está autorizada para uso asistencial.

La aplicación almacena datos que el titular ingresa y los presenta en forma de expediente. La persistencia de un antecedente o una observación no confirma su validez clínica. La ruta de seguimiento es una regla de seguridad de software para no tratar como libre de antecedentes a una persona que declara un evento cardiovascular; no constituye un diagnóstico ni una clasificación clínica.

## 2. Funciones clínicas deshabilitadas

| Función | Estado | Condición para futura habilitación |
|---|---|---|
| Estimación de riesgo cardiovascular a 10 años mediante SCORE2-PURE-CO v1.0.0 | EXPERIMENTAL EN DEMO — NO APROBADO PARA USO ASISTENCIAL | Revisión independiente de fórmula/código, población, calibración, licencia, vectores de referencia y tolerancias; evaluación clínica local y aprobación institucional/regulatoria aplicable. |
| Riesgo de recurrencia secundaria | DESHABILITADO | Modelo específico de recurrencia validado para evento y población, revisado por profesional competente. |
| Alertas clínicas basadas en presión arterial, lípidos o síntomas | DESHABILITADO | Regla clínica, umbrales, urgencia, exclusiones, fuentes y pruebas firmados por revisor clínico. |
| Triaje de infarto, ACV, AIT o paro cardíaco | EXCLUIDO | No se contempla triaje automatizado en el producto. |
| Diagnóstico de hipertensión, dislipidemia, infarto o ACV | EXCLUIDO | No corresponde a la finalidad del Incremento 1. |
| Prescripción, inicio, suspensión o ajuste farmacológico | EXCLUIDO | Las decisiones terapéuticas son competencia del profesional tratante. |
| Interpretación automática de laboratorio | DESHABILITADO | Requiere reglas validadas, referencias por método/unidad/contexto y revisión clínica. |
| Asistente de IA con datos individuales | DESHABILITADO | Requiere evaluación de seguridad, privacidad, fuentes, controles de salida y propósito autorizado. |

Existe un módulo visible de cálculo y los endpoints autenticados `POST /api/v1/me/risk-calculations` y `GET /api/v1/me/risk-calculations`. Su activación es exclusivamente demostrativa y con datos sintéticos. No existen alertas clínicas, diagnóstico, triaje ni recomendaciones terapéuticas automáticas.

## 3. Separación de prevención primaria y revisión de antecedentes

- Hipertensión, diabetes, tabaquismo, dislipidemia o enfermedad renal, por sí solos, no se consideran equivalentes a un evento cardiovascular previo.
- Los antecedentes declarados de infarto, ACV isquémico o hemorrágico, AIT, enfermedad arterial periférica, insuficiencia cardíaca o paro cardíaco activan la ruta `cardiovascular_history_review`.
- La ruta bloquea la consideración automática del expediente como una persona sin antecedentes para una futura ecuación de primer evento.
- La ruta no calcula riesgo, no determina causalidad ni adjudica diagnósticos.
- La insuficiencia cardíaca se conserva como evento/condición diferenciada; no se transforma automáticamente en ASCVD.
- La clasificación secundaria y la selección de un modelo de recurrencia deberán resolverse en un futuro diseño clínico separado.

## 4. Otros modelos y herramientas candidatos - no implementados

### 4.1 SCORE2-PURE, recalibrado para Colombia

La guía del IETS sobre hipertensión arterial primaria recomienda SCORE2 recalibrado para Colombia (SCORE2-PURE) como herramienta principal para estimar riesgo cardiovascular en adultos con hipertensión arterial primaria. La recomendación 40 indica que SCORE2 funciona adecuadamente entre 40 y 69 años; para mayores de 70 años la herramienta debe complementarse con valoración geriátrica y juicio clínico; en menores de 40 años se requiere valoración clínica integral; y señala que no se conoce la capacidad predictiva diferenciada por pertenencia étnico-racial afrodescendiente debido a la ausencia de análisis estratificados.

Cuando no se dispone de perfil lipídico, la guía permite como alternativas el Puntaje de Riesgo INTERHEART sin Laboratorio (NL-IHRS) con factor de recalibración para Colombia o la calculadora HEARTS de la OMS/OPS. La recomendación 41 indica no utilizar Framingham ni PROCAM como herramientas de primera línea en Colombia.

**Decisión:** se incorporó una implementación experimental `SCORE2-PURE-CO` v1.0.0 en la aplicación de demostración, limitada a adultos de 40–69 años con hipertensión arterial primaria declarada y los demás criterios de elegibilidad documentados en `docs/MOTOR_SCORE2_PURE_CO.md`. Esta incorporación técnica no acredita por sí misma la exactitud clínica de la implementación ni autoriza uso asistencial. Se requiere revisión independiente de coeficientes, transformaciones, factores de recalibración, material fuente, vectores de referencia y validación clínica antes de cualquier uso real. NL-IHRS recalibrado y HEARTS permanecen como alternativas que requieren ficha de elegibilidad, datos y validación propia.

### 4.2 SCORE2-LAC (2026)

El artículo de desarrollo y validación externa de SCORE2-LAC fue publicado el 29 de agosto de 2026. Recalibra SCORE2 para cuatro regiones de riesgo de América Latina y el Caribe y estima el riesgo a 10 años en personas aparentemente sanas sin ECV previa ni diabetes. La validación externa incluyó 132.512 personas de 11 cohortes en siete países y reportó un C-index agrupado de 0,740.

**Decisión:** incorporar SCORE2-LAC al registro de evidencia y a la evaluación comparativa, sin habilitarlo. Antes de programarlo se debe verificar en la publicación completa y en su material suplementario la región asignada específicamente a Colombia, los coeficientes/tablas, las variables, las categorías, los requisitos de unidades y las condiciones de elegibilidad. La región no se inferirá a partir de tablas europeas, OMS o clasificaciones geográficas distintas.

### 4.3 Tablas OMS 2019

Los archivos de tablas de riesgo de la OMS aportados al proyecto incluyen la región Central Latin America, que identifica a Colombia entre los países comprendidos. El documento de tablas de laboratorio separa personas con y sin diabetes; el documento no laboratorial utiliza edad, sexo, tabaquismo, presión arterial sistólica e IMC. La página identificada como Central Latin America se ubica en la página 11 del PDF compilado de cada serie de 22 páginas; el extracto `central-latin-america.pdf` identifica los países en su página 2.

**Decisión:** mantener ambas tablas como referencia documental y posible comparador. La tabla no laboratorial no se representará como equivalente a la tabla con laboratorio ni se asumirá que incorpora diabetes como variable independiente. La implementación requiere transcripción estructurada de celdas, doble verificación visual, licencia/permiso de reproducción aplicable y vectores de referencia.

### 4.4 PREVENT AHA

Las ecuaciones PREVENT se desarrollaron y validaron en adultos de Estados Unidos de 30 a 79 años sin ECV conocida al inicio. No se asume calibración para población colombiana.

**Decisión:** fuente de comparación científica y educación; no se habilita como calculadora para población colombiana sin estudio de transportabilidad y aprobación clínica.

### 4.5 SCORE2 y SCORE2-OP europeos

Se conservan como antecedentes metodológicos de la ESC, pero sus tablas europeas no se aplicarán directamente a Colombia. No se reutilizarán los porcentajes ni categorías del antiguo prototipo JavaScript.

## 5. Condiciones obligatorias para aprobar cualquier modelo

Un futuro modelo debe aportar y documentar:

1. Identificación inequívoca del modelo, publicación, versión y fecha.
2. Finalidad: primer evento, enfermedad cardiovascular total, desenlace específico o recurrencia.
3. Población de desarrollo y validación, país/región, edad, sexo y exclusiones.
4. Definición de desenlace y horizonte temporal.
5. Variables obligatorias, opcionales, unidades, transformaciones y datos faltantes.
6. Coeficientes, ecuaciones o tablas fuente obtenidos de fuente autorizada e íntegra.
7. Calibración geográfica y temporal; justificación explícita de su uso en Colombia.
8. Categorías y umbrales exactamente como dispone el modelo y la guía aplicable.
9. Casos de referencia independientes: vectores de entrada, resultado esperado y tolerancia numérica definida.
10. Pruebas de límites, edades fuera de rango, valores extremos, unidades no admitidas, variables ausentes y conflictos de antecedentes.
11. Comparación independiente de resultados por dos implementaciones o contra calculadora oficial de referencia, cuando exista.
12. Revisión y aprobación documentada por profesional competente en riesgo cardiovascular.
13. Aprobación de seguridad, privacidad, regulación y derechos de uso.
14. Revisión de cambios: una nueva versión invalida la aprobación anterior hasta repetir los controles afectados.

El estado de cada modelo se administrará como `draft`, `under_review`, `approved`, `deprecated` o `disabled`. Solo un modelo `approved` y con pruebas de referencia aprobadas podrá exponerse en una versión futura.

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
| `hba1c` | % | Resultado transcrito. |
| `serum_creatinine` | mg/dL, umol/L | Resultado transcrito. |
| `egfr` | mL/min/1.73m2 | Resultado transcrito. |
| `urine_albumin_creatinine_ratio` | mg/g, mg/mmol | Resultado transcrito. |

La lista de unidades es un contrato de almacenamiento, no un conjunto de rangos de referencia ni de valores objetivo. No se ejecuta conversión de unidades ni comparación con valores clínicos de referencia.

## 7. Liberación clínica

No se habilitará ninguna función clínica posterior por el mero hecho de que un módulo esté desarrollado o pase pruebas de software. Cada capacidad deberá contar con expediente de evidencia, revisión clínica, aprobación de privacidad y seguridad, y evaluación regulatoria según la finalidad prevista.

## 8. Fuentes

- IETS. GPC de Hipertensión Arterial Primaria, recomendaciones 40 y 41: https://herramientas.iets.org.co/guias/gpc_hta/
- Sánchez-Vallejo CA et al. SCORE2-LAC. European Heart Journal, 29-08-2026. DOI: 10.1093/eurheartj/ehag698.
- OMS. WHO cardiovascular disease risk charts, laboratory-based and non-laboratory-based, Central Latin America (archivos de soporte del proyecto).
- Khan SS et al. Development and Validation of the American Heart Association's PREVENT Equations. Circulation. 2024;149:430-449. DOI: 10.1161/CIRCULATIONAHA.123.067626.
