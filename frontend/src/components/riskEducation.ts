/**
 * Interpretación educativa de los resultados de riesgo cardiovascular.
 *
 * Convierte un resultado numérico (porcentaje a 10 o 30 años) y las variables
 * que lo produjeron en contenido educativo: qué significa el número, una
 * comparación de referencia calculada con el propio modelo, los factores que
 * influyen (modificables y no modificables), orientaciones generales y señales
 * de alarma.
 *
 * Deliberadamente NO hace: diagnóstico, categorización clínica del puntaje
 * recalibrado (la recalibración de PURE-Colombia no tiene umbrales validados
 * de categorías) ni recomendaciones terapéuticas dosificadas. Las cifras de
 * referencia de cada factor provienen de guías internacionales de uso general
 * (ESC 2021, OMS, ATP III, KDIGO) y se presentan como contexto educativo, no
 * como diagnósticos ni decisiones de tratamiento.
 *
 * Todos los textos son cadenas planas (sin HTML): se renderizan tal cual en
 * los componentes de React y se escapan al incrustarse en el informe PDF.
 */

import { calculateScore2Pure } from '../local/score2';
import type { RiskCalculation } from '../api';
import { estimatePrevent } from '../domain/prevent';
import { calculateWhoLab, calculateWhoNonlab } from '../domain/whoRisk';

export type EduDriverKind = 'favorable' | 'neutral' | 'attention';

export type EduDriver = {
  label: string;
  status: string;
  note: string;
  kind: EduDriverKind;
  /** null = factor a favor (no hay nada que modificar). */
  modifiable: boolean | null;
};

export type RiskEducation = {
  meaningHeading: string;
  meaning: string;
  comparisonHeading: string;
  comparison: string | null;
  driversHeading: string;
  drivers: EduDriver[];
  actionsHeading: string;
  actions: string[];
  conceptsHeading: string;
  concepts: string[];
  cautionHeading: string;
  caution: string[];
};

// ─── Cifras de referencia de guías internacionales (contexto educativo) ──
const SBP_OPTIMAL = 120;
const SBP_HIGH = 140;
const TC_DESIRED_MMOL = 4.9;   // ≈190 mg/dL
const TC_HIGH_MMOL = 6.2;      // ≈240 mg/dL
const HDL_LOW_MALE_MMOL = 1.03;   // 40 mg/dL
const HDL_LOW_FEMALE_MMOL = 1.29; // 50 mg/dL
const BMI_OVERWEIGHT = 25;
const BMI_OBESITY = 30;
const EGFR_LOW = 60;
const UACR_ALBUMINURIA = 30;   // mg/g
const HBA1C_DIABETES = 6.5;    // %
const HBA1C_PREDIABETES = 5.7; // %
const MGDL_PER_MMOL = 38.67;

// Perfil de referencia para la comparación: misma edad y sexo, sin tabaquismo
// y con valores óptimos dentro de los rangos técnicos de todos los modelos.
const OPTIMAL_SBP = 110;
const OPTIMAL_TC_MGDL = 154;   // 4 mmol/L
const OPTIMAL_HDL_MGDL = 62;  // 1,6 mmol/L
const OPTIMAL_BMI = 22;
const OPTIMAL_EGFR = 100;

