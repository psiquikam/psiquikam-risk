"""Implementacion de referencia en Python de PREVENT (AHA 2023), percentiles PREVENT
y WHO 2019, para validar antes de portar a TypeScript en el frontend.

Fuentes:
- preventr (martingmayer/preventr): coeficientes extraidos de sysdata.rda
- WHORiskCalculator (cran/WHORiskCalculator): algoritmo + calibraciones sysdata.rda
- preventpercentiles (nwkhanlab/preventpercentiles): tablas prevent30Ypercentiles.xlsx
"""
from __future__ import annotations

import json
import math
import os
from bisect import bisect_left

RESEARCH = os.environ.get("PSIQUIKAM_REFERENCE_DIR", os.path.join(os.path.dirname(__file__), "reference-repos"))
PREVENT_JSON = os.path.join(RESEARCH, "prevent_coefficients.json")
PERCENTILE_JSON = os.path.join(RESEARCH, "prevent_percentiles.json")

CHOL_MGDL_PER_MMOL = 1.0 / 0.02586  # preventr: chol * 0.02586 (mg/dL -> mmol/L)

OUTCOMES = ["total_cvd", "ascvd", "heart_failure", "chd", "stroke"]

# Mapeo etiqueta de fila del paquete -> nombre de termino interno
ROW_TO_TERM = {
    "Age per 10 years": "age",
    "Age per 10 years squared": "age_squared",
    "non-HDL-C per 1 mmol/L": "non_hdl_c",
    "HDL-C per 0.3 mmol/L": "hdl_c",
    "SBP <110 per 20 mmHg": "sbp_lt_110",
    "SBP ≥110 per 20 mmHg": "sbp_gte_110",
    "Diabetes": "dm",
    "Current smoking": "smoking",
    "BMI <30, per 5 kg/m2": "bmi_lt_30",
    "BMI 30+, per 5 kg/m2": "bmi_gte_30",
    "eGFR <60, per -15 ml": "egfr_lt_60",
    "eGFR 60+, per -15 ml": "egfr_gte_60",
    "Anti-hypertensive use": "bp_tx",
    "Statin use": "statin",
    "Treated SBP ≥110 mm Hg per 20 mm Hg": "bp_tx_sbp_gte_110",
    "Treated non-HDL-C": "statin_non_hdl_c",
    "Age per 10yr * non-HDL-C per 1 mmol/L": "age_non_hdl_c",
    "Age per 10yr * HDL-C per 0.3 mmol/L": "age_hdl_c",
    "Age per 10yr * SBP ≥110 mm Hg per 20 mmHg": "age_sbp_gte_110",
    "Age per 10yr * diabetes": "age_dm",
    "Age per 10yr * current smoking": "age_smoking",
    "Age per 10yr * BMI 30+ per 5 kg/m2": "age_bmi_gte_30",
    "Age per 10yr * eGFR <60, per -15 ml": "age_egfr_lt_60",
    "ln-UACR, mg/g, per 1 ln unit": "ln_uacr",
    "Missing UACR/PCR/Dipstick": "missing_uacr",
    "SDI decile categories 4-6 vs. 1-3": "sdi_4_to_6",
    "SDI decile categories 7-10 vs. 1-3": "sdi_7_to_10",
    "Missing SDI": "missing_sdi",
    "HbA1c no DM, per 1%": "hba1c_no_dm",
    "HbA1c in DM, per 1%": "hba1c_dm",
    "Missing HbA1c": "missing_hba1c",
    "Constant": "constant",
}

with open(PREVENT_JSON, encoding="utf-8") as fh:
    _RAW = json.load(fh)

# Coeficientes por modelo/horizonte/sexo/desfecho, indexados por termino
PREVENT_COEF = {}
for table_key, rows in _RAW.items():
    model, horizon = table_key.rsplit("_", 1)
    for row_label, cols in rows.items():
        term = ROW_TO_TERM[row_label]
        for col, val in cols.items():
            if val is None:
                continue
            sex, outcome = col.split("_", 1)
            PREVENT_COEF.setdefault(model, {}).setdefault(horizon, {}).setdefault(sex, {}).setdefault(outcome, {})[term] = val


