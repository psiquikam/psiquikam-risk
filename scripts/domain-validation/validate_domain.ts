/**
 * Arnés de validación de los módulos del dominio (PREVENT, WHO, percentiles).
 * Se compila con esbuild y se ejecuta con Node. Debe reproducir los mismos
 * valores que la implementación de referencia en Python validada contra:
 * - snapshots de tests del paquete preventr
 * - fixture stata_reference.csv del paquete WHORiskCalculator (201 casos)
 */
import { buildPreventTerms, calculatePrevent, estimatePrevent, selectPreventModel } from '../../frontend/src/domain/prevent';
import type { PreventInput } from '../../frontend/src/domain/prevent';
import { calculateWhoLab, calculateWhoNonlab } from '../../frontend/src/domain/whoRisk';
import { WHO_COUNTRY_REGION } from '../../frontend/src/domain/whoData';
import { preventPercentile, preventPercentiles } from '../../frontend/src/domain/percentiles';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * golden_cases.json (~400 KB de valores esperados a precision completa) es un
 * artefacto regenerable y NO se versiona: se produce con generate_golden.py
 * (paso 4 del README). Se busca en varias ubicaciones para funcionar tanto
 * compilado con esbuild a otro directorio como ejecutado desde la raiz del
 * repo o desde frontend/.
 */
function loadGoldenCases(): unknown {
  const candidates = [
    process.env.PSIQUIKAM_GOLDEN_CASES,
    fileURLToPath(new URL('./golden_cases.json', import.meta.url)),
    'scripts/domain-validation/golden_cases.json',
    '../scripts/domain-validation/golden_cases.json',
  ].filter((p): p is string => typeof p === 'string');
  for (const path of candidates) {
    try {
      return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      // Se prueba el siguiente candidato.
    }
  }
  console.error('FALTA scripts/domain-validation/golden_cases.json.');
  console.error('Es un artefacto regenerable que no se versiona. Generarlo (README.md, paso 4):');
  console.error('  python3 generate_golden.py    # requiere reference-repos/ y pyreadr');
  process.exit(1);
}
const goldenData = loadGoldenCases();

let failures = 0;
let checks = 0;

function check(label: string, expected: number, actual: number, tol: number): void {
  checks += 1;
  if (Math.abs(expected - actual) > tol) {
    failures += 1;
    console.error(`FALLO ${label}: esperado=${expected} obtenido=${actual}`);
  }
}

const base: PreventInput = {
  age: 50, sex: 'female', sbp: 160, bpTx: false, totalCholesterol: 200, hdlCholesterol: 45,
  cholUnit: 'mg/dL', statin: false, dm: true, smoking: false, egfr: 90, bmi: 35,
  uacr: null, hba1c: null,
};

type Case = { model: string; horizon: '10yr' | '30yr'; input: PreventInput; expected: Record<'female' | 'male', number[]> };

const cases: Case[] = [
  { model: 'base', horizon: '10yr', input: { ...base }, expected: {
    female: [12.2, 7.9, 6.7, 4.1, 4.3],
    male: [13.6, 8.9, 8.7, 5.2, 4.1],
  } },
  { model: 'base', horizon: '30yr', input: { ...base, bpTx: true }, expected: {
    female: [53.0, 35.4, 39.0, 19.8, 22.1],
    male: [51.4, 34.9, 42.4, 21.6, 19.7],
  } },
  { model: 'uacr', horizon: '10yr', input: { ...base, bpTx: true, uacr: 40 }, expected: {
    female: [16.0, 9.9, 8.9, 4.8, 5.9],
    male: [17.2, 11.0, 11.0, 5.9, 5.6],
  } },
  { model: 'uacr', horizon: '30yr', input: { ...base, bpTx: true, uacr: 40 }, expected: {
    female: [54.2, 36.3, 40.7, 20.6, 22.9],
    male: [51.4, 35.5, 42.0, 21.8, 20.2],
  } },
  { model: 'hba1c', horizon: '10yr', input: { ...base, bpTx: true, hba1c: 7.5 }, expected: {
    female: [14.3, 8.8, 8.0, 4.0, 5.2],
    male: [15.4, 9.6, 9.8, 5.1, 5.0],
  } },
  { model: 'hba1c', horizon: '30yr', input: { ...base, bpTx: true, hba1c: 7.5 }, expected: {
    female: [51.0, 33.5, 38.0, 18.0, 20.9],
    male: [49.2, 32.9, 40.3, 19.2, 18.9],
  } },
];

const fullInput: PreventInput = {
  ...base, age: 75, bpTx: true, statin: true, dm: false, smoking: true, hba1c: 7.5, uacr: 40, sdiDecile: 10,
};
cases.push({ model: 'full', horizon: '10yr', input: fullInput, expected: {
  female: [35.6, 22.0, 30.2, 13.9, 11.7],
  male: [40.0, 25.9, 35.1, 14.5, 16.7],
} });
cases.push({ model: 'full', horizon: '30yr', input: fullInput, expected: {
  female: [49.3, 31.1, 42.5, 20.3, 17.0],
  male: [45.1, 29.0, 38.8, 16.5, 19.0],
} });

