/**
 * Entrada del smoke test de interpretación educativa (la empaqueta esbuild
 * desde smoke_educacion.mjs). Verifica en runtime, con el caso dorado:
 * 1. buildScore2Education (55 F fumadora, PAS 136, col 218, HDL 44 → 7,3346%)
 * 2. buildPreventEducation (perfil típico)
 * 3. buildWhoEducation (lab, Colombia)
 * 4. buildRiskReportHtml (secciones nuevas + escape)
 *
 * Uso: node scripts/smoke_educacion.mjs
 */
import { buildScore2Education, buildPreventEducation, buildWhoEducation } from '../frontend/src/components/riskEducation';
import { buildRiskReportHtml } from '../frontend/src/reports/riskReport';
import { estimatePrevent } from '../frontend/src/domain/prevent';
import { calculateWhoLab } from '../frontend/src/domain/whoRisk';
import type { RiskCalculation } from '../frontend/src/api';

let passed = 0;
let failed = 0;
function ok(label: string) { passed += 1; console.log(`  ok — ${label}`); }
function check(label: string, condition: boolean, detail?: string) {
  if (condition) { ok(label); } else { failed += 1; console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`); }
}

// ─── 1. SCORE2 (caso dorado 0) ───────────────────────────────────────────
const goldenInputs: RiskCalculation['inputs'] = {
  age_years: 55,
  sex_for_reference_model: 'female',
  smoking_status: 'current',
  systolic_bp_mmhg: 136,
  total_cholesterol_mmol_l: 218 / 38.67,
  hdl_cholesterol_mmol_l: 44 / 38.67,
  uncalibrated_score2_percent: 4.6870207564,
  high_risk_region_score2_percent: 9.7795040833,
  colombia_correction_factor: 0.75,
  current_statin_use: false,
  hypertension_declared: true,
  hypertension_type: 'primary',
  diabetes_declared: false,
  chronic_kidney_disease_declared: false,
  country_code: 'CO',
};
const edu = buildScore2Education(goldenInputs, 7.3346280625);
check('SCORE2: significado con frecuencia esperada (7 de cada 100)', edu.meaning.includes('alrededor de 7 de cada 100') && edu.meaning.includes('PURE-Colombia'), edu.meaning.slice(0, 120));
check('SCORE2: comparación de referencia calculada con el propio modelo', edu.comparison !== null && edu.comparison.includes('≈') && /\d,\d+%/.test(edu.comparison), (edu.comparison ?? '').slice(0, 160));
const refMatch = edu.comparison?.match(/≈\s*([0-9]+,[0-9]+)%/);
const refValue = refMatch ? Number(refMatch[1].replace(',', '.')) : NaN;
check('SCORE2: referencia válida (0 < ref < riesgo dorado)', Number.isFinite(refValue) && refValue > 0 && refValue < 7.3346280625, String(refValue));
check('SCORE2: 5 factores (tabaquismo, PAS, col total, HDL, edad/sexo)', edu.drivers.length === 5, `${edu.drivers.length}: ${edu.drivers.map((d) => d.label).join(' | ')}`);
check('SCORE2: tabaquismo actual = atención, modificable', edu.drivers[0].kind === 'attention' && edu.drivers[0].modifiable === true);
check('SCORE2: PAS 136 = por encima del óptimo', edu.drivers[1].status.includes('por encima del óptimo'), edu.drivers[1].status);
check('SCORE2: col total 218 mg/dL = limítrofe', edu.drivers[2].status.includes('limítrofe'), edu.drivers[2].status);
check('SCORE2: HDL 44 mg/dL mujer = bajo', edu.drivers[3].status.includes('bajo'), edu.drivers[3].status);
check('SCORE2: edad/sexo no modificable', edu.drivers[4].modifiable === false);
check('SCORE2: acciones incluyen cesación del tabaquismo', edu.actions.some((a) => a.includes('Dejar de fumar')));
check('SCORE2: acciones incluyen 150 min/semana', edu.actions.some((a) => a.includes('150 minutos')));
check('SCORE2: señales de alarma presentes', edu.caution.some((c) => c.includes('urgencias') && c.includes('180/120')));
check('SCORE2: sin NaN ni undefined en textos', [edu.meaning, edu.comparison ?? '', ...edu.drivers.flatMap((d) => [d.status, d.note]), ...edu.actions, ...edu.concepts, ...edu.caution].every((t) => !/NaN|undefined/.test(t)));

// ─── 2. PREVENT ─────────────────────────────────────────────────────────
const preventInput = {
  age: 50, sex: 'female' as const, sbp: 120, bpTx: false, totalCholesterol: 180,
  hdlCholesterol: 50, cholUnit: 'mg/dL' as const, dm: false, smoking: false,
  bmi: 25, egfr: 90, uacr: null, hba1c: null, statin: false,
};
const preventEstimate = estimatePrevent({ ...preventInput, uacr: null, hba1c: null, sdiDecile: null });
const eduPrevent = buildPreventEducation(preventInput, preventEstimate.estimates['10yr'].totalCvd * 100, preventEstimate.estimates['30yr'].totalCvd * 100);
check('PREVENT: significado generado', eduPrevent.meaning.length > 100 && eduPrevent.meaning.includes('Estados Unidos'));
check('PREVENT: comparación de referencia generada', eduPrevent.comparison !== null && /≈\s*[0-9]+,[0-9]+%/.test(eduPrevent.comparison!));
check('PREVENT: factores incluyen IMC e intervalo 30 años', eduPrevent.drivers.some((d) => d.label === 'Índice de masa corporal') && eduPrevent.concepts.some((c) => c.includes('30 años')));
check('PREVENT: sin NaN', [eduPrevent.meaning, ...eduPrevent.drivers.map((d) => d.status)].every((t) => !/NaN|undefined/.test(t)));

// ─── 3. OMS (lab, Colombia) ─────────────────────────────────────────────
const whoOptions = { country: 'COL', region: 'central_latin_america', recalibration: 'region' as const };
const whoOutput = calculateWhoLab({ age: 55, sex: 'male', sbp: 140, cholesterol: 5.2, cholUnit: 'mmol/L', smoking: false, diabetes: false }, whoOptions);
const eduWho = buildWhoEducation({ mode: 'lab', age: 55, sex: 'male', sbp: 140, smoking: false, cholesterol: 5.2, cholUnit: 'mmol/L', diabetes: false }, whoOutput.risk * 100, whoOptions);
check('OMS: significado generado (infarto o ACV)', eduWho.meaning.includes('infarto de miocardio') && eduWho.meaning.includes('accidente cerebrovascular'));
check('OMS: comparación generada', eduWho.comparison !== null && /≈\s*[0-9]+,[0-9]+%/.test(eduWho.comparison!));
check('OMS: PAS 140 = elevada', eduWho.drivers.some((d) => d.label === 'Presión arterial sistólica' && d.status.includes('elevada')));
check('OMS: sin NaN', [eduWho.meaning, ...(eduWho.comparison ?? '').split(' ')].every((t) => !/NaN/.test(t)));

// ─── 4. Informe PDF ─────────────────────────────────────────────────────
const calc: RiskCalculation = {
  id: 'smoke-0001', model_code: 'SCORE2-PURE-CO', model_version: '1.0.0',
  risk_percent: 7.3346280625, horizon_years: 10, computed_at: '2026-12-04T12:00:00.000Z',
  inputs: goldenInputs,
};
const html = buildRiskReportHtml(calc, new Date('2026-12-04T12:00:00Z'));
check('Informe: sección nueva «Qué significa y cómo dimensionarlo»', html.includes('Qué significa y cómo dimensionarlo'));
check('Informe: sección de factores y orientaciones', html.includes('Factores que influyen y orientaciones educativas'));
check('Informe: listas edu-list con contenido', html.includes('class="edu-list"') && html.includes('Dejar de fumar'));
check('Informe: señales de alarma incluidas', html.includes('urgencias'));
check('Informe: textos sin NaN/undefined', !/NaN|undefined/.test(html));
check('Informe: sin interpolación cruda sin escapar', !/\$\{/.test(html));

console.log(`\nRESULTADO: ${passed} comprobaciones superadas, ${failed} fallos.`);
process.exit(failed > 0 ? 1 : 0);