function es1(value: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

function es2(value: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function expectedCasesText(riskPercent: number): string {
  const cases = Math.round(riskPercent);
  if (cases === 0) return 'menos de 1 de cada 100';
  if (cases === 100) return 'prácticamente todas';
  return `alrededor de ${cases} de cada 100`;
}

function ratioText(riskPercent: number, referencePercent: number): string {
  if (referencePercent <= 0) return 'una referencia mínima (menos de 0,05%)';
  const ratio = riskPercent / referencePercent;
  if (ratio >= 1.5) return `unas ${es1(ratio)} veces esa referencia`;
  if (ratio >= 1.1) return 'algo mayor que esa referencia';
  if (ratio > 0.9) return 'prácticamente igual a esa referencia';
  return 'menor que esa referencia';
}

function score2ReferencePercent(age: number, sex: 'female' | 'male'): number {
  return calculateScore2Pure({
    age,
    sex,
    current_smoker: false,
    systolic_bp_mmhg: OPTIMAL_SBP,
    total_cholesterol: OPTIMAL_TC_MGDL,
    total_cholesterol_unit: 'mg/dL',
    hdl_cholesterol: OPTIMAL_HDL_MGDL,
    hdl_cholesterol_unit: 'mg/dL',
  }).risk_percent;
}

function preventReferencePercent(age: number, sex: 'female' | 'male'): number {
  const estimate = estimatePrevent({
    age,
    sex,
    sbp: OPTIMAL_SBP,
    bpTx: false,
    totalCholesterol: OPTIMAL_TC_MGDL,
    hdlCholesterol: OPTIMAL_HDL_MGDL,
    cholUnit: 'mg/dL',
    statin: false,
    dm: false,
    smoking: false,
    egfr: OPTIMAL_EGFR,
    bmi: OPTIMAL_BMI,
    uacr: null,
    hba1c: null,
    sdiDecile: null,
  });
  return estimate.estimates['10yr'].totalCvd * 100;
}

// ─── Descripción educativa de factores individuales ─────────────────────

function sbpDriver(sbp: number): EduDriver {
  if (sbp >= SBP_HIGH) {
    return {
      label: 'Presión arterial sistólica',
      status: `${Math.round(sbp)} mmHg — elevada (≥140 mmHg)`,
      note: 'El control de la presión —con alimentación, actividad física, menos sal y el tratamiento que tu profesional defina— es una de las vías más efectivas para reducir el riesgo. La meta debe individualizarse con tu profesional.',
      kind: 'attention',
      modifiable: true,
    };
  }
  if (sbp >= SBP_OPTIMAL) {
    return {
      label: 'Presión arterial sistólica',
      status: `${Math.round(sbp)} mmHg — por encima del óptimo (<120)`,
      note: 'Vigilarla con mediciones periódicas y registradas permite detectar a tiempo cualquier tendencia al alza; el óptimo del modelo es menos de 120 mmHg.',
      kind: 'attention',
      modifiable: true,
    };
  }
  return {
    label: 'Presión arterial sistólica',
    status: `${Math.round(sbp)} mmHg — dentro del rango óptimo (<120)`,
    note: 'Mantener la presión en este rango es un factor a favor; sigue midiéndola de vez en cuando para confirmar que se mantiene.',
    kind: 'favorable',
    modifiable: true,
  };
}

function cholesterolDriver(totalMmol: number): EduDriver {
  if (totalMmol >= TC_HIGH_MMOL) {
    return {
      label: 'Colesterol total',
      status: `${es1(totalMmol)} mmol/L (${es0(totalMmol * MGDL_PER_MMOL)} mg/dL) — elevado (≥240 mg/dL)`,
      note: 'El colesterol responde en parte a la alimentación y en parte a la genética. Comenta el perfil lipídico completo (incluye LDL y triglicéridos si los tienes) con tu profesional.',
      kind: 'attention',
      modifiable: true,
    };
  }
  if (totalMmol >= TC_DESIRED_MMOL) {
    return {
      label: 'Colesterol total',
      status: `${es1(totalMmol)} mmol/L (${es0(totalMmol * MGDL_PER_MMOL)} mg/dL) — limítrofe (190–239 mg/dL)`,
      note: 'Un valor limítrofe merece seguimiento: alimentación con menos grasas saturadas y más fibra, y conversación con tu profesional sobre el perfil completo.',
      kind: 'attention',
      modifiable: true,
    };
  }
  return {
    label: 'Colesterol total',
    status: `${es1(totalMmol)} mmol/L (${es0(totalMmol * MGDL_PER_MMOL)} mg/dL) — deseable (<190 mg/dL)`,
    note: 'Está en el rango deseable; mantenerlo depende en parte de la alimentación, así que conviene revaluarlo periódicamente.',
    kind: 'favorable',
    modifiable: true,
  };
}

function hdlDriver(hdlMmol: number, sex: 'female' | 'male'): EduDriver {
  const threshold = sex === 'male' ? HDL_LOW_MALE_MMOL : HDL_LOW_FEMALE_MMOL;
  if (hdlMmol < threshold) {
    return {
      label: 'Colesterol HDL',
      status: `${es1(hdlMmol)} mmol/L (${es0(hdlMmol * MGDL_PER_MMOL)} mg/dL) — bajo para su sexo`,
      note: 'El HDL («colesterol bueno») sube con la actividad física aeróbica regular y la reducción de grasa abdominal; un HDL bajo suele acompañar a otros factores de riesgo.',
      kind: 'attention',
      modifiable: true,
    };
  }
  return {
    label: 'Colesterol HDL',
    status: `${es1(hdlMmol)} mmol/L (${es0(hdlMmol * MGDL_PER_MMOL)} mg/dL) — adecuado`,
    note: 'Un HDL adecuado es un factor a favor y suele reflejar actividad física y hábitos saludables.',
    kind: 'favorable',
    modifiable: true,
  };
}

function smokingDriver(isCurrent: boolean): EduDriver {
  if (isCurrent) {
    return {
      label: 'Tabaquismo',
      status: 'Fumador/a actual',
      note: 'Es el factor modificable con mayor impacto aislado. El exceso de riesgo cardiovascular empieza a caer en los primeros meses tras dejar de fumar y buena parte desaparece en pocos años.',
      kind: 'attention',
      modifiable: true,
    };
  }
  return {
    label: 'Tabaquismo',
    status: 'Sin tabaquismo actual',
    note: 'No fumar es uno de los factores a favor más importantes para el sistema cardiovascular; mantenerse sin tabaco lo conserva.',
    kind: 'favorable',
    modifiable: null,
  };
}

function ageSexDriver(age: number, sex: 'female' | 'male'): EduDriver {
  return {
    label: 'Edad y sexo (referencia del modelo)',
    status: `${Math.round(age)} años · ${sex === 'female' ? 'femenino' : 'masculino'}`,
    note: 'Son los factores no modificables: la estimación sube con la edad. Controlar los factores modificables sigue teniendo beneficio a cualquier edad.',
    kind: 'neutral',
    modifiable: false,
  };
}

function bmiDriver(bmi: number): EduDriver {
  if (bmi >= BMI_OBESITY) {
    return {
      label: 'Índice de masa corporal',
      status: `${es1(bmi)} kg/m² — obesidad (≥30)`,
      note: 'Una reducción del 5–10% del peso, si tu profesional la considera apropiada, baja la presión arterial y mejora los lípidos de forma medible.',
      kind: 'attention',
      modifiable: true,
    };
  }
  if (bmi >= BMI_OVERWEIGHT) {
    return {
      label: 'Índice de masa corporal',
      status: `${es1(bmi)} kg/m² — sobrepeso (25–29,9)`,
      note: 'Pequeñas reducciones de peso (5–10%) ya mejoran presión, lípidos y glucosa; el ritmo adecuado de cambio conviene conversarlo con tu profesional.',
      kind: 'attention',
      modifiable: true,
    };
  }
  return {
    label: 'Índice de masa corporal',
    status: `${es1(bmi)} kg/m² — dentro del rango normal`,
    note: 'Un peso dentro del rango normal es un factor a favor del control de presión y colesterol.',
    kind: 'favorable',
    modifiable: true,
  };
}

function es0(value: number): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(value);
}

// ─── Orientaciones y conceptos comunes ───────────────────────────────────

function universalActions(smoker: boolean): string[] {
  return [
    ...(smoker ? ['Dejar de fumar es la palanca con mayor impacto sobre esta estimación. Los programas de cesación y, si tu profesional lo considera, la ayuda farmacológica, multiplican las probabilidades de éxito.'] : []),
    'Al menos 150 minutos semanales de actividad física moderada (por ejemplo, caminar a paso rápido repartidos en 5 días) y menos tiempo sentado.',
    'Alimentación de patrón mediterráneo: verduras y frutas a diario, legumbres y granos integrales, pescado dos veces por semana; menos ultraprocesados, menos sal (menos de 5 g al día) y menos bebidas azucaradas.',
    'Si consumes alcohol, la opción más favorable para el riesgo cardiovascular es beber menos: cualquier reducción cuenta.',
  ];
}

const RED_FLAG_CAUTION = 'Acude con prontitud a servicios de urgencias ante dolor u opresión en el pecho, falta de aire repentina, debilidad o pérdida de sensibilidad en un lado del cuerpo, dificultad repentina para hablar, visión alterada de inicio súbito o presión arterial de 180/120 mmHg o más: son señales de alarma cardiovascular o cerebrovascular.';

const PROFESSIONAL_FRAMING = 'Estas orientaciones son educativas y generales, derivadas de guías internacionales de prevención cardiovascular; no sustituyen la valoración ni las indicaciones de tu profesional de salud.';

const PRIMARY_PREVENTION_CONCEPT = 'Prevención primaria: estos modelos aplican a personas sin enfermedad cardiovascular establecida; si ya tuviste un infarto, un accidente cerebrovascular u otro evento, estos porcentajes no son aplicables y el seguimiento debe hacerlo tu profesional.';

const TRENDS_CONCEPT = 'Un cálculo es una foto de un momento: lo valioso es la serie en el tiempo. Repetir mediciones y recalcular periódicamente muestra si tus cambios están moviendo la estimación.';

// ─── SCORE2-PURE Colombia (expediente con cuenta) ───────────────────────

export function buildScore2Education(input: RiskCalculation['inputs'], riskPercent: number): RiskEducation {
  const smoker = input.smoking_status === 'current';
  const former = input.smoking_status === 'former';
  const sex = input.sex_for_reference_model;
  const referencePercent = score2ReferencePercent(input.age_years, sex);
  const cases = Math.round(riskPercent);

  const drivers: EduDriver[] = [smokingDriver(smoker), sbpDriver(input.systolic_bp_mmhg), cholesterolDriver(input.total_cholesterol_mmol_l), hdlDriver(input.hdl_cholesterol_mmol_l, sex), ageSexDriver(input.age_years, sex)];
  if (former) {
    drivers[0] = {
      label: 'Tabaquismo',
      status: 'Exfumador/a',
      note: 'El exceso de riesgo respecto de quien nunca fumó disminuye progresivamente con los años sin tabaco; mantener la cesación es la clave.',
      kind: 'favorable',
      modifiable: null,
    };
  }

  const actions = universalActions(smoker);
  if (input.systolic_bp_mmhg >= SBP_HIGH) {
    actions.unshift('Revisa tu presión arterial periódicamente —idealmente con mediciones domiciliarias registradas en tu expediente— y comenta con tu profesional la meta personalizada; menos de 5 g de sal al día, peso saludable y alcohol mínimo ayudan a bajarla.');
  } else if (input.systolic_bp_mmhg >= SBP_OPTIMAL) {
    actions.unshift('Tu presión sistólica está por encima del óptimo (<120 mmHg): mídela periódicamente, regístrala en tu expediente y comenta con tu profesional la meta adecuada para ti.');
  }
  if (input.total_cholesterol_mmol_l >= TC_DESIRED_MMOL) {
    actions.push('Come menos grasas saturadas y trans (frituras, embutidos, bollería industrial) y más fibra (avena, legumbres, frutas, verduras de hoja); pide a tu profesional la lectura de tu perfil lipídico completo.');
  }
  if (input.hdl_cholesterol_mmol_l < (sex === 'male' ? HDL_LOW_MALE_MMOL : HDL_LOW_FEMALE_MMOL)) {
    actions.push('La actividad física aeróbica regular eleva el HDL y, junto con la reducción de grasa abdominal, mejora el perfil lipídico completo.');
  }

  return {
    meaningHeading: 'Qué significa este número',
    meaning: `De cada 100 personas con tu mismo perfil (misma edad, sexo, presión arterial, colesterol y tabaquismo), el modelo estima que ${expectedCasesText(riskPercent)} presentarían un primer evento cardiovascular —infarto de miocardio, accidente cerebrovascular o muerte de causa cardiovascular— en los próximos 10 años; las demás no. Es una estimación poblacional: proyecta lo observado en la cohorte PURE-Colombia sobre personas con tu perfil, no una predicción individual ni un diagnóstico.`,
    comparisonHeading: 'Cómo dimensionarlo',
    comparison: `Para dimensionarlo: una persona de tu misma edad y sexo, sin tabaquismo, con presión sistólica de 110 mmHg y perfil lipídico óptimo (colesterol total 154 y HDL 62 mg/dL) obtendría con este mismo modelo una estimación de ≈${es2(referencePercent)}%; la tuya (${es2(riskPercent)}%) es ${ratioText(riskPercent, referencePercent)}. La recalibración colombiana de SCORE2 no tiene umbrales validados de «categorías de riesgo»: por eso esta interpretación se ancla en el propio modelo y no en etiquetas.`,
    driversHeading: 'Factores que influyen en tu estimación',
    drivers,
    actionsHeading: 'Qué puedes hacer (orientación educativa)',
    actions,
    conceptsHeading: 'Conceptos clave',
    concepts: [
      `El porcentaje no funciona como «probabilidad de que a mí me pase»: es una frecuencia esperada en un grupo (${cases} de cada 100 con tu perfil). Una persona es un caso único, no un promedio.`,
      PRIMARY_PREVENTION_CONCEPT,
      'Factores modificables (tabaquismo, presión, colesterol) frente a no modificables (edad, sexo): trabajar los modificables cambia tu estimación en futuros cálculos.',
      TRENDS_CONCEPT,
    ],
    cautionHeading: 'Señales de alarma y límites',
    caution: [
      RED_FLAG_CAUTION,
      ...(input.current_statin_use ? ['Tu cálculo declara uso actual de estatinas: la validación principal de PURE-Colombia excluyó a quienes las usaban al inicio, así que el resultado merece cautela adicional.'] : []),
      PROFESSIONAL_FRAMING,
    ],
  };
}

// ─── PREVENT (calculadora abierta, AHA 2023) ─────────────────────────────

export function buildPreventEducation(input: {
  age: number;
  sex: 'female' | 'male';
  sbp: number;
  bpTx: boolean;
  totalCholesterol: number;
  hdlCholesterol: number;
  cholUnit: 'mg/dL' | 'mmol/L';
  dm: boolean;
  smoking: boolean;
  bmi: number;
  egfr: number;
  uacr?: number | null;
  hba1c?: number | null;
  statin: boolean;
}, risk10Percent: number, risk30Percent: number): RiskEducation {
  const toMgdl = (value: number) => (input.cholUnit === 'mmol/L' ? value * MGDL_PER_MMOL : value);
  const totalMgdl = toMgdl(input.totalCholesterol);
  const hdlMgdl = toMgdl(input.hdlCholesterol);
  const referencePercent = preventReferencePercent(input.age, input.sex);

  const drivers: EduDriver[] = [smokingDriver(input.smoking), sbpDriver(input.sbp)];
  if (input.bpTx) {
    drivers.push({
      label: 'Tratamiento de la presión arterial',
      status: 'En tratamiento farmacológico',
      note: 'Estar en tratamiento indica presión elevada diagnosticada; la adherencia al plan y las mediciones periódicas son parte del control.',
      kind: 'attention',
      modifiable: true,
    });
  }
  drivers.push(cholesterolDriver(totalMgdl / MGDL_PER_MMOL), hdlDriver(hdlMgdl / MGDL_PER_MMOL, input.sex), bmiDriver(input.bmi));
  if (input.dm) {
    drivers.push({
      label: 'Diabetes mellitus',
      status: 'Declarada',
      note: 'La diabetes eleva el riesgo cardiovascular de forma importante: el control conjunto de glucemia, presión y lípidos es lo que más reduce el evento, no solo la glucosa.',
      kind: 'attention',
      modifiable: true,
    });
  }
  if (input.egfr < EGFR_LOW) {
    drivers.push({
      label: 'TFGe (filtración renal)',
      status: `${es0(input.egfr)} mL/min/1,73 m² — disminuida (<60)`,
      note: 'Una filtración baja modifica el riesgo cardiovascular y la elección de tratamientos; amerita valoración profesional integrada.',
      kind: 'attention',
      modifiable: false,
    });
  }
  if (typeof input.hba1c === 'number' && Number.isFinite(input.hba1c) && input.hba1c > 0) {
    if (input.hba1c >= HBA1C_DIABETES) {
      drivers.push({
        label: 'HbA1c',
        status: `${es1(input.hba1c)}% — en rango de diabetes (≥6,5%)`,
        note: 'Confirma o sugiere descontrol glucémico; su manejo se define con tu profesional.',
        kind: 'attention',
        modifiable: true,
      });
    } else if (input.hba1c >= HBA1C_PREDIABETES) {
      drivers.push({
        label: 'HbA1c',
        status: `${es1(input.hba1c)}% — rango de prediabetes (5,7–6,4%)`,
        note: 'La prediabetes es reversible en muchos casos con actividad física, alimentación y pérdida moderada de peso.',
        kind: 'attention',
        modifiable: true,
      });
    }
  }
  if (typeof input.uacr === 'number' && Number.isFinite(input.uacr) && input.uacr > 0 && input.uacr >= UACR_ALBUMINURIA) {
    drivers.push({
      label: 'Cociente albúmina/creatinina',
      status: `${es0(input.uacr)} mg/g — albuminuria (≥30)`,
      note: 'La presencia de albúmina en orina señala daño renal o vascular temprano y aumenta el riesgo; requiere valoración profesional.',
      kind: 'attention',
      modifiable: false,
    });
  }
  drivers.push(ageSexDriver(input.age, input.sex));

  const actions = universalActions(input.smoking);
  if (input.sbp >= SBP_HIGH) {
    actions.unshift('Revisa tu presión arterial periódicamente y comenta con tu profesional la meta personalizada; menos de 5 g de sal al día, peso saludable y alcohol mínimo ayudan a bajarla.');
  }
  if (totalMgdl >= TC_DESIRED_MMOL * MGDL_PER_MMOL) {
    actions.push('Come menos grasas saturadas y trans y más fibra (avena, legumbres, frutas, verduras); pide a tu profesional la lectura de tu perfil lipídico completo.');
  }
  if (input.bmi >= BMI_OVERWEIGHT) {
    actions.push('Si tu profesional lo considera apropiado, una pérdida del 5–10% del peso ya reduce presión, lípidos y glucosa de forma medible.');
  }
  if (input.dm) {
    actions.push('Si tienes diabetes, pregunta por el plan integral de riesgo cardiovascular: control de presión, lípidos y glucemia juntos, no solo la glucosa.');
  }

  return {
    meaningHeading: 'Qué significa este número',
    meaning: `De cada 100 personas con tu mismo perfil, el modelo estima que ${expectedCasesText(risk10Percent)} presentarían un primer evento de enfermedad cardiovascular —incluye cardiopatía coronaria, accidente cerebrovascular e insuficiencia cardiaca— en los próximos 10 años; las demás no. Es una estimación poblacional derivada de cohortes de población general de Estados Unidos, no una predicción individual ni un diagnóstico.`,
    comparisonHeading: 'Cómo dimensionarlo',
    comparison: `Para dimensionarlo: una persona de tu misma edad y sexo, sin tabaquismo ni diabetes, con presión sistólica de 110 mmHg, perfil lipídico óptimo (colesterol total 154 y HDL 62 mg/dL), IMC 22 y función renal normal, obtendría con este mismo modelo ≈${es1(referencePercent)}% a 10 años; la tuya (${es1(risk10Percent)}%) es ${ratioText(risk10Percent, referencePercent)}. Las bandas mostradas arriba (bajo, liminar, intermedio, alto) son las categorías de referencia de las guías AHA/ACC.`,
    driversHeading: 'Factores que influyen en tu estimación',
    drivers,
    actionsHeading: 'Qué puedes hacer (orientación educativa)',
    actions,
    conceptsHeading: 'Conceptos clave',
    concepts: [
      `El porcentaje es una frecuencia esperada en un grupo (${Math.round(risk10Percent)} de cada 100 con tu perfil), no una probabilidad individual cierta.`,
      PRIMARY_PREVENTION_CONCEPT,
      `El riesgo a 30 años (${es1(risk30Percent)}%) es útil para ver el efecto acumulado del tiempo: casi siempre luce mayor porque el horizonte es tres veces más largo; los mismos cambios de hábitos mueven los dos horizontes.`,
      'Factores modificables (tabaquismo, presión, colesterol, peso, glucemia) frente a no modificables (edad, sexo): trabajar los modificables cambia tu estimación en futuros cálculos.',
    ],
    cautionHeading: 'Señales de alarma y límites',
    caution: [
      RED_FLAG_CAUTION,
      ...(!input.statin ? [] : ['Declaras uso actual de estatinas: el modelo asume que el tratamiento está en curso y la estimación se interpreta como riesgo «bajo tratamiento».']),
      'PREVENT proviene de cohortes de Estados Unidos y no tiene recalibración para Colombia; tómalo como referencia educativa adicional, no como reemplazo del modelo recalibrado del expediente.',
      PROFESSIONAL_FRAMING,
    ],
  };
}

// ─── OMS 2019 (calculadora abierta) ──────────────────────────────────────

export function buildWhoEducation(input: {
  mode: 'lab' | 'nonlab';
  age: number;
  sex: 'female' | 'male';
  sbp: number;
  smoking: boolean;
  cholesterol?: number;
  cholUnit?: 'mg/dL' | 'mmol/L';
  diabetes?: boolean;
  bmi?: number;
} , riskPercent: number, options: {
  country?: string;
  region?: string;
  recalibration: 'region' | 'country';
}): RiskEducation {
  const reference = input.mode === 'lab'
    ? calculateWhoLab({
      age: input.age,
      sex: input.sex,
      sbp: OPTIMAL_SBP,
      cholesterol: OPTIMAL_TC_MGDL,
      cholUnit: 'mg/dL',
      smoking: false,
      diabetes: false,
    }, options).risk * 100
    : calculateWhoNonlab({
      age: input.age,
      sex: input.sex,
      sbp: OPTIMAL_SBP,
      bmi: OPTIMAL_BMI,
      smoking: false,
    }, options).risk * 100;

  const drivers: EduDriver[] = [smokingDriver(input.smoking), sbpDriver(input.sbp)];
  if (input.mode === 'lab') {
    const totalMmol = (input.cholUnit === 'mg/dL' ? (input.cholesterol ?? 0) / MGDL_PER_MMOL : input.cholesterol ?? 0);
    drivers.push(cholesterolDriver(totalMmol));
    if (input.diabetes) {
      drivers.push({
        label: 'Diabetes mellitus',
        status: 'Declarada',
        note: 'La diabetes eleva el riesgo cardiovascular de forma importante: el control conjunto de glucemia, presión y lípidos es lo que más reduce el evento.',
        kind: 'attention',
        modifiable: true,
      });
    }
  } else {
    drivers.push(bmiDriver(input.bmi ?? OPTIMAL_BMI));
  }
  drivers.push(ageSexDriver(input.age, input.sex));

  const actions = universalActions(input.smoking);
  if (input.sbp >= SBP_HIGH) {
    actions.unshift('Revisa tu presión arterial periódicamente y comenta con tu profesional la meta personalizada; menos de 5 g de sal al día, peso saludable y alcohol mínimo ayudan a bajarla.');
  }
  if (input.mode === 'lab' && input.diabetes) {
    actions.push('Si tienes diabetes, pregunta por el plan integral de riesgo cardiovascular: control de presión, lípidos y glucemia juntos, no solo la glucosa.');
  }

  return {
    meaningHeading: 'Qué significa este número',
    meaning: `De cada 100 personas con tu mismo perfil, el modelo estima que ${expectedCasesText(riskPercent)} presentarían un infarto de miocardio o un accidente cerebrovascular (fatal o no fatal) en los próximos 10 años; las demás no. Es una estimación poblacional recalibrada por región o país de la OMS, no una predicción individual ni un diagnóstico.`,
    comparisonHeading: 'Cómo dimensionarlo',
    comparison: `Para dimensionarlo: una persona de tu misma edad y sexo, sin tabaquismo ni diabetes, con presión sistólica de 110 mmHg${input.mode === 'lab' ? ' y colesterol total de 154 mg/dL' : ' e IMC 22'}, obtendría con este mismo modelo ≈${es1(reference)}%; la tuya (${es1(riskPercent)}%) es ${ratioText(riskPercent, reference)}. Las categorías de los gráficos OMS (<10%, 10–20%, 20–30%, ≥30%) orientan la intensidad del manejo preventivo que tu profesional puede considerar; no son decisiones de tratamiento por sí solas.`,
    driversHeading: 'Factores que influyen en tu estimación',
    drivers,
    actionsHeading: 'Qué puedes hacer (orientación educativa)',
    actions,
    conceptsHeading: 'Conceptos clave',
    concepts: [
      `El porcentaje es una frecuencia esperada en un grupo (${Math.round(riskPercent)} de cada 100 con tu perfil), no una probabilidad individual cierta.`,
      PRIMARY_PREVENTION_CONCEPT,
      input.mode === 'nonlab'
        ? 'El modelo sin laboratorio usa el IMC en lugar del colesterol y no incluye la diabetes: si tienes diabetes, puede estar subestimando tu riesgo.'
        : 'El modelo con laboratorio incluye colesterol y diabetes; si un dato no está disponible, la conversación con tu profesional puede completar el panorama.',
      'Factores modificables (tabaquismo, presión, colesterol, peso) frente a no modificables (edad, sexo): trabajar los modificables cambia tu estimación en futuros cálculos.',
    ],
    cautionHeading: 'Señales de alarma y límites',
    caution: [
      RED_FLAG_CAUTION,
      'Las ecuaciones de la OMS recalibran por región (la información demográfica llega hasta 2017) o por país cuando existen parámetros propios; úsalas como referencia educativa, no como reemplazo del modelo recalibrado del expediente.',
      PROFESSIONAL_FRAMING,
    ],
  };
}
