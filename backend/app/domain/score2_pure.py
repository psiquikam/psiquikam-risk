"""SCORE2-PURE Colombia implementation for the restricted MVP population.

The SCORE2 linear predictor follows the published SCORE2 coefficients and
baseline survival (Hageman et al., 2021). The Colombian recalibration applies
the sex-specific multiplicative factors recommended by the current IETS GPC
for SCORE2-PURE (0.75 women; 0.61 men).

This module deliberately does not assign clinical risk categories or treatment
recommendations. It returns an estimate only.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
import math

MODEL_CODE = "SCORE2-PURE-CO"
MODEL_VERSION = "1.0.0"
CHOLESTEROL_MGDL_PER_MMOL = Decimal("38.67")

# Published SCORE2 coefficients, age 40-69, non-diabetic primary prevention.
COEFFICIENTS = {
    "male": {
        "age": 0.3742,
        "smoking": 0.6012,
        "sbp": 0.2777,
        "total_cholesterol": 0.1458,
        "hdl": -0.2698,
        "age_smoking": -0.0755,
        "age_sbp": -0.0255,
        "age_total_cholesterol": -0.0281,
        "age_hdl": 0.0426,
        "baseline_survival": 0.9605,
        "high_risk_scale_1": 0.3207,
        "high_risk_scale_2": 0.9360,
        "colombia_factor": 0.61,
    },
    "female": {
        "age": 0.4648,
        "smoking": 0.7744,
        "sbp": 0.3131,
        "total_cholesterol": 0.1002,
        "hdl": -0.2606,
        "age_smoking": -0.1088,
        "age_sbp": -0.0277,
        "age_total_cholesterol": -0.0226,
        "age_hdl": 0.0613,
        "baseline_survival": 0.9776,
        "high_risk_scale_1": 0.5710,
        "high_risk_scale_2": 0.9369,
        "colombia_factor": 0.75,
    },
}


class Score2InputError(ValueError):
    """Input cannot be used by this implementation of SCORE2-PURE."""


def decimal_value(value: object, field: str) -> Decimal:
    if isinstance(value, bool) or value is None:
        raise Score2InputError(f"{field} debe ser un valor numérico")
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise Score2InputError(f"{field} debe ser un valor numérico") from None
    if not result.is_finite():
        raise Score2InputError(f"{field} debe ser un valor finito")
    return result


def cholesterol_to_mmol(value: object, unit: object, field: str) -> Decimal:
    amount = decimal_value(value, field)
    if unit == "mg/dL":
        amount = amount / CHOLESTEROL_MGDL_PER_MMOL
    elif unit != "mmol/L":
        raise Score2InputError(f"La unidad de {field} debe ser mg/dL o mmol/L")
    if amount <= 0 or amount > Decimal("20"):
        raise Score2InputError(f"{field} está fuera del rango técnico de captura (0–20 mmol/L)")
    return amount


@dataclass(frozen=True)
class Score2PureResult:
    age: int
    sex: str
    current_smoker: bool
    systolic_bp_mmhg: Decimal
    total_cholesterol_mmol_l: Decimal
    hdl_cholesterol_mmol_l: Decimal
    uncalibrated_probability: float
    high_risk_region_probability: float
    correction_factor: float
    calibrated_probability: float
    risk_percent: float


def calculate_score2_pure(
    *,
    age: int,
    sex: str,
    current_smoker: bool,
    systolic_bp_mmhg: object,
    total_cholesterol: object,
    total_cholesterol_unit: object,
    hdl_cholesterol: object,
    hdl_cholesterol_unit: object,
) -> Score2PureResult:
    """Calculate SCORE2, then apply the Colombian PURE multiplicative factor.

    Bounds below are technical input guardrails, not diagnostic thresholds.
    Eligibility (age, primary HTA, no diabetes/prior CVD) is enforced by API.
    """
    if isinstance(age, bool) or not isinstance(age, int) or not 40 <= age <= 69:
        raise Score2InputError("SCORE2-PURE está delimitado a edades de 40 a 69 años")
    if sex not in COEFFICIENTS:
        raise Score2InputError("SCORE2-PURE requiere sexo femenino o masculino para el modelo")
    if not isinstance(current_smoker, bool):
        raise Score2InputError("El estado de tabaquismo debe estar definido")

    sbp = decimal_value(systolic_bp_mmhg, "La presión arterial sistólica")
    if sbp < Decimal("90") or sbp > Decimal("200"):
        raise Score2InputError("La presión arterial sistólica está fuera del rango de inclusión utilizado en PURE-Colombia (90–200 mmHg)")

    total = cholesterol_to_mmol(total_cholesterol, total_cholesterol_unit, "El colesterol total")
    total_min = Decimal("115") / CHOLESTEROL_MGDL_PER_MMOL
    total_max = Decimal("347") / CHOLESTEROL_MGDL_PER_MMOL
    if total < total_min or total > total_max:
        raise Score2InputError("El colesterol total está fuera del rango de inclusión utilizado en PURE-Colombia (115–347 mg/dL)")
    hdl = cholesterol_to_mmol(hdl_cholesterol, hdl_cholesterol_unit, "El colesterol HDL")
    if total <= hdl:
        raise Score2InputError("El colesterol total debe ser mayor que el colesterol HDL")

    params = COEFFICIENTS[sex]
    age_c = (age - 60.0) / 5.0
    smoking = 1.0 if current_smoker else 0.0
    sbp_c = (float(sbp) - 120.0) / 20.0
    total_c = float(total) - 6.0
    hdl_c = (float(hdl) - 1.3) / 0.5

    linear_predictor = (
        params["age"] * age_c
        + params["smoking"] * smoking
        + params["sbp"] * sbp_c
        + params["total_cholesterol"] * total_c
        + params["hdl"] * hdl_c
        + params["age_smoking"] * age_c * smoking
        + params["age_sbp"] * age_c * sbp_c
        + params["age_total_cholesterol"] * age_c * total_c
        + params["age_hdl"] * age_c * hdl_c
    )

    uncalibrated = 1.0 - math.pow(params["baseline_survival"], math.exp(linear_predictor))
    # PURE-Colombia applied the SCORE2 high-risk algorithm based on Colombia's
    # age-standardized CVD mortality rates before the sex-specific ICI factor.
    uncalibrated = min(max(uncalibrated, 0.0), 1.0 - 1e-15)
    high_risk_probability = 1.0 - math.exp(-math.exp(
        params["high_risk_scale_1"]
        + params["high_risk_scale_2"] * math.log(-math.log(1.0 - uncalibrated))
    ))
    calibrated = high_risk_probability * params["colombia_factor"]
    calibrated = min(max(calibrated, 0.0), 1.0)

    return Score2PureResult(
        age=age,
        sex=sex,
        current_smoker=current_smoker,
        systolic_bp_mmhg=sbp,
        total_cholesterol_mmol_l=total,
        hdl_cholesterol_mmol_l=hdl,
        uncalibrated_probability=uncalibrated,
        high_risk_region_probability=high_risk_probability,
        correction_factor=params["colombia_factor"],
        calibrated_probability=calibrated,
        risk_percent=calibrated * 100.0,
    )
