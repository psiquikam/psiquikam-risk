import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { PREVENT_LIMITS, PREVENT_OUTCOME_LABELS, estimatePrevent, prevent10yrBand } from '../domain/prevent';
import type { PreventOutcome, PreventOutcomeResult } from '../domain/prevent';
import { PERCENTILE_MAX_AGE, PERCENTILE_MIN_AGE, preventPercentiles } from '../domain/percentiles';
import type { PreventModel } from '../domain/prevent';
import RiskEducationBlock from './RiskEducationBlock';
import { buildPreventEducation } from './riskEducation';
import type { RiskEducation } from './riskEducation';

const MODEL_LABELS: Record<PreventModel, string> = {
  base: 'Modelo base (variables requeridas)',
  uacr: 'Modelo base + cociente albúmina/creatinina',
  hba1c: 'Modelo base + HbA1c',
  full: 'Modelo base + UACR + HbA1c',
};

const OUTCOME_ORDER: PreventOutcome[] = ['totalCvd', 'ascvd', 'heartFailure', 'chd', 'stroke'];

function formatPercent(value: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

function percentInput(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

type Tone = 'low' | 'borderline' | 'intermediate' | 'high';

const TONE_LABEL: Record<Tone, string> = {
  low: 'Bajo',
  borderline: 'Liminar',
  intermediate: 'Intermedio',
  high: 'Alto',
};

export default function PreventCalculatorPanel() {
  const [age, setAge] = useState('50');
  const [sex, setSex] = useState<'female' | 'male'>('female');
  const [sbp, setSbp] = useState('120');
  const [bpTx, setBpTx] = useState<'yes' | 'no'>('no');
  const [totalChol, setTotalChol] = useState('180');
  const [cholUnit, setCholUnit] = useState<'mg/dL' | 'mmol/L'>('mg/dL');
  const [hdlChol, setHdlChol] = useState('50');
  const [dm, setDm] = useState<'yes' | 'no'>('no');
  const [smoking, setSmoking] = useState<'yes' | 'no'>('no');
  const [bmi, setBmi] = useState('25');
  const [egfr, setEgfr] = useState('90');
  const [statin, setStatin] = useState<'yes' | 'no'>('no');
  const [uacr, setUacr] = useState('');
  const [hba1c, setHba1c] = useState('');
  const [result, setResult] = useState<null | {
    model: PreventModel;
    risk10: PreventOutcomeResult;
    risk30: PreventOutcomeResult;
    percentiles: null | { totalCvd: number; ascvd: number; heartFailure: number };
    ageYears: number;
  }>(null);
  const [education, setEducation] = useState<RiskEducation | null>(null);
  const [error, setError] = useState('');

  function calculate(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const uacrValue = percentInput(uacr);
      const hba1cValue = percentInput(hba1c);
      const estimate = estimatePrevent({
        age: Number(age),
        sex,
        sbp: Number(sbp),
        bpTx: bpTx === 'yes',
        totalCholesterol: Number(totalChol),
        hdlCholesterol: Number(hdlChol),
        cholUnit,
        statin: statin === 'yes',
        dm: dm === 'yes',
        smoking: smoking === 'yes',
        egfr: Number(egfr),
        bmi: Number(bmi),
        uacr: uacrValue,
        hba1c: hba1cValue,
        sdiDecile: null,
      });
      const ageYears = Number(age);
      let percentileResult: null | { totalCvd: number; ascvd: number; heartFailure: number } = null;
      if (ageYears >= PERCENTILE_MIN_AGE && ageYears <= PERCENTILE_MAX_AGE) {
        percentileResult = preventPercentiles(ageYears, sex, {
          totalCvd: estimate.estimates['30yr'].totalCvd * 100,
          ascvd: estimate.estimates['30yr'].ascvd * 100,
          heartFailure: estimate.estimates['30yr'].heartFailure * 100,
        });
      }
      setResult({
        model: estimate.model,
        risk10: estimate.estimates['10yr'],
        risk30: estimate.estimates['30yr'],
        percentiles: percentileResult,
        ageYears,
      });
      setEducation(buildPreventEducation({
        age: Number(age),
        sex,
        sbp: Number(sbp),
        bpTx: bpTx === 'yes',
        totalCholesterol: Number(totalChol),
        hdlCholesterol: Number(hdlChol),
        cholUnit,
        dm: dm === 'yes',
        smoking: smoking === 'yes',
        bmi: Number(bmi),
        egfr: Number(egfr),
        uacr: uacrValue,
        hba1c: hba1cValue,
        statin: statin === 'yes',
      }, estimate.estimates['10yr'].totalCvd * 100, estimate.estimates['30yr'].totalCvd * 100));
    } catch (err) {
      setResult(null);
      setEducation(null);
      setError(err instanceof Error ? err.message : 'No fue posible calcular la estimación.');
    }
  }

  const band = useMemo(() => (result ? prevent10yrBand(result.risk10.totalCvd * 100) : null), [result]);

  return <div className="calc-section">
    <div className="calc-intro">
      <p><strong>Ecuaciones PREVENT (American Heart Association, 2023).</strong> Estiman el riesgo de presentar un primer evento cardiovascular a 10 y a 30 años, por tipo de evento. Aplican a personas de {PREVENT_LIMITS.age[0]} a {PREVENT_LIMITS.age[1]} años <em>sin enfermedad cardiovascular previa</em> (prevención primaria). Los cálculos se ejecutan íntegramente en tu navegador.</p>
    </div>

    <form className="calc-form" onSubmit={calculate}>
      <div className="calc-fields">
        <label>Edad (años)
          <input type="number" min={PREVENT_LIMITS.age[0]} max={PREVENT_LIMITS.age[1]} step="1" required value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" />
        </label>
        <label>Sexo (para la referencia del modelo)
          <select value={sex} onChange={(e) => setSex(e.target.value as 'female' | 'male')}>
            <option value="female">Femenino</option>
            <option value="male">Masculino</option>
          </select>
        </label>
        <label>Presión arterial sistólica (mmHg)
          <input type="number" min={PREVENT_LIMITS.sbp[0]} max={PREVENT_LIMITS.sbp[1]} step="1" required value={sbp} onChange={(e) => setSbp(e.target.value)} inputMode="numeric" />
        </label>
        <label>¿Tratamiento farmacológico para la presión arterial?
          <select value={bpTx} onChange={(e) => setBpTx(e.target.value as 'yes' | 'no')}>
            <option value="no">No</option><option value="yes">Sí</option>
          </select>
        </label>
        <label>Colesterol total
          <input type="number" min="1" step="any" required value={totalChol} onChange={(e) => setTotalChol(e.target.value)} inputMode="decimal" />
        </label>
        <label>Unidad
          <select value={cholUnit} onChange={(e) => setCholUnit(e.target.value as 'mg/dL' | 'mmol/L')}>
            <option value="mg/dL">mg/dL</option><option value="mmol/L">mmol/L</option>
          </select>
        </label>
        <label>Colesterol HDL
          <input type="number" min="0.1" step="any" required value={hdlChol} onChange={(e) => setHdlChol(e.target.value)} inputMode="decimal" />
        </label>
        <label>¿Diabetes mellitus diagnosticada?
          <select value={dm} onChange={(e) => setDm(e.target.value as 'yes' | 'no')}>
            <option value="no">No</option><option value="yes">Sí</option>
          </select>
        </label>
        <label>¿Tabaquismo actual (últimos 30 días)?
          <select value={smoking} onChange={(e) => setSmoking(e.target.value as 'yes' | 'no')}>
            <option value="no">No</option><option value="yes">Sí</option>
          </select>
        </label>
        <label>Índice de masa corporal (kg/m²)
          <input type="number" min={PREVENT_LIMITS.bmi[0]} max={PREVENT_LIMITS.bmi[1]} step="any" required value={bmi} onChange={(e) => setBmi(e.target.value)} inputMode="decimal" />
        </label>
        <label>TFGe (mL/min/1,73 m²)
          <input type="number" min={PREVENT_LIMITS.egfr[0]} max={PREVENT_LIMITS.egfr[1]} step="any" required value={egfr} onChange={(e) => setEgfr(e.target.value)} inputMode="decimal" />
        </label>
        <label>¿Uso actual de estatinas?
          <select value={statin} onChange={(e) => setStatin(e.target.value as 'yes' | 'no')}>
            <option value="no">No</option><option value="yes">Sí</option>
          </select>
        </label>
        <label>Cociente albúmina/creatinina (mg/g) <span className="optional-tag">Opcional</span>
          <input type="number" min={PREVENT_LIMITS.uacr[0]} step="any" value={uacr} onChange={(e) => setUacr(e.target.value)} placeholder="Ej. 40 (vacío = no disponible)" inputMode="decimal" />
        </label>
        <label>HbA1c (%) <span className="optional-tag">Opcional</span>
          <input type="number" min={PREVENT_LIMITS.hba1c[0]} max={PREVENT_LIMITS.hba1c[1]} step="any" value={hba1c} onChange={(e) => setHba1c(e.target.value)} placeholder="Ej. 5.7 (vacío = no disponible)" inputMode="decimal" />
        </label>
      </div>
      <p className="calc-note muted small">Los valores de colesterol pueden ingresarse en mg/dL o mmol/L. El colesterol no-HDL (total − HDL) se calcula automáticamente. Los rangos de captura son límites técnicos de las ecuaciones, no umbrales diagnósticos.</p>
      <button>Calcular riesgo PREVENT</button>
    </form>

    {error && <div className="feedback failure" role="alert">{error}</div>}

    {result && <div className="calc-results" aria-live="polite">
      <p className="calc-model-chip">Estimación con: {MODEL_LABELS[result.model]}</p>
      <div className="calc-result-grid">
        <div className="calc-horizon">
          <p className="eyebrow">RIESGO A 10 AÑOS</p>
          <div className="calc-number">{formatPercent(result.risk10.totalCvd * 100)}<span>%</span></div>
          <strong>Enfermedad cardiovascular total</strong>
          {band && <span className={`band-chip band-${band.tone}`}>{band.label} · {TONE_LABEL[band.tone]}</span>}
          <table className="calc-table"><tbody>
            {OUTCOME_ORDER.filter((o) => o !== 'totalCvd').map((outcome) => (
              <tr key={outcome}><td>{PREVENT_OUTCOME_LABELS[outcome]}</td><td><strong>{formatPercent(result.risk10[outcome] * 100)}%</strong></td></tr>
            ))}
          </tbody></table>
        </div>
        <div className="calc-horizon">
          <p className="eyebrow">RIESGO A 30 AÑOS</p>
          <div className="calc-number">{formatPercent(result.risk30.totalCvd * 100)}<span>%</span></div>
          <strong>Enfermedad cardiovascular total</strong>
          <table className="calc-table"><tbody>
            {OUTCOME_ORDER.filter((o) => o !== 'totalCvd').map((outcome) => (
              <tr key={outcome}><td>{PREVENT_OUTCOME_LABELS[outcome]}</td><td><strong>{formatPercent(result.risk30[outcome] * 100)}%</strong></td></tr>
            ))}
          </tbody></table>
          {result.percentiles && <div className="percentile-box">
            <strong>Percentiles de riesgo a 30 años (población de EE. UU. por edad y sexo)</strong>
            <ul>
              <li>ECV total: <strong>percentil {result.percentiles.totalCvd}</strong></li>
              <li>ECV aterosclerótica: <strong>percentil {result.percentiles.ascvd}</strong></li>
              <li>Insuficiencia cardiaca: <strong>percentil {result.percentiles.heartFailure}</strong></li>
            </ul>
            <p className="muted small">Comparación con la distribución de riesgo de la población de referencia. Un percentil alto indica riesgo relativo mayor que la mayoría de personas de la misma edad y sexo.</p>
          </div>}
          {!result.percentiles && result.ageYears > PERCENTILE_MAX_AGE && <p className="muted small calc-note">Las tablas de percentiles publicadas cubren edades de 30 a 59 años.</p>}
        </div>
      </div>
      <div className="calc-interpretation">
        <strong>Interpretación</strong>
        <p>El porcentaje representa la probabilidad estimada de presentar el evento dentro del horizonte indicado, a partir de modelos derivados de cohortes de población general de Estados Unidos. No es un diagnóstico, no determina tratamiento y no sustituye la valoración de un profesional de la salud. Las bandas de 10 años son categorías de referencia de las guías, no decisiones clínicas.</p>
      </div>
      {education && <RiskEducationBlock education={education} />}
    </div>}
  </div>;
}
