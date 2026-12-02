from decimal import Decimal

import pytest

from app.domain.score2_pure import Score2InputError, calculate_score2_pure


def test_score2_pure_female_applies_colombian_recalibration_factor():
    result = calculate_score2_pure(
        age=55,
        sex="female",
        current_smoker=True,
        systolic_bp_mmhg=140,
        total_cholesterol=5.5,
        total_cholesterol_unit="mmol/L",
        hdl_cholesterol=1.2,
        hdl_cholesterol_unit="mmol/L",
    )
    assert result.correction_factor == 0.75
    assert result.uncalibrated_probability == pytest.approx(0.04738810597489662)
    assert result.risk_percent == pytest.approx(7.408430754162976)


def test_score2_pure_male_applies_colombian_recalibration_factor():
    result = calculate_score2_pure(
        age=55,
        sex="male",
        current_smoker=True,
        systolic_bp_mmhg=140,
        total_cholesterol=5.5,
        total_cholesterol_unit="mmol/L",
        hdl_cholesterol=1.2,
        hdl_cholesterol_unit="mmol/L",
    )
    assert result.correction_factor == 0.61
    assert result.uncalibrated_probability == pytest.approx(0.06953261476155181)
    assert result.risk_percent == pytest.approx(6.763731380248601)


def test_cholesterol_mg_dl_is_converted_to_mmol_l():
    from_mg = calculate_score2_pure(
        age=55,
        sex="female",
        current_smoker=False,
        systolic_bp_mmhg=130,
        total_cholesterol=212.685,
        total_cholesterol_unit="mg/dL",
        hdl_cholesterol=46.404,
        hdl_cholesterol_unit="mg/dL",
    )
    from_mmol = calculate_score2_pure(
        age=55,
        sex="female",
        current_smoker=False,
        systolic_bp_mmhg=130,
        total_cholesterol=5.5,
        total_cholesterol_unit="mmol/L",
        hdl_cholesterol=1.2,
        hdl_cholesterol_unit="mmol/L",
    )
    assert from_mg.total_cholesterol_mmol_l == Decimal("5.5")
    assert from_mg.hdl_cholesterol_mmol_l == Decimal("1.2")
    assert from_mg.risk_percent == pytest.approx(from_mmol.risk_percent)


@pytest.mark.parametrize("age", [39, 70, True, 55.5])
def test_score2_pure_rejects_age_outside_supported_range(age):
    with pytest.raises(Score2InputError):
        calculate_score2_pure(
            age=age,
            sex="female",
            current_smoker=False,
            systolic_bp_mmhg=120,
            total_cholesterol=5.0,
            total_cholesterol_unit="mmol/L",
            hdl_cholesterol=1.2,
            hdl_cholesterol_unit="mmol/L",
        )


def test_score2_pure_rejects_nonfinite_and_inconsistent_lipids():
    with pytest.raises(Score2InputError):
        calculate_score2_pure(
            age=55,
            sex="female",
            current_smoker=False,
            systolic_bp_mmhg=float("nan"),
            total_cholesterol=5.0,
            total_cholesterol_unit="mmol/L",
            hdl_cholesterol=1.2,
            hdl_cholesterol_unit="mmol/L",
        )
    with pytest.raises(Score2InputError):
        calculate_score2_pure(
            age=55,
            sex="female",
            current_smoker=False,
            systolic_bp_mmhg=120,
            total_cholesterol=1.0,
            total_cholesterol_unit="mmol/L",
            hdl_cholesterol=1.2,
            hdl_cholesterol_unit="mmol/L",
        )


@pytest.mark.parametrize("sbp", [89.9, 200.1])
def test_score2_pure_rejects_systolic_pressure_outside_pure_colombia_range(sbp):
    with pytest.raises(Score2InputError):
        calculate_score2_pure(
            age=55, sex="female", current_smoker=False, systolic_bp_mmhg=sbp,
            total_cholesterol=5.5, total_cholesterol_unit="mmol/L",
            hdl_cholesterol=1.2, hdl_cholesterol_unit="mmol/L",
        )


@pytest.mark.parametrize("cholesterol", [114, 348])
def test_score2_pure_rejects_total_cholesterol_outside_pure_colombia_range(cholesterol):
    with pytest.raises(Score2InputError):
        calculate_score2_pure(
            age=55, sex="female", current_smoker=False, systolic_bp_mmhg=120,
            total_cholesterol=cholesterol, total_cholesterol_unit="mg/dL",
            hdl_cholesterol=46, hdl_cholesterol_unit="mg/dL",
        )
