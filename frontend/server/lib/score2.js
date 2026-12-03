/* Puerto JavaScript del servidor generado desde src/local/score2.ts (validado: 8154 comprobaciones). No editar a mano: regenerar con esbuild. */
const SCORE2_MODEL_CODE = "SCORE2-PURE-CO";
const SCORE2_MODEL_VERSION = "1.0.0";
const SCORE2_CHOLESTEROL_MGDL_PER_MMOL = 38.67;
const SCORE2_COEFFICIENTS = {
  male: {
    age: 0.3742,
    smoking: 0.6012,
    sbp: 0.2777,
    total_cholesterol: 0.1458,
    hdl: -0.2698,
    age_smoking: -0.0755,
    age_sbp: -0.0255,
    age_total_cholesterol: -0.0281,
    age_hdl: 0.0426,
    baseline_survival: 0.9605,
    high_risk_scale_1: 0.3207,
    high_risk_scale_2: 0.936,
    colombia_factor: 0.61
  },
  female: {
    age: 0.4648,
    smoking: 0.7744,
    sbp: 0.3131,
    total_cholesterol: 0.1002,
    hdl: -0.2606,
    age_smoking: -0.1088,
    age_sbp: -0.0277,
    age_total_cholesterol: -0.0226,
    age_hdl: 0.0613,
    baseline_survival: 0.9776,
    high_risk_scale_1: 0.571,
    high_risk_scale_2: 0.9369,
    colombia_factor: 0.75
  }
};
class Score2ValidationError extends Error {
}
function numericValue(value, field) {
  if (typeof value === "boolean" || value === null || value === void 0) {
    throw new Score2ValidationError(`${field} debe ser un valor num\xE9rico`);
  }
  const parsed = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(parsed)) {
    throw new Score2ValidationError(`${field} debe ser un valor num\xE9rico`);
  }
  return parsed;
}
function cholesterolToMmol(value, unit, field) {
  let amount = numericValue(value, field);
  if (unit === "mg/dL") {
    amount = amount / SCORE2_CHOLESTEROL_MGDL_PER_MMOL;
  } else if (unit !== "mmol/L") {
    throw new Score2ValidationError(`La unidad de ${field} debe ser mg/dL o mmol/L`);
  }
  if (amount <= 0 || amount > 20) {
    throw new Score2ValidationError(`${field} est\xE1 fuera del rango t\xE9cnico de captura (0\u201320 mmol/L)`);
  }
  return amount;
}
function calculateScore2Pure(input) {
  const { age, sex, current_smoker } = input;
  if (typeof age !== "number" || !Number.isInteger(age) || age < 40 || age > 69) {
    throw new Score2ValidationError("SCORE2-PURE est\xE1 delimitado a edades de 40 a 69 a\xF1os");
  }
  if (sex !== "male" && sex !== "female") {
    throw new Score2ValidationError("SCORE2-PURE requiere sexo femenino o masculino para el modelo");
  }
  if (typeof current_smoker !== "boolean") {
    throw new Score2ValidationError("El estado de tabaquismo debe estar definido");
  }
  const sbp = numericValue(input.systolic_bp_mmhg, "La presi\xF3n arterial sist\xF3lica");
  if (sbp < 90 || sbp > 200) {
    throw new Score2ValidationError("La presi\xF3n arterial sist\xF3lica est\xE1 fuera del rango de inclusi\xF3n utilizado en PURE-Colombia (90\u2013200 mmHg)");
  }
  const total = cholesterolToMmol(input.total_cholesterol, input.total_cholesterol_unit, "El colesterol total");
  const totalMin = 115 / SCORE2_CHOLESTEROL_MGDL_PER_MMOL;
  const totalMax = 347 / SCORE2_CHOLESTEROL_MGDL_PER_MMOL;
  if (total < totalMin || total > totalMax) {
    throw new Score2ValidationError("El colesterol total est\xE1 fuera del rango de inclusi\xF3n utilizado en PURE-Colombia (115\u2013347 mg/dL)");
  }
  const hdl = cholesterolToMmol(input.hdl_cholesterol, input.hdl_cholesterol_unit, "El colesterol HDL");
  if (total <= hdl) {
    throw new Score2ValidationError("El colesterol total debe ser mayor que el colesterol HDL");
  }
  const params = SCORE2_COEFFICIENTS[sex];
  const ageC = (age - 60) / 5;
  const smoking = current_smoker ? 1 : 0;
  const sbpC = (sbp - 120) / 20;
  const totalC = total - 6;
  const hdlC = (hdl - 1.3) / 0.5;
  const linearPredictor = params.age * ageC + params.smoking * smoking + params.sbp * sbpC + params.total_cholesterol * totalC + params.hdl * hdlC + params.age_smoking * ageC * smoking + params.age_sbp * ageC * sbpC + params.age_total_cholesterol * ageC * totalC + params.age_hdl * ageC * hdlC;
  let uncalibrated = 1 - Math.pow(params.baseline_survival, Math.exp(linearPredictor));
  uncalibrated = Math.min(Math.max(uncalibrated, 0), 1 - 1e-15);
  const highRiskProbability = 1 - Math.exp(
    -Math.exp(
      params.high_risk_scale_1 + params.high_risk_scale_2 * Math.log(-Math.log(1 - uncalibrated))
    )
  );
  let calibrated = highRiskProbability * params.colombia_factor;
  calibrated = Math.min(Math.max(calibrated, 0), 1);
  return {
    age,
    sex,
    current_smoker,
    systolic_bp_mmhg: sbp,
    total_cholesterol_mmol_l: total,
    hdl_cholesterol_mmol_l: hdl,
    uncalibrated_probability: uncalibrated,
    high_risk_region_probability: highRiskProbability,
    correction_factor: params.colombia_factor,
    calibrated_probability: calibrated,
    risk_percent: calibrated * 100
  };
}
export {
  SCORE2_CHOLESTEROL_MGDL_PER_MMOL,
  SCORE2_COEFFICIENTS,
  SCORE2_MODEL_CODE,
  SCORE2_MODEL_VERSION,
  Score2ValidationError,
  calculateScore2Pure
};
