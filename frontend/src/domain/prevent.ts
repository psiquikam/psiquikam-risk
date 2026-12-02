/**
 * Ecuaciones PREVENT (American Heart Association, 2023) en TypeScript.
 *
 * Implementa el predictor logistico de PREVENT para 10 y 30 anios y cinco
 * desenlaces (ECV total, ECV aterosclerotica, insuficiencia cardiaca,
 * cardiopatia coronaria y accidente cerebrovascular), replicando la aritmetica
 * exacta del paquete de referencia preventr (https://github.com/martingmayer/preventr):
 * centrados, splines lineales a trozos (PAS 110, IMC 30, TFGe 60) e
 * interacciones por edad. Validado numericamente contra los casos publicados
 * del paquete (ver docs/MOTOR_CALCULADORA_ABIERTA.md).
 *
 * Referencia cientifica: Khan SS, Matsushita K, Sang Y, et al. "Development and
 * Validation of the American Heart Association Predicting Risk of Cardiovascular
 * Disease EVENTS (PREVENT) Equations". Circulation. 2023;148(24):1094-1107.
 * doi:10.1161/CIRCULATIONAHA.123.067626 (erratum de HbA1c: 2026-10-14).
 */
import { PREVENT_COEF, PREVENT_COEF_TERMS } from './preventData';
import type { PreventHorizon, PreventModel, PreventOutcome, PreventSex } from './preventData';

export type { PreventHorizon, PreventModel, PreventOutcome, PreventSex } from './preventData';

export const PREVENT_CHOL_MGDL_TO_MMOL = 0.02586;

export interface PreventInput {
  age: number;
  sex: PreventSex;
  sbp: number;
  bpTx: boolean;
  totalCholesterol: number;
  hdlCholesterol: number;
  cholUnit: 'mg/dL' | 'mmol/L';
  statin: boolean;
  dm: boolean;
  smoking: boolean;
  egfr: number;
  bmi: number;
  uacr?: number | null;
  hba1c?: number | null;
  /** Decil 1-10 del Social Deprivation Index (solo EE. UU.); ausente si no aplica. */
  sdiDecile?: number | null;
}

export interface PreventOutcomeResult {
  totalCvd: number;
  ascvd: number;
  heartFailure: number;
  chd: number;
  stroke: number;
}

export const PREVENT_OUTCOME_LABELS: Record<PreventOutcome, string> = {
  totalCvd: 'Enfermedad cardiovascular total',
  ascvd: 'Enfermedad cardiovascular aterosclerotica',
  heartFailure: 'Insuficiencia cardiaca',
  chd: 'Cardiopatía coronaria',
  stroke: 'Accidente cerebrovascular',
};

/** Limites de captura tecnicos (no son umbrales diagnosticos). */
export const PREVENT_LIMITS = {
  age: [30, 79],
  sbp: [90, 180],
  totalColesterolMgDl: [130, 320],
  totalColesterolMmolL: [3.36, 8.28],
  hdlMgDl: [20, 100],
  hdlMmolL: [0.52, 2.59],
  egfr: [15, 140],
  bmi: [18.5, 39.9],
  hba1c: [4.5, 15],
  uacr: [0.1, 25000],
} as const;

export class PreventValidationError extends Error {}

function requireRange(value: number, field: string, min: number, max: number, unit = ''): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new PreventValidationError(`${field} debe estar entre ${min} y ${max}${unit ? ` ${unit}` : ''}.`);
  }
}

