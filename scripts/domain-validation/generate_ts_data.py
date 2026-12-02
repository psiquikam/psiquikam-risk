"""Genera los archivos TypeScript de datos clinicos validados, en formato compacto:
- frontend/src/domain/preventData.ts (coeficientes PREVENT, AHA 2023)
- frontend/src/domain/percentilesData.ts (percentiles 30 anios, NHANES)
- frontend/src/domain/whoData.ts (WHO 2019: Cox + calibracion + paises)

Compaccion documentada:
- PREVENT: 7 decimales (precision exacta de las tablas oficiales).
- WHO: 9 decimales en calibraciones (error de riesgo < 1e-8, clínicamente nulo).
- Percentiles: 2 decimales (resolution de la comparacion de percentiles).
"""
import json
import os
import re

import pyreadr

RESEARCH = os.environ.get("PSIQUIKAM_REFERENCE_DIR", os.path.join(os.path.dirname(__file__), "reference-repos"))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FRONT_DOMAIN = os.path.join(ROOT, "frontend", "src", "domain")
os.makedirs(FRONT_DOMAIN, exist_ok=True)


HEADER = "/* Generado automaticamente a partir de las fuentes academicas de referencia.\n"
HEADER += " * No editar a mano: regenerar con scripts/domain-validation/generate_ts_data.py.\n"
HEADER += " */\n"

# ---------------- PREVENT ----------------
with open(f"{RESEARCH}/prevent_coefficients.json", encoding="utf-8") as fh:
    raw = json.load(fh)

TERM_ORDER = [
    ("Age per 10 years", "age"),
    ("Age per 10 years squared", "ageSquared"),
    ("non-HDL-C per 1 mmol/L", "nonHdlC"),
    ("HDL-C per 0.3 mmol/L", "hdlC"),
    ("SBP <110 per 20 mmHg", "sbpLt110"),
    ("SBP ≥110 per 20 mmHg", "sbpGte110"),
    ("Diabetes", "dm"),
    ("Current smoking", "smoking"),
    ("BMI <30, per 5 kg/m2", "bmiLt30"),
    ("BMI 30+, per 5 kg/m2", "bmiGte30"),
    ("eGFR <60, per -15 ml", "egfrLt60"),
    ("eGFR 60+, per -15 ml", "egfrGte60"),
    ("Anti-hypertensive use", "bpTx"),
    ("Statin use", "statin"),
    ("Treated SBP ≥110 mm Hg per 20 mm Hg", "bpTxSbpGte110"),
    ("Treated non-HDL-C", "statinNonHdlC"),
    ("Age per 10yr * non-HDL-C per 1 mmol/L", "ageNonHdlC"),
    ("Age per 10yr * HDL-C per 0.3 mmol/L", "ageHdlC"),
    ("Age per 10yr * SBP ≥110 mm Hg per 20 mmHg", "ageSbpGte110"),
    ("Age per 10yr * diabetes", "ageDm"),
    ("Age per 10yr * current smoking", "ageSmoking"),
    ("Age per 10yr * BMI 30+ per 5 kg/m2", "ageBmiGte30"),
    ("Age per 10yr * eGFR <60, per -15 ml", "ageEgfrLt60"),
    ("ln-UACR, mg/g, per 1 ln unit", "lnUacr"),
    ("Missing UACR/PCR/Dipstick", "missingUacr"),
    ("SDI decile categories 4-6 vs. 1-3", "sdi4To6"),
    ("SDI decile categories 7-10 vs. 1-3", "sdi7To10"),
    ("Missing SDI", "missingSdi"),
    ("HbA1c no DM, per 1%", "hba1cNoDm"),
    ("HbA1c in DM, per 1%", "hba1cDm"),
    ("Missing HbA1c", "missingHba1c"),
    ("Constant", "constant"),
]
OUTCOME_MAP = {"total_cvd": "totalCvd", "ascvd": "ascvd", "heart_failure": "heartFailure", "chd": "chd", "stroke": "stroke"}
OUTCOMES = ["totalCvd", "ascvd", "heartFailure", "chd", "stroke"]

