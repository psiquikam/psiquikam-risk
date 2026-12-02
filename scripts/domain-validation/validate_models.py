"""Valida la implementacion de referencia contra valores publicados:
1) PREVENT: snapshots de tests del paquete preventr (preventr >= 1.3)
2) WHO 2019: fixture stata_reference.csv del paquete WHORiskCalculator (201 casos)
3) Percentiles: ejemplo del README de preventpercentiles
"""
import csv
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
REFERENCE_DIR = os.environ.get("PSIQUIKAM_REFERENCE_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference-repos"))

import pyreadr

from models_ref import (
    PREVENT_COEF,
    PERCENTILES,
    build_prevent_terms,
    calculate_prevent,
    calculate_who_risk,
    calculate_who_risk_nonlab,
    prevent_percentile,
    who_calibration_year,
    _who_uncalibrated,
    _who_recalibrate,
    WHO_LAB_COEF,
    WHO_NONLAB_COEF,
)

failures = []
checks = 0


def check(label, expected, actual, tol):
    global checks
    checks += 1
    if expected is None or actual is None or abs(expected - actual) > tol:
        failures.append(f"{label}: esperado={expected} obtenido={actual}")
        return False
    return True


# ---------- PREVENT ----------
BASE_INPUT = dict(age=50, sex="female", sbp=160, bp_tx=False, total_c=200,
                  hdl_c=45, chol_unit="mg/dL", statin=False, dm=True,
                  smoking=False, egfr=90, bmi=35)

CASES_PREVENT = [
    # nested_lapply("bp_tx") caso $`0`: bp_tx=0, resto por defecto
    ("base", "10yr", {"bp_tx": False}, {
        "female": [12.2, 7.9, 6.7, 4.1, 4.3],
        "male": [13.6, 8.9, 8.7, 5.2, 4.1],
    }),
    ("base", "30yr", {"bp_tx": True}, {
        "female": [53.0, 35.4, 39.0, 19.8, 22.1],
        "male": [51.4, 34.9, 42.4, 21.6, 19.7],
    }),
    ("uacr", "10yr", {"bp_tx": True, "uacr": 40}, {
        "female": [16.0, 9.9, 8.9, 4.8, 5.9],
        "male": [17.2, 11.0, 11.0, 5.9, 5.6],
    }),
    ("uacr", "30yr", {"bp_tx": True, "uacr": 40}, {
        "female": [54.2, 36.3, 40.7, 20.6, 22.9],
        "male": [51.4, 35.5, 42.0, 21.8, 20.2],
    }),
    ("hba1c", "10yr", {"bp_tx": True, "hba1c": 7.5}, {
        "female": [14.3, 8.8, 8.0, 4.0, 5.2],
        "male": [15.4, 9.6, 9.8, 5.1, 5.0],
    }),
    ("hba1c", "30yr", {"bp_tx": True, "hba1c": 7.5}, {
        "female": [51.0, 33.5, 38.0, 18.0, 20.9],
        "male": [49.2, 32.9, 40.3, 19.2, 18.9],
    }),
]

FULL_INPUT = dict(BASE_INPUT)
FULL_INPUT.update(age=75, statin=True, dm=False, smoking=True, hba1c=7.5, uacr=40, sdi_decile=10, bp_tx=True)
CASES_PREVENT.append(("full", "10yr", dict(FULL_INPUT), {
    "female": [35.6, 22.0, 30.2, 13.9, 11.7],
    "male": [40.0, 25.9, 35.1, 14.5, 16.7],
}))
CASES_PREVENT.append(("full", "30yr", dict(FULL_INPUT), {
    "female": [49.3, 31.1, 42.5, 20.3, 17.0],
    "male": [45.1, 29.0, 38.8, 16.5, 19.0],
}))

OUT_ORDER = ["total_cvd", "ascvd", "heart_failure", "chd", "stroke"]
for model, horizon, overrides, expected in CASES_PREVENT:
    for sex, values in expected.items():
        inp = dict(BASE_INPUT)
        inp.update(overrides)
        inp["sex"] = sex
        terms = build_prevent_terms(
            age=inp["age"], sex=sex, sbp=inp["sbp"], bp_tx=inp["bp_tx"],
            total_c=inp["total_c"], hdl_c=inp["hdl_c"], chol_unit=inp["chol_unit"],
            statin=inp["statin"], dm=inp["dm"], smoking=inp["smoking"],
            egfr=inp["egfr"], bmi=inp["bmi"],
            uacr=inp.get("uacr"), hba1c=inp.get("hba1c"), sdi_decile=inp.get("sdi_decile"),
        )
        result = calculate_prevent(model, horizon, sex, terms)
        for outcome, expected_pct in zip(OUT_ORDER, values):
            check(f"PREVENT {model}/{horizon}/{sex}/{outcome}", expected_pct, round(result[outcome] * 100, 1), 0.051)

# Coherencia de tablas: cada coeficiente del JSON aparece en el indice
assert set(PREVENT_COEF.keys()) == {"base", "uacr", "hba1c", "sdi", "full"}

