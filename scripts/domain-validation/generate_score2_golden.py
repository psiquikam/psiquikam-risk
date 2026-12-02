#!/usr/bin/env python3
"""Genera casos dorados de SCORE2-PURE usando la implementación Python de referencia
(backend/app/domain/score2_pure.py) y los imprime como JSON para el arnés TS."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # scripts/domain-validation -> raíz del repo
sys.path.insert(0, os.path.join(ROOT, "backend"))
from app.domain.score2_pure import calculate_score2_pure, Score2InputError  # noqa: E402

# Casos representativos: hombres/mujeres, fumadores/no, unidades mg/dL y mmol/L,
# bordes de edad 40/69, y rangos de error (para validar mensajes).
cases = [
    dict(age=55, sex="female", current_smoker=True, systolic_bp_mmhg=136,
         total_cholesterol=218, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=44, hdl_cholesterol_unit="mg/dL"),
    dict(age=55, sex="male", current_smoker=False, systolic_bp_mmhg=132,
         total_cholesterol=210, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=46, hdl_cholesterol_unit="mg/dL"),
    dict(age=40, sex="female", current_smoker=False, systolic_bp_mmhg=90,
         total_cholesterol=115, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=60, hdl_cholesterol_unit="mg/dL"),
    dict(age=69, sex="male", current_smoker=True, systolic_bp_mmhg=200,
         total_cholesterol=347, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=30, hdl_cholesterol_unit="mg/dL"),
    dict(age=60, sex="female", current_smoker=False, systolic_bp_mmhg=120,
         total_cholesterol=6.0, total_cholesterol_unit="mmol/L",
         hdl_cholesterol=1.3, hdl_cholesterol_unit="mmol/L"),
    dict(age=50, sex="male", current_smoker=True, systolic_bp_mmhg=150,
         total_cholesterol=5.2, total_cholesterol_unit="mmol/L",
         hdl_cholesterol=0.9, hdl_cholesterol_unit="mmol/L"),
    dict(age=45, sex="female", current_smoker=False, systolic_bp_mmhg=105,
         total_cholesterol=160, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=70, hdl_cholesterol_unit="mg/dL"),
    dict(age=62, sex="male", current_smoker=False, systolic_bp_mmhg=170,
         total_cholesterol=240, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=35, hdl_cholesterol_unit="mg/dL"),
]

golden = []
for case in cases:
    result = calculate_score2_pure(**case)
    golden.append({
        "input": case,
        "expected": {
            "risk_percent": round(result.risk_percent, 10),
            "uncalibrated_percent": round(result.uncalibrated_probability * 100, 10),
            "high_risk_percent": round(result.high_risk_region_probability * 100, 10),
            "correction_factor": result.correction_factor,
            "total_cholesterol_mmol_l": float(result.total_cholesterol_mmol_l),
            "hdl_cholesterol_mmol_l": float(result.hdl_cholesterol_mmol_l),
        },
    })

# Casos de error: mismos mensajes que debe reproducir el puerto TS.
error_cases = [
    dict(age=39, sex="female", current_smoker=False, systolic_bp_mmhg=120,
         total_cholesterol=200, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=45, hdl_cholesterol_unit="mg/dL"),
    dict(age=70, sex="female", current_smoker=False, systolic_bp_mmhg=120,
         total_cholesterol=200, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=45, hdl_cholesterol_unit="mg/dL"),
    dict(age=55, sex="female", current_smoker=False, systolic_bp_mmhg=89,
         total_cholesterol=200, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=45, hdl_cholesterol_unit="mg/dL"),
    dict(age=55, sex="female", current_smoker=False, systolic_bp_mmhg=120,
         total_cholesterol=114, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=45, hdl_cholesterol_unit="mg/dL"),
    dict(age=55, sex="female", current_smoker=False, systolic_bp_mmhg=120,
         total_cholesterol=200, total_cholesterol_unit="mg/dL",
         hdl_cholesterol=210, hdl_cholesterol_unit="mg/dL"),
    dict(age=55, sex="female", current_smoker=False, systolic_bp_mmhg=120,
         total_cholesterol=200, total_cholesterol_unit="g/L",
         hdl_cholesterol=45, hdl_cholesterol_unit="mg/dL"),
]

errors = []
for case in error_cases:
    try:
        calculate_score2_pure(**case)
        raise SystemExit(f"El caso de error no falló: {case}")
    except Score2InputError as exc:
        errors.append({"input": case, "message": str(exc)})

out = {"score2": golden, "score2_errors": errors}
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "score2_cases.json")
with open(path, "w", encoding="utf-8") as fh:
    json.dump(out, fh, ensure_ascii=False, indent=1)
print(f"OK: {len(golden)} casos dorados y {len(errors)} casos de error -> {path}")
for row in golden:
    print(f"  {row['input']['sex']:6s} {row['input']['age']}y -> {row['expected']['risk_percent']:.4f}%")
