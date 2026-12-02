"""Genera salidas doradas (golden outputs) de la implementacion de referencia
Python (ya validada contra las referencias publicadas) para comparar la
implementacion TypeScript: 600 casos aleatorios a 2017 mas los 7 casos del
fixture Stata que usan 2017.
"""
import csv
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
REFERENCE_DIR = os.environ.get("PSIQUIKAM_REFERENCE_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference-repos"))

import pyreadr

from models_ref import calculate_who_risk, calculate_who_risk_nonlab, build_prevent_terms, calculate_prevent

random.seed(20261202)

r = pyreadr.read_r(os.path.join(REFERENCE_DIR, "WHORiskCalculator", "R", "sysdata.rda"))
df = r[".calibration_parameters"]
cal = {}
for _, row in df.iterrows():
    key = (row["level"], row["code"], row["sex"], int(row["year"]))
    cal[key] = {
        "lab_chd_cons": row["lab_chd_cons"], "lab_chd_slope": row["lab_chd_slope"],
        "lab_stroke_cons": row["lab_stroke_cons"], "lab_stroke_slope": row["lab_stroke_slope"],
        "nonlab_chd_cons": row["nonlab_chd_cons"], "nonlab_chd_slope": row["nonlab_chd_slope"],
        "nonlab_stroke_cons": row["nonlab_stroke_cons"], "nonlab_stroke_slope": row["nonlab_stroke_slope"],
    }

with open(os.path.join(REFERENCE_DIR, "who_country_region.json"), encoding="utf-8") as fh:
    country_region = json.load(fh)

REGIONS = sorted(set(df[df.level == "region"]["code"]))
COUNTRIES_WITH_2017 = sorted(set(df[(df.level == "country") & (df.year == 2017)]["code"]))

# --- WHO golden cases (2017) ---
def who_with_recal(age, sex, sbp, chol_mmol, smoking, diabetes, country, region, recal):
    """WHO laboratorio respetando la recalibracion pedida (pais con fallback a region)."""
    calyear = 2017
    if recal == "country":
        key = ("country", country, sex, calyear)
        params = cal.get(key)
    else:
        params = None
    if params is None:
        params = cal[("region", region, sex, calyear)]
    from models_ref import _who_uncalibrated, _who_recalibrate, WHO_LAB_COEF
    age_c = age - 60.0
    sbp_c = sbp - 120.0
    chol_c = chol_mmol - 6.0
    p_chd = _who_uncalibrated(WHO_LAB_COEF, "mi_chd", sex, age_c, sbp_c, chol_c, "chol", smoking, diabetes)
    p_stroke = _who_uncalibrated(WHO_LAB_COEF, "stroke", sex, age_c, sbp_c, chol_c, "chol", smoking, diabetes)
    p_chd = _who_recalibrate(p_chd, params["lab_chd_cons"], params["lab_chd_slope"])
    p_stroke = _who_recalibrate(p_stroke, params["lab_stroke_cons"], params["lab_stroke_slope"])
    return 1.0 - (1.0 - p_chd) * (1.0 - p_stroke)


def who_nonlab_with_recal(age, sex, sbp, bmi, smoking, country, region, recal):
    calyear = 2017
    if recal == "country":
        key = ("country", country, sex, calyear)
        params = cal.get(key)
    else:
        params = None
    if params is None:
        params = cal[("region", region, sex, calyear)]
    from models_ref import _who_uncalibrated, _who_recalibrate, WHO_NONLAB_COEF
    age_c = age - 60.0
    sbp_c = sbp - 120.0
    bmi_c = bmi - 25.0
    p_chd = _who_uncalibrated(WHO_NONLAB_COEF, "mi_chd", sex, age_c, sbp_c, bmi_c, "bmi", smoking, None)
    p_stroke = _who_uncalibrated(WHO_NONLAB_COEF, "stroke", sex, age_c, sbp_c, bmi_c, "bmi", smoking, None)
    p_chd = _who_recalibrate(p_chd, params["nonlab_chd_cons"], params["nonlab_chd_slope"])
    p_stroke = _who_recalibrate(p_stroke, params["nonlab_stroke_cons"], params["nonlab_stroke_slope"])
    return 1.0 - (1.0 - p_chd) * (1.0 - p_stroke)


