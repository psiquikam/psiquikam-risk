import { useState } from 'react';
import PreventCalculatorPanel from './PreventCalculatorPanel';
import WhoCalculatorPanel from './WhoCalculatorPanel';
import './public-calculator.css';
import { MEDICAL_DISCLAIMER, PRIVACY_POLICY_TEXT, PRIVACY_POLICY_SERVER_TEXT, SCIENTIFIC_SOURCES } from '../legal/content';
import { isServerMode } from '../api';

type Tab = 'prevent' | 'who' | 'fuentes';

function Brand() {
  return <div className="brand"><img className="brand-logo" src="/brand/psiquikam-risk-horizontal.svg" alt="Psiquikam Risk" /></div>;
}

/**
 * Aviso de la calculadora abierta. Se evalúa en cada render (no en la carga
 * del módulo) porque el texto depende del modo activo de la publicación,
 * que se detecta al arrancar la aplicación.
 */
function dataNoticeText(): string {
  const accountModeNotice = isServerMode()
    ? 'Esta calculadora abierta no envía ningún dato. La versión con cuenta de esta publicación guarda el expediente en la base de datos del servidor conforme a su propio aviso de tratamiento de datos; aquí no se transmite nada.'
    : 'El envío de información a servidores no existe en ningún modo de esta aplicación: el modo con cuenta y expediente personal también funciona por completo en tu navegador (guarda el expediente solo en este dispositivo) y cuenta con su propio aviso de tratamiento de datos.';
  return `Esta calculadora abierta funciona por completo en tu navegador. Los datos que introduzcas (edad, presión arterial, colesterol y demás variables) se procesan exclusivamente en la memoria de tu dispositivo para realizar los cálculos matemáticos de riesgo y mostrarlos en pantalla.

No se envía ningún dato a servidores: no hay peticiones de red asociadas al cálculo, no se crean cuentas, no se usan cookies de seguimiento, no se registran analíticas y no se almacena nada en el almacenamiento del navegador ni en bases de datos. Al cerrar o recargar la página, los datos introducidos desaparecen.

${accountModeNotice}

Dado que en esta calculadora no hay tratamiento de datos personales por parte de un tercero, no aplica una finalidad de tratamiento ni derechos de titular frente a un responsable. Si en el futuro se activa alguna función que transmita o almacene datos fuera del dispositivo, se publicará aquí un aviso actualizado antes de habilitarla.`;
}