# Orden canonico de terminos por modelo y horizonte (coincide con el paquete)
CANON = {
    ("base", "10yr"): ["age", "nonHdlC", "hdlC", "sbpLt110", "sbpGte110", "dm", "smoking", "bmiLt30", "bmiGte30", "egfrLt60", "egfrGte60", "bpTx", "statin", "bpTxSbpGte110", "statinNonHdlC", "ageNonHdlC", "ageHdlC", "ageSbpGte110", "ageDm", "ageSmoking", "ageBmiGte30", "ageEgfrLt60", "constant"],
    ("base", "30yr"): ["age", "ageSquared", "nonHdlC", "hdlC", "sbpLt110", "sbpGte110", "dm", "smoking", "bmiLt30", "bmiGte30", "egfrLt60", "egfrGte60", "bpTx", "statin", "bpTxSbpGte110", "statinNonHdlC", "ageNonHdlC", "ageHdlC", "ageSbpGte110", "ageDm", "ageSmoking", "ageBmiGte30", "ageEgfrLt60", "constant"],
}
CANON[("uacr", "10yr")] = CANON[("base", "10yr")][:22] + ["lnUacr", "missingUacr", "constant"]
CANON[("uacr", "30yr")] = CANON[("base", "30yr")][:23] + ["lnUacr", "missingUacr", "constant"]
CANON[("hba1c", "10yr")] = CANON[("base", "10yr")][:22] + ["hba1cNoDm", "hba1cDm", "missingHba1c", "constant"]
CANON[("hba1c", "30yr")] = CANON[("base", "30yr")][:23] + ["hba1cNoDm", "hba1cDm", "missingHba1c", "constant"]
CANON[("full", "10yr")] = CANON[("base", "10yr")][:22] + ["sdi4To6", "sdi7To10", "missingSdi", "lnUacr", "missingUacr", "hba1cNoDm", "hba1cDm", "missingHba1c", "constant"]
CANON[("full", "30yr")] = CANON[("base", "30yr")][:23] + ["sdi4To6", "sdi7To10", "missingSdi", "lnUacr", "missingUacr", "hba1cNoDm", "hba1cDm", "missingHba1c", "constant"]

# (verifica que cada termino exista en la tabla y en el orden esperado)
label_to_term = dict(TERM_ORDER)
structured = {}
for table_key, rows in raw.items():
    model, horizon = table_key.rsplit("_", 1)
    if model == "sdi":
        continue
    canon = CANON[(model, horizon)]
    labels = list(rows.keys())
    terms = [label_to_term[label] for label in labels]
    assert terms == canon, f"orden inesperado en {table_key}: {terms} != {canon}"
    for sex in ["female", "male"]:
        for outcome in OUTCOMES:
            col = f"{sex}_{[k for k, v in OUTCOME_MAP.items() if v == outcome][0]}"
            values = []
            for label in labels:
                v = rows[label][col]
                assert v is not None, f"coef nulo en {table_key}/{col}/{label}"
                values.append(round(v, 7))
            structured.setdefault(model, {}).setdefault(horizon, {}).setdefault(sex, {})[outcome] = values


def render_coef(obj, indent):
    lines = []
    pad = "  " * indent
    for key, value in obj.items():
        if isinstance(value, dict):
            lines.append(f"{pad}{json.dumps(key)}: {{\n{render_coef(value, indent + 1)}\n{pad}}},")
        else:
            lines.append(f"{pad}{json.dumps(key)}: [{','.join(str(v) for v in value)}],")
    return "\n".join(lines)


ts = HEADER + """
/**
 * Coeficientes de las ecuaciones PREVENT (American Heart Association, 2023).
 *
 * Fuente: tablas suplementarias de Khan SS et al., Circulation
 * 2023;148:1094-1107, doi:10.1161/CIRCULATIONAHA.123.067626 (erratum de HbA1c:
 * 2026-10-14), transcritas por el paquete R preventr (MIT,
 * https://github.com/martingmayer/preventr). Reproduccion numerica validada
 * contra los casos publicados del paquete (ver docs/MOTOR_CALCULADORA_ABIERTA.md).
 *
 * Formato compacto: cada desenlace es un arreglo de coeficientes en el orden
 * canonico de PREVENT_COEF_TERMS (que replica el orden de filas de las tablas
 * oficiales). Valores con la precision exacta de la fuente (7 decimales).
 * El modelo sdi se omite (indice social definido solo para EE. UU.).
 */
export type PreventModel = 'base' | 'uacr' | 'hba1c' | 'full';
export type PreventHorizon = '10yr' | '30yr';
export type PreventSex = 'female' | 'male';
export type PreventOutcome = 'totalCvd' | 'ascvd' | 'heartFailure' | 'chd' | 'stroke';

export const PREVENT_COEF_TERMS: Record<PreventModel, Record<PreventHorizon, readonly string[]>> = {
"""
for model in ["base", "uacr", "hba1c", "full"]:
    ts += f'  {json.dumps(model)}: {{\n'
    for horizon in ["10yr", "30yr"]:
        terms = CANON[(model, horizon)]
        ts += f'    {json.dumps(horizon)}: [{",".join(json.dumps(t) for t in terms)}],\n'
    ts += '  },\n'