who_cases = []
for _ in range(300):
    sex = random.choice(["male", "female"])
    age = round(random.uniform(40, 80), 1)
    sbp = round(random.uniform(90, 200), 1)
    chol_mgdl = round(random.uniform(140, 300), 1)
    bmi = round(random.uniform(17, 40), 1)
    smoking = random.random() < 0.35
    diabetes = random.random() < 0.25
    country = random.choice(COUNTRIES_WITH_2017)
    region = country_region[country]
    recal = random.choice(["region", "country"])
    who_cases.append({
        "age": age, "sex": sex, "sbp": sbp, "cholMgDl": chol_mgdl, "bmi": bmi,
        "smoking": smoking, "diabetes": diabetes, "country": country,
        "region": region, "recalibration": recal,
        "labRisk": who_with_recal(age, sex, sbp, chol_mgdl * (1 / 38.67), smoking, diabetes, country, region, recal),
        "nonlabRisk": who_nonlab_with_recal(age, sex, sbp, bmi, smoking, country, region, recal),
    })

# Casos 2017 del fixture Stata
with open(os.path.join(REFERENCE_DIR, "WHORiskCalculator", "tests", "testthat", "fixtures", "stata_reference.csv"), newline="", encoding="utf-8") as fh:
    for row in csv.DictReader(fh):
        if int(row["year"]) != 2017:
            continue
        sex = row["sex"]
        age = float(row["age"])
        sbp = float(row["sbp"])
        chol = float(row["cholesterol"])
        bmi = float(row["bmi"])
        smoking = row["smoking"] == "1"
        diabetes = row["diabetes"] == "1"
        country = row["country"]
        region = country_region[country]
        recal = row["recalibration"]
        who_cases.append({
            "age": age, "sex": sex, "sbp": sbp, "cholMmol": chol, "bmi": bmi,
            "smoking": smoking, "diabetes": diabetes, "country": country,
            "region": region, "recalibration": recal,
            "labRisk": who_with_recal(age, sex, sbp, chol, smoking, diabetes, country, region, recal),
            "nonlabRisk": who_nonlab_with_recal(age, sex, sbp, bmi, smoking, country, region, recal),
            "refLab": float(row["ref_lab"]), "refNonlab": float(row["ref_nonlab"]),
        })

# --- PREVENT golden cases ---
prevent_cases = []
for _ in range(200):
    sex = random.choice(["female", "male"])
    age = random.randint(30, 79)
    sbp = round(random.uniform(90, 180), 1)
    total_mgdl = round(random.uniform(140, 300), 1)
    hdl_mgdl = round(random.uniform(25, 90), 1)
    if total_mgdl * 0.02586 - hdl_mgdl * 0.02586 <= 0.01:
        total_mgdl = hdl_mgdl + 40
    egfr = round(random.uniform(30, 120), 1)
    bmi = round(random.uniform(18.5, 39.9), 1)
    uacr = None if random.random() < 0.5 else round(random.uniform(5, 800), 1)
    hba1c = None if random.random() < 0.5 else round(random.uniform(4.5, 12), 1)
    inp = dict(age=age, sex=sex, sbp=sbp, bp_tx=random.random() < 0.5,
               total_c=total_mgdl, hdl_c=hdl_mgdl, chol_unit="mg/dL",
               statin=random.random() < 0.3, dm=random.random() < 0.25,
               smoking=random.random() < 0.3, egfr=egfr, bmi=bmi,
               uacr=uacr, hba1c=hba1c)
    terms = build_prevent_terms(**inp)
    out = {}
    for model in ["base", "uacr", "hba1c", "full"]:
        for horizon in ["10yr", "30yr"]:
            res = calculate_prevent(model, horizon, sex, terms)
            out[f"{model}_{horizon}"] = res
    prevent_cases.append({**inp, "expected": out})

with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "golden_cases.json"), "w", encoding="utf-8") as fh:
    json.dump({"who": who_cases, "prevent": prevent_cases}, fh)
print(f"who_cases={len(who_cases)} prevent_cases={len(prevent_cases)}")
