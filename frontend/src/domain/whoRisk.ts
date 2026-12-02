/**
 * Modelos OMS 2019 de riesgo cardiovascular a 10 anios, en TypeScript.
 *
 * Replica la aritmetica del paquete WHORiskCalculator
 * (https://github.com/cran/WHORiskCalculator): regresion de Cox del modelo de
 * derivacion (ERFC) por desenlace (cardiopatia coronaria y accidente
 * cerebrovascular), recalibracion en escala log-log complementaria por
 * region OMS/GBD (graficos publicados) o por pais, y combinacion por
 * independencia. Validado contra 201 casos de referencia Stata de los autores
 * (ver docs/MOTOR_CALCULADORA_ABIERTA.md).
 *
 * Referencia cientifica: Kaptoge S, Pennells L, De Bacquer D, et al. "World
 * Health Organization cardiovascular disease risk charts: revised models to
 * estimate risk in 21 global regions". Lancet Glob Health. 2019;7(10):e1332-e1345.
 * doi:10.1016/S2214-109X(19)30318-3.
 */
import { WHO_CAL_COUNTRY, WHO_CAL_REGION, WHO_COUNTRY_REGION, WHO_LAB_COEF, WHO_NONLAB_COEF } from './whoData';
import type { WhoSex } from './whoData';

export type { WhoSex } from './whoData';

export const WHO_CHOL_MGDL_TO_MMOL = 1 / 38.67;

export interface WhoLabInput {
  age: number;
  sex: WhoSex;
  sbp: number;
  cholesterol: number;
  cholUnit: 'mg/dL' | 'mmol/L';
  smoking: boolean;
  diabetes: boolean;
}

export interface WhoNonlabInput {
  age: number;
  sex: WhoSex;
  sbp: number;
  bmi: number;
  smoking: boolean;
}

export type WhoRecalibration = 'region' | 'country';

/** Limites tecnicos de captura (advertencias del paquete de referencia, no diagnosticos). */
export const WHO_LIMITS = {
  age: [40, 80],
  sbp: [70, 250],
  cholesterolMmolL: [2, 12],
  bmi: [12, 60],
} as const;

export class WhoValidationError extends Error {}

function requireRange(value: number, field: string, min: number, max: number, unit = ''): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new WhoValidationError(`${field} debe estar entre ${min} y ${max}${unit ? ` ${unit}` : ''}.`);
  }
}

export function validateWhoLabInput(input: WhoLabInput): void {
  requireRange(input.age, 'La edad', WHO_LIMITS.age[0], WHO_LIMITS.age[1], 'anios');
  requireRange(input.sbp, 'La presion arterial sistolica', WHO_LIMITS.sbp[0], WHO_LIMITS.sbp[1], 'mmHg');
  const mmol = input.cholUnit === 'mg/dL' ? input.cholesterol * WHO_CHOL_MGDL_TO_MMOL : input.cholesterol;
  requireRange(mmol, 'El colesterol total', WHO_LIMITS.cholesterolMmolL[0], WHO_LIMITS.cholesterolMmolL[1], 'mmol/L');
}

export function validateWhoNonlabInput(input: WhoNonlabInput): void {
  requireRange(input.age, 'La edad', WHO_LIMITS.age[0], WHO_LIMITS.age[1], 'anios');
  requireRange(input.sbp, 'La presion arterial sistolica', WHO_LIMITS.sbp[0], WHO_LIMITS.sbp[1], 'mmHg');
  requireRange(input.bmi, 'El indice de masa corporal', WHO_LIMITS.bmi[0], WHO_LIMITS.bmi[1], 'kg/m2');
}

function uncalibratedLab(
  outcome: 'miChd' | 'stroke',
  sex: WhoSex,
  ageC: number,
  sbpC: number,
  cholC: number,
  smoking: number,
  diabetes: number,
): number {
  // [edad, col, pas, dm, tabaquismo, col_x_edad, pas_x_edad, dm_x_edad, tab_x_edad, S0]
  const b = WHO_LAB_COEF[outcome][sex];
  const lp = b[0] * ageC + b[1] * cholC + b[2] * sbpC + b[4] * smoking
    + b[5] * cholC * ageC + b[6] * sbpC * ageC + b[8] * smoking * ageC
    + b[3] * diabetes + b[7] * diabetes * ageC;
  return 1 - Math.pow(b[9], Math.exp(lp));
}

function uncalibratedNonlab(
  outcome: 'miChd' | 'stroke',
  sex: WhoSex,
  ageC: number,
  sbpC: number,
  bmiC: number,
  smoking: number,
): number {
  // [edad, imc, pas, tabaquismo, imc_x_edad, pas_x_edad, tab_x_edad, S0]
  const b = WHO_NONLAB_COEF[outcome][sex];
  const lp = b[0] * ageC + b[1] * bmiC + b[2] * sbpC + b[3] * smoking
    + b[4] * bmiC * ageC + b[5] * sbpC * ageC + b[6] * smoking * ageC;
  return 1 - Math.pow(b[7], Math.exp(lp));
}

