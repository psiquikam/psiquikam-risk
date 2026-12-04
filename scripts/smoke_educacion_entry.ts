/**
 * Entrada del smoke test de interpretación educativa (la empaqueta esbuild
 * desde smoke_educacion.mjs). Verifica en runtime, con el caso dorado:
 * 1. buildScore2Education (55 F fumadora, PAS 136, col 218, HDL 44 → 7,3346%)
 * 2. buildPreventEducation (perfil típico)
 * 3. buildWhoEducation (lab, Colombia)
 * 4. buildRiskReportHtml (secciones nuevas + escape)
 * 5. Plan profundo de recomendaciones según el resultado (AHA 2021 + ESC 2021)
 * 6. Plan alimentario de 12 puntos y marco de referencia de las guías
 *
 * Uso: node scripts/smoke_educacion.mjs
 */
import { buildScore2Education, buildPreventEducation, buildWhoEducation } from '../frontend/src/components/riskEducation';
import { buildRiskReportHtml } from '../frontend/src/reports/riskReport';
import { estimatePrevent } from '../frontend/src/domain/prevent';
import { calculateWhoLab, calculateWhoNonlab } from '../frontend/src/domain/whoRisk';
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

// ─── 1b. SCORE2: plan profundo según el resultado (caso dorado) ─────
check('SCORE2: plan profundo con 5+ tarjetas', edu.plan.length >= 5, `${edu.plan.length}: ${edu.plan.map((r) => r.title).join(' | ')}`);
check('SCORE2: la primera tarjeta del plan es la cesación (fumadora)', edu.plan[0].title.includes('Dejar de fumar'), edu.plan[0].title);
check('SCORE2: cesación incluye ayuda farmacológica y consejería', edu.plan[0].steps.some((s) => s.includes('vareniclina') || s.includes('reemplazo de nicotina')));
check('SCORE2: tarjeta de presión arterial presente con datos del caso', edu.plan.some((r) => r.title.includes('Presión arterial') && r.why.includes('136 mmHg')));
check('SCORE2: tarjeta de presión con técnica de medición domiciliaria', edu.plan.some((r) => r.title.includes('Presión arterial') && r.steps.some((s) => s.includes('en casa'))));
check('SCORE2: tarjeta de lípidos presente (218 mg/dL limítrofe + HDL bajo)', edu.plan.some((r) => r.why.includes('218') && r.why.includes('HDL')));
check('SCORE2: tarjeta de lípidos con sustitución de grasas', edu.plan.some((r) => r.title.includes('Colesterol') && r.steps.some((s) => s.includes('aceites vegetales'))));
check('SCORE2: tarjeta de actividad física (150–300 min + fuerza)', edu.plan.some((r) => r.title.includes('Actividad física') && r.steps.some((s) => s.includes('150–300')) && r.steps.some((s) => s.includes('fuerza'))));
check('SCORE2: tarjeta de estrés y sueño presente', edu.plan.some((r) => r.title.includes('Estrés y sueño')));
check('SCORE2: tarjeta de seguimiento con valoración integral', edu.plan.some((r) => r.title.includes('Seguimiento profesional') && r.why.includes('7,33')));
check('SCORE2: seguimiento prioriza (riesgo >1,5x referencia)', edu.plan.some((r) => r.title.includes('valoración integral')));
check('SCORE2: cada tarjeta tiene 4+ pasos y fuente', edu.plan.every((r) => r.steps.length >= 4 && r.source.includes('ESC 2021')));
check('SCORE2: plan alimentario de 12 puntos con cifras AHA/ESC', edu.nutrition.items.length === 12 && edu.nutrition.items.some((i) => i.includes('200 g de verdura')) && edu.nutrition.items.some((i) => i.includes('30 g de frutos secos')) && edu.nutrition.items.some((i) => i.includes('5 g')) && edu.nutrition.items.some((i) => i.includes('100 g de alcohol')));
check('SCORE2: marco de referencia explica categorías sin clasificar al usuario', edu.framework.includes('5% al 10%') && edu.framework.includes('no tiene umbrales validados') && edu.framework.includes('no una clasificación'));
check('SCORE2: plan completo sin NaN/undefined', [...edu.plan.flatMap((r) => [r.title, r.why, r.source, ...r.steps]), edu.nutrition.intro, ...edu.nutrition.items, edu.framework].every((t) => !/NaN|undefined/.test(t)));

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
check('PREVENT: plan profundo con tarjeta de peso (IMC 25)', eduPrevent.plan.some((r) => r.title.includes('Peso') && r.why.includes('25,0 kg/m²')));
check('PREVENT: marco AHA/ACC con las 4 bandas', eduPrevent.framework.includes('liminar') && eduPrevent.framework.includes('20% o más'));
check('PREVENT: plan alimentario y tarjetas básicas presentes', eduPrevent.nutrition.items.length === 12 && eduPrevent.plan.some((r) => r.title.includes('Actividad física')) && eduPrevent.plan.some((r) => r.title.includes('Seguimiento')));