ts += """};

export const PREVENT_COEF: Record<PreventModel, Record<PreventHorizon, Record<PreventSex, Record<PreventOutcome, readonly number[]>>>> = {
"""
ts += render_coef(structured, 1)
ts += "\n};\n"
with open(f"{FRONT_DOMAIN}/preventData.ts", "w", encoding="utf-8") as fh:
    fh.write(ts)
print("preventData.ts:", os.path.getsize(f"{FRONT_DOMAIN}/preventData.ts"), "bytes")

# ---------------- Percentiles ----------------
with open(f"{RESEARCH}/prevent_percentiles.json", encoding="utf-8") as fh:
    percentiles = json.load(fh)

sheet_map = {
    "totalCvd_female": "30y CVD F",
    "totalCvd_male": "30y CVD M",
    "ascvd_female": "30y ASCVD F",
    "ascvd_male": "30y ASCVD M",
    "heartFailure_female": "30y HF F",
    "heartFailure_male": "30y HF M",
}

lines = []
for key, sheet_name in sheet_map.items():
    sheet = percentiles[sheet_name]
    ages = [int(a) for a in sheet["header"][1:]]
    assert ages == list(range(30, 60)), ages
    rows = []
    for row in sheet["rows"]:
        # centesimas (x100) y codificacion por deltas a lo largo de la edad:
        # [riesgo a los 30, delta 30->31, delta 31->32, ...]; ver percentiles.ts
        values = [round(float(row[str(a)]) * 100) for a in range(30, 60)]
        deltas = [values[0]] + [values[i + 1] - values[i] for i in range(len(values) - 1)]
        rows.append(f"[{row['percentile']},{','.join(str(v) for v in deltas)}]")
    lines.append(f"  {json.dumps(key)}: [\n    " + ",\n    ".join(rows) + "\n  ],")

ts = HEADER + """
/**
 * Tablas de percentiles del riesgo PREVENT a 30 anios por edad (30-59) y sexo,
 * estimadas sobre la poblacion de EE. UU. (NHANES) y publicadas por el Khan Lab
 * (NW Khan et al., J Am Coll Cardiol 2025, doi:10.1016/j.jacc.2025.09.1509;
 * repositorio https://github.com/nwkhanlab/preventpercentiles).
 *
 * Codificacion compacta: cada fila contiene [percentil, riesgo en centesimas
 * de punto porcentual (riesgo% x 100) a los 30 anios, delta hacia los 31, delta
 * hacia los 32, ...]; el riesgo absoluto se reconstruye con la suma acumulada
 * (ver percentiles.ts). Redondeo a 2 decimales de riesgo, suficiente para la
 * comparacion de percentiles. El percentil 99 se fija en 100.00% conforme a
 * los autores.
 */
export type PercentileOutcome = 'totalCvd' | 'ascvd' | 'heartFailure';

export const PREVENT_PERCENTILES: Record<string, readonly (readonly number[])[]> = {
"""
ts += "\n".join(lines)
ts += "\n};\n"
with open(f"{FRONT_DOMAIN}/percentilesData.ts", "w", encoding="utf-8") as fh:
    fh.write(ts)
print("percentilesData.ts:", os.path.getsize(f"{FRONT_DOMAIN}/percentilesData.ts"), "bytes")

# ---------------- WHO ----------------
r = pyreadr.read_r(os.path.join(RESEARCH, "WHORiskCalculator", "R", "sysdata.rda"))
df = r[".calibration_parameters"]


def cal_entry(row):
    return [round(float(row[c]), 9) for c in [
        "lab_chd_cons", "lab_chd_slope", "lab_stroke_cons", "lab_stroke_slope",
        "nonlab_chd_cons", "nonlab_chd_slope", "nonlab_stroke_cons", "nonlab_stroke_slope"]]


