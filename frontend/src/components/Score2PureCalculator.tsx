import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { riskApi, isServerMode } from '../api';
import { openRiskReportWindow } from '../reports/riskReport';
import RiskEducationBlock from './RiskEducationBlock';
import { buildScore2Education } from './riskEducation';
import { Collapsible, Icon } from './ui';
import type {
  HealthCondition,
  MeasurementSourceSnapshot,
  Observation,
  ProfilePayload,
  RiskCalculation,
  Score2MeasurementField,
  Score2PureInput,
} from '../api';

type EventRecord = { event_type: string; event_date: string | null };
type Selection = string;
type MeasurementOptions = Record<Score2MeasurementField, Observation[]>;

type Props = {
  profile: ProfilePayload;
  observations: Observation[];
  events: EventRecord[];
  conditions: HealthCondition[];
  busy: boolean;
  /** Cambia con cada vaciado del expediente: recarga el historial interno. */
  revision: number;
};

function sortedObservations(items: Observation[], code: string, units: string[]): Observation[] {
  return items
    .filter((item) => item.code === code && units.includes(item.unit))
    .slice()
    .sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
}

function selectedObservation(selection: Selection, options: Observation[]): Observation | undefined {
  if (selection === 'manual') return undefined;
  if (selection === 'latest') return options[0];
  return options.find((item) => item.id === selection);
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

function observationOrigin(value: string, syntheticDemo = false): string {
  if (syntheticDemo) return 'Dato sintético de demostración';
  if (value === 'laboratory_report_transcribed') return 'Transcripción de informe de laboratorio';
  if (value === 'device_recorded') return 'Dispositivo';
  return 'Ingreso manual en expediente';
}

function sourceSummary(source?: MeasurementSourceSnapshot): string {
  if (!source) return 'No disponible en el registro histórico';
  if (source.source_type === 'observation') {
    const date = source.observed_at ? formatDate(source.observed_at) : 'fecha no disponible';
    const shortId = source.observation_id ? source.observation_id.slice(0, 8) : 'sin ID';
    return `Observación ${source.recorded_value} ${source.recorded_unit} · ${date} · ${observationOrigin(source.recorded_source || 'manual', source.synthetic_demo)} · ID ${shortId}`;
  }
  return `Dato manual ${source.recorded_value} ${source.recorded_unit}`;
}

function measurementSelectLabel(item: Observation): string {
  return `${formatDate(item.observed_at)} · ${item.value} ${item.unit} · ${observationOrigin(item.source, item.synthetic_demo)}`;
}

function MeasurementSourceSelect({
  label,
  selection,
  options,
  onChange,
}: {
  label: string;
  selection: Selection;
  options: Observation[];
  onChange: (value: Selection) => void;
}) {
  return <label className="measurement-source">Origen de {label}
    <select value={selection} onChange={(event) => onChange(event.target.value)}>
      <option value="latest" disabled={options.length === 0}>Última observación compatible</option>
      {options.map((item) => <option key={item.id} value={item.id}>{measurementSelectLabel(item)}</option>)}
      <option value="manual">Introducir dato manualmente</option>
    </select>
  </label>;
}

export default function Score2PureCalculator({ profile, observations, events, conditions, busy: appBusy, revision }: Props) {
  const [systolic, setSystolic] = useState('');
  const [total, setTotal] = useState('');
  const [totalUnit, setTotalUnit] = useState<'mg/dL' | 'mmol/L'>('mg/dL');
  const [hdl, setHdl] = useState('');
  const [hdlUnit, setHdlUnit] = useState<'mg/dL' | 'mmol/L'>('mg/dL');
  const [systolicSelection, setSystolicSelection] = useState<Selection>('latest');
  const [totalSelection, setTotalSelection] = useState<Selection>('latest');
  const [hdlSelection, setHdlSelection] = useState<Selection>('latest');
  const [statinUse, setStatinUse] = useState<'yes' | 'no' | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState<RiskCalculation[]>([]);
  const [latestResult, setLatestResult] = useState<RiskCalculation | null>(null);
  const resultAnchorRef = useRef<HTMLDivElement | null>(null);

  const measurementOptions = useMemo<MeasurementOptions>(() => ({
    systolic_bp_mmhg: sortedObservations(observations, 'systolic_blood_pressure', ['mmHg']),
    total_cholesterol: sortedObservations(observations, 'total_cholesterol', ['mg/dL', 'mmol/L']),
    hdl_cholesterol: sortedObservations(observations, 'hdl_cholesterol', ['mg/dL', 'mmol/L']),
  }), [observations]);

  const selectedSystolic = selectedObservation(systolicSelection, measurementOptions.systolic_bp_mmhg);
  const selectedTotal = selectedObservation(totalSelection, measurementOptions.total_cholesterol);
  const selectedHdl = selectedObservation(hdlSelection, measurementOptions.hdl_cholesterol);
  const effectiveSystolic = selectedSystolic?.value ?? systolic;
  const effectiveTotal = selectedTotal?.value ?? total;
  const effectiveTotalUnit = (selectedTotal?.unit ?? totalUnit) as 'mg/dL' | 'mmol/L';
  const effectiveHdl = selectedHdl?.value ?? hdl;
  const effectiveHdlUnit = (selectedHdl?.unit ?? hdlUnit) as 'mg/dL' | 'mmol/L';

  useEffect(() => {
    if (systolicSelection !== 'latest' && systolicSelection !== 'manual'
      && !measurementOptions.systolic_bp_mmhg.some((item) => item.id === systolicSelection)) {
      setSystolicSelection('manual');
    }
    if (totalSelection !== 'latest' && totalSelection !== 'manual'
      && !measurementOptions.total_cholesterol.some((item) => item.id === totalSelection)) {
      setTotalSelection('manual');
    }
    if (hdlSelection !== 'latest' && hdlSelection !== 'manual'
      && !measurementOptions.hdl_cholesterol.some((item) => item.id === hdlSelection)) {
      setHdlSelection('manual');
    }
  }, [measurementOptions, systolicSelection, totalSelection, hdlSelection]);

  useEffect(() => {
    let active = true;
    void riskApi.riskHistory()
      .then((result) => {
        if (!active) return;
        setHistory(result.items);
        // En cada revisión (montaje o vaciado del expediente) la estimación
        // mostrada vuelve a ser la más reciente, o ninguna si quedó vacío.
        setLatestResult(result.items[0] ?? null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'No fue posible cargar el historial.');
      });
    return () => { active = false; };
  }, [revision]);

  const age = useMemo(() => {
    if (!profile.date_of_birth) return null;
    const dob = new Date(`${profile.date_of_birth}T00:00:00`);
    const today = new Date();
    return today.getFullYear() - dob.getFullYear() - (
      today.getMonth() < dob.getMonth() || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate()) ? 1 : 0
    );
  }, [profile.date_of_birth]);

  const education = useMemo(
    () => (latestResult ? buildScore2Education(latestResult.inputs, latestResult.risk_percent) : null),
    [latestResult],
  );

  const priorCvd = events.length > 0;
  const chronicKidneyDiseaseDeclared = profile.has_chronic_kidney_disease === true
    || conditions.some((condition) => condition.code === 'chronic_kidney_disease' && condition.status !== 'resolved');
  const clinicalCautions = [
    chronicKidneyDiseaseDeclared
      ? 'Se declaró enfermedad renal crónica en el perfil o en las condiciones de salud. Esta versión no incorpora TFGe ni albuminuria ni aplica un ajuste específico por enfermedad renal; el resultado no representa una valoración integral de ese contexto.'
      : '',
    profile.hypertension_type === 'secondary'
      ? 'Hipertensión secundaria declarada: la estimación se basa en los factores registrados (presión arterial, colesterol, tabaquismo, edad y sexo). El estudio y el tratamiento de la causa subyacente con tu profesional de salud son determinantes.'
      : '',
    profile.has_hypertension_diagnosis === true && profile.hypertension_type === 'unknown'
      ? 'Tipo de hipertensión sin determinar: la estimación usa los factores registrados. Aclarar el tipo de hipertensión con tu profesional de salud es clave para el seguimiento adecuado.'
      : '',
    priorCvd
      ? 'Antecedente cardiovascular registrado: la estimación se guardará con contexto de prevención secundaria. Con enfermedad cardiovascular establecida, las guías (ESC 2021) clasifican el riesgo como muy alto por definición; el porcentaje del modelo se muestra solo como referencia educativa de los factores de riesgo.'
      : '',
  ].filter(Boolean);

  const clientEligibilityNotes = [
    profile.country_code !== 'CO' ? 'El modelo disponible está recalibrado para Colombia.' : '',
    age === null || age < 40 || age > 69 ? 'Edad requerida: 40 a 69 años.' : '',
    !profile.sex_for_reference_model || profile.sex_for_reference_model === 'not_specified' ? 'Debe seleccionar sexo femenino o masculino para la referencia del modelo.' : '',
    profile.has_hypertension_diagnosis !== true ? 'Se requiere diagnóstico declarado de hipertensión arterial (primaria, secundaria o en estudio).' : '',
    profile.has_diabetes_diagnosis !== false ? 'Se requiere confirmar ausencia de diabetes.' : '',
    profile.smoking_status === 'unknown' ? 'Debe registrar el estado de tabaquismo.' : '',
  ].filter(Boolean);

  /**
   * Muestra una estimación del historial y lleva la vista hasta el resultado:
   * sin este desplazamiento el botón parece no hacer nada porque el panel
   * queda muy por encima de la tabla del historial.
   */
  function showResult(item: RiskCalculation) {
    setLatestResult(item);
    setError('');
    setMessage(`Mostrando la estimación calculada el ${formatDate(item.computed_at)}.`);
    window.setTimeout(() => {
      resultAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  }

  async function calculate(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setMessage('');
    try {
      const measurementObservationIds: Partial<Record<Score2MeasurementField, string>> = {};
      if (selectedSystolic) measurementObservationIds.systolic_bp_mmhg = selectedSystolic.id;
      if (selectedTotal) measurementObservationIds.total_cholesterol = selectedTotal.id;
      if (selectedHdl) measurementObservationIds.hdl_cholesterol = selectedHdl.id;

      const payload: Score2PureInput = {
        systolic_bp_mmhg: Number(effectiveSystolic),
        total_cholesterol: Number(effectiveTotal),
        total_cholesterol_unit: effectiveTotalUnit,
        hdl_cholesterol: Number(effectiveHdl),
        hdl_cholesterol_unit: effectiveHdlUnit,
        current_statin_use: statinUse === 'yes',
        measurement_observation_ids: measurementObservationIds,
      };
      const result = await riskApi.calculateScore2Pure(payload);
      setLatestResult(result.calculation);
      setHistory((current) => [result.calculation, ...current.filter((item) => item.id !== result.calculation.id)]);
      setMessage('Estimación calculada y guardada con trazabilidad de las mediciones utilizadas.');
      window.setTimeout(() => {
        resultAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 90);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible calcular el riesgo.');
    } finally {
      setSubmitting(false);
    }
  }

  function exportHistoryCsv() {
    if (history.length === 0) return;
    const source = (item: RiskCalculation, field: Score2MeasurementField) => sourceSummary(item.inputs.measurement_sources?.[field]);
    const columns = [
      'Fecha de cálculo', 'Modelo', 'Versión del modelo', 'Riesgo (%)', 'Horizonte (años)',
      'Edad (años)', 'Sexo de referencia', 'Tabaquismo', 'PAS (mmHg)',
      'Colesterol total (mmol/L)', 'HDL (mmol/L)', 'Uso de estatinas',
      'Factor de recalibración Colombia', 'Contexto de prevención', 'Procedencia PAS', 'Procedencia colesterol total', 'Procedencia HDL',
    ];
    const rows = history.map((item) => [
      item.computed_at, item.model_code, item.model_version, item.risk_percent, item.horizon_years,
      item.inputs.age_years, item.inputs.sex_for_reference_model, item.inputs.smoking_status,
      item.inputs.systolic_bp_mmhg, item.inputs.total_cholesterol_mmol_l, item.inputs.hdl_cholesterol_mmol_l,
      item.inputs.current_statin_use ? 'Sí' : 'No', item.inputs.colombia_correction_factor,
      item.inputs.prevention_context === 'secondary' ? 'Secundaria (antecedente declarado)' : 'Primaria',
      source(item, 'systolic_bp_mmhg'), source(item, 'total_cholesterol'), source(item, 'hdl_cholesterol'),
    ]);
    const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const content = [columns, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n');
    const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `psiquikam-risk-historial-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const disabled = appBusy || submitting || clientEligibilityNotes.length > 0 || !effectiveSystolic || !effectiveTotal || !effectiveHdl || !statinUse;
  const originFields: Array<[string, Score2MeasurementField, MeasurementSourceSnapshot | undefined]> = [
    ['Presión arterial sistólica', 'systolic_bp_mmhg', latestResult?.inputs.measurement_sources?.systolic_bp_mmhg],
    ['Colesterol total', 'total_cholesterol', latestResult?.inputs.measurement_sources?.total_cholesterol],
    ['Colesterol HDL', 'hdl_cholesterol', latestResult?.inputs.measurement_sources?.hdl_cholesterol],
  ];

  return <section className="panel score2-panel" id="calculator">
    <div className="score2-heading">
      <div>
        <p className="eyebrow">MOTOR DE CÁLCULO · PREVENCIÓN PRIMARIA Y SECUNDARIA</p>
        <h2>Riesgo cardiovascular a 10 años</h2>
        <p className="muted">SCORE2-PURE · Recalibración para Colombia</p>
      </div>
      <span className="score2-version">Modelo v1.0.0</span>
    </div>

    <div className="score2-scope">
      <strong>Alcance de esta versión</strong>
      <p>Adultos de 40–69 años con hipertensión arterial declarada —primaria, secundaria o en estudio—, sin diabetes. Requiere colesterol total, HDL y presión sistólica. Sin antecedentes cardiovasculares la estimación queda en prevención primaria; con antecedentes registrados se guarda en contexto de prevención secundaria (riesgo muy alto por definición).</p>
      <Collapsible summary="Notas técnicas del modelo">
        <p className="muted small">El cálculo utiliza la fecha de nacimiento, el sexo para referencia del modelo y el tabaquismo registrados en tu perfil. No modifica ni reemplaza esos datos.</p>
        <p className="muted small">Esta versión implementa SCORE2-PURE siguiendo la recomendación del IETS para adultos con hipertensión arterial, y admite hipertensión primaria, secundaria o en estudio: los casos con antecedente cardiovascular se guardan con contexto de prevención secundaria. No implementa SCORE2-LAC (publicado en 2026), que constituye un modelo distinto y requiere una versión y validación independientes.</p>
        <p className="muted small">Los rangos de PAS (90–200 mmHg) y colesterol total (115–347 mg/dL) respetan los límites de inclusión descritos en la validación PURE-Colombia; no son umbrales diagnósticos ni terapéuticos.</p>
      </Collapsible>
    </div>

    {clientEligibilityNotes.length > 0 && <div className="score2-eligibility" role="status">
      <strong>Completa o revisa los requisitos del perfil</strong>
      <ul>{clientEligibilityNotes.map((note) => <li key={note}>{note}</li>)}</ul>
      <a href="#profile">Ir al perfil cardiovascular</a>
    </div>}
    {clinicalCautions.length > 0 && <div className="score2-eligibility" role="note">
      <strong>Precaución clínica relevante</strong>
      <ul>{clinicalCautions.map((note) => <li key={note}>{note}</li>)}</ul>
    </div>}

    <form className="score2-form" onSubmit={calculate}>
      <div className="score2-fields">
        <div className="score2-measurement-field">
          <label>Presión arterial sistólica (mmHg)
            <input type="number" min="90" max="200" step="1" required disabled={Boolean(selectedSystolic)} value={effectiveSystolic} onChange={(event) => setSystolic(event.target.value)} placeholder="Ej. 130" />
          </label>
          <MeasurementSourceSelect label="presión sistólica" selection={systolicSelection} options={measurementOptions.systolic_bp_mmhg} onChange={setSystolicSelection} />
          <p className="muted tiny">{selectedSystolic ? `Se utilizará el registro del ${formatDate(selectedSystolic.observed_at)} (${observationOrigin(selectedSystolic.source, selectedSystolic.synthetic_demo)}).` : 'Valor manual para esta evaluación; no modifica el historial de observaciones.'}</p>
        </div>
        <div className="score2-measurement-field">
          <div className="score2-field-unit">
            <label>Colesterol total
              <input type="number" min="0.1" step="any" required disabled={Boolean(selectedTotal)} value={effectiveTotal} onChange={(event) => setTotal(event.target.value)} placeholder="Ej. 200" />
            </label>
            <label>Unidad
              <select disabled={Boolean(selectedTotal)} value={effectiveTotalUnit} onChange={(event) => setTotalUnit(event.target.value as 'mg/dL' | 'mmol/L')}>
                <option value="mg/dL">mg/dL</option><option value="mmol/L">mmol/L</option>
              </select>
            </label>
          </div>
          <MeasurementSourceSelect label="colesterol total" selection={totalSelection} options={measurementOptions.total_cholesterol} onChange={setTotalSelection} />
          <p className="muted tiny">{selectedTotal ? `Se utilizará el registro del ${formatDate(selectedTotal.observed_at)} (${observationOrigin(selectedTotal.source, selectedTotal.synthetic_demo)}).` : 'Valor y unidad manuales para esta evaluación; no modifican el historial.'}</p>
        </div>
        <div className="score2-measurement-field">
          <div className="score2-field-unit">
            <label>Colesterol HDL
              <input type="number" min="0.1" step="any" required disabled={Boolean(selectedHdl)} value={effectiveHdl} onChange={(event) => setHdl(event.target.value)} placeholder="Ej. 50" />
            </label>
            <label>Unidad
              <select disabled={Boolean(selectedHdl)} value={effectiveHdlUnit} onChange={(event) => setHdlUnit(event.target.value as 'mg/dL' | 'mmol/L')}>
                <option value="mg/dL">mg/dL</option><option value="mmol/L">mmol/L</option>
              </select>
            </label>
          </div>
          <MeasurementSourceSelect label="colesterol HDL" selection={hdlSelection} options={measurementOptions.hdl_cholesterol} onChange={setHdlSelection} />
          <p className="muted tiny">{selectedHdl ? `Se utilizará el registro del ${formatDate(selectedHdl.observed_at)} (${observationOrigin(selectedHdl.source, selectedHdl.synthetic_demo)}).` : 'Valor y unidad manuales para esta evaluación; no modifican el historial.'}</p>
        </div>
      </div>
      <label className="score2-statin-field">¿Utiliza actualmente medicamentos del grupo de las estatinas?
        <select required value={statinUse} onChange={(event) => setStatinUse(event.target.value as 'yes' | 'no' | '')}>
          <option value="">Seleccione una respuesta</option>
          <option value="no">No</option>
          <option value="yes">Sí</option>
        </select>
      </label>
      <p className="muted small">Cada variable puede tomarse de una observación propia compatible o introducirse manualmente para esta evaluación. Al seleccionar una observación, {isServerMode() ? 'el servidor recupera' : 'la aplicación recupera'} su valor y unidad originales y conserva su identificador y fecha en la instantánea del cálculo.</p>
      <button disabled={disabled}>{submitting ? 'Calculando…' : 'Calcular riesgo a 10 años'}</button>
    </form>

    {message && <div className="feedback success" role="status">{message}</div>}
    {error && <div className="feedback failure" role="alert">{error}</div>}

    {latestResult && <div ref={resultAnchorRef} className="score2-result-anchor" key={latestResult.id}>
      <p className="score2-saved-note muted small">El resultado mostrado es una estimación guardada. Conserva los datos y la procedencia de las mediciones utilizados en la fecha del cálculo; los campos del formulario pueden reflejar mediciones o respuestas diferentes y no modifican este registro.</p>
      {latestResult.inputs.prevention_context === 'secondary' && <div className="score2-eligibility" role="note">
        <strong>Contexto de prevención secundaria</strong>
        <p>El expediente registra un antecedente cardiovascular. Con enfermedad cardiovascular establecida, las guías internacionales (ESC 2021) clasifican el riesgo como <strong>muy alto por definición</strong>, sin necesidad de calculadora: el porcentaje mostrado es la estimación del modelo sobre tus factores de riesgo y se incluye solo con fines educativos. Las metas de seguimiento y tratamiento debe definirlas tu profesional de salud.</p>
      </div>}
      <div className="score2-result" aria-live="polite">
        <div>
          <p className="eyebrow">ESTIMACIÓN SELECCIONADA DEL HISTORIAL</p>
          <div className="score2-number">{formatPercent(latestResult.risk_percent)}<span>%</span></div>
          <strong>Riesgo estimado de eventos cardiovasculares a 10 años</strong>
          <p className="muted small">Factor de recalibración aplicado: {latestResult.inputs.colombia_correction_factor.toFixed(2)} · {latestResult.model_code} v{latestResult.model_version}</p>
        </div>
        <div className="score2-result-details">
          <span>Edad al cálculo: <strong>{latestResult.inputs.age_years} años</strong></span>
          <span>Presión sistólica: <strong>{latestResult.inputs.systolic_bp_mmhg} mmHg</strong></span>
          <span>Colesterol total: <strong>{latestResult.inputs.total_cholesterol_mmol_l.toFixed(2)} mmol/L</strong></span>
          <span>Colesterol HDL: <strong>{latestResult.inputs.hdl_cholesterol_mmol_l.toFixed(2)} mmol/L</strong></span>
          <span>Estatinas actuales: <strong>{latestResult.inputs.current_statin_use ? 'Sí' : 'No'}</strong></span>
          <span>Contexto de prevención: <strong>{latestResult.inputs.prevention_context === 'secondary' ? 'Secundaria (antecedente declarado)' : 'Primaria'}</strong></span>
          <span>Fecha: <strong>{formatDate(latestResult.computed_at)}</strong></span>
        </div>
      </div>
      {education && <RiskEducationBlock education={education} />}
      <Collapsible summary="Procedencia de variables utilizadas en esta estimación" className="score2-source-summary">
        {originFields.map(([label, field, source]) => <div key={field} className="score2-source-row"><span>{label}</span><span>{sourceSummary(source)}</span></div>)}
      </Collapsible>
    </div>}

    <Collapsible summary="Interpretación y limitaciones" className="score2-disclaimer">
      <p>El porcentaje es una estimación poblacional, no un diagnóstico ni una probabilidad individual cierta. La interpretación educativa mostrada arriba (sentido del número, comparación de referencia, factores y orientaciones generales) no constituye una categorización clínica ni una prescripción terapéutica, y no sustituye la valoración clínica. En contexto de prevención secundaria (antecedente cardiovascular registrado) el porcentaje no sustituye la clasificación de riesgo muy alto que las guías asignan por definición a la enfermedad cardiovascular establecida. La versión actual no incorpora enfermedad renal crónica ni otros modificadores clínicos no incluidos en las variables del modelo.</p>
      <p>La validación principal de PURE-Colombia excluyó a quienes usaban estatinas al inicio; el estudio informó análisis de sensibilidad que incluyó a estas personas. Cuando se declara uso actual de estatinas, el resultado debe interpretarse con cautela adicional.</p>
      <p className="muted small">La implementación aplica SCORE2 en región de alto riesgo, seguida del factor de recalibración de PURE-Colombia: 0,75 para mujeres y 0,61 para hombres. Debe someterse a validación clínica y de software antes de uso asistencial.</p>
    </Collapsible>

    <div className="score2-history">
      <div className="panel-heading"><h3>Historial de estimaciones</h3><span className="count">{history.length}</span></div>
      <div className="score2-history-actions">
        <button type="button" className="secondary small-button" onClick={exportHistoryCsv} disabled={history.length === 0}><Icon name="download" size={15} />Descargar historial CSV</button>
        <button type="button" className="secondary small-button" onClick={() => {
          if (!latestResult) return;
          const outcome = openRiskReportWindow(latestResult);
          setError('');
          setMessage(outcome === 'opened'
            ? 'Informe abierto en una pestaña nueva. Usa el botón «Imprimir / Guardar como PDF» del informe para generar el archivo PDF.'
            : 'El navegador bloqueó la pestaña nueva: se descargó el informe HTML imprimible. Ábrelo y usa «Imprimir / Guardar como PDF» para generar el archivo PDF.');
        }} disabled={!latestResult}><Icon name="file" size={15} />Generar informe PDF</button>
      </div>
      {history.length === 0 ? <p className="muted small">Todavía no hay cálculos guardados.</p> : <div className="table-wrap"><table>
        <thead><tr><th>Fecha</th><th>Estimación</th><th>Modelo</th><th>Edad</th><th></th></tr></thead>
        <tbody>{history.map((item) => <tr key={item.id}>
          <td>{formatDate(item.computed_at)}</td><td><strong>{formatPercent(item.risk_percent)}%</strong></td>
          <td>{item.model_code} v{item.model_version}</td><td>{item.inputs.age_years}</td>
          <td><button type="button" className="link-button" onClick={() => showResult(item)} aria-label={`Ver resultado del ${formatDate(item.computed_at)}`}>Ver resultado</button></td>
        </tr>)}</tbody>
      </table></div>}
    </div>
  </section>;
}