export function validatePreventInput(input: PreventInput): void {
  requireRange(input.age, 'La edad', PREVENT_LIMITS.age[0], PREVENT_LIMITS.age[1], 'anios');
  requireRange(input.sbp, 'La presion arterial sistolica', PREVENT_LIMITS.sbp[0], PREVENT_LIMITS.sbp[1], 'mmHg');
  requireRange(input.egfr, 'El TFGe', PREVENT_LIMITS.egfr[0], PREVENT_LIMITS.egfr[1], 'mL/min/1,73 m2');
  requireRange(input.bmi, 'El indice de masa corporal', PREVENT_LIMITS.bmi[0], PREVENT_LIMITS.bmi[1], 'kg/m2');
  if (input.cholUnit === 'mg/dL') {
    requireRange(input.totalCholesterol, 'El colesterol total', PREVENT_LIMITS.totalColesterolMgDl[0], PREVENT_LIMITS.totalColesterolMgDl[1], 'mg/dL');
    requireRange(input.hdlCholesterol, 'El colesterol HDL', PREVENT_LIMITS.hdlMgDl[0], PREVENT_LIMITS.hdlMgDl[1], 'mg/dL');
  } else {
    requireRange(input.totalCholesterol, 'El colesterol total', PREVENT_LIMITS.totalColesterolMmolL[0], PREVENT_LIMITS.totalColesterolMmolL[1], 'mmol/L');
    requireRange(input.hdlCholesterol, 'El colesterol HDL', PREVENT_LIMITS.hdlMmolL[0], PREVENT_LIMITS.hdlMmolL[1], 'mmol/L');
  }
  const totalMmol = toMmol(input.totalCholesterol, input.cholUnit);
  const hdlMmol = toMmol(input.hdlCholesterol, input.cholUnit);
  if (totalMmol <= hdlMmol) {
    throw new PreventValidationError('El colesterol total debe ser mayor que el colesterol HDL.');
  }
  if (input.hba1c != null) requireRange(input.hba1c, 'La HbA1c', PREVENT_LIMITS.hba1c[0], PREVENT_LIMITS.hba1c[1], '%');
  if (input.uacr != null) requireRange(input.uacr, 'El cociente albumina/creatinina', PREVENT_LIMITS.uacr[0], PREVENT_LIMITS.uacr[1], 'mg/g');
}

function toMmol(value: number, unit: 'mg/dL' | 'mmol/L'): number {
  return unit === 'mg/dL' ? value * PREVENT_CHOL_MGDL_TO_MMOL : value;
}

/** Seleccion del modelo conforme a preventr::select_model. */
export function selectPreventModel(input: PreventInput): PreventModel {
  const usableHba1c = input.hba1c != null;
  const usableUacr = input.uacr != null;
  const usableSdi = input.sdiDecile != null;
  if (!usableHba1c && !usableUacr && !usableSdi) return 'base';
  if (usableHba1c && !usableUacr && !usableSdi) return 'hba1c';
  if (!usableHba1c && usableUacr && !usableSdi) return 'uacr';
  return 'full';
}