def build_prevent_terms(age, sex, sbp, bp_tx, total_c, hdl_c, chol_unit,
                        statin, dm, smoking, egfr, bmi,
                        uacr=None, hba1c=None, sdi_decile=None):
    """Construye el vector de terminos exactamente como preventr::prep_terms."""
    if chol_unit == "mg/dL":
        total_mmol = total_c * 0.02586
        hdl_mmol = hdl_c * 0.02586
    else:
        total_mmol = total_c
        hdl_mmol = hdl_c
    terms = {}
    terms["age"] = (age - 55.0) / 10.0
    terms["age_squared"] = terms["age"] ** 2
    terms["non_hdl_c"] = (total_mmol - hdl_mmol) - 3.5
    terms["hdl_c"] = (hdl_mmol - 1.3) / 0.3
    terms["sbp_lt_110"] = (min(sbp, 110.0) - 110.0) / 20.0
    terms["sbp_gte_110"] = (max(sbp, 110.0) - 130.0) / 20.0
    terms["dm"] = 1.0 if dm else 0.0
    terms["smoking"] = 1.0 if smoking else 0.0
    terms["bmi_lt_30"] = (min(bmi, 30.0) - 25.0) / 5.0
    terms["bmi_gte_30"] = (max(bmi, 30.0) - 30.0) / 5.0
    terms["egfr_lt_60"] = (min(egfr, 60.0) - 60.0) / -15.0
    terms["egfr_gte_60"] = (max(egfr, 60.0) - 90.0) / -15.0
    terms["bp_tx"] = 1.0 if bp_tx else 0.0
    terms["statin"] = 1.0 if statin else 0.0
    terms["bp_tx_sbp_gte_110"] = terms["bp_tx"] * terms["sbp_gte_110"]
    terms["statin_non_hdl_c"] = terms["statin"] * terms["non_hdl_c"]
    terms["age_non_hdl_c"] = terms["age"] * terms["non_hdl_c"]
    terms["age_hdl_c"] = terms["age"] * terms["hdl_c"]
    terms["age_sbp_gte_110"] = terms["age"] * terms["sbp_gte_110"]
    terms["age_dm"] = terms["age"] * terms["dm"]
    terms["age_smoking"] = terms["age"] * terms["smoking"]
    terms["age_bmi_gte_30"] = terms["age"] * terms["bmi_gte_30"]
    terms["age_egfr_lt_60"] = terms["age"] * terms["egfr_lt_60"]
    terms["ln_uacr"] = math.log(uacr) if uacr is not None else 0.0
    terms["missing_uacr"] = 0.0 if uacr is not None else 1.0
    terms["sdi_4_to_6"] = 1.0 if (sdi_decile is not None and 4 <= sdi_decile <= 6) else 0.0
    terms["sdi_7_to_10"] = 1.0 if (sdi_decile is not None and 7 <= sdi_decile <= 10) else 0.0
    terms["missing_sdi"] = 0.0 if sdi_decile is not None else 1.0
    if hba1c is not None:
        terms["hba1c_no_dm"] = (hba1c - 5.3) if not dm else 0.0
        terms["hba1c_dm"] = (hba1c - 5.3) if dm else 0.0
        terms["missing_hba1c"] = 0.0
    else:
        terms["hba1c_no_dm"] = 0.0
        terms["hba1c_dm"] = 0.0
        terms["missing_hba1c"] = 1.0
    terms["constant"] = 1.0
    return terms


def calculate_prevent(model, horizon, sex, terms):
    """Riesgo PREVENT (logistico) para los 5 desfechos, en fraccion 0-1."""
    coefs = PREVENT_COEF[model][horizon][sex]
    result = {}
    for outcome in OUTCOMES:
        oc = coefs[outcome]
        log_odds = sum(coef * terms[term] for term, coef in oc.items())
        result[outcome] = math.exp(log_odds) / (1.0 + math.exp(log_odds))
    return result


# ---------------- WHO 2019 ----------------
WHO_LAB_COEF = {
    "mi_chd": {
        "male": dict(age=0.0719227, chol=0.2284944, sbp=0.0132183, dm=0.6410114,
                     smoking=0.5638109, chol_age=-0.0045806, sbp_age=-0.0001576,
                     dm_age=-0.0124966, smoking_age=-0.0182545, s0=0.9540108),
        "female": dict(age=0.1020713, chol=0.2050377, sbp=0.015823, dm=1.070358,
                       smoking=1.053223, chol_age=-0.0051932, sbp_age=-0.0001378,
                       dm_age=-0.0234174, smoking_age=-0.0332666, s0=0.9894159),
    },
    "stroke": {
        "male": dict(age=0.0986578, chol=0.029526, sbp=0.0222629, dm=0.6268712,
                     smoking=0.4981217, chol_age=0.00142, sbp_age=-0.0004147,
                     dm_age=-0.026302, smoking_age=-0.0150561, s0=0.9849257),
        "female": dict(age=0.1056632, chol=0.0257782, sbp=0.0206278, dm=0.8581998,
                       smoking=0.7443627, chol_age=-0.0021387, sbp_age=-0.0004897,
                       dm_age=-0.0209826, smoking_age=-0.0200822, s0=0.9890569),
    },
}

