/**
 * Percentiles del riesgo PREVENT a 30 anios (Khan Lab).
 *
 * Implementa la busqueda publicada por el laboratorio de Khan (NW Khan et al.,
 * J Am Coll Cardiol 2025, doi:10.1016/j.jacc.2025.09.1509;
 * https://github.com/nwkhanlab/preventpercentiles): dado un riesgo a 30 anios,
 * el percentil es la primera fila de la tabla por edad y sexo cuyo valor
 * alcanza o supera el riesgo del usuario. Todo riesgo por encima del percentil
 * 98 se reporta como 99.
 *
 * Las tablas almacenan el riesgo en centesimas de punto porcentual (riesgo% x
 * 100, redondeado a 2 decimales de riesgo); ver percentilesData.ts.
 */
import { PREVENT_PERCENTILES } from './percentilesData';
import type { PercentileOutcome } from './percentilesData';
import type { PreventSex } from './preventData';

export const PERCENTILE_MIN_AGE = 30;
export const PERCENTILE_MAX_AGE = 59;

export function preventPercentile(
  age: number,
  sex: PreventSex,
  outcome: PercentileOutcome,
  riskPercent: number,
): number {
  const key = `${outcome}_${sex}`;
  const table = PREVENT_PERCENTILES[key];
  if (!table) throw new Error('Tabla de percentiles no disponible.');
  if (!Number.isInteger(age) || age < PERCENTILE_MIN_AGE || age > PERCENTILE_MAX_AGE) {
    throw new Error(`Las tablas de percentiles cubren edades de ${PERCENTILE_MIN_AGE} a ${PERCENTILE_MAX_AGE} anios.`);
  }
  if (!Number.isFinite(riskPercent) || riskPercent <= 0) {
    throw new Error('El riesgo debe ser un numero positivo.');
  }
  const column = 1 + (age - PERCENTILE_MIN_AGE);
  const riskHundredths = riskPercent * 100;
  for (const row of table) {
    // decodificacion delta: la columna 0 es el riesgo a los 30; las demas son
    // incrementos acumulativos por edad.
    let absolute = row[1];
    for (let i = 2; i <= column; i++) absolute += row[i];
    if (absolute >= riskHundredths) return row[0];
  }
  return 99;
}

/** Percentiles para los tres desenlaces disponibles, en un solo llamado. */
export function preventPercentiles(
  age: number,
  sex: PreventSex,
  risks: { totalCvd: number; ascvd: number; heartFailure: number },
): { totalCvd: number; ascvd: number; heartFailure: number } {
  return {
    totalCvd: preventPercentile(age, sex, 'totalCvd', risks.totalCvd),
    ascvd: preventPercentile(age, sex, 'ascvd', risks.ascvd),
    heartFailure: preventPercentile(age, sex, 'heartFailure', risks.heartFailure),
  };
}
