import { useState } from 'react';
import PreventCalculatorPanel from './PreventCalculatorPanel';
import WhoCalculatorPanel from './WhoCalculatorPanel';
import './public-calculator.css';

type Tab = 'prevent' | 'who' | 'fuentes';

function Brand() {
  return <div className="brand"><img className="brand-logo" src="/brand/psiquikam-risk-horizontal.svg" alt="Psiquikam Risk" /></div>;
}

const DATA_NOTICE_TEXT = `Esta calculadora abierta funciona por completo en tu navegador. Los datos que introduzcas (edad, presión arterial, colesterol y demás variables) se procesan exclusivamente en la memoria de tu dispositivo para realizar los cálculos matemáticos de riesgo y mostrarlos en pantalla.

No se envía ningún dato a servidores: no hay peticiones de red asociadas al cálculo, no se crean cuentas, no se usan cookies de seguimiento, no se registran analíticas y no se almacena nada en el almacenamiento del navegador ni en bases de datos. Al cerrar o recargar la página, los datos introducidos desaparecen.

El envío de información a servidores solo ocurre, de forma opcional y explícita, en el modo con cuenta y expediente personal, que hoy no está disponible en este despliegue y que cuenta con su propio aviso de tratamiento de datos.

Dado que en esta calculadora no hay tratamiento de datos personales por parte de un tercero, no aplica una finalidad de tratamiento ni derechos de titular frente a un responsable. Si en el futuro se activa alguna función que transmita o almacene datos, se publicará aquí un aviso actualizado antes de habilitarla.`;

