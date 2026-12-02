import React from 'react';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import PublicCalculator from './components/PublicCalculator';
import './style.css';

const CALCULATOR_HASH = '#calculadora';

function Root() {
  const [calculatorOpen, setCalculatorOpen] = useState(() => window.location.hash === CALCULATOR_HASH);

  useEffect(() => {
    const onHashChange = () => setCalculatorOpen(window.location.hash === CALCULATOR_HASH);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function openCalculator() {
    window.location.hash = CALCULATOR_HASH;
    setCalculatorOpen(true);
  }

  function closeCalculator() {
    if (window.location.hash === CALCULATOR_HASH) window.location.hash = '';
    setCalculatorOpen(false);
  }

  return <>
    <App />
    {calculatorOpen
      ? <PublicCalculator onClose={closeCalculator} />
      : <button type="button" className="public-fab" onClick={openCalculator} aria-label="Abrir la calculadora abierta de riesgo cardiovascular">
          <span className="fab-dot" aria-hidden="true" />
          Calculadora abierta · sin envío de datos
        </button>}
  </>;
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