const ORDER = ['totalCvd', 'ascvd', 'heartFailure', 'chd', 'stroke'] as const;

for (const c of cases) {
  for (const sex of ['female', 'male'] as const) {
    const input = { ...c.input, sex };
    const selected = selectPreventModel(input);
    if (selected !== c.model) {
      failures += 1;
      console.error(`FALLO seleccion de modelo: ${c.model}/${sex} -> ${selected}`);
      continue;
    }
    const terms = buildPreventTerms(input);
    const result = calculatePrevent(selected, c.horizon, sex, terms);
    ORDER.forEach((outcome, i) => {
      check(`PREVENT ${c.model}/${c.horizon}/${sex}/${outcome}`, c.expected[sex][i], Math.round(result[outcome] * 1000) / 10, 0.051);
    });
  }
}

// estimatePrevent debe arrojar ambos horizontes y validar entradas
const est = estimatePrevent({ ...base, sex: 'male', bpTx: true });
check('estimatePrevent 10yr male totalCvd', 16.3, Math.round(est.estimates['10yr'].totalCvd * 1000) / 10, 0.051);
check('estimatePrevent 30yr male totalCvd', 51.4, Math.round(est.estimates['30yr'].totalCvd * 1000) / 10, 0.051);

// ---------- WHO: casos dorados 2017 (Python validado contra Stata) + fixture 2017 ----------
const golden = goldenData as unknown as {
  who: Array<{
    age: number; sex: 'male' | 'female'; sbp: number; cholMgDl?: number; cholMmol?: number; bmi: number;
    smoking: boolean; diabetes: boolean; country: string; region: string;
    recalibration: 'region' | 'country'; labRisk: number; nonlabRisk: number;
    refLab?: number; refNonlab?: number;
  }>;
  prevent: Array<Record<string, unknown>>;
};

let maxLab = 0;
let maxNonlab = 0;
let goldenChecks = 0;
for (const row of golden.who) {
  const cholesterol = row.cholMmol !== undefined ? row.cholMmol : row.cholMgDl as number;
  const cholUnit = row.cholMmol !== undefined ? 'mmol/L' as const : 'mg/dL' as const;
  const lab = calculateWhoLab(
    { age: row.age, sex: row.sex, sbp: row.sbp, cholesterol, cholUnit, smoking: row.smoking, diabetes: row.diabetes },
    { country: row.country, region: row.region, recalibration: row.recalibration },
  );
  const nonlab = calculateWhoNonlab(
    { age: row.age, sex: row.sex, sbp: row.sbp, bmi: row.bmi, smoking: row.smoking },
    { country: row.country, region: row.region, recalibration: row.recalibration },
  );
  maxLab = Math.max(maxLab, Math.abs(lab.risk - row.labRisk));
  maxNonlab = Math.max(maxNonlab, Math.abs(nonlab.risk - row.nonlabRisk));
  if (row.refLab !== undefined) {
    check(`WHO fixture 2017 lab ${row.country}`, row.refLab, lab.risk, 1e-7);
    check(`WHO fixture 2017 nonlab ${row.country}`, row.refNonlab as number, nonlab.risk, 1e-7);
  }
  goldenChecks += 1;
}
check('WHO dorado lab max', 0, maxLab, 1e-7); // 9 decimales en calibraciones -> error < 1e-8
check('WHO dorado nonlab max', 0, maxNonlab, 1e-7);
console.log(`WHO dorados: ${goldenChecks} casos, err maximo lab=${maxLab.toExponential(3)} nonlab=${maxNonlab.toExponential(3)}`);

// ---------- PREVENT: casos dorados (Python validado contra snapshots preventr) ----------
let preventGolden = 0;
for (const caseRow of golden.prevent) {
  const input = caseRow as unknown as {
    age: number; sex: 'female' | 'male'; sbp: number; bp_tx: boolean; total_c: number;
    hdl_c: number; chol_unit: 'mg/dL' | 'mmol/L'; statin: boolean; dm: boolean;
    smoking: boolean; egfr: number; bmi: number; uacr: number | null; hba1c: number | null;
    expected: Record<string, Record<string, number>>;
  };
  const preventInput: PreventInput = {
    age: input.age, sex: input.sex, sbp: input.sbp, bpTx: input.bp_tx,
    totalCholesterol: input.total_c, hdlCholesterol: input.hdl_c, cholUnit: input.chol_unit,
    statin: input.statin, dm: input.dm, smoking: input.smoking, egfr: input.egfr, bmi: input.bmi,
    uacr: input.uacr, hba1c: input.hba1c, sdiDecile: null,
  };
  const terms = buildPreventTerms(preventInput);
  for (const model of ['base', 'uacr', 'hba1c', 'full'] as const) {
    for (const horizon of ['10yr', '30yr'] as const) {
      const result = calculatePrevent(model, horizon, input.sex, terms);
      const expected = input.expected[`${model}_${horizon}`];
      for (const outcome of ORDER) {
        check(`PREVENT dorado ${model}/${horizon}/${outcome}`, expected[outcome], result[outcome], 1e-12);
      }
    }
  }
  preventGolden += 1;
}
console.log(`PREVENT dorados: ${preventGolden} casos`);