const MEDICAL_DISCLAIMER = `Psiquikam Risk es una herramienta informativa y educativa basada en modelos matemáticos publicados y validados en la literatura científica. No es un dispositivo médico, no emite diagnósticos, no prescribe tratamientos y no sustituye el criterio de un profesional de la salud.

Las cifras resultantes son probabilidades poblacionales estimadas: indican la proporción esperada de personas con características similares que presentarían el evento en el horizonte indicado. No predicen con certeza lo que ocurrirá en tu caso individual.

Cada modelo tiene limitaciones conocidas: PREVENT fue derivado y validado en cohortes de población de Estados Unidos y puede calibrar de forma distinta en poblaciones latinoamericanas; los gráficos OMS 2019 están recalibrados por región o país con datos hasta 2017; los percentiles comparan con la población de Estados Unidos. Ninguna estimación reemplaza una valoración clínica integral.

Ante síntomas, resultados de laboratorio anormales o dudas sobre tu riesgo cardiovascular, consulta a un médico. Si presentas dolor torácico, dificultad respiratoria súbita o signos de evento cardiovascular, busca atención de urgencias de inmediato.`;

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
        <div className="environment-warning"><strong>Calculadora abierta de riesgo cardiovascular.</strong> Funciona sin registro y sin envío de datos. Contenido educativo, no clínico.</div>
        <h1>Antes de comenzar</h1>
        <p className="muted">Requiere tu declaración de mayoría de edad y la aceptación del aviso de tratamiento de datos y del aviso médico.</p>

        <div className="gate-block">
          <label className="check-label"><input type="checkbox" checked={adultAttested} onChange={(e) => setAdultAttested(e.target.checked)}/> Declaro que soy una persona mayor de 18 años.</label>
        </div>

        <div className="gate-block">
          <strong>Aviso de tratamiento de datos</strong>
          <div className="notice-box"><p>{DATA_NOTICE_TEXT}</p><small>Versión: local-calculadora-1 · Aprobado para producción: Sí (contenido estático local)</small></div>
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
          <li>
            <strong>Ecuaciones PREVENT (Asociación Americana del Corazón, 2023)</strong>
            <p>Khan SS, Matsushita K, Sang Y, et al. «Development and Validation of the American Heart Association's PREVENT Equations». <em>Circulation</em>. 2023;148(24):1094-1107. <a href="https://doi.org/10.1161/CIRCULATIONAHA.123.067626" target="_blank" rel="noreferrer">doi:10.1161/CIRCULATIONAHA.123.067626</a> (incluye erratum del 14-10-2026 para los términos de HbA1c).</p>
            <p>Coeficientes transcritos del paquete R <a href="https://github.com/martingmayer/preventr" target="_blank" rel="noreferrer">preventr</a> (licencia MIT), que los toma de las tablas suplementarias oficiales.</p>
          </li>
          <li>
            <strong>Percentiles de riesgo PREVENT a 30 años</strong>
            <p>Khan NW, et al. «Age- and Sex-Specific Population-Based Percentiles of 30-Year Cardiovascular Disease Risk with the PREVENT Equations». <em>J Am Coll Cardiol</em>. 2025. <a href="https://doi.org/10.1016/j.jacc.2025.09.1509" target="_blank" rel="noreferrer">doi:10.1016/j.jacc.2025.09.1509</a>.</p>
            <p>Tablas tomadas del repositorio <a href="https://github.com/nwkhanlab/preventpercentiles" target="_blank" rel="noreferrer">nwkhanlab/preventpercentiles</a>.</p>
          </li>
          <li>
            <strong>Gráficos de riesgo cardiovascular de la OMS (2019)</strong>
            <p>Kaptoge S, Pennells L, De Bacquer D, et al. «World Health Organization cardiovascular disease risk charts: revised models to estimate risk in 21 global regions». <em>Lancet Glob Health</em>. 2019;7(10):e1332-e1345. <a href="https://doi.org/10.1016/S2214-109X(19)30318-3" target="_blank" rel="noreferrer">doi:10.1016/S2214-109X(19)30318-3</a>.</p>
            <p>Coeficientes y calibraciones transcritos del paquete R <a href="https://github.com/cran/WHORiskCalculator" target="_blank" rel="noreferrer">WHORiskCalculator</a> (licencia MIT), que reproduce la implementación Stata <em>whocvdrisk</em> de los autores. Año de recalibración: 2017, el último disponible y el usado en los gráficos publicados.</p>
          </li>
        </ul>
        <h2>Validación numérica de esta implementación</h2>
        <p>Antes de publicar esta calculadora, la implementación se validó contra las referencias publicadas:</p>
        <ul className="validation-list">
          <li>PREVENT: reproducción exacta de los casos de prueba oficiales del paquete <em>preventr</em> (modelos base, UACR, HbA1c y completo; horizontes de 10 y 30 años; los cinco desenlaces, ambos sexos) y de 8000 comprobaciones adicionales contra la implementación de referencia.</li>
          <li>OMS 2019: reproducción de los 201 casos de referencia Stata del paquete (todos los años y regiones) y de 614 comprobaciones a 2017; error numérico máximo frente a la referencia: 3 × 10⁻¹³.</li>
          <li>Percentiles: reproducción del comportamiento de las funciones oficiales de <em>preventpercentiles</em>.</li>
        </ul>
        <h2>Limitaciones</h2>
        <ul>
          <li>PREVENT y los percentiles provienen de poblaciones de Estados Unidos; no existe recalibración específica para Colombia en estos modelos.</li>
          <li>La OMS recalibra por región (América Latina central para Colombia) o por país; la información demográfica subyacente llega hasta 2017.</li>
          <li>Las ecuaciones están destinadas a prevención primaria. Si tienes enfermedad cardiovascular establecida, los resultados no son aplicables.</li>
          <li>La calidad del resultado depende de la calidad de los datos que introduzcas. Valida las unidades antes de calcular.</li>
        </ul>
        <h2>Créditos</h2>
        <p>Implementación propia sobre datos publicados: <em>preventr</em> (MIT), <em>WHORiskCalculator</em> (MIT) y <em>preventpercentiles</em>. Los autores originales de los modelos no participaron en esta implementación y no respaldan este producto.</p>
      </div>}
    </section>

    <footer>Psiquikam Risk · Calculadora abierta con base científica · El cálculo se ejecuta íntegramente en tu navegador</footer>
  </main>
  </div>;
}
