/**
 * Bloque de interpretación educativa de un resultado de riesgo cardiovascular.
 *
 * Rediseño visual (0.8.0): la interpretación se lee por partes. Las nueve
 * secciones que antes se renderizaban en una sola columna densa se agrupan
 * ahora en seis pestañas enfocadas —Qué significa, Tus factores, Tu plan,
 * Alimentación, Conceptos y Señales de alarma—, cada una abre con una
 * viñeta SVG (./eduIllustrations) que acompaña el texto con el estilo de
 * la app, y un pie Anterior/Siguiente guía la lectura en orden. El
 * contenido es exactamente el construido en ./riskEducation: qué significa
 * el número, la comparación de referencia, los factores que influyen (con
 * distintivos de modificable / no modificable / factor a favor), el resumen
 * de primeros pasos, el plan profundo de recomendaciones según el resultado
 * (tarjetas con por qué, pasos y fuente), el plan alimentario de referencia
 * (AHA 2021 + ESC 2021), el marco de cómo organizan las guías la prevención,
 * los conceptos clave y las señales de alarma. No muestra nada por sí solo:
 * recibe los datos ya construidos para que la misma superficie sirva a los
 * tres modelos y al informe.
 *
 * Accesibilidad: barra de pestañas con patrón tablist de WAI-ARIA
 * (roving tabindex, flechas, Inicio/Fin) y paneles con role=tabpanel.
 */

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { EduDriver, EduRecommendation, RiskEducation } from './riskEducation';
import { Icon } from './ui';
import type { IconName } from './ui';
import { HeroCaution, HeroConcepts, HeroFactors, HeroMeaning, HeroNutrition, HeroPlan } from './eduIllustrations';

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

function RecommendationCard({ recommendation }: { recommendation: EduRecommendation }) {
  return <div className="edu-rec">
    <strong className="edu-rec-title">{recommendation.title}</strong>
    <p className="edu-rec-why">{recommendation.why}</p>
    <ol className="edu-rec-steps">
      {recommendation.steps.map((step) => <li key={step}>{step}</li>)}
    </ol>
    <p className="edu-rec-source">{recommendation.source}</p>
  </div>;
}

type EduTab = {
  id: string;
  label: string;
  icon: IconName;
  hero: ReactNode;
  body: ReactNode;
};

export default function RiskEducationBlock({ education }: { education: RiskEducation }) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Al recalcular (nuevo objeto de educación) la lectura vuelve a empezar.
  useEffect(() => { setActive(0); }, [education]);

  const tabs: EduTab[] = [
    {
      id: 'significado',
      label: 'Qué significa',
      icon: 'chart',
      hero: <HeroMeaning />,
      body: <>
        <div>
          <h4>{education.meaningHeading}</h4>
          <p>{education.meaning}</p>
        </div>
        {education.comparison && <div className="edu-comparison">
          <h4>{education.comparisonHeading}</h4>
          <p>{education.comparison}</p>
        </div>}
      </>,
    },
    {
      id: 'factores',
      label: 'Tus factores',
      icon: 'list',
      hero: <HeroFactors />,
      body: <div>
        <h4>{education.driversHeading}</h4>
        <ul className="edu-drivers">
          {education.drivers.map((driver) => <DriverRow key={driver.label} driver={driver} />)}
        </ul>
      </div>,
    },
    {
      id: 'plan',
      label: 'Tu plan',
      icon: 'check',
      hero: <HeroPlan />,
      body: <>
        <div>
          <h4>{education.actionsHeading}</h4>
          <ol className="edu-actions">
            {education.actions.map((action) => <li key={action}>{action}</li>)}
          </ol>
        </div>
        {education.plan.length > 0 && <div>
          <h4>{education.planHeading}</h4>
          <div className="edu-plan">
            {education.plan.map((recommendation) => (
              <RecommendationCard key={recommendation.title} recommendation={recommendation} />
            ))}
          </div>
        </div>}
      </>,
    },
    {
      id: 'alimentacion',
      label: 'Alimentación',
      icon: 'heart',
      hero: <HeroNutrition />,
      body: <div className="edu-nutrition">
        <h4>{education.nutritionHeading}</h4>
        <p>{education.nutrition.intro}</p>
        <ul>
          {education.nutrition.items.map((item) => <li key={item}>{item}</li>)}
        </ul>
        <p className="edu-rec-source">{education.nutrition.source}</p>
      </div>,
    },
    {
      id: 'conceptos',
      label: 'Conceptos',
      icon: 'info',
      hero: <HeroConcepts />,
      body: <>
        <div className="edu-framework">
          <h4>{education.frameworkHeading}</h4>
          <p>{education.framework}</p>
        </div>
        <div>
          <h4>{education.conceptsHeading}</h4>
          <ul className="edu-concepts">
            {education.concepts.map((concept) => <li key={concept}>{concept}</li>)}
          </ul>
        </div>
      </>,
    },
    {
      id: 'alarma',
      label: 'Señales de alarma',
      icon: 'warning',
      hero: <HeroCaution />,
      body: <div className="edu-caution">
        <h4>{education.cautionHeading}</h4>
        <ul>
          {education.caution.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </div>,
    },
  ];

  const current = tabs[active];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (active + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (active - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  function goToFromPager(index: number) {
    setActive(index);
    window.setTimeout(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  return <div className="edu-block">
    <div className="edu-head">
      <h3>Cómo interpretar tu resultado</h3>
      <p className="edu-hint">Lectura por partes: elige una pestaña para enfocarte en ese tema y avanza a tu ritmo.</p>
    </div>

    <div className="edu-tabs" role="tablist" aria-label="Interpretación del resultado por temas" onKeyDown={onKeyDown}>
      {tabs.map((tab, index) => <button
        key={tab.id}
        ref={(element) => { tabRefs.current[index] = element; }}
        type="button"
        role="tab"
        id={`edu-tab-${tab.id}`}
        className="edu-tab"
        aria-selected={index === active}
        aria-controls={`edu-panel-${tab.id}`}
        tabIndex={index === active ? 0 : -1}
        onClick={() => setActive(index)}
      >
        <Icon name={tab.icon} size={16} />{tab.label}
      </button>)}
    </div>

    <div
      ref={panelRef}
      className="edu-panel"
      role="tabpanel"
      id={`edu-panel-${current.id}`}
      aria-labelledby={`edu-tab-${current.id}`}
      tabIndex={0}
    >
      <div className="edu-hero">{current.hero}</div>
      {current.body}
    </div>

    <div className="edu-pager">
      <button
        type="button"
        className="secondary small-button"
        disabled={active === 0}
        onClick={() => goToFromPager(Math.max(0, active - 1))}
      >← Anterior</button>
      <span className="edu-pager-count">Parte {active + 1} de {tabs.length}</span>
      <button
        type="button"
        className="secondary small-button"
        disabled={active === tabs.length - 1}
        onClick={() => goToFromPager(Math.min(tabs.length - 1, active + 1))}
      >Siguiente{active < tabs.length - 1 && <span className="edu-pager-next-label">: {tabs[active + 1].label}</span>} →</button>
    </div>
  </div>;
}