// ---------- Percentiles ----------
const p1 = preventPercentile(50, 'female', 'totalCvd', 5.0);
check('percentil F/50/CVD/5%', 2, p1, 0.0);
const pAll = preventPercentiles(42, 'male', { totalCvd: 12, ascvd: 8, heartFailure: 6 });
if (!(pAll.totalCvd >= 1 && pAll.totalCvd <= 99 && pAll.ascvd >= 1 && pAll.heartFailure >= 1)) {
  failures += 1;
  console.error('FALLO percentiles combinados', pAll);
}
checks += 1;

// ---------- SCORE2-PURE Colombia (puerto TS vs implementación Python del backend) ----------
import { calculateScore2Pure, Score2ValidationError } from '../../frontend/src/local/score2';
import score2Data from './score2_cases.json';

type Score2Case = {
  input: {
    age: number; sex: 'female' | 'male'; current_smoker: boolean; systolic_bp_mmhg: number;
    total_cholesterol: number; total_cholesterol_unit: string;
    hdl_cholesterol: number; hdl_cholesterol_unit: string;
  };
  expected: {
    risk_percent: number; uncalibrated_percent: number; high_risk_percent: number;
    correction_factor: number; total_cholesterol_mmol_l: number; hdl_cholesterol_mmol_l: number;
  };
};

const score2Golden = (score2Data as unknown as { score2: Score2Case[] }).score2;
for (const row of score2Golden) {
  const label = `SCORE2 ${row.input.sex}/${row.input.age}y`;
  try {
    const result = calculateScore2Pure({
      age: row.input.age, sex: row.input.sex, current_smoker: row.input.current_smoker,
      systolic_bp_mmhg: row.input.systolic_bp_mmhg,
      total_cholesterol: row.input.total_cholesterol, total_cholesterol_unit: row.input.total_cholesterol_unit as 'mg/dL' | 'mmol/L',
      hdl_cholesterol: row.input.hdl_cholesterol, hdl_cholesterol_unit: row.input.hdl_cholesterol_unit as 'mg/dL' | 'mmol/L',
    });
    check(`${label} riesgo`, row.expected.risk_percent, result.risk_percent, 1e-9);
    check(`${label} sin calibrar`, row.expected.uncalibrated_percent, result.uncalibrated_probability * 100, 1e-9);
    check(`${label} region alto riesgo`, row.expected.high_risk_percent, result.high_risk_region_probability * 100, 1e-9);
    check(`${label} factor Colombia`, row.expected.correction_factor, result.correction_factor, 0);
    check(`${label} col total mmol/L`, row.expected.total_cholesterol_mmol_l, result.total_cholesterol_mmol_l, 1e-9);
    check(`${label} col HDL mmol/L`, row.expected.hdl_cholesterol_mmol_l, result.hdl_cholesterol_mmol_l, 1e-9);
  } catch (exc) {
    failures += 1;
    console.error(`FALLO ${label}: excepción inesperada ${exc}`);
  }
}

type Score2ErrorCase = { input: Score2Case['input'] & Record<string, unknown>; message: string };
const score2Errors = (score2Data as unknown as { score2_errors: Score2ErrorCase[] }).score2_errors;
for (const row of score2Errors) {
  checks += 1;
  try {
    calculateScore2Pure({
      age: row.input.age as number, sex: row.input.sex as string, current_smoker: row.input.current_smoker as boolean,
      systolic_bp_mmhg: row.input.systolic_bp_mmhg as number,
      total_cholesterol: row.input.total_cholesterol as number, total_cholesterol_unit: row.input.total_cholesterol_unit as string,
      hdl_cholesterol: row.input.hdl_cholesterol as number, hdl_cholesterol_unit: row.input.hdl_cholesterol_unit as string,
    });
    failures += 1;
    console.error(`FALLO SCORE2 error esperado: "${row.message}" no se produjo`);
  } catch (exc) {
    if (!(exc instanceof Score2ValidationError)) {
      failures += 1;
      console.error(`FALLO SCORE2 error tipo: ${exc}`);
    } else if (exc.message !== row.message) {
      failures += 1;
      console.error(`FALLO SCORE2 error mensaje: esperado="${row.message}" obtenido="${exc.message}"`);
    }
  }
}
console.log(`SCORE2-PURE: ${score2Golden.length} casos dorados (6 comprobaciones c/u) y ${score2Errors.length} casos de error`);

console.log(`\nTotal comprobaciones: ${checks}, fallos: ${failures}`);
if (failures > 0) process.exit(1);
console.log('VALIDACION DE MODULOS TYPESCRIPT: TODO CORRECTO');
