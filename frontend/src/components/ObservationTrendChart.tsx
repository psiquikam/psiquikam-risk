import { useMemo, useState } from 'react';
import type { Observation } from '../api';

type Props = { observations: Observation[] };

const METRICS = [
  { code: 'systolic_blood_pressure', label: 'Presión sistólica' },
  { code: 'diastolic_blood_pressure', label: 'Presión diastólica' },
  { code: 'total_cholesterol', label: 'Colesterol total' },
  { code: 'hdl_cholesterol', label: 'Colesterol HDL' },
  { code: 'ldl_cholesterol', label: 'Colesterol LDL' },
  { code: 'triglycerides', label: 'Triglicéridos' },
  { code: 'fasting_glucose', label: 'Glucemia en ayunas' },
  { code: 'hba1c', label: 'Hemoglobina glicosilada' },
  { code: 'body_weight', label: 'Peso corporal' },
  { code: 'body_height', label: 'Estatura' },
  { code: 'serum_creatinine', label: 'Creatinina sérica' },
  { code: 'egfr', label: 'TFGe' },
  { code: 'urine_albumin_creatinine_ratio', label: 'Relación albúmina/creatinina' },
] as const;

const WIDTH = 720;
const HEIGHT = 270;
const PAD = { top: 22, right: 24, bottom: 52, left: 68 };

function numberLabel(value: number): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 }).format(value);
}

function shortDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' });
}

export default function ObservationTrendChart({ observations }: Props) {
  const [code, setCode] = useState<string>('systolic_blood_pressure');
  const series = useMemo(() => {
    const all = observations
      .filter((item) => item.code === code)
      .slice()
      .sort((a, b) => a.observed_at.localeCompare(b.observed_at));
    const latestUnit = all.at(-1)?.unit ?? '';
    // Measurements with different units are never mixed on the same axis.
    const points = all.filter((item) => item.unit === latestUnit).slice(-12);
    return { points, latestUnit, mixedUnits: new Set(all.map((item) => item.unit)).size > 1 };
  }, [observations, code]);

  const geometry = useMemo(() => {
    const values = series.points.map((item) => Number(item.value)).filter(Number.isFinite);
    if (values.length === 0) return null;
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) { min -= Math.max(Math.abs(min) * 0.08, 1); max += Math.max(Math.abs(max) * 0.08, 1); }
    const plotWidth = WIDTH - PAD.left - PAD.right;
    const plotHeight = HEIGHT - PAD.top - PAD.bottom;
    const coords = values.map((value, index) => ({
      x: PAD.left + (values.length === 1 ? plotWidth / 2 : (index / (values.length - 1)) * plotWidth),
      y: PAD.top + ((max - value) / (max - min)) * plotHeight,
      value,
    }));
    const path = coords.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    const grid = Array.from({ length: 4 }, (_, index) => {
      const value = max - ((max - min) * index) / 3;
      return { y: PAD.top + (plotHeight * index) / 3, value };
    });
    const labelIndexes = [...new Set([0, Math.floor((coords.length - 1) / 2), coords.length - 1])];
    return { coords, path, grid, labelIndexes };
  }, [series.points]);

  const metricLabel = METRICS.find((item) => item.code === code)?.label ?? code;
  const first = series.points[0] ? Number(series.points[0].value) : null;
  const last = series.points.at(-1) ? Number(series.points.at(-1)!.value) : null;
  const delta = first !== null && last !== null ? last - first : null;

  return <section className="panel trend-panel" id="trends">
    <div className="panel-heading trend-heading">
      <div><p className="eyebrow">SEGUIMIENTO LONGITUDINAL</p><h2>Tendencia de observaciones</h2></div>
      <label className="trend-select">Parámetro
        <select value={code} onChange={(event) => setCode(event.target.value)}>
          {METRICS.map((metric) => <option key={metric.code} value={metric.code}>{metric.label}</option>)}
        </select>
      </label>
    </div>
    <p className="muted small">Visualización descriptiva de los últimos 12 registros disponibles. No clasifica, interpreta ni determina si una variación es clínicamente favorable o desfavorable.</p>
    {!geometry ? <div className="empty-trend"><strong>Sin observaciones para este parámetro</strong><span>Registra una medición para comenzar a visualizar su evolución.</span></div> : <>
      <div className="trend-summary">
        <div><span>Registros graficados</span><strong>{series.points.length}</strong></div>
        <div><span>Último valor</span><strong>{numberLabel(last!)} {series.latestUnit}</strong></div>
        <div><span>Variación entre primero y último</span><strong>{delta! > 0 ? '+' : ''}{numberLabel(delta!)} {series.latestUnit}</strong></div>
      </div>
      <div className="trend-chart-wrap">
        <svg className="trend-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Gráfica descriptiva de ${metricLabel}, unidad ${series.latestUnit}, con ${series.points.length} mediciones`}>
          {geometry.grid.map((line, index) => <g key={index}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={line.y} y2={line.y} className="chart-gridline" />
            <text x={PAD.left - 10} y={line.y + 4} textAnchor="end" className="chart-axis-label">{numberLabel(line.value)}</text>
          </g>)}
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={HEIGHT - PAD.bottom} y2={HEIGHT - PAD.bottom} className="chart-axis" />
          <path d={geometry.path} className="chart-line" />
          {geometry.coords.map((point, index) => <circle key={`${series.points[index].id}`} cx={point.x} cy={point.y} r="5" className="chart-point">
            <title>{`${numberLabel(point.value)} ${series.latestUnit} · ${new Date(series.points[index].observed_at).toLocaleString('es-CO')}`}</title>
          </circle>)}
          {geometry.labelIndexes.map((index) => <text key={index} x={geometry.coords[index].x} y={HEIGHT - PAD.bottom + 24} textAnchor="middle" className="chart-date-label">{shortDate(series.points[index].observed_at)}</text>)}
        </svg>
      </div>
      {series.mixedUnits && <p className="muted small chart-note">Hay registros con unidades diferentes. Para evitar comparaciones incorrectas, la gráfica solo incluye las mediciones expresadas en {series.latestUnit}, unidad de la observación más reciente.</p>}
    </>}
  </section>;
}
