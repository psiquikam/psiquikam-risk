# Motor de la calculadora abierta: PREVENT, percentiles PREVENT y OMS 2019

| Control | Valor |
|---|---|
| Identificador | PR-ENG-OPEN-001 |
| Versión del documento | 1.0 |
| Fecha | 2 de diciembre de 2026 |
| Módulos | `frontend/src/domain/{prevent,preventData,percentiles,percentilesData,whoRisk,whoData}.ts` |
| Interfaz | `frontend/src/components/{PublicCalculator,PreventCalculatorPanel,WhoCalculatorPanel}.tsx` |
| Estado | Implementado como calculadora abierta, local y educativa. No aprobado para uso asistencial. |

## 1. Finalidad

La calculadora abierta ofrece estimaciones de riesgo cardiovascular con base científica publicada, ejecutadas íntegramente en el navegador del usuario, sin autenticación, sin persistencia y sin envío de datos a servidor alguno. Existe para que la aplicación tenga un valor de uso real mientras el expediente con cuenta (SCORE2-PURE-CO, con backend) no está desplegado, y para permitir comparación entre modelos internacionales en un entorno educativo.

No forma parte del expediente personal, no persiste historial y no comparte estado con el motor autenticado.

## 2. Modelos implementados

### 2.1 Ecuaciones PREVENT (American Heart Association, 2023)