function recalibrate(risk: number, cons: number, slope: number): number {
  return 1 - Math.exp(-Math.exp(cons + slope * Math.log(-Math.log(1 - risk))));
}

/** Parametros de recalibracion como arreglo compacto (ver whoData.ts). */
function calibration(sex: WhoSex, country: string, region: string, recalibration: WhoRecalibration): readonly number[] {
  const key = `${recalibration === 'country' ? country : region}|${sex}`;
  const table = recalibration === 'country' ? WHO_CAL_COUNTRY : WHO_CAL_REGION;
  const direct = table[key];
  if (direct) return direct;
  if (recalibration === 'country') {
    const fallback = WHO_CAL_REGION[`${region}|${sex}`];
    if (fallback) return fallback;
  }
  throw new Error('No hay parametros de recalibracion para la seleccion indicada.');
}

export interface WhoResult {
  risk: number;
  pChd: number;
  pStroke: number;
  calibration: 'region' | 'country';
  usedFallback: boolean;
}

function resolveRegion(country: string | undefined, region: string | undefined): string {
  if (region) return region;
  if (country) {
    const mapped = WHO_COUNTRY_REGION[country.toUpperCase()];
    if (mapped) return mapped;
  }
  throw new Error('Indica un pais o una region OMS valida.');
}

function usedCountryFallback(sex: WhoSex, country: string, region: string): boolean {
  return !WHO_CAL_COUNTRY[`${country}|${sex}`] && Boolean(WHO_CAL_REGION[`${region}|${sex}`]);
}

/** Modelo con laboratorio (requiere colesterol total y diabetes). */
export function calculateWhoLab(
  input: WhoLabInput,
  options: { country?: string; region?: string; recalibration?: WhoRecalibration },
): WhoResult {
  validateWhoLabInput(input);
  const region = resolveRegion(options.country, options.region);
  const recalibration = options.recalibration ?? 'region';
  const country = (options.country || '').toUpperCase();
  const ageC = input.age - 60;
  const sbpC = input.sbp - 120;
  const cholMmol = input.cholUnit === 'mg/dL' ? input.cholesterol * WHO_CHOL_MGDL_TO_MMOL : input.cholesterol;
  const cholC = cholMmol - 6;
  const smoking = input.smoking ? 1 : 0;
  const diabetes = input.diabetes ? 1 : 0;
  const pChdRaw = uncalibratedLab('miChd', input.sex, ageC, sbpC, cholC, smoking, diabetes);
  const pStrokeRaw = uncalibratedLab('stroke', input.sex, ageC, sbpC, cholC, smoking, diabetes);
  const cal = calibration(input.sex, country, region, recalibration);
  const pChd = recalibrate(pChdRaw, cal[0], cal[1]);
  const pStroke = recalibrate(pStrokeRaw, cal[2], cal[3]);
  return {
    risk: 1 - (1 - pChd) * (1 - pStroke),
    pChd,
    pStroke,
    calibration: recalibration,
    usedFallback: recalibration === 'country' && usedCountryFallback(input.sex, country, region),
  };
}

/** Modelo sin laboratorio (usa IMC en lugar de colesterol; no incluye diabetes). */
export function calculateWhoNonlab(
  input: WhoNonlabInput,
  options: { country?: string; region?: string; recalibration?: WhoRecalibration },
): WhoResult {
  validateWhoNonlabInput(input);
  const region = resolveRegion(options.country, options.region);
  const recalibration = options.recalibration ?? 'region';
  const country = (options.country || '').toUpperCase();
  const ageC = input.age - 60;
  const sbpC = input.sbp - 120;
  const bmiC = input.bmi - 25;
  const smoking = input.smoking ? 1 : 0;
  const pChdRaw = uncalibratedNonlab('miChd', input.sex, ageC, sbpC, bmiC, smoking);
  const pStrokeRaw = uncalibratedNonlab('stroke', input.sex, ageC, sbpC, bmiC, smoking);
  const cal = calibration(input.sex, country, region, recalibration);
  const pChd = recalibrate(pChdRaw, cal[4], cal[5]);
  const pStroke = recalibrate(pStrokeRaw, cal[6], cal[7]);
  return {
    risk: 1 - (1 - pChd) * (1 - pStroke),
    pChd,
    pStroke,
    calibration: recalibration,
    usedFallback: recalibration === 'country' && usedCountryFallback(input.sex, country, region),
  };
}

/**
 * Categorias de los graficos OMS 2019 para poblaciones en prevencion primaria
 * sin tratamiento previo: <10% bajo, 10-20% moderado, 20-30% alto y >=30%
 * muy alto. Referencia orientativa, no un diagnostico.
 */
export function whoRiskBand(riskPercent: number): { label: string; tone: 'low' | 'moderate' | 'high' | 'veryHigh' } {
  if (riskPercent < 10) return { label: 'Riesgo bajo (<10%)', tone: 'low' };
  if (riskPercent < 20) return { label: 'Riesgo moderado (10% a <20%)', tone: 'moderate' };
  if (riskPercent < 30) return { label: 'Riesgo alto (20% a <30%)', tone: 'high' };
  return { label: 'Riesgo muy alto (≥30%)', tone: 'veryHigh' };
}