// ─── 2b. PREVENT con perfil de alto riesgo (dispara más tarjetas) ──
const preventHigh = {
  age: 62, sex: 'male' as const, sbp: 148, bpTx: true, totalCholesterol: 236,
  hdlCholesterol: 38, cholUnit: 'mg/dL' as const, dm: true, smoking: true,
  bmi: 31, egfr: 55, uacr: 45, hba1c: null, statin: false,
};
const preventHighEstimate = estimatePrevent({ ...preventHigh, sdiDecile: null });
const eduPreventHigh = buildPreventEducation(preventHigh, preventHighEstimate.estimates['10yr'].totalCvd * 100, preventHighEstimate.estimates['30yr'].totalCvd * 100);
check('PREVENT alto: cesación primera, presión elevada, lípidos, diabetes, peso, riñón (TFGe)',
  eduPreventHigh.plan[0].title.includes('Dejar de fumar')
  && eduPreventHigh.plan.some((r) => r.title.includes('Presión arterial') && r.why.includes('148 mmHg') && r.steps.some((s) => s.includes('adherencia')))
  && eduPreventHigh.plan.some((r) => r.title.includes('Colesterol') && r.why.includes('236'))
  && eduPreventHigh.plan.some((r) => r.title.includes('Diabetes'))
  && eduPreventHigh.plan.some((r) => r.title.includes('Peso') && r.why.includes('obesidad'))
  && eduPreventHigh.plan.some((r) => r.title.includes('Riñón') && r.why.includes('TFGe')),
  `${eduPreventHigh.plan.map((r) => r.title).join(' | ')}`);
check('PREVENT alto: seguimiento prioriza valoración integral', eduPreventHigh.plan.some((r) => r.title.includes('valoración integral')));
check('PREVENT alto: sin NaN en todo el plan', [...eduPreventHigh.plan.flatMap((r) => [r.title, r.why, ...r.steps])].every((t) => !/NaN|undefined/.test(t)));

// ─── 3. OMS (lab, Colombia) ─────────────────────────────────────────────
const whoOptions = { country: 'COL', region: 'central_latin_america', recalibration: 'region' as const };
const whoOutput = calculateWhoLab({ age: 55, sex: 'male', sbp: 140, cholesterol: 5.2, cholUnit: 'mmol/L', smoking: false, diabetes: false }, whoOptions);
const eduWho = buildWhoEducation({ mode: 'lab', age: 55, sex: 'male', sbp: 140, smoking: false, cholesterol: 5.2, cholUnit: 'mmol/L', diabetes: false }, whoOutput.risk * 100, whoOptions);
check('OMS: significado generado (infarto o ACV)', eduWho.meaning.includes('infarto de miocardio') && eduWho.meaning.includes('accidente cerebrovascular'));
check('OMS: comparación generada', eduWho.comparison !== null && /≈\s*[0-9]+,[0-9]+%/.test(eduWho.comparison!));
check('OMS: PAS 140 = elevada', eduWho.drivers.some((d) => d.label === 'Presión arterial sistólica' && d.status.includes('elevada')));
check('OMS: sin NaN', [eduWho.meaning, ...(eduWho.comparison ?? '').split(' ')].every((t) => !/NaN/.test(t)));
check('OMS: tarjeta de presión con variante ≥140 y tarjeta de lípidos (5,2 mmol/L)', eduWho.plan.some((r) => r.title.includes('Presión arterial') && r.why.includes('140 mmHg')) && eduWho.plan.some((r) => r.title.includes('Colesterol') && r.why.includes('5,2')));
check('OMS: marco de referencia con las categorías OMS', eduWho.framework.includes('10–20%') && eduWho.framework.includes('30% o más'));
check('OMS: plan con 5+ tarjetas y alimentación completa', eduWho.plan.length >= 5 && eduWho.nutrition.items.length === 12);

// ─── 3b. OMS sin laboratorio (IMC en lugar de colesterol) ───────────
const whoOptionsNonlab = { country: 'COL', region: 'central_latin_america', recalibration: 'region' as const };
const whoNonlab = calculateWhoNonlab({ age: 55, sex: 'female', sbp: 128, bmi: 27, smoking: true }, whoOptionsNonlab);
const eduWhoNonlab = buildWhoEducation({ mode: 'nonlab', age: 55, sex: 'female', sbp: 128, bmi: 27, smoking: true }, whoNonlab.risk * 100, whoOptionsNonlab);
check('OMS nonlab: cesación + peso (IMC 27) y sin tarjeta de colesterol', eduWhoNonlab.plan[0].title.includes('Dejar de fumar') && eduWhoNonlab.plan.some((r) => r.title.includes('Peso') && r.why.includes('27,0 kg/m²')) && !eduWhoNonlab.plan.some((r) => r.title.includes('Colesterol')),
  `${eduWhoNonlab.plan.map((r) => r.title).join(' | ')}`);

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
check('Informe: sección de recomendaciones profundas', html.includes('Recomendaciones profundas según el resultado') && html.includes('vareniclina'));
check('Informe: sección de alimentación cardiovascular', html.includes('Alimentación para la salud cardiovascular') && html.includes('frutos secos') && html.includes('100 g de alcohol'));
check('Informe: marco de referencia de las guías en el informe', html.includes('Cómo organizan las guías internacionales la prevención'));
check('Informe: textos sin NaN/undefined', !/NaN|undefined/.test(html));
check('Informe: sin interpolación cruda sin escapar', !/\$\{/.test(html));

console.log(`\nRESULTADO: ${passed} comprobaciones superadas, ${failed} fallos.`);
process.exit(failed > 0 ? 1 : 0);