cal_region = {}
cal_country = {}
for _, row in df.iterrows():
    if int(row["year"]) != 2017:
        continue
    entry = cal_entry(row)
    if row["level"] == "region":
        cal_region[f"{row['code']}|{row['sex']}"] = entry
    else:
        cal_country[f"{row['code']}|{row['sex']}"] = entry

utils_src = open(os.path.join(RESEARCH, "WHORiskCalculator", "R", "utils.R"), encoding="utf-8").read()
country_region = dict(re.findall(r'"([A-Z]{3})"\s*=\s*"([a-z_]+)"', utils_src))

COUNTRY_NAMES = {
    "ARG": "Argentina", "BOL": "Bolivia", "BRA": "Brasil", "CAN": "Canadá", "CHL": "Chile",
    "COL": "Colombia", "CRI": "Costa Rica", "CUB": "Cuba", "ECU": "Ecuador", "SLV": "El Salvador",
    "ESP": "España", "USA": "Estados Unidos", "GTM": "Guatemala", "HND": "Honduras", "MEX": "México",
    "NIC": "Nicaragua", "PAN": "Panamá", "PRY": "Paraguay", "PER": "Perú", "PRI": "Puerto Rico",
    "DOM": "República Dominicana", "URY": "Uruguay", "VEN": "Venezuela",
}
REGION_NAMES = {
    "andean_latin_america": "América Latina andina (BOL, ECU, PER)",
    "caribbean": "Caribe (CUB, DOM, HTI, JAM…)",
    "central_latin_america": "América Latina central (COL, MEX, CRI, GTM…)",
    "high_income_north_america": "Norteamérica de ingresos altos (CAN, USA)",
    "southern_latin_america": "América Latina austral (ARG, CHL, URY)",
    "tropical_latin_america": "América Latina tropical (BRA, PRY)",
    "central_europe": "Europa central",
    "eastern_europe": "Europa del Este",
    "western_europe": "Europa occidental",
    "australasia": "Australasia (AUS, NZL)",
    "east_asia": "Asia oriental",
    "south_asia": "Asia del Sur",
    "southeast_asia": "Sudeste asiático",
    "central_asia": "Asia central",
    "high_income_asia_pacific": "Asia-Pacífico de ingresos altos",
    "north_africa_middle_east": "Norte de África y Oriente Medio",
    "central_subsaharan_africa": "África subsahariana central",
    "eastern_subsaharan_africa": "África subsahariana oriental",
    "southern_subsaharan_africa": "África subsahariana austral",
    "western_subsaharan_africa": "África subsahariana occidental",
    "oceania": "Oceanía (Melanesia y Micronesia)",
}

LAB = {
    "miChd": {"male": [0.0719227, 0.2284944, 0.0132183, 0.6410114, 0.5638109, -0.0045806, -0.0001576, -0.0124966, -0.0182545, 0.9540108],
              "female": [0.1020713, 0.2050377, 0.015823, 1.070358, 1.053223, -0.0051932, -0.0001378, -0.0234174, -0.0332666, 0.9894159]},
    "stroke": {"male": [0.0986578, 0.029526, 0.0222629, 0.6268712, 0.4981217, 0.00142, -0.0004147, -0.026302, -0.0150561, 0.9849257],
               "female": [0.1056632, 0.0257782, 0.0206278, 0.8581998, 0.7443627, -0.0021387, -0.0004897, -0.0209826, -0.0200822, 0.9890569]},
}
NONLAB = {
    "miChd": {"male": [0.073593, 0.0337219, 0.0133937, 0.5954767, -0.0010432, -0.0001837, -0.0200831, 0.9544258],
              "female": [0.1049418, 0.0257616, 0.016726, 1.093132, -0.0006537, -0.0001966, -0.0343739, 0.9887124]},
    "stroke": {"male": [0.097674, 0.0159518, 0.0227294, 0.4999862, -0.0003516, -0.0004374, -0.0153895, 0.984826],
               "female": [0.1046105, 0.0036406, 0.0216741, 0.7399405, -0.0000129, -0.0005311, -0.0203997, 0.9885706]},
}


