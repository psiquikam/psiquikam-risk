import psiquikamRiskHorizontalSvg from '../assets/psiquikam-risk-horizontal.svg?raw';
import type { MeasurementSourceSnapshot, RiskCalculation } from '../api';
import { buildScore2Education } from '../components/riskEducation';

function escapeHtml(value: string | number): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(date);
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function yesNoUnknown(value: boolean | null | undefined): string {
  if (value === true) return 'Sí';
  if (value === false) return 'No';
  return 'No informado';
}

function sexLabel(value: string): string {
  if (value === 'female') return 'Femenino';
  if (value === 'male') return 'Masculino';
  return 'No especificado';
}

function smokingLabel(value: string): string {
  const labels: Record<string, string> = {
    never: 'Nunca ha fumado',
    former: 'Exfumador',
    current: 'Fumador actual',
    unknown: 'No informado',
  };
  return labels[value] ?? 'No informado';
}

function hypertensionLabel(value: string): string {
  const labels: Record<string, string> = {
    primary: 'Primaria (esencial)',
    secondary: 'Secundaria',
    unknown: 'No especificado',
  };
  return labels[value] ?? 'No informado';
}

function definitionRow(label: string, value: string | number): string {
  return `<div class="datum"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function measurementSourceRow(label: string, source?: MeasurementSourceSnapshot): string {
  if (!source) return definitionRow(label, 'No registrada en esta versión histórica');
  if (source.source_type === 'observation') {
    const observedAt = source.observed_at ? formatDate(source.observed_at) : 'Fecha no disponible';
    const origin = source.synthetic_demo
      ? 'Dato sintético de demostración'
      : source.recorded_source === 'laboratory_report_transcribed'
        ? 'Transcripción de informe de laboratorio'
        : source.recorded_source === 'device_recorded' ? 'Dispositivo' : 'Ingreso manual al expediente';
    const shortId = source.observation_id ? source.observation_id.slice(0, 8) : 'sin ID';
    return definitionRow(label, `Observación ${source.recorded_value} ${source.recorded_unit} · ${observedAt} · ${origin} · ID ${shortId}`);
  }
  return definitionRow(label, `Dato manual: ${source.recorded_value} ${source.recorded_unit}`);
}

/** Build a standalone, self-contained report from the immutable calculation snapshot. */
export function buildRiskReportHtml(calculation: RiskCalculation, generatedAt = new Date()): string {
  const input = calculation.inputs;
  const reportDate = generatedAt.toLocaleDateString('es-CO');
  const sex = sexLabel(input.sex_for_reference_model);
  const smoking = smokingLabel(input.smoking_status);
  const reportId = calculation.id;
  const correction = formatPercent(input.colombia_correction_factor);
  const education = buildScore2Education(input, calculation.risk_percent);
  const educationDrivers = education.drivers.map((driver) => `<li><strong>${escapeHtml(driver.label)}</strong> · ${escapeHtml(driver.status)} · ${escapeHtml(driver.modifiable === null ? 'factor a favor' : driver.modifiable ? 'modificable' : 'no modificable')} — ${escapeHtml(driver.note)}</li>`).join('');
  const educationActions = education.actions.map((action) => `<li>${escapeHtml(action)}</li>`).join('');
  const educationCaution = education.caution.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const educationPlan = education.plan.map((recommendation) => `<li class="edu-rec"><strong>${escapeHtml(recommendation.title)}</strong><p>${escapeHtml(recommendation.why)}</p><ol class="edu-list">${recommendation.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol><p class="edu-rec-src">${escapeHtml(recommendation.source)}</p></li>`).join('');
  const educationNutrition = education.nutrition.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>Informe Psiquikam Risk · ${escapeHtml(reportId.slice(0, 8))}</title>
  <style>
    :root{color-scheme:light;font-family:Inter,Arial,Helvetica,sans-serif;color:#183047;background:#eef2f5;font-synthesis:none;text-rendering:optimizeLegibility}
    *{box-sizing:border-box}
    body{margin:0;padding:26px 16px;background:#eef2f5}
    .toolbar{max-width:900px;margin:0 auto 14px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;border:1px solid #d9e2e9;border-radius:10px;color:#536a7d;font-size:13px}
    .toolbar button{border:0;border-radius:7px;padding:10px 15px;background:#14578b;color:#fff;font-size:13px;font-weight:700;cursor:pointer}
    .sheet{width:min(100%,900px);min-height:1050px;margin:0 auto;padding:34px 40px;background:#fff;border:1px solid #d6e0e7;border-radius:12px;box-shadow:0 10px 34px #17334a12}
    .header{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;padding-bottom:17px;border-bottom:2px solid #d8e3eb}
    .brand{display:flex;flex-direction:column;align-items:flex-start;gap:4px}
    .brand-logo svg{display:block;width:250px;max-width:100%;height:auto;max-height:42px}
    .brand-sub{font-size:10px;color:#657c8e}
    .report-label{text-align:right;font-size:10px;line-height:1.55;color:#5f7486}
    .report-label strong{display:block;color:#1f4665;font-size:10px;letter-spacing:.08em}
    h1{margin:22px 0 5px;font-size:23px;letter-spacing:-.03em;color:#102b46}
    .subtitle{margin:0;color:#60788b;font-size:12px}
    .synthetic{display:inline-block;margin-top:13px;padding:6px 9px;background:#fff4dc;border:1px solid #efd7a6;border-radius:5px;color:#795311;font-size:9px;font-weight:800;letter-spacing:.05em}
    .meta{display:flex;flex-wrap:wrap;gap:7px 18px;margin:15px 0 16px;color:#607487;font-size:9px}
    .meta strong{color:#29445a;font-weight:700}
    .result{display:grid;grid-template-columns:1fr 1fr;gap:22px;padding:18px 20px;background:#f0f6fa;border:1px solid #d2e1eb;border-top:4px solid #14578b;border-radius:9px;break-inside:avoid}
    .eyebrow{margin:0 0 7px;color:#52738d;font-size:9px;font-weight:800;letter-spacing:.13em}
    .risk{font-size:45px;line-height:1.05;letter-spacing:-.06em;font-weight:850;color:#14578b}
    .risk span{font-size:22px;margin-left:2px}
    .result-title{margin:8px 0 0;font-size:12px;font-weight:750;color:#183047}
    .result-model{margin:10px 0 0;color:#60788b;font-size:10px;line-height:1.45}
    .result-date{display:grid;align-content:center;gap:7px}
    .result-date div{display:flex;justify-content:space-between;gap:12px;padding-bottom:6px;border-bottom:1px solid #d4e1e9;font-size:10px;color:#597084}
    .result-date strong{color:#29465d;text-align:right}
    h2{margin:18px 0 9px;font-size:12px;color:#173a56;letter-spacing:.02em}
    .data-grid{display:grid;grid-template-columns:1fr 1fr;column-gap:25px;border-top:1px solid #e2e9ee}
    .datum{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid #e8edf1;font-size:10px;line-height:1.35}
    .datum dt{color:#607487}.datum dd{margin:0;text-align:right;color:#243f55;font-weight:700}
    .model-box{padding:11px 13px;border:1px solid #dfe7ed;border-radius:7px;background:#fafcfd;font-size:10px;line-height:1.5;color:#536a7d;break-inside:avoid}
    .model-box p{margin:3px 0}.model-box strong{color:#29465d}
    .edu-list{margin:6px 0 4px;padding-left:16px}
    .edu-list li{margin:5px 0;line-height:1.5}
    .edu-list strong{color:#29465d}
    .edu-plan-list{margin:6px 0 2px;padding-left:0;list-style:none}
    .edu-plan-list .edu-rec{margin:9px 0;padding:8px 11px;border:1px solid #dfe7ed;border-left:3px solid #14578b;border-radius:7px;break-inside:avoid}
    .edu-plan-list .edu-rec>strong{display:block;color:#1d435e;font-size:11px;margin-bottom:4px}
    .edu-plan-list .edu-rec p{margin:4px 0;font-size:10px;line-height:1.5;color:#3a5064}
    .edu-rec-src{color:#6b8095;font-size:9px !important;line-height:1.45}
    .limitations{margin-top:12px;padding:12px 14px;background:#fff9eb;border-left:3px solid #c39236;font-size:9px;line-height:1.5;color:#5e4a2b;break-inside:avoid}
    .limitations p{margin:4px 0}.footer{display:flex;justify-content:space-between;gap:15px;margin-top:17px;padding-top:9px;border-top:1px solid #dce5eb;color:#718596;font-size:8px}
    @page{size:A4 portrait;margin:12mm}
    @media print{
      :root,body{background:#fff!important}
      body{padding:0}
      .toolbar{display:none!important}
      .sheet{width:auto;min-height:0;margin:0;padding:0;border:0;border-radius:0;box-shadow:none}
      .result,.model-box,.limitations{break-inside:avoid;page-break-inside:avoid}
      h2{break-after:avoid;page-break-after:avoid}
      *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    }
    @media(max-width:650px){.sheet{padding:24px 20px}.result{grid-template-columns:1fr}.header{flex-direction:column}.report-label{text-align:left}.data-grid{grid-template-columns:1fr}}
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Informe independiente de Psiquikam Risk. En impresión, selecciona «Guardar como PDF» y desactiva encabezados y pies de página del navegador.</span>
    <button id="print-report" type="button">Imprimir / Guardar como PDF</button>
  </div>
  <main class="sheet">
    <header class="header">
      <div class="brand"><div class="brand-logo" role="img" aria-label="Psiquikam Risk">${psiquikamRiskHorizontalSvg}</div><div class="brand-sub">Salud cardiovascular personal</div></div>
      <div class="report-label"><strong>INFORME DE ESTIMACIÓN</strong>Documento de demostración<br>Generado: ${escapeHtml(reportDate)}</div>
    </header>
    <h1>Estimación cardiovascular a 10 años</h1>
    <p class="subtitle">Resultado histórico seleccionado · Valores conservados de la fecha del cálculo</p>
    <span class="synthetic">ENTORNO DEMOSTRATIVO · DATOS SINTÉTICOS · NO USO ASISTENCIAL</span>
    <div class="meta"><span>Fecha del cálculo: <strong>${escapeHtml(formatDate(calculation.computed_at))}</strong></span><span>Identificador: <strong>${escapeHtml(reportId)}</strong></span><span>Horizonte: <strong>${escapeHtml(calculation.horizon_years)} años</strong></span></div>
    <section class="result">
      <div><p class="eyebrow">ESTIMACIÓN REGISTRADA</p><div class="risk">${escapeHtml(formatPercent(calculation.risk_percent))}<span>%</span></div><p class="result-title">Riesgo estimado de eventos cardiovasculares a 10 años</p><p class="result-model">${escapeHtml(calculation.model_code)} · versión ${escapeHtml(calculation.model_version)}<br>Factor de recalibración aplicado: ${escapeHtml(correction)}</p></div>
      <div class="result-date"><div><span>Edad al cálculo</span><strong>${escapeHtml(input.age_years)} años</strong></div><div><span>Presión sistólica</span><strong>${escapeHtml(input.systolic_bp_mmhg)} mmHg</strong></div><div><span>Colesterol total</span><strong>${escapeHtml(input.total_cholesterol_mmol_l.toFixed(2))} mmol/L</strong></div><div><span>Colesterol HDL</span><strong>${escapeHtml(input.hdl_cholesterol_mmol_l.toFixed(2))} mmol/L</strong></div></div>
    </section>
    <h2>Qué significa y cómo dimensionarlo</h2>
    <div class="model-box">
      <p>${escapeHtml(education.meaning)}</p>
      ${education.comparison ? `<p>${escapeHtml(education.comparison)}</p>` : ''}
      <p><strong>${escapeHtml(education.frameworkHeading)}:</strong> ${escapeHtml(education.framework)}</p>
    </div>
    <h2>Factores que influyen y orientaciones educativas</h2>
    <div class="model-box">
      <p><strong>Factores que influyen en la estimación:</strong></p>
      <ul class="edu-list">${educationDrivers}</ul>
      <p><strong>Primeros pasos con mayor impacto (resumen, no prescripción):</strong></p>
      <ol class="edu-list">${educationActions}</ol>
    </div>
    <h2>Recomendaciones profundas según el resultado</h2>
    <div class="model-box">
      <ul class="edu-plan-list">${educationPlan}</ul>
    </div>
    <h2>Alimentación para la salud cardiovascular</h2>
    <div class="model-box">
      <p>${escapeHtml(education.nutrition.intro)}</p>
      <ul class="edu-list">${educationNutrition}</ul>
      <p class="edu-rec-src">${escapeHtml(education.nutrition.source)}</p>
    </div>
    <h2>Variables y contexto registrados al calcular</h2>
    <dl class="data-grid">
      ${definitionRow('Sexo de referencia del modelo', sex)}
      ${definitionRow('Tabaquismo', smoking)}
      ${definitionRow('País de referencia', input.country_code)}
      ${definitionRow('Uso actual de estatinas', yesNoUnknown(input.current_statin_use))}
      ${definitionRow('Hipertensión declarada', yesNoUnknown(input.hypertension_declared))}
      ${definitionRow('Tipo de hipertensión', hypertensionLabel(input.hypertension_type))}
      ${definitionRow('Diabetes declarada', yesNoUnknown(input.diabetes_declared))}
      ${definitionRow('Enfermedad renal crónica declarada', yesNoUnknown(input.chronic_kidney_disease_declared))}
    </dl>
    <h2>Procedencia de las mediciones</h2>
    <dl class="data-grid">
      ${measurementSourceRow('Presión arterial sistólica', input.measurement_sources?.systolic_bp_mmhg)}
      ${measurementSourceRow('Colesterol total', input.measurement_sources?.total_cholesterol)}
      ${measurementSourceRow('Colesterol HDL', input.measurement_sources?.hdl_cholesterol)}
    </dl>
    <p class="subtitle">Cuando la procedencia es una observación, el identificador permite reconocer el registro del expediente cuyo valor y unidad recuperó el servidor. Los datos manuales corresponden a los valores ingresados específicamente para esta evaluación y no modifican las observaciones longitudinales.</p>
    <h2>Identificación y alcance del modelo</h2>
    <div class="model-box">
      <p><strong>Modelo:</strong> ${escapeHtml(calculation.model_code)} · <strong>Versión:</strong> ${escapeHtml(calculation.model_version)} · <strong>Región:</strong> Colombia.</p>
      <p><strong>Población delimitada:</strong> adultos de 40 a 69 años, con hipertensión arterial primaria declarada, sin diabetes ni antecedente cardiovascular establecido. El endpoint aplica controles de elegibilidad antes de guardar una estimación.</p>
      <p><strong>Instantánea:</strong> este informe reproduce los datos almacenados en el cálculo seleccionado. Cambios posteriores al perfil o a las observaciones no modifican este registro histórico.</p>
    </div>
    <h2>Interpretación y limitaciones</h2>
    <div class="limitations">
      <p>Esta salida es una estimación poblacional informativa; no es un diagnóstico, no establece una probabilidad individual cierta y no determina tratamiento. Las orientaciones educativas incluidas son generales y no sustituyen indicaciones médicas personalizadas.</p>
      <p>La implementación es experimental y no está autorizada para uso asistencial. No sustituye la valoración clínica ni incorpora todos los modificadores de riesgo. Los rangos de captura son límites técnicos de entrada, no umbrales diagnósticos o terapéuticos.</p>
      <ul class="edu-list">${educationCaution}</ul>
      <p>El modelo y su recalibración deben someterse a validación clínica, estadística y de software independiente antes de cualquier uso asistencial. Utilice únicamente datos sintéticos en esta versión.</p>
    </div>
    <footer class="footer"><span>Psiquikam Risk · Informe generado desde la instantánea del cálculo</span><span>Versión de aplicación 0.7.0-dev · Página destinada a demostración</span></footer>
  </main>
  <script>
    // Cableado embebido: funciona en la pestaña abierta, en el archivo
    // descargado y sin depender de la ventana que originó el informe.
    (function () {
      var button = document.getElementById('print-report');
      if (button) button.addEventListener('click', function () { window.print(); });
    })();
  </script>
</body>
</html>`;
}

export type RiskReportOutcome = 'opened' | 'downloaded';

/**
 * Abre el informe en una pestaña nueva a partir de una URL de objeto (blob).
 *
 * El blob evita document.write sobre about:blank —frágil y bloqueado por
 * varios navegadores móviles— y mantiene el informe como documento normal,
 * con su título y su botón de impresión. Si el navegador bloquea la ventana
 * emergente, el informe se entrega como descarga directa en HTML imprimible:
 * la acción nunca queda sin efecto visible. La URL del objeto se libera
 * después de un margen holgado para no interrumpir la carga.
 */
export function openRiskReportWindow(calculation: RiskCalculation): RiskReportOutcome {
  const html = buildRiskReportHtml(calculation);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  // Sin la característica «noopener» en la llamada: con ella window.open
  // devuelve null y no habría forma de distinguir el bloqueo. El opener se
  // corta manualmente después de obtener la referencia.
  const reportWindow = window.open(url, '_blank');
  if (reportWindow) {
    try { reportWindow.opener = null; } catch { /* El navegador ya lo cortó. */ }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return 'opened';
  }
  const link = document.createElement('a');
  link.href = url;
  link.download = `informe-psiquikam-risk-${calculation.id.slice(0, 8)}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}
