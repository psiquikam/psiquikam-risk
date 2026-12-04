/**
 * Interpretación educativa de los resultados de riesgo cardiovascular.
 *
 * Convierte un resultado numérico (porcentaje a 10 o 30 años) y las variables
 * que lo produjeron en contenido educativo: qué significa el número, una
 * comparación de referencia calculada con el propio modelo, los factores que
 * influyen (modificables y no modificables), un plan profundo de
 * recomendaciones que se construye según los datos de cada resultado
 * (cesación del tabaco, presión arterial, lípidos, diabetes, peso, actividad
 * física, estrés y sueño, seguimiento profesional), un plan alimentario
 * basado en las guías AHA 2021 y ESC 2021, el marco de referencia de cómo
 * las guías organizan la prevención, conceptos clave y señales de alarma.
 *
 * Deliberadamente NO hace: diagnóstico, categorización clínica del puntaje
 * recalibrado (la recalibración de PURE-Colombia no tiene umbrales validados
 * de categorías) ni recomendaciones terapéuticas dosificadas. Las cifras de
 * referencia de cada factor provienen de guías internacionales de uso general
 * (ESC 2021, AHA 2021, OMS, ATP III, KDIGO) y se presentan como contexto
 * educativo, no como diagnósticos ni decisiones de tratamiento.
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

/** Recomendación educativa profunda, construida a partir del propio resultado. */
export type EduRecommendation = {
  title: string;
  /** Por qué esta recomendación importa para ESTE resultado (usa sus datos). */
  why: string;
  /** Pasos concretos y accionables (4–6). */
  steps: string[];
  /** Fuente de la guía de la que se deriva. */
  source: string;
};

