# Paquete de validación del dominio de los modelos de riesgo

Este paquete reproduce toda la validación numérica del motor de la calculadora
abierta (PREVENT, percentiles PREVENT y OMS 2019) documentada en
`docs/MOTOR_CALCULADORA_ABIERTA.md`, y del puerto TypeScript de SCORE2-PURE-CO
del expediente con cuenta (`frontend/src/local/score2.ts`) contra la
implementación de referencia del backend (`backend/app/domain/score2_pure.py`).

## Requisitos

- Python 3.10+ con `pyreadr`, `openpyxl` (`pip install pyreadr openpyxl`)
- Node.js 18+ y `esbuild` (p. ej. `npm i -D esbuild` en `frontend/`)
- Clonar los tres repositorios de referencia (no se redistribuyen en este repo):

```bash
mkdir reference-repos
git clone --depth 1 https://github.com/martingmayer/preventr.git reference-repos/preventr
git clone --depth 1 https://github.com/cran/WHORiskCalculator.git reference-repos/WHORiskCalculator
git clone --depth 1 https://github.com/nwkhanlab/preventpercentiles.git reference-repos/preventpercentiles
```

## Pasos

1. **Extraer los datos intermedios** desde los repos de referencia:

```bash
python3 extract_reference_data.py
```

2. **Validar la implementación de referencia Python contra las fuentes publicadas**
   (casos oficiales de `preventr` + 201 casos Stata de WHORiskCalculator; 481 comprobaciones):

```bash
python3 validate_models.py
```

3. **Regenerar los archivos TypeScript de datos** (produce exactamente los `.ts` usados por la app):

```bash
python3 generate_ts_data.py   # escribe en frontend/src/domain/
```

4. **Generar los casos dorados** (307 casos WHO a 2017 + 200 casos PREVENT):

`golden_cases.json` (~400 KB de valores esperados a precisión completa) es un
**artefacto regenerable que no se versiona**: si `validate_domain.ts` no lo
encuentra, indica cómo regenerarlo y termina. Generarlo ANTES del paso 5:

```bash
python3 generate_golden.py    # escribe golden_cases.json
```

4b. **Generar los casos dorados de SCORE2-PURE** (8 casos numéricos con 6
comprobaciones cada uno + 6 casos de error con mensaje exacto) desde la
implementación Python de referencia del backend:

```bash
python3 generate_score2_golden.py   # escribe score2_cases.json
```

5. **Validar los módulos TypeScript** (8154 comprobaciones contra los dorados,
incluidos los de SCORE2-PURE):

```bash
cd ../../frontend && npx esbuild --bundle ../scripts/domain-validation/validate_domain.ts \
  --platform=node --format=esm --outfile=/tmp/validate_domain.mjs && node /tmp/validate_domain.mjs
```

## Archivos

| Archivo | Función |
|---|---|
| `extract_reference_data.py` | Extrae coeficientes, percentiles y mapeo país→región de los repos clonados. |
| `models_ref.py` | Implementación de referencia en Python (misma aritmética que los paquetes oficiales). |
| `validate_models.py` | Compara la referencia Python contra los valores publicados por los autores. |
| `generate_ts_data.py` | Genera `frontend/src/domain/{preventData,percentilesData,whoData}.ts`. |
| `generate_golden.py` | Genera `golden_cases.json` con salidas esperadas de la referencia Python. |
| `generate_score2_golden.py` | Genera `score2_cases.json` con salidas esperadas de SCORE2-PURE desde `backend/app/domain/score2_pure.py`. |
| `validate_domain.ts` | Compara los módulos TypeScript de la app contra los casos dorados. |
| `golden_cases.json` | Casos dorados regenerables con el paso 4 (no se versiona: ~400 KB a precisión completa). |
| `score2_cases.json` | Casos dorados y de error de SCORE2-PURE, regenerables con el paso 4b. |

Cualquier cambio en los coeficientes o en la aritmética requiere reejecutar los
pasos 2 y 5 con resultado cero fallos antes de desplegar.