def flat(obj, indent=0):
    pad = "  " * indent
    inner = "  " * (indent + 1)
    lines = [f"{pad}{{"]
    items = list(obj.items())
    for i, (k, v) in enumerate(items):
        comma = "," if i < len(items) - 1 else ""
        if isinstance(v, dict):
            lines.append(f'{inner}{json.dumps(k)}: {flat(v, indent + 2)}{comma}')
        elif isinstance(v, list):
            lines.append(f'{inner}{json.dumps(k)}: [{",".join(str(x) for x in v)}]{comma}')
        else:
            lines.append(f'{inner}{json.dumps(k)}: {json.dumps(v)}{comma}')
    lines.append(f"{pad}}}")
    return "\n".join(lines)


def flatrows(obj, indent=0):
    pad = "  " * indent
    inner = "  " * (indent + 1)
    lines = [f"{pad}{{"]
    items = list(obj.items())
    for i, (k, v) in enumerate(items):
        comma = "," if i < len(items) - 1 else ""
        lines.append(f'{inner}{json.dumps(k)}: [{",".join(str(x) for x in v)}]{comma}')
    lines.append(f"{pad}}}")
    return "\n".join(lines)


ts = HEADER + """
/**
 * Datos de los modelos OMS 2019 de riesgo cardiovascular a 10 anios.
 *
 * Fuente: Kaptoge S et al., Lancet Glob Health 2019;7(10):e1332-e1345,
 * doi:10.1016/S2214-109X(19)30318-3; coeficientes y calibraciones del paquete R
 * WHORiskCalculator (MIT, https://github.com/cran/WHORiskCalculator), que
 * replica la implementacion Stata oficial whocvdrisk. Validado contra 201 casos
 * de referencia Stata (ver docs/MOTOR_CALCULADORA_ABIERTA.md).
 *
 * Anio de recalibracion: 2017 (ultimo disponible, usado en los graficos).
 * Formato compacto:
 * - WHO_LAB_COEF[desenlace][sexo] = [edad, col, pas, dm, tabaquismo,
 *   col_x_edad, pas_x_edad, dm_x_edad, tab_x_edad, S0]
 * - WHO_NONLAB_COEF[desenlace][sexo] = [edad, imc, pas, tabaquismo,
 *   imc_x_edad, pas_x_edad, tab_x_edad, S0]
 * - Calibraciones: clave "codigo|sexo" -> [labChdCons, labChdSlope,
 *   labStrokeCons, labStrokeSlope, nonlabChdCons, nonlabChdSlope,
 *   nonlabStrokeCons, nonlabStrokeSlope], redondeadas a 9 decimales
 *   (error de riesgo < 1e-8, clínicamente nulo).
 */
export type WhoSex = 'female' | 'male';
export type WhoRegion =
  | 'andean_latin_america' | 'caribbean' | 'central_latin_america' | 'high_income_north_america'
  | 'southern_latin_america' | 'tropical_latin_america'
  | 'central_europe' | 'eastern_europe' | 'western_europe' | 'australasia'
  | 'east_asia' | 'south_asia' | 'southeast_asia' | 'central_asia' | 'high_income_asia_pacific'
  | 'north_africa_middle_east'
  | 'central_subsaharan_africa' | 'eastern_subsaharan_africa' | 'southern_subsaharan_africa'
  | 'western_subsaharan_africa' | 'oceania';

export const WHO_LAB_COEF = """ + flat(LAB) + """;

export const WHO_NONLAB_COEF = """ + flat(NONLAB) + """;

/** Parametros de recalibracion por region OMS/GBD y sexo (2017). */
export const WHO_CAL_REGION: Record<string, readonly number[]> =
""" + flatrows(cal_region, 0) + """;

/** Parametros de recalibracion por pais (ISO alfa-3) y sexo (2017). */
export const WHO_CAL_COUNTRY: Record<string, readonly number[]> =
""" + flatrows(cal_country, 0) + """;

/** Mapeo pais (ISO alfa-3) -> region OMS/GBD. */
export const WHO_COUNTRY_REGION: Record<string, WhoRegion> =
""" + flat(country_region) + """;

/** Paises del selector con su nombre en espanol. */
export const WHO_COUNTRY_NAMES: Record<string, string> =
""" + flat(COUNTRY_NAMES) + """;

/** Nombres legibles de las 21 regiones. */
export const WHO_REGION_NAMES: Record<string, string> =
""" + flat(REGION_NAMES) + """;
"""
with open(f"{FRONT_DOMAIN}/whoData.ts", "w", encoding="utf-8") as fh:
    fh.write(ts)
print("whoData.ts:", os.path.getsize(f"{FRONT_DOMAIN}/whoData.ts"), "bytes")
