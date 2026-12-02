import { useEffect, useState } from 'react';
import { getAccountPrivacyNotice, getHealthDataNotice } from '../local/notices';
import type { EmbeddedNotice } from '../local/notices';
import { MEDICAL_DISCLAIMER, PRIVACY_POLICY_TEXT, SCIENTIFIC_SOURCES } from '../legal/content';

type Tab = 'privacidad' | 'avisos' | 'medico' | 'fuentes';

const TABS: Array<[Tab, string]> = [
  ['privacidad', 'Política de privacidad'],
  ['avisos', 'Avisos de datos'],
  ['medico', 'Aviso médico'],
  ['fuentes', 'Fuentes científicas'],
];

function NoticeBlock({ title, notice }: { title: string; notice: EmbeddedNotice | null }) {
  return <div className="policy-notice">
    <h3>{title}</h3>
    <p>{notice?.text ?? 'Cargando aviso…'}</p>
    <small>Versión: {notice?.version ?? '—'} · SHA-256: {notice?.sha256?.slice(0, 16) ?? '—'}… · Aprobado para producción: {notice ? 'Sí' : '—'}</small>
  </div>;
}

/** Modal accesible con la política de privacidad, los avisos y las fuentes. */
export default function PolicyModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('privacidad');
  const [accountNotice, setAccountNotice] = useState<EmbeddedNotice | null>(null);
  const [healthNotice, setHealthNotice] = useState<EmbeddedNotice | null>(null);

  useEffect(() => {
    let active = true;
    void getAccountPrivacyNotice().then((notice) => { if (active) setAccountNotice(notice); });
    void getHealthDataNotice().then((notice) => { if (active) setHealthNotice(notice); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return <div className="policy-overlay" role="dialog" aria-modal="true" aria-label="Política de privacidad, avisos de tratamiento de datos y aviso médico" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="policy-card">
      <header className="policy-header">
        <div>
          <p className="eyebrow">TRANSPARENCIA DE DATOS</p>
          <h2>Privacidad, avisos y limitaciones</h2>
        </div>
        <button type="button" className="secondary small-button" onClick={onClose} aria-label="Cerrar">Cerrar</button>
      </header>
      <nav className="policy-nav" role="tablist" aria-label="Secciones de la política">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key}
            className={tab === key ? 'active-nav' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>
      <div className="policy-body">
        {tab === 'privacidad' && <p className="policy-paragraphs">{PRIVACY_POLICY_TEXT}</p>}
        {tab === 'avisos' && <>
          <p className="policy-intro">Estos son los avisos exactos cuya aceptación se registra con versión y SHA-256. El aviso de cuenta se acepta al registrarse; el de datos de salud, de forma separada y opcional, dentro de la aplicación.</p>
          <NoticeBlock title="Aviso de tratamiento de datos para la gestión de la cuenta" notice={accountNotice} />
          <NoticeBlock title="Aviso y autorización de datos de salud" notice={healthNotice} />
        </>}
        {tab === 'medico' && <p className="policy-paragraphs">{MEDICAL_DISCLAIMER}</p>}
        {tab === 'fuentes' && <ul className="source-list">
          {SCIENTIFIC_SOURCES.map((source) => (
            <li key={source.url}>
              <strong>{source.title}</strong>
              <p>{source.citation} <a href={source.url} target="_blank" rel="noreferrer">Ver publicación</a>.</p>
              <p className="muted small">{source.note}</p>
            </li>
          ))}
        </ul>}
      </div>
    </section>
  </div>;
}