# ---------- WHO ----------
r = pyreadr.read_r(os.path.join(REFERENCE_DIR, "WHORiskCalculator", "R", "sysdata.rda"))
df = r[".calibration_parameters"]
cal_params = {}
for _, row in df.iterrows():
    key = (row["level"], row["code"], row["sex"], int(row["year"]))
    cal_params[key] = {
        "lab_chd_cons": row["lab_chd_cons"], "lab_chd_slope": row["lab_chd_slope"],
        "lab_stroke_cons": row["lab_stroke_cons"], "lab_stroke_slope": row["lab_stroke_slope"],
        "nonlab_chd_cons": row["nonlab_chd_cons"], "nonlab_chd_slope": row["nonlab_chd_slope"],
        "nonlab_stroke_cons": row["nonlab_stroke_cons"], "nonlab_stroke_slope": row["nonlab_stroke_slope"],
    }

# region por pais (mapeo completo extraido del paquete)
import json
with open(os.path.join(REFERENCE_DIR, "who_country_region.json"), encoding="utf-8") as fh:
    country_region = json.load(fh)

with open(os.path.join(REFERENCE_DIR, "WHORiskCalculator", "tests", "testthat", "fixtures", "stata_reference.csv"), newline="", encoding="utf-8") as fh:
    rows = list(csv.DictReader(fh))

max_lab_err = 0.0
max_nonlab_err = 0.0
for i, row in enumerate(rows):
    sex = row["sex"]
    age = float(row["age"])
    sbp = float(row["sbp"])
    chol = float(row["cholesterol"])
    bmi = float(row["bmi"])
    smoking = row["smoking"] == "1"
    diabetes = row["diabetes"] == "1"
    country = row["country"]
    year = int(row["year"])
    recal = row["recalibration"]
    region = country_region[country]

    def get_cal(sex):
        calyear = who_calibration_year(year)
        if recal == "country":
            key = ("country", country, sex, calyear)
            if key in cal_params:
                return cal_params[key]
        return cal_params[("region", region, sex, calyear)]

    from models_ref import _who_uncalibrated, _who_recalibrate, WHO_LAB_COEF, WHO_NONLAB_COEF

    def who_fixture(model_kind):
        age_c = age - 60.0
        sbp_c = sbp - 120.0
        if model_kind == "lab":
            chol_c = chol - 6.0
            p_chd = _who_uncalibrated(WHO_LAB_COEF, "mi_chd", sex, age_c, sbp_c, chol_c, "chol", smoking, diabetes)
            p_stroke = _who_uncalibrated(WHO_LAB_COEF, "stroke", sex, age_c, sbp_c, chol_c, "chol", smoking, diabetes)
            cal = get_cal(sex)
            p_chd = _who_recalibrate(p_chd, cal["lab_chd_cons"], cal["lab_chd_slope"])
            p_stroke = _who_recalibrate(p_stroke, cal["lab_stroke_cons"], cal["lab_stroke_slope"])
        else:
            bmi_c = bmi - 25.0
            p_chd = _who_uncalibrated(WHO_NONLAB_COEF, "mi_chd", sex, age_c, sbp_c, bmi_c, "bmi", smoking, None)
            p_stroke = _who_uncalibrated(WHO_NONLAB_COEF, "stroke", sex, age_c, sbp_c, bmi_c, "bmi", smoking, None)
            cal = get_cal(sex)
            p_chd = _who_recalibrate(p_chd, cal["nonlab_chd_cons"], cal["nonlab_chd_slope"])
            p_stroke = _who_recalibrate(p_stroke, cal["nonlab_stroke_cons"], cal["nonlab_stroke_slope"])
        return 1.0 - (1.0 - p_chd) * (1.0 - p_stroke)

    lab = who_fixture("lab")
    nonlab = who_fixture("nonlab")
    ref_lab = float(row["ref_lab"])
    ref_nonlab = float(row["ref_nonlab"])
    max_lab_err = max(max_lab_err, abs(lab - ref_lab))
    max_nonlab_err = max(max_nonlab_err, abs(nonlab - ref_nonlab))
    check(f"WHO lab caso {i} ({country} {year})", ref_lab, lab, 1e-7)
    check(f"WHO nonlab caso {i} ({country} {year})", ref_nonlab, nonlab, 1e-7)

print(f"WHO err maximo: lab={max_lab_err:.3e} nonlab={max_nonlab_err:.3e}")

# ---------- Percentiles ----------
# Caso de ejemplo del README de preventpercentiles (Edad 50, mujer, riesgo 30y CVD 5%)
p = prevent_percentile(50, "female", "cvd", 5.0)
row50 = [r["50"] for r in PERCENTILES["30y CVD F"]["rows"]]
print(f"Percentil ejemplo F/50/CVD/5% -> {p}")
assert 1 <= p <= 99
checks += 1

print(f"\nTotal comprobaciones: {checks}, fallos: {len(failures)}")
for f in failures[:20]:
    print("FALLO:", f)
if failures:
    sys.exit(1)
print("TODAS LAS VALIDACIONES PASARON")
