# Motor cardiovascular SCORE2-PURE Colombia

**Estado:** experimental para demostración con datos sintéticos.
**Código:** `SCORE2-PURE-CO`
**Versión de implementación:** `1.0.0`
**Horizonte:** 10 años.

## 1. Fundamento y alcance

La guía de práctica clínica colombiana para hipertensión arterial primaria recomienda SCORE2 recalibrado para Colombia (SCORE2-PURE) como herramienta principal de estimación de riesgo cardiovascular en adultos con hipertensión arterial primaria. La recomendación publicada en el portal IETS especifica factores de corrección de 0,75 para mujeres y 0,61 para hombres, y señala un desempeño adecuado entre los 40 y 69 años.

Esta primera implementación restringe el uso a personas con:

- País de residencia registrado: Colombia (`CO`).
- Edad entre 40 y 69 años, calculada en el servidor a partir de la fecha de nacimiento.
- Diagnóstico declarado de hipertensión arterial **primaria**. El tipo debe seleccionarse expresamente en el perfil; “secundaria” o “desconocida” no habilitan el cálculo.
- Sexo de referencia femenino o masculino, conforme al modelo original.
- Estado de tabaquismo conocido.
- Ausencia declarada de diabetes y de antecedentes de enfermedad cardiovascular establecida. Cualquier registro en el módulo de antecedentes cardiovasculares —incluido “otro evento” no especificado— bloquea el cálculo de prevención primaria hasta que el antecedente sea revisado.
- Consentimiento activo para el expediente de salud.

La aplicación no verifica de manera independiente los diagnósticos, las mediciones ni la fuente de los datos. La elegibilidad se basa en información declarada por el usuario y en los registros disponibles en su expediente.

## 2. Variables y transformación

Se utilizan edad, sexo de referencia, tabaquismo actual, presión arterial sistólica, colesterol total y colesterol HDL. El tabaquismo se codifica como 1 para actual y 0 para nunca/exfumador.

Las transformaciones del predictor lineal SCORE2 son:

- `cage = (edad - 60) / 5`
- `csbp = (PAS - 120) / 20`
- `ctchol = colesterol_total_mmol_l - 6`
- `chdl = (HDL_mmol_l - 1.3) / 0.5`

Para lípidos en mg/dL se aplica la conversión `mmol/L = mg/dL / 38.67`. Para PAS y colesterol total, los límites de captura siguen los criterios de inclusión publicados para la cohorte PURE-Colombia: PAS entre 90 y 200 mmHg y colesterol total entre 115 y 347 mg/dL. Son límites de aplicabilidad de esta implementación, no umbrales diagnósticos ni terapéuticos. Para HDL se aplica un límite técnico amplio de captura, sin convertirlo en un punto de corte clínico.

## 3. Modelo y recalibración

La implementación usa los coeficientes por sexo y la supervivencia basal publicados para SCORE2. Calcula primero el riesgo no calibrado:

`R0 = 1 - S0 ^ exp(LP)`

Después aplica la transformación de región de alto riesgo usada en el análisis PURE-Colombia:

`R_alto = 1 - exp(-exp(escala1 + escala2 * ln(-ln(1 - R0))))`

Finalmente aplica el factor colombiano derivado de la recalibración ICI informada en PURE-Colombia:

- Mujeres: `R_final = R_alto * 0.75`
- Hombres: `R_final = R_alto * 0.61`

El servicio guarda el valor final y una instantánea de las variables, la versión del modelo, el resultado intermedio y el factor aplicado. No asigna categorías de riesgo ni genera recomendaciones terapéuticas automáticas.

## 4. Estatinas y limitaciones

El uso actual de estatinas se registra en el resultado y se muestra como advertencia. PURE-Colombia excluyó usuarios de estatinas al inicio en el análisis principal; sus autores realizaron análisis de sensibilidad que incluyeron a estas personas y reportaron cambios pequeños en la discriminación. Por ello, esta versión no ajusta matemáticamente el resultado por el uso de estatinas y requiere interpretación cautelosa en ese escenario. Esta versión no ajusta matemáticamente el resultado por el uso de estatinas.

La versión actual tampoco incorpora enfermedad renal crónica, albuminuria, antecedentes familiares, hipercolesterolemia familiar ni otros modificadores clínicos. No se debe utilizar para prevención secundaria, diabetes, personas fuera del rango etario, ni como sustituto de juicio clínico. Los antecedentes guardados como “otro evento” también bloquean el cálculo: la falta de especificación no equivale a ausencia de antecedente.

El estudio PURE-Colombia incluyó 3.802 participantes, con seguimiento medio de 13,2 años y 234 eventos. La propia publicación advierte limitaciones de tamaño de muestra para análisis específicos de población afrodescendiente, lo que restringe la extrapolación de la calibración a ese subgrupo.

## 5. SCORE2-LAC publicado en 2026

El 29 de agosto de 2026 se publicó SCORE2-LAC, un modelo recalibrado para América Latina y el Caribe con cuatro regiones de riesgo. SCORE2-LAC utiliza cuatro regiones de riesgo y tiene un ámbito poblacional de prevención primaria (40–69 años, sin diabetes ni enfermedad cardiovascular previa) y es una alternativa regional reciente que merece evaluación separada.

Esta implementación no mezcla los coeficientes ni los factores de SCORE2-LAC con SCORE2-PURE. Se mantiene SCORE2-PURE para esta primera versión porque la recomendación 40 de la GPC colombiana actualmente publicada por IETS identifica expresamente SCORE2-PURE como herramienta principal en adultos con hipertensión arterial primaria. La adopción de SCORE2-LAC debe ser una decisión de versión independiente, sustentada en revisión clínica y normativa local.

## 6. Referencias

1. Instituto de Evaluación Tecnológica en Salud (IETS). Guía de Práctica Clínica de Hipertensión Arterial Primaria. Recomendaciones 17 y 40. https://herramientas.iets.org.co/guias/gpc_hta/
2. López-López JP, et al. External validation and comparison of six cardiovascular risk prediction models in the Prospective Urban Rural Epidemiology (PURE)-Colombia study. *European Journal of Preventive Cardiology*. 2025;32(7):564–572. doi:10.1093/eurjpc/zwae242. https://pmc.ncbi.nlm.nih.gov/articles/PMC12066169/
3. SCORE2 Working Group and ESC Cardiovascular Risk Collaboration. SCORE2 models allow consideration of sex-specific cardiovascular disease risks by region. *European Heart Journal*. 2022;43(3):241–253. https://academic.oup.com/eurheartj/article/43/3/241/6433491
4. Sánchez-Vallejo CA, et al. Development and external validation of the SCORE2 models in Latin America and the Caribbean (SCORE2-LAC) to estimate 10-year cardiovascular disease risk. *European Heart Journal*. Published 29 August 2026. doi:10.1093/eurheartj/ehag698. https://doi.org/10.1093/eurheartj/ehag698

## 7. Advertencia de uso

Este motor forma parte de un MVP técnico. Sus pruebas de software verifican transformaciones, restricciones, persistencia y control de acceso; no constituyen validación clínica independiente ni autorizan uso asistencial. Antes de cualquier uso clínico se requieren revisión de implementación contra fuentes originales, validación independiente con casos de referencia, evaluación clínica local, aprobación institucional y revisión regulatoria aplicable.