export default function PublicCalculator({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('prevent');
  const [accepted, setAccepted] = useState(false);
  const [adultAttested, setAdultAttested] = useState(false);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [disclaimerAcknowledged, setDisclaimerAcknowledged] = useState(false);

  if (!accepted) {
    return <div className="public-overlay" role="dialog" aria-modal="true" aria-label="Calculadora abierta de riesgo cardiovascular">
    <main className="auth-shell public-gate-shell">
      <section className="auth-card public-gate">
        <Brand/>
        <div className="environment-warning"><strong>Calculadora abierta de riesgo cardiovascular.</strong> Funciona sin registro y sin envío de datos{isServerMode() ? ' (la versión con cuenta de esta publicación sí guarda datos en su servidor)' : ''}. Contenido educativo, no clínico.</div>
        <h1>Antes de comenzar</h1>
        <p className="muted">Requiere tu declaración de mayoría de edad y la aceptación del aviso de tratamiento de datos y del aviso médico.</p>

        <div className="gate-block">
          <label className="check-label"><input type="checkbox" checked={adultAttested} onChange={(e) => setAdultAttested(e.target.checked)}/> Declaro que soy una persona mayor de 18 años.</label>
        </div>

        <div className="gate-block">
          <strong>Aviso de tratamiento de datos</strong>
          <div className="notice-box"><p>{dataNoticeText()}</p><small>Versión: local-calculadora-1 · Aprobado para producción: Sí (contenido estático local)</small></div>
          <label className="check-label"><input type="checkbox" checked={noticeAccepted} onChange={(e) => setNoticeAccepted(e.target.checked)}/> He leído y acepto el aviso de tratamiento de datos de la calculadora abierta.</label>
        </div>

        <div className="gate-block">
          <strong>Aviso médico y limitaciones</strong>
          <div className="notice-box tall"><p>{MEDICAL_DISCLAIMER}</p></div>
          <label className="check-label"><input type="checkbox" checked={disclaimerAcknowledged} onChange={(e) => setDisclaimerAcknowledged(e.target.checked)}/> Entiendo que se trata de una herramienta educativa que no reemplaza la valoración médica.</label>
        </div>

        <div className="gate-actions">
          <button disabled={!adultAttested || !noticeAccepted || !disclaimerAcknowledged} onClick={() => setAccepted(true)}>Continuar a la calculadora</button>
          <button type="button" className="secondary" onClick={onClose}>Volver a la aplicación</button>
        </div>
      </section>
    </main>
    </div>;
  }

  return <div className="public-overlay" role="dialog" aria-modal="true" aria-label="Calculadora abierta de riesgo cardiovascular">
    <main className="app-shell public-shell">
    <header className="topbar"><Brand/>
      <div className="user-area">
        <span className="local-badge" title="Los cálculos se ejecutan íntegramente en tu navegador">Cálculo 100% local · sin envío de datos</span>
        <button className="secondary small-button" onClick={onClose}>Cerrar la calculadora</button>
      </div>
    </header>
    <div className="environment-banner"><strong>CALCULADORA ABIERTA</strong> · Modelos científicos publicados (PREVENT · percentiles · OMS 2019) ejecutados en tu navegador. Contenido educativo: no sustituye la valoración clínica.</div>

    <nav className="workspace-nav" aria-label="Secciones de la calculadora" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'prevent'} className={tab === 'prevent' ? 'active-nav' : ''} onClick={() => setTab('prevent')}>PREVENT (AHA 2023)</button>
      <button type="button" role="tab" aria-selected={tab === 'who'} className={tab === 'who' ? 'active-nav' : ''} onClick={() => setTab('who')}>OMS 2019</button>
      <button type="button" role="tab" aria-selected={tab === 'fuentes'} className={tab === 'fuentes' ? 'active-nav' : ''} onClick={() => setTab('fuentes')}>Fuentes y validación</button>
    </nav>

    <section className="panel calc-panel">
      {tab === 'prevent' && <PreventCalculatorPanel/>}
      {tab === 'who' && <WhoCalculatorPanel/>}
      {tab === 'fuentes' && <div className="calc-section sources-section">
        <h2>Fuentes científicas</h2>
        <ul className="source-list">
          {SCIENTIFIC_SOURCES.map((source) => (
            <li key={source.url}>
              <strong>{source.title}</strong>
              <p>{source.citation} <a href={source.url} target="\"_blank\"" rel="\"noreferrer\"">Ver publicación</a>.</p>
              <p>{source.note}</p>
            </li>
          ))}
        </ul>
        <h2>Validación numérica de esta implementación</h2>
        <p>Antes de publicar esta calculadora, la implementación se validó contra las referencias publicadas:</p>
        <ul className="validation-list">
          <li>PREVENT: reproducción exacta de los casos de prueba oficiales del paquete <em>preventr</em> (modelos base, UACR, HbA1c y completo; horizontes de 10 y 30 años; los cinco desenlaces, ambos sexos) y de 8000 comprobaciones adicionales contra la implementación de referencia.</li>
          <li>OMS 2019: reproducción de los 201 casos de referencia Stata del paquete (todos los años y regiones) y de 614 comprobaciones a 2017; error numérico máximo frente a la referencia: 3 × 10⁻¹³.</li>
          <li>SCORE2-PURE Colombia (expediente con cuenta): puerto TypeScript validado contra la implementación de referencia en Python del repositorio.</li>
          <li>Percentiles: reproducción del comportamiento de las funciones oficiales de <em>preventpercentiles</em>.</li>
        </ul>
        <h2>Limitaciones</h2>
        <ul>
          <li>PREVENT y los percentiles provienen de poblaciones de Estados Unidos; no existe recalibración específica para Colombia en estos modelos.</li>
          <li>La OMS recalibra por región (América Latina central para Colombia) o por país; la información demográfica subyacente llega hasta 2017.</li>
          <li>Las ecuaciones están destinadas a prevención primaria. Si tienes enfermedad cardiovascular establecida, los resultados no son aplicables.</li>
          <li>La calidad del resultado depende de la calidad de los datos que introduzcas. Valida las unidades antes de calcular.</li>
        </ul>
        <h2>Política de privacidad</h2>
        <p className="policy-paragraphs">{isServerMode() ? PRIVACY_POLICY_SERVER_TEXT : PRIVACY_POLICY_TEXT}</p>
        <h2>Créditos</h2>
        <p>Implementación propia sobre datos publicados: <em>preventr</em> (MIT), <em>WHORiskCalculator</em> (MIT) y <em>preventpercentiles</em>. Los autores originales de los modelos no participaron en esta implementación y no respaldan este producto.</p>
      </div>}
    </section>

    <footer>Psiquikam Risk · Calculadora abierta con base científica · El cálculo se ejecuta íntegramente en tu navegador</footer>
  </main>
  </div>;
}