/** Plan alimentario de referencia (AHA 2021 + ESC 2021). */
export type EduNutrition = {
  intro: string;
  items: string[];
  source: string;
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
  planHeading: string;
  /** Recomendaciones profundas según el resultado (cero o más, ordenadas por impacto). */
  plan: EduRecommendation[];
  nutritionHeading: string;
  nutrition: EduNutrition;
  frameworkHeading: string;
  /** Cómo organizan las guías internacionales la prevención (contexto educativo). */
  framework: string;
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

// ─── Fuentes citadas en el plan profundo ─────────────────────────────────

const ESC_2021_SOURCE = 'Guías ESC 2021 sobre prevención de la enfermedad cardiovascular en la práctica clínica (Visseren FLJ, et al. Eur Heart J. 2021;42(34):3227–3337).';

const AHA_2021_DIET_SOURCE = 'AHA 2021: «2021 Dietary Guidance to Improve Cardiovascular Health» (Lichtenstein AH, et al. Circulation. 2021;144:e472–e487).';

// ─── Plan profundo de recomendaciones (se construye según el resultado) ──
// Cada tarjeta usa los datos del propio cálculo: por qué importa para ESTE
// perfil, pasos concretos y la guía de la que se deriva. Ninguna tarjeta es
// una prescripción: las decisiones son siempre del profesional de salud.

function smokingCessationPlan(): EduRecommendation {
  return {
    title: 'Dejar de fumar: la palanca individual más potente',
    why: 'Tu cálculo incluye el tabaquismo actual, el factor modificable con mayor impacto aislado sobre el riesgo cardiovascular. El exceso de riesgo empieza a caer en los primeros meses después de dejarlo y buena parte desaparece en pocos años; por eso esta tarjeta va primera en tu plan.',
    steps: [
      'Fija una fecha para dejar de fumar en las próximas dos semanas y comunícala a tus personas cercanas: los intentos con plan, fecha y seguimiento tienen más éxito que los improvisados.',
      'Pide apoyo profesional estructurado: la consejería breve sistemática, el acompañamiento con seguimiento y la terapia de apoyo aumentan de forma demostrada las tasas de abandono; también existen líneas telefónicas y programas grupales de cesación.',
      'Comenta con tu profesional los medicamentos de ayuda disponibles (terapia de reemplazo de nicotina en parches o chicles, vareniclina o bupropión): en los ensayos clínicos duplican o más las probabilidades de éxito frente a placebo y se combinan con la consejería.',
      'Prevé un aumento medio de peso de unos 5 kg tras dejarlo: no supera el beneficio cardiovascular de la cesación, y la actividad física y una alimentación ajustada lo atenúan.',
      'Reduce también el humo ajeno (tabaquismo pasivo) en casa y en el trabajo: las guías lo incluyen dentro de la prevención cardiovascular.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function bloodPressurePlan(sbp: number, htnManaged: boolean): EduRecommendation {
  const elevated = sbp >= SBP_HIGH;
  const why = elevated
    ? `Tu presión sistólica registrada es ${Math.round(sbp)} mmHg (≥140). Para toda persona aparentemente sana, las guías plantean como suelo universal una sistólica por debajo de 160 mmHg y luego, si se tolera, acercarla hacia 140 y hacia 130 mmHg; la meta exacta la individualiza el profesional. Reducir la sal de la dieta baja la presión de forma medible: en promedio unos 6 mmHg en personas con hipertensión y unos 2 mmHg en personas sin hipertensión.`
    : `Tu presión sistólica registrada es ${Math.round(sbp)} mmHg, por encima del óptimo (menos de 120 mmHg) que usan los modelos como referencia. La presión elevada no da síntomas hasta causar daño: la tendencia al alza se detecta antes midiendo de forma periódica y registrada que esperando señales.`;
  return {
    title: 'Presión arterial: medirla en casa, registrarla y moverla con hábitos',
    why,
    steps: [
      'Mide tu presión en casa con técnica correcta: sentado, en reposo 5 minutos, dos tomas separadas por 1–2 minutos, mañana y noche, durante varios días seguidos, y registra los valores con fecha. Las series domiciliarias orientan mucho mejor que mediciones aisladas de consulta.',
      'Baja la sal a menos de 5 g al día (una cucharadita rasa): la mayor parte no viene del salero sino oculta en procesados, embutidos, panes y caldos concentrados; cocinar en casa y condimentar con hierbas y cítricos reduce la ingesta sin notarlo.',
      'Adopta el patrón alimentario de la sección «Alimentación» de abajo (tipo mediterráneo/DASH): verduras y frutas a diario, granos integrales, lácteos bajos en grasa y menos ultraprocesados reducen la presión de forma demostrada en ensayos clínicos.',
      'Suma actividad física aeróbica regular (150–300 minutos semanales moderados) y, si tu profesional lo considera apropiado, una reducción del 5–10% del peso corporal: ambos bajan la presión de forma medible.',
      htnManaged
        ? 'Con hipertensión declarada, la adherencia sostenida al plan que tu profesional definió —hábitos y, si fueron recetados, los medicamentos— es parte del control: no suspendas ni ajustes dosis por tu cuenta y comenta con él cualquier efecto secundario.'
        : 'Si la serie domiciliaria se mantiene elevada, pide una valoración médica formal: el diagnóstico de hipertensión y la decisión de tratamiento son siempre de tu profesional, y suelen confirmarse con mediciones repetidas o monitoreo ambulatorio.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function lipidsPlan(totalMmol: number, hdlLow: boolean, sex: 'female' | 'male'): EduRecommendation {
  const totalMgdl = totalMmol * MGDL_PER_MMOL;
  const hdlThresholdMgdl = sex === 'male' ? HDL_LOW_MALE_MMOL * MGDL_PER_MMOL : HDL_LOW_FEMALE_MMOL * MGDL_PER_MMOL;
  const hdlPhrase = hdlLow ? ` y un HDL por debajo del umbral de referencia para tu sexo (${es0(hdlThresholdMgdl)} mg/dL)` : '';
  return {
    title: 'Colesterol y grasas de la dieta: bajar el LDL con sustituciones',
    why: `Tu colesterol total es ${es1(totalMmol)} mmol/L (${es0(totalMgdl)} mg/dL)${hdlPhrase}. El colesterol responde en parte a la alimentación y en parte a la genética: las sustituciones concretas de tipo de grasa mueven el riesgo de forma medible (reemplazar grasas saturadas por poliinsaturadas se asocia con reducciones de alrededor del 25% en riesgo coronario, y por monoinsaturadas del 15%), mientras que cada 2% de la energía consumida como grasas trans se asocia con un 23% más de riesgo coronario.`,
    steps: [
      'Cambia el tipo de grasa, no solo la cantidad: cocina con aceites vegetales líquidos (oliva, canola, girasol) en lugar de mantequilla, manteca o grasas tropicales (palma, coco), y come menos frituras, embutidos y bollería industrial.',
      'Suma fibra soluble a diario: avena, cebada, legumbres, frutas y verduras; una porción diaria de legumbres (frijol, lenteja, garbanzo) baja el LDL unos 0,2 mmol/L (≈8 mg/dL), y las guías recomiendan 30–45 g de fibra total al día.',
      'Incluye 30 g de frutos secos sin sal al día (nueces, maní, almendras): su consumo diario se asocia con una reducción de entre un cuarto y un tercio del riesgo de enfermedad aterosclerótica.',
      'Pide la lectura de tu perfil lipídico completo (LDL, triglicéridos, no-HDL): el colesterol total y el HDL que entran al modelo son solo una parte, y las metas de LDL que usan las guías se definen sobre ese perfil completo.',
      'Si consumes productos enriquecidos con fitosteroles, ten en cuenta que 2 g al día bajan el LDL cerca del 10% de media: es un complemento del patrón alimentario, no un sustituto, y su uso conviene comentarlo con tu profesional.',
    ],
    source: `${ESC_2021_SOURCE} ${AHA_2021_DIET_SOURCE}`,
  };
}

function diabetesPlan(dm: boolean, hba1c: number | null | undefined): EduRecommendation {
  const hba1cValue = typeof hba1c === 'number' && Number.isFinite(hba1c) && hba1c > 0 ? hba1c : null;
  const why = dm
    ? 'Declaraste diabetes diagnosticada: la diabetes eleva el riesgo cardiovascular de forma importante y multiplica el efecto de los demás factores. Lo que más reduce la probabilidad de evento en personas con diabetes es el control conjunto de presión, lípidos y glucemia, no solo la glucosa.'
    : `Tu HbA1c registrada (${es1(hba1cValue ?? 0)}%) está en rango de prediabetes: la prediabetes es reversible en muchos casos y es el momento de mayor impacto de la actividad física y la alimentación.`;
  return {
    title: dm ? 'Diabetes: manejar el riesgo cardiovascular completo, no solo la glucosa' : 'Prediabetes: el momento de mayor retorno de los hábitos',
    why,
    steps: [
      'Plantea el plan integral: pregunta explícitamente por las metas de presión arterial y de perfil lipídico, no solo por la glucemia; el beneficio cardiovascular de controlarlas juntas es mayor que la suma de partes.',
      'Habla con tu profesional sobre tu meta individual de HbA1c: depende de edad, tiempo de evolución y contexto, y no es un número único.',
      'La actividad física regular es una de las intervenciones con mayor efecto sobre la glucosa y el riesgo: 150–300 minutos semanales moderados más ejercicio de fuerza 2 o más días, adaptados a tu condición.',
      'El patrón tipo mediterráneo se asocia con menor incidencia de diabetes tipo 2 y mejor control metabólico; la sección de alimentación de abajo aplica directamente.',
      dm ? 'La adherencia a los medicamentos recetados es parte del plan: comenta cualquier efecto secundario o dificultad con tu profesional en lugar de suspenderlos.' : 'Si la HbA1c se confirma elevada en controles repetidos, la valoración médica define si corresponde tratamiento; entre tanto, los cambios de estilo de vida son la intervención de primera línea.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function weightPlan(bmi: number): EduRecommendation {
  const obese = bmi >= BMI_OBESITY;
  return {
    title: 'Peso: una meta modesta y sostenible, no perfecta',
    why: `Tu índice de masa corporal es ${es1(bmi)} kg/m² (${obese ? 'obesidad, ≥30' : 'sobrepeso, 25–29,9'}). Mantener una pérdida moderada del 5–10% del peso inicial mejora de forma medible la presión arterial, los lípidos y el control glucémico, y reduce la mortalidad prematura; el efecto depende de mantenerla, no de la velocidad.`,
    steps: [
      'Define una meta de 5–10% del peso actual (no del «peso ideal») en un horizonte de meses: la pérdida modesta y mantenida gana a la rápida que se recupera.',
      'Ajusta la energía de la comida al gasto real y prioriza la calidad del patrón (vegetal, mediterránea, mínimamente procesada): las dietas muy restrictivas suelen abandonarse y recuperarse.',
      'El movimiento es lo que sostiene la pérdida: actividad aeróbica regular más ejercicio de fuerza, que además preserva la masa muscular durante la reducción.',
      'Duerme y gestiona el estrés: el sueño corto y el estrés crónico dificultan el control del peso de forma medible.',
      'Si llevas intentos sostenidos sin éxito, coméntalo con tu profesional: existen acompañamientos estructurados y, en casos seleccionados, opciones farmacológicas y quirúrgicas que él evalúa.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function activityPlan(): EduRecommendation {
  return {
    title: 'Actividad física: dosis, tipos y «algo es mejor que nada»',
    why: 'La relación entre actividad física y mortalidad es inversa y dosis-respuesta a cualquier edad y en ambos sexos: más movimiento moderado a vigoroso, menos mortalidad cardiovascular y por cualquier causa, además de mejor presión, perfil lipídico, glucosa y estado de ánimo. El sedentario prolongado cuenta como riesgo aparte, independiente del ejercicio.',
    steps: [
      'Apunta a 150–300 minutos semanales de actividad moderada (caminar a paso rápido, bailar, andar en bicicleta en terreno plano) o 75–150 de vigorosa, o una combinación equivalente; repartidos, no en un solo día.',
      'Suma ejercicio de fuerza 2 o más días por semana (pesas, bandas, peso corporal) para los grandes grupos musculares: añade beneficio sobre la mortalidad y preserva masa muscular y metabolismo.',
      'Rompe el tiempo sentado: levántate y muévete ligero cada hora; el beneficio de las «pausas activas» suma incluso en días con entrenamiento.',
      'Si por condición de salud no alcanzas los 150 minutos, mantén toda la actividad que tu condición permita: «algo es mejor que nada» es una recomendación formal de las guías, no una concesión.',
      'Elige actividades que disfrutes y ancla-las a rutinas (misma hora, acompañante, clase): la adherencia es el factor que decide el efecto a años.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function stressSleepPlan(): EduRecommendation {
  return {
    title: 'Estrés y sueño: no están en la fórmula, pero sí en el riesgo',
    why: 'El estrés psicosocial se asocia con la incidencia de enfermedad cardiovascular en patrón dosis-respuesta (afecta presión, coagulación, hábitos y adherencia), y el sueño no reparador se asocia con presión arterial, peso y riesgo cardiometabólico. Los modelos no los miden, pero las guías los incluyen dentro del manejo integral.',
    steps: [
      'Hazte la pregunta de despistaje que usan las guías: «¿con qué frecuencia te ha molestado conciliar el sueño, mantenerlo o dormir demasiado?». Si la respuesta es frecuente, actúa sobre la higiene del sueño.',
      'Higiene del sueño básica: horario regular de acostarse y levantarse, habitación oscura y fresca, sin pantallas en la última hora, sin cafeína desde media tarde y sin comidas pesadas de noche.',
      'Si los problemas de sueño persisten más de 4 semanas pese a la higiene, pide valoración profesional: hay trastornos (como la apnea del sueño, más frecuente con presión alta o sobrepeso) que tienen tratamiento específico.',
      'Gestiona el estrés con método: técnicas de relajación, respiración lenta, actividad física regular y apoyo social; el aislamiento es en sí un factor de riesgo cardiovascular.',
      'El ánimo bajo y la ansiedad afectan la adherencia a hábitos y tratamientos: tratarlos también es prevención cardiovascular; hablarlo con tu profesional es parte del plan.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function kidneyPlan(reason: 'egfr' | 'uacr', value: number): EduRecommendation {
  const why = reason === 'egfr'
    ? `Tu TFGe registrada es ${es0(value)} mL/min/1,73 m² (por debajo de 60): la función renal disminuida modifica el riesgo cardiovascular y la elección de tratamientos, y las guías la tratan como condición de riesgo por sí misma.`
    : `Tu cociente albúmina/creatinina registrado es ${es0(value)} mg/g (≥30): la presencia de albúmina en orina señala daño renal o vascular temprano y sube el riesgo; requiere valoración profesional.`;
  return {
    title: 'Riñón y riesgo cardiovascular: se cuidan juntos',
    why,
    steps: [
      'El control de la presión arterial y de la glucosa es lo que más protege la función renal a largo plazo: las metas que definas para el corazón son las mismas que protegen el riñón.',
      'Pide seguimiento con creatinina y TFGe junto con el perfil lipídico: la tendencia de la filtración en el tiempo informa más que un valor aislado.',
      'Comenta con tu profesional todos los medicamentos y antiinflamatoros de uso habitual que tomas: varios se ajustan según la función renal, y esa revisión es parte del cuidado integral.',
      'Si fumas, la cesación también frena el deterioro renal: el tabaco acelera el daño de los pequeños vasos del riñón.',
      'Mantén la hidratación y evita el uso cotidiano de analgésicos sin indicación: preguntas concretas para tu profesional de farmacia o de salud.',
    ],
    source: ESC_2021_SOURCE,
  };
}

function followUpPlan(riskPercent: number, referencePercent: number, modelContext: string): EduRecommendation {
  const ratio = referencePercent > 0 ? riskPercent / referencePercent : Number.POSITIVE_INFINITY;
  const high = ratio >= 1.5;
  const why = high
    ? `Tu estimación (${es2(riskPercent)}%) es ${ratioText(riskPercent, referencePercent)} — una persona de tu misma edad y sexo con perfil óptimo de referencia obtendría ≈${es2(referencePercent)}% con este mismo modelo. ${modelContext} A mayor distancia de la referencia, más valor tiene una valoración integral y decisiones preventivas explícitas.`
    : `Tu estimación (${es2(riskPercent)}%) está cerca de la referencia óptima de tu misma edad y sexo (≈${es2(referencePercent)}% con este mismo modelo). El foco pasa a conservar los factores a favor y a vigilar la serie en el tiempo, porque la edad seguirá empujando la estimación al alza.`;
  return {
    title: high ? 'Seguimiento profesional: valoración integral y decisiones compartidas' : 'Seguimiento profesional: conservar y vigilar la serie',
    why,
    steps: [
      high
        ? 'Pide una valoración cardiovascular integral: perfil lipídico completo en ayunas, serie de presión arterial domiciliaria, glucosa o HbA1c, y revisión de antecedentes familiares; con esos datos tu profesional dimensiona el panorama real que el modelo no ve.'
        : 'Mantén tus controles periódicos y regístralos: la serie de presiones, lípidos y glucosa en el tiempo vale más que cualquier valor aislado.',
      'Conversa sobre tu riesgo en dos horizontes: a 10 años y de por vida. Las guías enfatizan que la decisión preventiva es compartida: hasta la mitad de personas informadas opta conscientemente por no seguir una intervención propuesta, y eso también es válido cuando está documentado.',
      'Pon metas SMART a tus cambios (específicas, medibles, alcanzables, realistas, con plazo): «caminar 30 minutos, 5 días, empezando el lunes» gana a «hacer más ejercicio».',
      'Repite este cálculo después de tus cambios (3–6 meses) y tras cada nueva medición: ver el porcentaje moverse es el mejor refuerzo y tu expediente guarda la serie completa.',
      'Anota tus dudas antes de la consulta: las preguntas concretas (metas de presión, de LDL, plan de cesación) hacen la visita más útil.',
    ],
    source: ESC_2021_SOURCE,
  };
}

// ─── Plan alimentario de referencia (AHA 2021 + ESC 2021) ────────────────

const NUTRITION_HEADING = 'Alimentación para la salud cardiovascular';

function nutritionPlan(): EduNutrition {
  return {
    intro: 'Las dos guías de referencia coinciden en el patrón, no en dietas milagro: más alimentos de origen vegetal poco procesados, proteínas y grasas de buena calidad, y menos sal, azúcar y alcohol. Los patrones tipo mediterráneo y DASH están asociados a menor incidencia cardiovascular (una mayor adherencia al patrón mediterráneo se asocia con cerca de un 10% menos de eventos y mortalidad cardiovascular, y los ensayos con dieta enriquecida en frutos secos o aceite de oliva virgen mostraron reducciones adicionales). No hay evidencia que avale las dietas populares extremas (cetogénica, ayuno intermitente) para la salud cardiovascular a largo plazo.',
    items: [
      'Ajusta la energía que comes al gasto que tienes: el objetivo es lograr y mantener un peso saludable sin oscilaciones bruscas.',
      'Verduras y frutas variadas todos los días: al menos 200 g de verdura y 200 g de fruta (dos a tres porciones de cada una); cada porción adicional suma beneficio y la variedad importa tanto como la cantidad.',
      'Granos integrales en lugar de refinados: avena, cebada, arroz integral, panes y pastas integrales; el objetivo de fibra total de las guías es de 30 a 45 g al día, preferiblemente de granos enteros.',
      'Proteína de origen vegetal como base del patrón: legumbres (frijol, lenteja, garbanzo) — una porción diaria baja el LDL cerca de 0,2 mmol/L — y 30 g de frutos secos sin sal al día, asociados a una reducción de entre un cuarto y un tercio del riesgo aterosclerótico.',
      'Pescado una o dos veces por semana incluyendo pescado graso (trucha, sardina, jurel, atún, salmón): comerlo al menos una vez por semana se asocia con un 16% menos de riesgo de cardiopatía coronaria; los suplementos de aceite de pescado no reproducen ese beneficio.',
      'Lácteos bajos en grasa en lugar de enteros; carnes magras y sin procesar, con la carne roja limitada a 350–500 g a la semana y las carnes procesadas (embutidos, jamones, salchichas) al mínimo: reducir las procesadas también reduce la sal.',
      'Grasas líquidas de origen vegetal (oliva, canola, girasol) en lugar de grasas sólidas (mantequilla, manteca) o tropicales (palma, coco): reemplazar las grasas saturadas por insaturadas se asocia con reducciones del 15–25% del riesgo coronario, y las grasas trans de la industria deben desaparecer de la dieta.',
      'Elige alimentos mínimamente procesados: cocina y condimenta en casa cuando puedas; los ultraprocesados concentran la sal, el azúcar y las grasas saturadas que el patrón busca reducir.',
      'Poca sal: menos de 5 g al día (una cucharadita rasa), contando la sal oculta de los procesados; reducir la sal baja la presión de forma medible y, con ella, los eventos cardiovasculares.',
      'Azúcares añadidos al mínimo: la recomendación de la OMS es no superar el 10% de la energía en azúcares libres y, mejor aún, quedarse por debajo del 5%; las bebidas azucaradas (gaseosas, jugos con azúcar añadida) son la fuente más fácil de eliminar.',
      'Alcohol: la opción de menor riesgo cardiovascular es no beber — cualquier cantidad sube la presión y el índice de masa corporal—. Si bebes, las guías plantean un máximo de 100 g de alcohol puro a la semana (el equivalente aproximado de 7 a 12 bebidas estándar, según el tamaño de la porción de cada país).',
      'Aplica el mismo patrón donde sea que comas — casa, restaurante, calle, trabajo—: lo que define el efecto es el patrón sostenido, no la comida aislada.',
    ],
    source: `${AHA_2021_DIET_SOURCE} ${ESC_2021_SOURCE}`,
  };
}

// ─── Marco de referencia de las guías (contexto educativo, no clasificación) ──

function score2Framework(): string {
  return 'Cómo organizan las guías la intensidad preventiva (contexto educativo): la guía europea 2021 clasifica el riesgo a 10 años calculado con SCORE2 —sin recalibración colombiana— en categorías que escalan la intensidad del manejo: por debajo del 5% (bajo a moderado), del 5% al 10% (alto) y del 10% en adelante (muy alto) en personas de 50 años o más; en menores de 50 años los cortes son 2,5% y 7,5%. Para toda persona aparentemente sana recomienda, como suelo universal, cesación del tabaco, cambios de estilo de vida y una presión sistólica por debajo de 160 mmHg; a mayor categoría, metas más ambiciosas de presión (hacia 140 y hacia 130 mmHg si se toleran) y de colesterol LDL (valorar menos de 2,6 mmol/L [100 mg/dL] en el escalón inicial, y metas de 1,8 [70 mg/dL] a 1,4 mmol/L [55 mg/dL] en riesgo muy alto), siempre con decisiones compartidas. Tu resultado usa la recalibración colombiana, que no tiene umbrales validados de categoría: esta información es contexto educativo de cómo funcionan esas guías, no una clasificación de tu caso ni una indicación de tratamiento.';
}

function preventFramework(): string {
  return 'Cómo organizan las guías la intensidad preventiva (contexto educativo): las categorías de referencia de las guías AHA/ACC para el riesgo a 10 años son bajo (menos del 5%), liminar (5% a menos del 7,5%), intermedio (7,5% a menos del 20%) y alto (20% o más). Las categorías liminar e intermedia suelen motivar la búsqueda de factores que refinan el riesgo (historia familiar prematura, colesterol LDL·C alto, proteína C reactiva, calcio coronario en personas seleccionadas) y una conversación explícita sobre intensificar la prevención; la categoría alta refuerza esa conversación. La banda mostrada junto a tu porcentaje es esa categoría de referencia: orienta la conversación con tu profesional, no es por sí sola una decisión de tratamiento.';
}

function whoFramework(): string {
  return 'Cómo organizan las guías la intensidad preventiva (contexto educativo): la OMS usa las categorías de riesgo a 10 años (menos del 10%, 10–20%, 20–30% y 30% o más) para orientar la intensidad del manejo preventivo y la asignación de recursos en programas de salud; a mayor categoría, más se justifica la intervención sobre los factores y la valoración clínica estructurada. Es una escala programática de referencia: tu profesional combina la estimación con tu contexto clínico completo.';
}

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

  // Plan profundo: las tarjetas se activan según los datos de este resultado.
  const hdlLow = input.hdl_cholesterol_mmol_l < (sex === 'male' ? HDL_LOW_MALE_MMOL : HDL_LOW_FEMALE_MMOL);
  const plan: EduRecommendation[] = [];
  if (smoker) plan.push(smokingCessationPlan());
  plan.push(bloodPressurePlan(input.systolic_bp_mmhg, input.hypertension_declared === true));
  if (input.total_cholesterol_mmol_l >= TC_DESIRED_MMOL || hdlLow) {
    plan.push(lipidsPlan(input.total_cholesterol_mmol_l, hdlLow, sex));
  }
  plan.push(activityPlan(), stressSleepPlan());
  plan.push(followUpPlan(riskPercent, referencePercent, 'El modelo del expediente está recalibrado para Colombia.'));

  return {
    meaningHeading: 'Qué significa este número',
    meaning: `De cada 100 personas con tu mismo perfil (misma edad, sexo, presión arterial, colesterol y tabaquismo), el modelo estima que ${expectedCasesText(riskPercent)} presentarían un primer evento cardiovascular —infarto de miocardio, accidente cerebrovascular o muerte de causa cardiovascular— en los próximos 10 años; las demás no. Es una estimación poblacional: proyecta lo observado en la cohorte PURE-Colombia sobre personas con tu perfil, no una predicción individual ni un diagnóstico.`,
    comparisonHeading: 'Cómo dimensionarlo',
    comparison: `Para dimensionarlo: una persona de tu misma edad y sexo, sin tabaquismo, con presión sistólica de 110 mmHg y perfil lipídico óptimo (colesterol total 154 y HDL 62 mg/dL) obtendría con este mismo modelo una estimación de ≈${es2(referencePercent)}%; la tuya (${es2(riskPercent)}%) es ${ratioText(riskPercent, referencePercent)}. La recalibración colombiana de SCORE2 no tiene umbrales validados de «categorías de riesgo»: por eso esta interpretación se ancla en el propio modelo y no en etiquetas.`,
    driversHeading: 'Factores que influyen en tu estimación',
    drivers,
    actionsHeading: 'Primeros pasos con mayor impacto (resumen)',
    actions,
    planHeading: 'Recomendaciones profundas según tu resultado',
    plan,
    nutritionHeading: NUTRITION_HEADING,
    nutrition: nutritionPlan(),
    frameworkHeading: 'Cómo organizan las guías internacionales la prevención',
    framework: score2Framework(),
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

  // Plan profundo: las tarjetas se activan según los datos de este resultado.
  const hdlLow = hdlMgdl / MGDL_PER_MMOL < (input.sex === 'male' ? HDL_LOW_MALE_MMOL : HDL_LOW_FEMALE_MMOL);
  const plan: EduRecommendation[] = [];
  if (input.smoking) plan.push(smokingCessationPlan());
  plan.push(bloodPressurePlan(input.sbp, input.bpTx));
  if (totalMgdl >= TC_DESIRED_MMOL * MGDL_PER_MMOL || hdlLow) {
    plan.push(lipidsPlan(totalMgdl / MGDL_PER_MMOL, hdlLow, input.sex));
  }
  if (input.dm) {
    plan.push(diabetesPlan(true, null));
  } else if (typeof input.hba1c === 'number' && Number.isFinite(input.hba1c) && input.hba1c >= HBA1C_PREDIABETES) {
    plan.push(diabetesPlan(false, input.hba1c));
  }
  if (input.bmi >= BMI_OVERWEIGHT) {
    plan.push(weightPlan(input.bmi));
  }
  if (input.egfr < EGFR_LOW) {
    plan.push(kidneyPlan('egfr', input.egfr));
  } else if (typeof input.uacr === 'number' && Number.isFinite(input.uacr) && input.uacr > 0 && input.uacr >= UACR_ALBUMINURIA) {
    plan.push(kidneyPlan('uacr', input.uacr));
  }
  plan.push(activityPlan(), stressSleepPlan());
  plan.push(followUpPlan(risk10Percent, referencePercent, 'PREVENT proviene de cohortes de Estados Unidos.'));

  return {
    meaningHeading: 'Qué significa este número',
    meaning: `De cada 100 personas con tu mismo perfil, el modelo estima que ${expectedCasesText(risk10Percent)} presentarían un primer evento de enfermedad cardiovascular —incluye cardiopatía coronaria, accidente cerebrovascular e insuficiencia cardiaca— en los próximos 10 años; las demás no. Es una estimación poblacional derivada de cohortes de población general de Estados Unidos, no una predicción individual ni un diagnóstico.`,
    comparisonHeading: 'Cómo dimensionarlo',
    comparison: `Para dimensionarlo: una persona de tu misma edad y sexo, sin tabaquismo ni diabetes, con presión sistólica de 110 mmHg, perfil lipídico óptimo (colesterol total 154 y HDL 62 mg/dL), IMC 22 y función renal normal, obtendría con este mismo modelo ≈${es1(referencePercent)}% a 10 años; la tuya (${es1(risk10Percent)}%) es ${ratioText(risk10Percent, referencePercent)}. Las bandas mostradas arriba (bajo, liminar, intermedio, alto) son las categorías de referencia de las guías AHA/ACC.`,
    driversHeading: 'Factores que influyen en tu estimación',
    drivers,
    actionsHeading: 'Primeros pasos con mayor impacto (resumen)',
    actions,
    planHeading: 'Recomendaciones profundas según tu resultado',
    plan,
    nutritionHeading: NUTRITION_HEADING,
    nutrition: nutritionPlan(),
    frameworkHeading: 'Cómo organizan las guías internacionales la prevención',
    framework: preventFramework(),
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

  // Plan profundo: las tarjetas se activan según los datos de este resultado.
  const plan: EduRecommendation[] = [];
  if (input.smoking) plan.push(smokingCessationPlan());
  plan.push(bloodPressurePlan(input.sbp, false));
  if (input.mode === 'lab') {
    const totalMmol = (input.cholUnit === 'mg/dL' ? (input.cholesterol ?? 0) / MGDL_PER_MMOL : input.cholesterol ?? 0);
    if (totalMmol >= TC_DESIRED_MMOL) {
      plan.push(lipidsPlan(totalMmol, false, input.sex));
    }
    if (input.diabetes) {
      plan.push(diabetesPlan(true, null));
    }
  } else if (typeof input.bmi === 'number' && input.bmi >= BMI_OVERWEIGHT) {
    plan.push(weightPlan(input.bmi));
  }
  plan.push(activityPlan(), stressSleepPlan());
  plan.push(followUpPlan(riskPercent, reference, 'Estas ecuaciones recalibran por región o país de la OMS.'));

  return {
    meaningHeading: 'Qué significa este número',
    meaning: `De cada 100 personas con tu mismo perfil, el modelo estima que ${expectedCasesText(riskPercent)} presentarían un infarto de miocardio o un accidente cerebrovascular (fatal o no fatal) en los próximos 10 años; las demás no. Es una estimación poblacional recalibrada por región o país de la OMS, no una predicción individual ni un diagnóstico.`,
    comparisonHeading: 'Cómo dimensionarlo',
    comparison: `Para dimensionarlo: una persona de tu misma edad y sexo, sin tabaquismo ni diabetes, con presión sistólica de 110 mmHg${input.mode === 'lab' ? ' y colesterol total de 154 mg/dL' : ' e IMC 22'}, obtendría con este mismo modelo ≈${es1(reference)}%; la tuya (${es1(riskPercent)}%) es ${ratioText(riskPercent, reference)}. Las categorías de los gráficos OMS (<10%, 10–20%, 20–30%, ≥30%) orientan la intensidad del manejo preventivo que tu profesional puede considerar; no son decisiones de tratamiento por sí solas.`,
    driversHeading: 'Factores que influyen en tu estimación',
    drivers,
    actionsHeading: 'Primeros pasos con mayor impacto (resumen)',
    actions,
    planHeading: 'Recomendaciones profundas según tu resultado',
    plan,
    nutritionHeading: NUTRITION_HEADING,
    nutrition: nutritionPlan(),
    frameworkHeading: 'Cómo organizan las guías internacionales la prevención',
    framework: whoFramework(),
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