- **Fuente primaria:** Khan SS, Matsushita K, Sang Y, et al. «Development and Validation of the American Heart Association's PREVENT Equations». *Circulation*. 2023;148(24):1094-1107. doi:10.1161/CIRCULATIONAHA.123.067626. Incluye el erratum del 14-10-2026 que corrige el orden de los términos de HbA1c.
- **Transcripción de coeficientes:** paquete R `preventr` (https://github.com/martingmayer/preventr, licencia MIT), que los toma del archivo suplementario oficial `prevent_equations_simplified_coeffs_2026_10_14_hba1c_erratum.xlsx`. Archivo generado: `src/domain/preventData.ts`.
- **Horizontes:** 10 y 30 años.
- **Desenlaces (ambos sexos):** ECV total, ECV aterosclerótica, insuficiencia cardíaca, cardiopatía coronaria y accidente cerebrovascular.
- **Variantes de modelo:** base (variables requeridas), base+UACR, base+HbA1c y completa (base+UACR+HbA1c con SDI ausente). El modelo SDI solo se admite como parámetro interno para validación (el índice social de privación está definido para códigos postales de EE. UU. y no se expone en la interfaz).
- **Aritmética:** predictor logístico (no Cox): `p = exp(lp) / (1 + exp(lp))`. Centrados y splines exactos conforme a `preventr::prep_terms`: edad centrada en 55/10; no-HDL-C en 1 mmol/L centrado en 3,5; HDL-C por 0,3 mmol/L centrado en 1,3; PAS con nudo en 110 (por 20 mmHg, centrado en 110/130); IMC con nudo en 30 (por 5 kg/m²); TFGe con nudo en 60 (por −15 mL/min); interacciones por edad y términos de tratamiento.
- **Selección automática de modelo:** réplica de `preventr::select_model` según la disponibilidad de UACR/HbA1c/SDI.
- **Población de desarrollo:** adultos de 30–79 años de EE. UU. sin ECV previa. Rangos técnicos de captura replicados del paquete (edad 30–79; PAS 90–180; colesterol total 130–320 mg/dL o 3,36–8,28 mmol/L; HDL 20–100 mg/dL o 0,52–2,59 mmol/L; TFGe 15–140; IMC 18,5–39,9; HbA1c 4,5–15; UACR 0,1–25000 mg/g).
- **Bandas orientativas de 10 años:** bajo <5%, liminar 5–7,5%, intermedio 7,5–20%, alto ≥20% (uso divulgativo de las ecuaciones; no son decisiones clínicas).

### 2.2 Percentiles de riesgo PREVENT a 30 años

- **Fuente primaria:** Khan NW, et al. «Age- and Sex-Specific Population-Based Percentiles of 30-Year Cardiovascular Disease Risk with the PREVENT Equations». *J Am Coll Cardiol*. 2025. doi:10.1016/j.jacc.2025.09.1509.
- **Tablas:** repositorio https://github.com/nwkhanlab/preventpercentiles (archivo `prevent30Ypercentiles.xlsx`, 6 hojas: ECV/ASCVD/HF × mujeres/hombres, percentiles 1–99 × edades 30–59). Archivo generado: `src/domain/percentilesData.ts`.
- **Semántica:** dado un riesgo a 30 años, el percentil es la primera fila (percentil) cuyo valor de riesgo iguala o supera el del usuario; todo riesgo por encima del percentil 98 se reporta como 99, conforme a la definición de los autores.
- **Población de referencia:** EE. UU. (NHANES); se usa como comparación relativa, no como calibración local.

### 2.3 Gráficos OMS 2019 (laboratorio y sin laboratorio)

- **Fuente primaria:** Kaptoge S, Pennells L, De Bacquer D, et al. «World Health Organization cardiovascular disease risk charts: revised models to estimate risk in 21 global regions». *Lancet Glob Health*. 2019;7(10):e1332-e1345. doi:10.1016/S2214-109X(19)30318-3.
- **Transcripción de coeficientes y calibraciones:** paquete R `WHORiskCalculator` (https://github.com/cran/WHORiskCalculator, licencia MIT), que reproduce la implementación Stata oficial `whocvdrisk` de los autores. Archivo generado: `src/domain/whoData.ts`.
- **Aritmética:** regresión de Cox del modelo de derivación (ERFC) por desenlace (cardiopatía coronaria y ACV) con centrados edad 60, PAS 120, colesterol 6 mmol/L (laboratorio) o IMC 25 (sin laboratorio); riesgo no recalibrado `1 − S0^exp(lp)`; recalibración en escala log-log complementaria `1 − exp(−exp(c + s·ln(−ln(1−p))))`; combinación por independencia `1 − (1−p_coronaria)(1−p_acv)`.
- **Recalibración:** por región OMS/GBD (reproduce los gráficos publicados) o por país (parámetros `cal1`), con año 2017, el último disponible y el utilizado en los gráficos. Colombia pertenece a la región «América Latina central»; los 21 nombres de región y 195 mapeos país→región provienen del paquete.
- **Población:** 40–80 años en prevención primaria. El modelo sin laboratorio usa IMC en lugar de colesterol y no incluye diabetes (limitación documentada en la interfaz).
- **Categorías orientativas:** <10% bajo, 10–20% moderado, 20–30% alto, ≥30% muy alto (categorías de los gráficos OMS).

## 3. Validación numérica

La validación se ejecutó en tres niveles y es reproducible con los scripts de `scripts/domain-validation/`:

1. **Implementación de referencia Python contra las fuentes publicadas** (481 comprobaciones, todas correctas):
   - PREVENT: casos oficiales del paquete `preventr` (modelos base, UACR, HbA1c y completo; 10 y 30 años; cinco desenlaces; ambos sexos), transcritos de sus snapshots de pruebas.
   - OMS 2019: los 201 casos de referencia Stata (`stata_reference.csv`) con recalibración por región y por país, todos los años 1990–2017; error máximo 5 × 10⁻¹³.
   - Percentiles: comportamiento de las funciones oficiales.
2. **Implementación TypeScript contra la referencia Python** (8100 comprobaciones, todas correctas): 200 casos aleatorios PREVENT × 4 modelos × 2 horizontes × 5 desenlaces; 307 casos OMS a 2017 (300 aleatorios + 7 del fixture Stata) en ambos modelos y niveles de recalibración; casos de percentiles. Error máximo WHO 2,9 × 10⁻¹³; PREVENT exacto.
3. **Verificación de interfaz (E2E local, navegador real):** el caso del ejemplo oficial de `preventr` (mujer, 50 años, PAS 160, colesterol total 200, HDL 45, diabetes, IMC 35, TFGe 90, con tratamiento antihipertensivo) reproduce en la interfaz los valores publicados a 30 años (53,0 / 35,4 / 39,0 / 19,8 / 22,1 %) y la aritmética del paquete a 10 años; el caso OMS (hombre, 55 años, PAS 140, colesterol 5,2 mmol/L) reproduce 4,6 % con recalibración regional y 4,2 % con recalibración por Colombia; el modo sin laboratorio reproduce 4,7 %.

### Reproducibilidad

```
scripts/domain-validation/
├── README.md               # instrucciones completas
├── models_ref.py           # implementación de referencia Python
├── validate_models.py      # validación contra las fuentes publicadas
├── generate_ts_data.py     # regenera los .ts de datos desde sysdata.rda/xlsx
├── generate_golden.py      # genera golden_cases.json
├── validate_domain.ts      # valida los módulos TypeScript contra los dorados
└── golden_cases.json       # salidas esperadas (referencia Python validada)
```

Requisitos: Python 3 con `pyreadr`, `openpyxl`; Node.js 18+ con `esbuild`. Los repositorios de referencia se clonan por separado (no se redistribuyen).

## 4. Privacidad y datos

- Ningún dato de la calculadora sale del navegador: no hay peticiones de red asociadas al cálculo, no se usan cookies de seguimiento, no hay analítica y no se escribe en `localStorage`/`sessionStorage`/IndexedDB. Verificado por prueba E2E (0 elementos en almacenamiento; única petición de red: el arranque de la aplicación).
- La puerta de entrada exige declaración de mayoría de edad, aceptación del aviso de tratamiento de datos local y reconocimiento del aviso médico. La aceptación vive solo en memoria de la pestaña.
- El aviso de tratamiento de datos del modo con cuenta sigue siendo el del backend cuando esté desplegado; la calculadora abierta publica el suyo, distinto y estático.

## 5. Limitaciones declaradas en la interfaz

- PREVENT y los percentiles provienen de poblaciones de EE. UU.; no hay recalibración colombiana de estos modelos.
- OMS recalibra por región/país con información demográfica hasta 2017.
- Todos los modelos son de prevención primaria; no aplican con ECV establecida.
- El resultado depende de la calidad de los datos introducidos (unidades, actualidad).
- Ninguna cifra es diagnóstico ni indicación terapéutica.

## 6. Gobierno

- Estado de los tres modelos en `docs/clinical/clinical-model-register.md`: implementados en la calculadora abierta con finalidad educativa; **no aprobados para uso asistencial**.
- Los archivos de datos se regeneran exclusivamente con `generate_ts_data.py`; no se editan a mano. Cualquier cambio de coeficientes invalida la validación descrita hasta reejecutarla.
- Los autores de los modelos no participaron en esta implementación y no respaldan este producto.
