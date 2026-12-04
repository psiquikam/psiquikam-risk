/**
 * Bloque de interpretación educativa de un resultado de riesgo cardiovascular.
 *
 * Renderiza el contenido construido en ./riskEducation: qué significa el
 * número, la comparación de referencia, los factores que influyen (con
 * distintivos de modificable / no modificable / factor a favor), las
 * orientaciones educativas, los conceptos clave y las señales de alarma.
 * No muestra nada por sí solo: recibe los datos ya construidos para que la
 * misma superficie sirva a los tres modelos y al informe.
 */

import type { EduDriver, RiskEducation } from './riskEducation';

function DriverBadge({ driver }: { driver: EduDriver }) {
  if (driver.modifiable === null) {
    return <span className="edu-badge edu-badge-favor">Factor a favor</span>;
  }
  return driver.modifiable
    ? <span className="edu-badge edu-badge-mod">Modificable</span>
    : <span className="edu-badge edu-badge-fixed">No modificable</span>;
}

function DriverRow({ driver }: { driver: EduDriver }) {
  return <li className={`edu-driver edu-driver-${driver.kind}`}>
    <div className="edu-driver-head">
      <strong>{driver.label}</strong>
      <DriverBadge driver={driver} />
    </div>
    <div className="edu-driver-status">{driver.status}</div>
    <p className="edu-driver-note">{driver.note}</p>
  </li>;
}

export default function RiskEducationBlock({ education }: { education: RiskEducation }) {
  return <div className="edu-block">
    <h3>Cómo interpretar tu resultado</h3>

    <div>
      <h4>{education.meaningHeading}</h4>
      <p>{education.meaning}</p>
    </div>

    {education.comparison && <div className="edu-comparison">
      <h4>{education.comparisonHeading}</h4>
      <p>{education.comparison}</p>
    </div>}

    <div>
      <h4>{education.driversHeading}</h4>
      <ul className="edu-drivers">
        {education.drivers.map((driver) => <DriverRow key={driver.label} driver={driver} />)}
      </ul>
    </div>

    <div>
      <h4>{education.actionsHeading}</h4>
      <ol className="edu-actions">
        {education.actions.map((action) => <li key={action}>{action}</li>)}
      </ol>
    </div>

    <div>
      <h4>{education.conceptsHeading}</h4>
      <ul className="edu-concepts">
        {education.concepts.map((concept) => <li key={concept}>{concept}</li>)}
      </ul>
    </div>

    <div className="edu-caution">
      <h4>{education.cautionHeading}</h4>
      <ul>
        {education.caution.map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  </div>;
}
