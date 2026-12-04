import { useState } from 'react';
import type { FormEvent } from 'react';
import { WHO_LIMITS, calculateWhoLab, calculateWhoNonlab, whoRiskBand } from '../domain/whoRisk';
import type { WhoResult } from '../domain/whoRisk';
import { WHO_COUNTRY_NAMES, WHO_COUNTRY_REGION, WHO_REGION_NAMES } from '../domain/whoData';
import RiskEducationBlock from './RiskEducationBlock';
import { buildWhoEducation } from './riskEducation';
import type { RiskEducation } from './riskEducation';

function formatPercent(value: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

const COUNTRY_OPTIONS = Object.entries(WHO_COUNTRY_NAMES).sort((a, b) => a[1].localeCompare(b[1], 'es'));
const REGION_OPTIONS = Object.entries(WHO_REGION_NAMES).sort((a, b) => a[1].localeCompare(b[1], 'es'));

export default function WhoCalculatorPanel() {
  const [mode, setMode] = useState<'lab' | 'nonlab'>('lab');
  const [age, setAge] = useState('55');
  const [sex, setSex] = useState<'female' | 'male'>('male');
  const [sbp, setSbp] = useState('140');
  const [smoking, setSmoking] = useState<'yes' | 'no'>('no');
  const [diabetes, setDiabetes] = useState<'yes' | 'no'>('no');
  const [cholesterol, setCholesterol] = useState('5.2');
  const [cholUnit, setCholUnit] = useState<'mmol/L' | 'mg/dL'>('mmol/L');
  const [bmi, setBmi] = useState('27');
  const [locationMode, setLocationMode] = useState<'country' | 'region'>('country');
  const [country, setCountry] = useState('COL');
  const [region, setRegion] = useState('central_latin_america');
  const [recalibration, setRecalibration] = useState<'region' | 'country'>('region');
  const [result, setResult] = useState<WhoResult | null>(null);
  const [education, setEducation] = useState<RiskEducation | null>(null);
  const [error, setError] = useState('');

  function calculate(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const options = {
        country: locationMode === 'country' ? country : undefined,
        region: locationMode === 'region' ? region : WHO_COUNTRY_REGION[country],
        recalibration,
      };
      const output = mode === 'lab'
        ? calculateWhoLab(
          { age: Number(age), sex, sbp: Number(sbp), cholesterol: Number(cholesterol), cholUnit, smoking: smoking === 'yes', diabetes: diabetes === 'yes' },
          options,
        )
        : calculateWhoNonlab(
          { age: Number(age), sex, sbp: Number(sbp), bmi: Number(bmi), smoking: smoking === 'yes' },
          options,
        );
      setResult(output);
      setEducation(buildWhoEducation({
        mode,
        age: Number(age),
        sex,
        sbp: Number(sbp),
        smoking: smoking === 'yes',
        ...(mode === 'lab'
          ? { cholesterol: Number(cholesterol), cholUnit, diabetes: diabetes === 'yes' }
          : { bmi: Number(bmi) }),
      }, output.risk * 100, options));
    } catch (err) {
      setResult(null);
      setEducation(null);
      setError(err instanceof Error ? err.message : 'No fue posible calcular la estimación.');
    }
  }

  const band = result ? whoRiskBand(result.risk * 100) : null;
  const activeRegion = locationMode === 'region' ? region : WHO_COUNTRY_REGION[country];

  return <div className="calc-section">
    <div className="calc-intro">
      <p><strong>Gráficos de riesgo cardiovascular de la OMS (2019).</strong> Estiman la probabilidad de infarto de miocardio o accidente cerebrovascular (fatal o no fatal) en 10 años. Aplican a personas de {WHO_LIMITS.age[0]} a {WHO_LIMITS.age[1]} años en prevención primaria, recalibradas por región o país. Los cálculos se ejecutan íntegramente en tu navegador.</p>
    </div>

    <div className="mode-switch" role="tablist" aria-label="Modelo OMS">
      <button type="button" role="tab" aria-selected={mode === 'lab'} className={mode === 'lab' ? 'active' : ''} onClick={() => setMode('lab')}>Con laboratorio (colesterol)</button>
      <button type="button" role="tab" aria-selected={mode === 'nonlab'} className={mode === 'nonlab' ? 'active' : ''} onClick={() => setMode('nonlab')}>Sin laboratorio (IMC)</button>
    </div>

    <form className="calc-form" onSubmit={calculate}>
      <div className="calc-fields">
        <label>Edad (años)
          <input type="number" min={WHO_LIMITS.age[0]} max={WHO_LIMITS.age[1]} step="1" required value={age} onChange={(e) => setAge(e.target.value)} inputMode="numeric" />
        </label>
        <label>Sexo (para la referencia del modelo)
          <select value={sex} onChange={(e) => setSex(e.target.value as 'female' | 'male')}>
            <option value="female">Femenino</option>
            <option value="male">Masculino</option>
          </select>
        </label>
        <label>Presión arterial sistólica (mmHg)
          <input type="number" min={WHO_LIMITS.sbp[0]} max={WHO_LIMITS.sbp[1]} step="1" required value={sbp} onChange={(e) => setSbp(e.target.value)} inputMode="numeric" />
        </label>
        <label>¿Tabaquismo actual?
          <select value={smoking} onChange={(e) => setSmoking(e.target.value as 'yes' | 'no')}>
            <option value="no">No</option><option value="yes">Sí</option>
          </select>
        </label>
        {mode === 'lab' && <>
          <label>Colesterol total
            <input type="number" min="1" step="any" required value={cholesterol} onChange={(e) => setCholesterol(e.target.value)} inputMode="decimal" />
          </label>
          <label>Unidad
            <select value={cholUnit} onChange={(e) => setCholUnit(e.target.value as 'mmol/L' | 'mg/dL')}>
              <option value="mmol/L">mmol/L</option><option value="mg/dL">mg/dL</option>
            </select>
          </label>
          <label>¿Diabetes mellitus diagnosticada?
            <select value={diabetes} onChange={(e) => setDiabetes(e.target.value as 'yes' | 'no')}>
              <option value="no">No</option><option value="yes">Sí</option>
            </select>
          </label>
        </>}
        {mode === 'nonlab' && <>
          <label>Índice de masa corporal (kg/m²)
            <input type="number" min={WHO_LIMITS.bmi[0]} max={WHO_LIMITS.bmi[1]} step="any" required value={bmi} onChange={(e) => setBmi(e.target.value)} inputMode="decimal" />
          </label>
        </>}
        <label>Ubicación para la recalibración
          <select value={locationMode} onChange={(e) => setLocationMode(e.target.value as 'country' | 'region')}>
            <option value="country">Por país</option>
            <option value="region">Por región OMS/GBD</option>
          </select>
        </label>
        {locationMode === 'country'
          ? <label>País
            <select value={country} onChange={(e) => setCountry(e.target.value)}>
              {COUNTRY_OPTIONS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          : <label>Región OMS/GBD
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              {REGION_OPTIONS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>}
        <label>Recalibración
          <select value={recalibration} onChange={(e) => setRecalibration(e.target.value as 'region' | 'country')}>
            <option value="region">Región (reproduce los gráficos publicados)</option>
            <option value="country">País (parámetros específicos, si existen)</option>
          </select>
        </label>
      </div>
      <p className="calc-note muted small">El modelo sin laboratorio usa el IMC en lugar del colesterol y no incluye la diabetes como variable; puede subestimar el riesgo en personas con diabetes. Si tu país no aparece con recalibración específica, se aplican los parámetros de su región.</p>
      <button>Calcular riesgo OMS a 10 años</button>
    </form>

    {error && <div className="feedback failure" role="alert">{error}</div>}

    {result && <div className="calc-results who-results" aria-live="polite">
      <div className="calc-horizon">
        <p className="eyebrow">RIESGO A 10 AÑOS (OMS 2019)</p>
        <div className="calc-number">{formatPercent(result.risk * 100)}<span>%</span></div>
        <strong>Riesgo cardiovascular combinado (infarto de miocardio o accidente cerebrovascular)</strong>
        {band && <span className={`band-chip who-${band.tone}`}>{band.label}</span>}
        <table className="calc-table"><tbody>
          <tr><td>Riesgo de cardiopatía coronaria (componente)</td><td><strong>{formatPercent(result.pChd * 100)}%</strong></td></tr>
          <tr><td>Riesgo de accidente cerebrovascular (componente)</td><td><strong>{formatPercent(result.pStroke * 100)}%</strong></td></tr>
        </tbody></table>
        <p className="muted small calc-note">
          Recalibración: {result.calibration === 'country' ? 'parámetros por país' : 'parámetros por región'} · Región de referencia: {WHO_REGION_NAMES[activeRegion] ?? activeRegion}
          {result.usedFallback && ` · ${country} no tiene parámetros propios para ${sex === 'female' ? 'mujeres' : 'hombres'}; se usaron los de la región.`}
        </p>
      </div>
      <div className="calc-interpretation">
        <strong>Interpretación</strong>
        <p>El porcentaje representa la probabilidad estimada de sufrir un infarto de miocardio o un accidente cerebrovascular (fatal o no fatal) en los próximos 10 años. Los modelos están destinados a la prevención primaria y pueden perder exactitud en personas con enfermedad cardiovascular establecida o en tratamiento intensivo. Las categorías (&lt;10%, 10–20%, 20–30%, ≥30%) corresponden a los gráficos publicados por la OMS y sirven como referencia orientativa para la conversación con un profesional de la salud, no como indicación de tratamiento.</p>
      </div>
      {education && <RiskEducationBlock education={education} />}
    </div>}
  </div>;
}