/** Vector de terminos: replica exacta de preventr::prep_terms. */
export function buildPreventTerms(input: PreventInput): Record<string, number> {
  const totalMmol = toMmol(input.totalCholesterol, input.cholUnit);
  const hdlMmol = toMmol(input.hdlCholesterol, input.cholUnit);
  const age = (input.age - 55) / 10;
  const dm = input.dm ? 1 : 0;
  const smoking = input.smoking ? 1 : 0;
  const bpTx = input.bpTx ? 1 : 0;
  const statin = input.statin ? 1 : 0;
  const sbpLt110 = (Math.min(input.sbp, 110) - 110) / 20;
  const sbpGte110 = (Math.max(input.sbp, 110) - 130) / 20;
  const bmiLt30 = (Math.min(input.bmi, 30) - 25) / 5;
  const bmiGte30 = (Math.max(input.bmi, 30) - 30) / 5;
  const egfrLt60 = (Math.min(input.egfr, 60) - 60) / -15;
  const egfrGte60 = (Math.max(input.egfr, 60) - 90) / -15;
  const nonHdlC = (totalMmol - hdlMmol) - 3.5;
  const hdlC = (hdlMmol - 1.3) / 0.3;
  return {
    age,
    ageSquared: age * age,
    nonHdlC,
    hdlC,
    sbpLt110,
    sbpGte110,
    dm,
    smoking,
    bmiLt30,
    bmiGte30,
    egfrLt60,
    egfrGte60,
    bpTx,
    statin,
    bpTxSbpGte110: bpTx * sbpGte110,
    statinNonHdlC: statin * nonHdlC,
    ageNonHdlC: age * nonHdlC,
    ageHdlC: age * hdlC,
    ageSbpGte110: age * sbpGte110,
    ageDm: age * dm,
    ageSmoking: age * smoking,
    ageBmiGte30: age * bmiGte30,
    ageEgfrLt60: age * egfrLt60,
    lnUacr: input.uacr != null ? Math.log(input.uacr) : 0,
    missingUacr: input.uacr != null ? 0 : 1,
    sdi4To6: input.sdiDecile != null && input.sdiDecile >= 4 && input.sdiDecile <= 6 ? 1 : 0,
    sdi7To10: input.sdiDecile != null && input.sdiDecile >= 7 && input.sdiDecile <= 10 ? 1 : 0,
    missingSdi: input.sdiDecile != null ? 0 : 1,
    hba1cNoDm: input.hba1c != null && !input.dm ? input.hba1c - 5.3 : 0,
    hba1cDm: input.hba1c != null && input.dm ? input.hba1c - 5.3 : 0,
    missingHba1c: input.hba1c != null ? 0 : 1,
    constant: 1,
  };
}

/** Riesgo logistico PREVENT: p = exp(lp) / (1 + exp(lp)). */
export function calculatePrevent(
  model: PreventModel,
  horizon: PreventHorizon,
  sex: PreventSex,
  terms: Record<string, number>,
): PreventOutcomeResult {
  const coefs = PREVENT_COEF[model][horizon][sex];
  const order = PREVENT_COEF_TERMS[model][horizon];
  const dot = (outcome: PreventOutcome): number => {
    const values = coefs[outcome];
    let lp = 0;
    for (let i = 0; i < order.length; i++) {
      lp += values[i] * (terms[order[i]] ?? 0);
    }
    return Math.exp(lp) / (1 + Math.exp(lp));
  };
  return {
    totalCvd: dot('totalCvd'),
    ascvd: dot('ascvd'),
    heartFailure: dot('heartFailure'),
    chd: dot('chd'),
    stroke: dot('stroke'),
  };
}

export interface PreventEstimate {
  model: PreventModel;
  horizon: PreventHorizon;
  risk: PreventOutcomeResult;
}

/** Estimacion completa (10 y 30 anios) con el modelo seleccionado automaticamente. */
export function estimatePrevent(input: PreventInput): { model: PreventModel; estimates: Record<PreventHorizon, PreventOutcomeResult> } {
  validatePreventInput(input);
  const model = selectPreventModel(input);
  const terms = buildPreventTerms(input);
  return {
    model,
    estimates: {
      '10yr': calculatePrevent(model, '10yr', input.sex, terms),
      '30yr': calculatePrevent(model, '30yr', input.sex, terms),
    },
  };
}

/**
 * Bandas de interpretacion orientativa del riesgo de ECV total a 10 anios
 * conforme al uso divulgativo de PREVENT (bajo <5%, liminar 5-7,5%,
 * intermedio 7,5-20%, alto >=20%). Son categorias poblacionales de referencia,
 * no un diagnostico ni una indicacion terapeutica.
 */
export function prevent10yrBand(riskPercent: number): { label: string; tone: 'low' | 'borderline' | 'intermediate' | 'high' } {
  if (riskPercent < 5) return { label: 'Riesgo bajo (<5%)', tone: 'low' };
  if (riskPercent < 7.5) return { label: 'Riesgo liminar (5% a <7,5%)', tone: 'borderline' };
  if (riskPercent < 20) return { label: 'Riesgo intermedio (7,5% a <20%)', tone: 'intermediate' };
  return { label: 'Riesgo alto (≥20%)', tone: 'high' };
}