WHO_NONLAB_COEF = {
    "mi_chd": {
        "male": dict(age=0.073593, bmi=0.0337219, sbp=0.0133937, smoking=0.5954767,
                     bmi_age=-0.0010432, sbp_age=-0.0001837, smoking_age=-0.0200831,
                     s0=0.9544258),
        "female": dict(age=0.1049418, bmi=0.0257616, sbp=0.016726, smoking=1.093132,
                       bmi_age=-0.0006537, sbp_age=-0.0001966, smoking_age=-0.0343739,
                       s0=0.9887124),
    },
    "stroke": {
        "male": dict(age=0.097674, bmi=0.0159518, sbp=0.0227294, smoking=0.4999862,
                     bmi_age=-0.0003516, sbp_age=-0.0004374, smoking_age=-0.0153895,
                     s0=0.9848260),
        "female": dict(age=0.1046105, bmi=0.0036406, sbp=0.0216741, smoking=0.7399405,
                       bmi_age=-0.0000129, sbp_age=-0.0005311, smoking_age=-0.0203997,
                       s0=0.9885706),
    },
}


def _who_uncalibrated(coef, outcome, sex, age_c, sbp_c, x_c, x_name, smoking, dm):
    b = coef[outcome][sex]
    smk = 1.0 if smoking else 0.0
    lp = (b["age"] * age_c + b[x_name] * x_c + b["sbp"] * sbp_c + b["smoking"] * smk
          + b[f"{x_name}_age"] * x_c * age_c + b["sbp_age"] * sbp_c * age_c
          + b["smoking_age"] * smk * age_c)
    if dm is not None:
        dmv = 1.0 if dm else 0.0
        lp += b["dm"] * dmv + b["dm_age"] * dmv * age_c
    return 1.0 - math.pow(b["s0"], math.exp(lp))


def _who_recalibrate(risk, cons, slope):
    return 1.0 - math.exp(-math.exp(cons + slope * math.log(-math.log(1.0 - risk))))


def who_calibration_year(year):
    year = math.floor(year)
    return 5 * math.floor(year / 5) if year <= 2015 else year


def calculate_who_risk(age, sex, sbp, cholesterol_mmol, smoking, diabetes,
                       region, cal_params, year=2017):
    """WHO 2019 modelo laboratorio. cal_params: dict[(level,code,sex,year)] -> dict."""
    age_c = age - 60.0
    sbp_c = sbp - 120.0
    chol_c = cholesterol_mmol - 6.0
    p_chd = _who_uncalibrated(WHO_LAB_COEF, "mi_chd", sex, age_c, sbp_c, chol_c, "chol", smoking, diabetes)
    p_stroke = _who_uncalibrated(WHO_LAB_COEF, "stroke", sex, age_c, sbp_c, chol_c, "chol", smoking, diabetes)
    cal = cal_params[("region", region, sex, who_calibration_year(year))]
    p_chd = _who_recalibrate(p_chd, cal["lab_chd_cons"], cal["lab_chd_slope"])
    p_stroke = _who_recalibrate(p_stroke, cal["lab_stroke_cons"], cal["lab_stroke_slope"])
    return 1.0 - (1.0 - p_chd) * (1.0 - p_stroke)


def calculate_who_risk_nonlab(age, sex, sbp, bmi, smoking, region, cal_params, year=2017):
    age_c = age - 60.0
    sbp_c = sbp - 120.0
    bmi_c = bmi - 25.0
    p_chd = _who_uncalibrated(WHO_NONLAB_COEF, "mi_chd", sex, age_c, sbp_c, bmi_c, "bmi", smoking, None)
    p_stroke = _who_uncalibrated(WHO_NONLAB_COEF, "stroke", sex, age_c, sbp_c, bmi_c, "bmi", smoking, None)
    cal = cal_params[("region", region, sex, who_calibration_year(year))]
    p_chd = _who_recalibrate(p_chd, cal["nonlab_chd_cons"], cal["nonlab_chd_slope"])
    p_stroke = _who_recalibrate(p_stroke, cal["nonlab_stroke_cons"], cal["nonlab_stroke_slope"])
    return 1.0 - (1.0 - p_chd) * (1.0 - p_stroke)


# ---------------- Percentiles PREVENT 30y ----------------
with open(PERCENTILE_JSON, encoding="utf-8") as fh:
    PERCENTILES = json.load(fh)

PERCENTILE_SHEET = {
    ("cvd", "female"): "30y CVD F",
    ("cvd", "male"): "30y CVD M",
    ("ascvd", "female"): "30y ASCVD F",
    ("ascvd", "male"): "30y ASCVD M",
    ("heart_failure", "female"): "30y HF F",
    ("heart_failure", "male"): "30y HF M",
}


def prevent_percentile(age, sex, outcome_key, risk_percent):
    sheet = PERCENTILES[PERCENTILE_SHEET[(outcome_key, sex)]]
    col = str(age) if not isinstance(age, str) else age
    risks = [row[col] for row in sheet["rows"]]
    for i, value in enumerate(risks):
        if value >= risk_percent:
            return sheet["rows"][i]["percentile"]
    return 99
