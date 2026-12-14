import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { api, getAccessToken, refreshSession, isServerMode, detectApiMode } from './api';
import type { ProfilePayload, Observation, HealthCondition, HealthConditionStatus } from './api';
import Score2PureCalculator from './components/Score2PureCalculator';
import ObservationTrendChart from './components/ObservationTrendChart';
import PolicyModal from './components/PolicyModal';
import { Collapsible, Icon } from './components/ui';

type User = { id: string; email: string; status: string };
type Notice = { version: string; text: string; sha256: string; approved_for_production: boolean };

type ProfileForm = {
  date_of_birth: string;
  sex_for_reference_model: 'female' | 'male' | 'not_specified' | '';
  country_code: string;
  smoking_status: 'never' | 'former' | 'current' | 'unknown';
  has_hypertension_diagnosis: 'yes' | 'no' | 'unknown';
  hypertension_type: 'primary' | 'secondary' | 'unknown';
  has_diabetes_diagnosis: 'yes' | 'no' | 'unknown';
  has_chronic_kidney_disease: 'yes' | 'no' | 'unknown';
};

const blankProfile: ProfileForm = {
  date_of_birth: '', sex_for_reference_model: '', country_code: 'CO', smoking_status: 'unknown',
  has_hypertension_diagnosis: 'unknown', hypertension_type: 'unknown', has_diabetes_diagnosis: 'unknown', has_chronic_kidney_disease: 'unknown',
};

const observationOptions: Record<string, { label: string; unit: string[] }> = {
  systolic_blood_pressure: { label: 'Presión arterial sistólica', unit: ['mmHg'] },
  diastolic_blood_pressure: { label: 'Presión arterial diastólica', unit: ['mmHg'] },
  body_weight: { label: 'Peso corporal', unit: ['kg'] },
  body_height: { label: 'Estatura', unit: ['cm'] },
  total_cholesterol: { label: 'Colesterol total', unit: ['mg/dL', 'mmol/L'] },
  ldl_cholesterol: { label: 'Colesterol LDL', unit: ['mg/dL', 'mmol/L'] },
  hdl_cholesterol: { label: 'Colesterol HDL', unit: ['mg/dL', 'mmol/L'] },
  triglycerides: { label: 'Triglicéridos', unit: ['mg/dL', 'mmol/L'] },
  fasting_glucose: { label: 'Glucemia en ayunas', unit: ['mg/dL', 'mmol/L'] },
  hba1c: { label: 'Hemoglobina glicosilada HbA1c', unit: ['%'] },
  serum_creatinine: { label: 'Creatinina sérica', unit: ['mg/dL', 'umol/L'] },
  egfr: { label: 'TFGe', unit: ['mL/min/1.73m2'] },
  urine_albumin_creatinine_ratio: { label: 'Relación albúmina/creatinina urinaria', unit: ['mg/g', 'mg/mmol'] },
};

const conditionOptions = [
  ['hypertension', 'Hipertensión arterial'],
  ['diabetes_type_1', 'Diabetes mellitus tipo 1'],
  ['diabetes_type_2', 'Diabetes mellitus tipo 2'],
  ['chronic_kidney_disease', 'Enfermedad renal crónica'],
  ['dyslipidemia', 'Dislipidemia'],
  ['obesity', 'Obesidad'],
  ['coronary_artery_disease', 'Enfermedad coronaria'],
  ['peripheral_arterial_disease', 'Enfermedad arterial periférica'],
  ['other', 'Otra condición'],
];

const eventOptions = [
  ['myocardial_infarction', 'Infarto de miocardio'],
  ['ischemic_stroke', 'Accidente cerebrovascular isquémico'],
  ['hemorrhagic_stroke', 'Accidente cerebrovascular hemorrágico'],
  ['transient_ischemic_attack', 'Ataque isquémico transitorio'],
  ['peripheral_arterial_disease', 'Enfermedad arterial periférica'],
  ['heart_failure', 'Insuficiencia cardíaca'],
  ['cardiac_arrest', 'Paro cardíaco'],
  ['other', 'Otro evento cardiovascular (no especificado)'],
];

function getError(error: unknown): string {
  return error instanceof Error ? error.message : 'Se produjo un error inesperado';
}

function boolValue(value: 'yes' | 'no' | 'unknown'): boolean | null {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  return null;
}

function fromBool(value: boolean | null | undefined): 'yes' | 'no' | 'unknown' {
  return value === true ? 'yes' : value === false ? 'no' : 'unknown';
}

function localDateTimeInputValue(value = new Date()): string {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export default function App() {
  const isResetPath = window.location.pathname === '/reset-password';
  const isVerifyPath = window.location.pathname === '/verify-email';
  const [resetToken, setResetToken] = useState<string | null>(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || new URLSearchParams(window.location.search).get('token'));
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adultAttested, setAdultAttested] = useState(false);
  const [accountNoticeAccepted, setAccountNoticeAccepted] = useState(false);
  const [publicNotice, setPublicNotice] = useState<Notice | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [consentActive, setConsentActive] = useState(false);
  const [profile, setProfile] = useState<ProfileForm>(blankProfile);
  const [profileExists, setProfileExists] = useState(false);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [eventList, setEventList] = useState<Array<{ id: string; event_type: string; event_date: string | null; source: string; details: string | null }>>([]);
  const [conditions, setConditions] = useState<HealthCondition[]>([]);
  const [conditionCode, setConditionCode] = useState('hypertension');
  const [conditionDisplayName, setConditionDisplayName] = useState('Hipertensión arterial');
  const [conditionStatus, setConditionStatus] = useState<HealthConditionStatus>('active');
  const [conditionOnsetDate, setConditionOnsetDate] = useState('');
  const [conditionStatusDrafts, setConditionStatusDrafts] = useState<Record<string, HealthConditionStatus>>({});
  const [careRoute, setCareRoute] = useState('primary_prevention_tracking');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [observationCode, setObservationCode] = useState('systolic_blood_pressure');
  const [observationValue, setObservationValue] = useState('');
  const [observationUnit, setObservationUnit] = useState('mmHg');
  const [observationDate, setObservationDate] = useState(() => localDateTimeInputValue());
  const [eventType, setEventType] = useState('myocardial_infarction');
  const [eventDate, setEventDate] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetUrl, setResetUrl] = useState('');
  const [policyOpen, setPolicyOpen] = useState(false);
  // Incrementa con cada vaciado del expediente: fuerza que la calculadora
  // recargue su historial interno (que vive en el estado del componente).
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  // Sección visible actual para resaltar la navegación del expediente.
  const [activeSection, setActiveSection] = useState('');

  const currentUnits = observationOptions[observationCode].unit;

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      // La arquitectura (servidor con base de datos o local del navegador) se
      // decide una sola vez al arrancar; sin respuesta, la app queda en local.
      await detectApiMode();
      if (isResetPath) {
        window.history.replaceState(null, '', '/reset-password');
        setLoading(false);
        return;
      }
      if (isVerifyPath) {
        const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
        window.history.replaceState(null, '', '/verify-email');
        try {
          if (!token) throw new Error('El enlace de verificación no contiene un token válido.');
          const result = await api.verifyEmail(token);
          if (active) setMessage(result.message);
        } catch (err) {
          if (active) setError(getError(err));
        } finally {
          if (active) setLoading(false);
        }
        return;
      }
      try {
        // El aviso público y la recuperación de sesión se consultan en
        // paralelo: un fallo del aviso no impide entrar a un expediente activo
        // y el arranque necesita un viaje de red menos.
        const [publicNoticeResult, hasSession] = await Promise.all([
          api.privacyNotice().catch(() => null),
          (async () => getAccessToken() || await refreshSession())(),
        ]);
        if (publicNoticeResult && active) setPublicNotice(publicNoticeResult);
        if (hasSession && active) await loadWorkspace();
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void bootstrap();
    return () => { active = false; };
  }, [isResetPath, isVerifyPath]);

  // Resalta en la navegación la última sección que cruzó la parte superior.
  useEffect(() => {
    if (!user) return;
    const ids = ['calculator', 'profile', 'events', 'observations', 'conditions', 'trends'];
    let scheduled = false;
    const handler = () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(() => {
        scheduled = false;
        let current = '';
        for (const id of ids) {
          const el = document.getElementById(id);
          if (!el) continue;
          if (el.getBoundingClientRect().top <= 150) current = id;
          else break;
        }
        setActiveSection(current);
      });
    };
    handler();
    window.addEventListener('scroll', handler, { passive: true });
    window.addEventListener('hashchange', handler);
    return () => {
      window.removeEventListener('scroll', handler);
      window.removeEventListener('hashchange', handler);
    };
  }, [user]);

  async function loadWorkspace() {
    const account = await api.me();
    setUser(account.user);
    const consent = await api.consents();
    setConsentActive(consent.active);
    setNotice(consent.notice);
    if (consent.active) await loadHealthData();
  }

  async function loadHealthData() {
    const [profileResult, observationResult, eventsResult, conditionsResult] = await Promise.all([api.profile(), api.observations(), api.events(), api.conditions()]);
    setProfileExists(profileResult.exists);
    if (profileResult.profile) {
      const p = profileResult.profile;
      setProfile({
        date_of_birth: p.date_of_birth || '',
        sex_for_reference_model: p.sex_for_reference_model || '',
        country_code: p.country_code || 'CO',
        smoking_status: p.smoking_status || 'unknown',
        has_hypertension_diagnosis: fromBool(p.has_hypertension_diagnosis),
        hypertension_type: p.hypertension_type || 'unknown',
        has_diabetes_diagnosis: fromBool(p.has_diabetes_diagnosis),
        has_chronic_kidney_disease: fromBool(p.has_chronic_kidney_disease),
      });
    } else {
      setProfile(blankProfile);
    }
    setObservations(observationResult.items);
    setEventList(eventsResult.items);
    setConditions(conditionsResult.items);
    setConditionStatusDrafts(Object.fromEntries(conditionsResult.items.map((item) => [item.id, item.status])));
    setCareRoute(eventsResult.care_route);
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'register') {
        const result = await api.register(email, password, adultAttested, accountNoticeAccepted);
        setMessage(result.message);
        setMode('login');
      } else {
        await api.login(email, password);
        await loadWorkspace();
        setPassword('');
        setAdultAttested(false); setAccountNoticeAccepted(false);
      }
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function handleConsent(accept: boolean) {
    setBusy(true); setError(''); setMessage('');
    try {
      if (accept) await api.grantConsent(); else await api.withdrawConsent();
      const result = await api.consents();
      setNotice(result.notice); setConsentActive(result.active);
      if (result.active) await loadHealthData(); else {
        setProfile(blankProfile); setProfileExists(false); setObservations([]); setEventList([]); setConditions([]); setConditionStatusDrafts({}); setCareRoute('primary_prevention_tracking');
      }
      setMessage(accept ? (isServerMode() ? 'Consentimiento registrado. El expediente quedó habilitado en tu cuenta.' : 'Consentimiento registrado. El expediente quedó habilitado en este navegador.') : 'Retiro registrado. El acceso al expediente quedó suspendido.');
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    const payload: ProfilePayload = {
      date_of_birth: profile.date_of_birth || null,
      sex_for_reference_model: profile.sex_for_reference_model || null,
      country_code: profile.country_code,
      smoking_status: profile.smoking_status,
      has_hypertension_diagnosis: boolValue(profile.has_hypertension_diagnosis),
      hypertension_type: profile.has_hypertension_diagnosis === 'yes' ? profile.hypertension_type : 'unknown',
      has_diabetes_diagnosis: boolValue(profile.has_diabetes_diagnosis),
      has_chronic_kidney_disease: boolValue(profile.has_chronic_kidney_disease),
    };
    try {
      await api.saveProfile(payload);
      setProfileExists(true);
      await loadHealthData();
      setMessage('Perfil guardado. Los antecedentes corresponden a información declarada.');
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function seedDemoWorkspace() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.seedDemoWorkspace();
      await loadHealthData();
      setMessage(`${result.message} Se crearon ${result.observations_created} observaciones y ${result.conditions_created} condición declarada.`);
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function clearWorkspace() {
    const scope = isServerMode() ? 'del servidor' : 'de este navegador';
    if (!window.confirm(`¿Vaciar el expediente? Se eliminarán ${scope} el perfil, las observaciones, las condiciones, los antecedentes y las estimaciones guardadas. La cuenta y el consentimiento se conservan y podrás volver a cargar datos o el expediente sintético.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.clearExpediente();
      setProfile(blankProfile); setProfileExists(false); setObservations([]); setEventList([]); setConditions([]); setConditionStatusDrafts({}); setCareRoute('primary_prevention_tracking');
      setWorkspaceRevision((revision) => revision + 1);
      setMessage(`${result.message} Se eliminaron ${result.cleared.observations} observaciones, ${result.cleared.health_conditions} condiciones, ${result.cleared.cardiovascular_events} antecedentes y ${result.cleared.risk_calculations} estimaciones${result.cleared.profile > 0 ? ', además del perfil' : ''}.`);
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function addObservation(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await api.addObservation({
        code: observationCode,
        value: Number(observationValue),
        unit: observationUnit,
        observed_at: new Date(observationDate).toISOString(),
        source: 'manual',
      });
      setObservationValue('');
      await loadHealthData();
      setMessage('Observación registrada sin interpretación clínica automática.');
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function addEvent(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await api.addEvent({ event_type: eventType, event_date: eventDate || undefined, source: 'self_reported' });
      setEventDate('');
      await loadHealthData();
      setMessage('Antecedente declarado registrado.');
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function addCondition(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const fallbackName = conditionOptions.find(([code]) => code === conditionCode)?.[1] || 'Condición declarada';
      await api.addCondition({
        code: conditionCode,
        display_name: conditionDisplayName.trim() || fallbackName,
        status: conditionStatus,
        source: 'self_reported',
        onset_date: conditionOnsetDate || null,
      });
      setConditionDisplayName(fallbackName);
      setConditionOnsetDate('');
      setConditionStatus('active');
      await loadHealthData();
      setMessage('Condición declarada registrada. El dato no ha sido verificado clínicamente.');
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function updateConditionStatus(condition: HealthCondition) {
    const nextStatus = conditionStatusDrafts[condition.id] || condition.status;
    if (nextStatus === condition.status) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await api.updateConditionStatus(condition.id, nextStatus);
      await loadHealthData();
      setMessage(`Estado de «${condition.display_name}» actualizado.`);
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function archiveObservation(id: string) {
    setBusy(true); setError('');
    try { await api.archiveObservation(id); await loadHealthData(); setMessage('Observación archivada.'); }
    catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function handleResendVerification() {
    if (!email.trim()) {
      setError('Ingrese el correo electrónico para solicitar un nuevo enlace de verificación.');
      setMessage('');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.resendVerification(email);
      setMessage(result.message);
    } catch (err) {
      setError(getError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault(); if (!resetToken) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.resetPassword(resetToken, resetPassword) as { message: string };
      setMessage(result.message); setResetPassword(''); setResetToken(null);
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  async function handleLogout() {
    setBusy(true);
    try { await api.logout(); } catch { /* La sesión local se elimina aunque la operación falle. */ }
    setUser(null); setConsentActive(false); setProfileExists(false); setObservations([]); setEventList([]); setConditions([]); setConditionStatusDrafts({}); setProfile(blankProfile); setBusy(false);
  }

  async function handleDeleteAccount() {
    if (!window.confirm(isServerMode() ? '¿Eliminar definitivamente la cuenta y todos los datos guardados en el servidor? Esta acción no se puede deshacer.' : '¿Eliminar definitivamente la cuenta y todos los datos guardados en este navegador? Esta acción no se puede deshacer.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.deleteAccount();
      setUser(null); setConsentActive(false); setProfileExists(false); setObservations([]); setEventList([]); setConditions([]); setConditionStatusDrafts({}); setProfile(blankProfile); setResetUrl('');
      setMessage(result.message);
    } catch (err) { setError(getError(err)); }
    finally { setBusy(false); }
  }

  function updateObservationCode(code: string) {
    setObservationCode(code);
    setObservationUnit(observationOptions[code].unit[0]);
  }

  function exportObservationsCsv() {
    if (observations.length === 0) return;
    const rows = [
      ['Parámetro', 'Código', 'Valor', 'Unidad', 'Fecha de observación', 'Origen'],
      ...observations.map((item) => [
        observationOptions[item.code]?.label || item.code,
        item.code,
        item.value,
        item.unit,
        item.observed_at,
        item.synthetic_demo ? 'Dato sintético de demostración' : item.source === 'manual' ? 'Ingreso manual' : item.source,
      ]),
    ];
    const csvCell = (value: string) => `"${String(value).replace(/"/g, '""')}"`;
    const content = rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
    const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `psiquikam-risk-observaciones-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const profileFieldCount = [
    Boolean(profile.date_of_birth),
    Boolean(profile.sex_for_reference_model && profile.sex_for_reference_model !== 'not_specified'),
    profile.smoking_status !== 'unknown',
    profile.has_hypertension_diagnosis !== 'unknown',
    profile.has_diabetes_diagnosis !== 'unknown',
    profile.has_chronic_kidney_disease !== 'unknown',
  ].filter(Boolean).length;

  const groupedObservations = useMemo(() => observations.slice().sort((a, b) => b.observed_at.localeCompare(a.observed_at)), [observations]);

  if (loading) return <main className="loading-screen"><div className="spinner"/><p>Iniciando Psiquikam Risk…</p><p className="muted small">{isServerMode() ? 'Conectando con el servidor: la primera consulta tras una pausa puede tardar unos segundos mientras la base de datos se activa.' : 'Preparando el almacenamiento local del navegador.'}</p></main>;

  if (isVerifyPath) {
    return <main className="auth-shell"><section className="auth-card"><Brand/><h1>Verificación de cuenta</h1><Feedback message={message} error={error}/><a href="/">Volver al inicio</a></section></main>;
  }

  if (isResetPath) {
    return <main className="auth-shell"><section className="auth-card"><Brand/><h1>Restablecer contraseña</h1>
      {!resetToken ? <p className="error">El enlace de restablecimiento no contiene un token válido.</p> : <form onSubmit={handleReset} className="stack">
        <label>Nueva contraseña<input type="password" minLength={12} maxLength={256} required value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} autoComplete="new-password"/></label>
        <button disabled={busy}>Actualizar contraseña</button>
      </form>}
      <Feedback message={message} error={error}/><a href="/">Volver al inicio</a>
    </section></main>;
  }

  if (!user) {
    return <main className="auth-shell"><section className="auth-card"><Brand/>
      <div className="environment-warning"><span className="env-badge" aria-hidden="true"><Icon name={isServerMode() ? 'shield' : 'lock'} size={15} /></span><div><strong>{isServerMode() ? 'Modo servidor.' : 'Modo local.'}</strong> {isServerMode() ? 'La cuenta y el expediente se guardan en la base de datos PostgreSQL del servidor; puedes acceder a ellos desde varios dispositivos con tu correo y contraseña. La calculadora abierta sigue ejecutándose íntegramente en tu navegador.' : 'La aplicación funciona por completo en este navegador: la cuenta y el expediente se guardan solo en este dispositivo y nunca se envían a ningún servidor.'}</div></div>
      <div className="mode-toggle" role="tablist" aria-label="Tipo de acceso">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => { if (mode !== 'login') { setMode('login'); setError(''); setMessage(''); setResetUrl(''); } }}>Iniciar sesión</button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => { if (mode !== 'register') { setMode('register'); setError(''); setMessage(''); setResetUrl(''); } }}>Crear cuenta</button>
      </div>
      <h1>{mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h1>
      <p className="muted">Registro personal y seguimiento de información cardiovascular.</p>
      <form onSubmit={handleAuth} className="stack">
        <label>Correo electrónico<input type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email"/></label>
        <label>Contraseña<input type="password" required minLength={mode === 'register' ? 12 : 1} maxLength={256} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}/></label>
        {mode === 'register' && <><label className="check-label"><input type="checkbox" checked={adultAttested} onChange={(e) => setAdultAttested(e.target.checked)} required/> Declaro que soy una persona mayor de 18 años.</label><div className="notice-box"><strong>Aviso de tratamiento de datos</strong><p>{publicNotice?.text || "No se ha podido recuperar el aviso. El registro permanece bloqueado."}</p><small>Versión: {publicNotice?.version || "No disponible"} · Aprobado para producción: {publicNotice?.approved_for_production ? "Sí" : "No"}</small></div><label className="check-label"><input type="checkbox" checked={accountNoticeAccepted} onChange={(e) => setAccountNoticeAccepted(e.target.checked)} required disabled={!publicNotice}/> He leído y acepto el aviso de tratamiento de datos para la gestión de la cuenta.</label><p className="muted small">La contraseña requiere al menos 12 caracteres. La aceptación de este aviso no implica aceptar el tratamiento opcional de datos de salud.</p></>}
        <button disabled={busy}>{mode === 'login' ? 'Ingresar' : 'Crear cuenta'}</button>
      </form>
      <Feedback message={message} error={error}/>
      {resetUrl && <p className="reset-link"><a href={resetUrl}>Abrir el enlace de restablecimiento generado en este navegador</a></p>}
      <div className="auth-links">
        <button className="link-button" onClick={() => setPolicyOpen(true)}>Política de privacidad, avisos y fuentes</button>
        {mode === 'login' && <><button className="link-button" onClick={() => void handleResendVerification()} disabled={busy}>Reenviar verificación</button><button className="link-button" onClick={async () => { if (!email) {setError('Ingrese el correo electrónico para solicitar instrucciones.'); return;} try { const result = await api.requestPasswordReset(email); setMessage(result.message); setResetUrl(result.reset_url || ''); setError(''); } catch (err) {setError(getError(err));} }}>Solicitar restablecimiento</button></>}
      </div>
    </section>
    {policyOpen && <PolicyModal onClose={() => setPolicyOpen(false)}/>}
    </main>;
  }

  return <main className="app-shell">
    <header className="topbar"><Brand/><div className="user-area"><span className="user-chip" title={user.email}>{user.email}</span><button className="secondary small-button" onClick={() => void handleLogout()} disabled={busy}>Cerrar sesión</button></div></header>
    <div className="environment-banner"><span className="banner-badge"><Icon name={isServerMode() ? 'shield' : 'lock'} size={15} /><strong>{isServerMode() ? 'EXPEDIENTE EN SERVIDOR' : 'EXPEDIENTE LOCAL'}</strong></span><span className="banner-text">{isServerMode() ? 'Los datos se procesan en la API y se guardan en PostgreSQL, con acceso autenticado desde tus dispositivos.' : 'Los datos se procesan y se guardan solo en este navegador; no se envían a ningún servidor.'} Contenido informativo: no sustituye la valoración clínica.</span></div>
    <section className="welcome"><div><p className="eyebrow">EXPEDIENTE PERSONAL</p><h1>Información cardiovascular</h1><p>Registro longitudinal de datos declarados. No constituye diagnóstico ni recomendación terapéutica.</p></div><span className="status-chip">{consentActive ? 'Consentimiento activo' : 'Consentimiento pendiente'}</span></section>
    {consentActive && <>
      <nav className="workspace-nav" aria-label="Secciones del expediente">
        <a href="#calculator" className={activeSection === 'calculator' ? 'active' : undefined} aria-current={activeSection === 'calculator' ? 'true' : undefined}><Icon name="heart" size={16} />Evaluación</a>
        <a href="#profile" className={activeSection === 'profile' ? 'active' : undefined} aria-current={activeSection === 'profile' ? 'true' : undefined}><Icon name="user" size={16} />Perfil</a>
        <a href="#observations" className={activeSection === 'observations' ? 'active' : undefined} aria-current={activeSection === 'observations' ? 'true' : undefined}><Icon name="list" size={16} />Observaciones</a>
        <a href="#conditions" className={activeSection === 'conditions' ? 'active' : undefined} aria-current={activeSection === 'conditions' ? 'true' : undefined}><Icon name="file" size={16} />Condiciones</a>
        <a href="#trends" className={activeSection === 'trends' ? 'active' : undefined} aria-current={activeSection === 'trends' ? 'true' : undefined}><Icon name="chart" size={16} />Tendencias</a>
        <a href="#events" className={activeSection === 'events' ? 'active' : undefined} aria-current={activeSection === 'events' ? 'true' : undefined}><Icon name="history" size={16} />Antecedentes</a>
      </nav>
      <section className="workspace-summary" aria-label="Resumen del expediente">
        <div className="summary-item"><span className="summary-icon" aria-hidden="true"><Icon name="user" size={19} /></span><div className="summary-data"><span>Campos descriptivos del perfil</span><strong>{profileFieldCount}/6</strong></div></div>
        <div className="summary-item"><span className="summary-icon" aria-hidden="true"><Icon name="list" size={19} /></span><div className="summary-data"><span>Observaciones</span><strong>{observations.length}</strong></div></div>
        <div className="summary-item"><span className="summary-icon" aria-hidden="true"><Icon name="file" size={19} /></span><div className="summary-data"><span>Condiciones declaradas</span><strong>{conditions.length}</strong></div></div>
        <div className="summary-item"><span className="summary-icon" aria-hidden="true"><Icon name="history" size={19} /></span><div className="summary-data"><span>Antecedentes cardiovasculares</span><strong>{eventList.length}</strong></div></div>
      </section>
    </>}
    <Feedback message={message} error={error}/>
    {!consentActive ? <section className="panel consent-panel"><h2>Consentimiento para el expediente personal</h2>
      <p>{notice?.text || 'No se encuentra disponible el texto del aviso.'}</p>
      <div className="notice-meta">Versión: {notice?.version || 'No definida'} · SHA-256: {notice?.sha256?.slice(0, 16) || '—'}… · Aprobado para producción: {notice?.approved_for_production ? 'Sí' : 'No'}</div>
      <p className="muted small">El consentimiento es opcional. Sin su aceptación no se habilita el registro de datos de salud. La aceptación se registra con la versión y el SHA-256 del aviso correspondiente, y puede retirarse en cualquier momento.</p>
      <button disabled={busy} onClick={() => void handleConsent(true)}>Aceptar el tratamiento local de datos de salud</button>
    </section> : <>
      {!profileExists && observations.length === 0 && eventList.length === 0 && conditions.length === 0 && <section className="panel demo-seed-panel" id="demo-data">
        <div className="seed-head"><span className="panel-icon" aria-hidden="true"><Icon name="sparkle" size={20} /></span><div><p className="eyebrow">CARGA GUIADA · DATOS SINTÉTICOS</p><h2>Preparar expediente sintético</h2></div></div>
        <p>Agrega un perfil ficticio de 55 años, hipertensión primaria declarada y nueve observaciones de presión sistólica, colesterol total y HDL en tres fechas. No agrega eventos cardiovasculares ni calcula el riesgo automáticamente.</p>
        <Collapsible summary="Detalles y condiciones de esta carga"><p className="muted small">Carga un expediente ficticio para explorar la aplicación sin datos personales. Solo funciona si el expediente está vacío; no modifica ni combina información existente. Cuando quieras retirarlo, usa «Vaciar expediente» en las acciones de privacidad: no necesitas eliminar la cuenta.</p></Collapsible>
        <button type="button" disabled={busy} onClick={() => void seedDemoWorkspace()}>Cargar expediente sintético elegible</button>
      </section>}
      <section className="panel route-panel"><div><p className="eyebrow">RUTA INFORMATIVA</p><h2>{careRoute === 'cardiovascular_history_review' ? 'Seguimiento de antecedentes declarados' : 'Registro de prevención primaria'}</h2><p className="muted">{careRoute === 'cardiovascular_history_review' ? 'Se registró al menos un antecedente cardiovascular. Esta ruta impide tratar el perfil como una persona sin antecedentes; no establece un diagnóstico.' : 'No se ha registrado un evento cardiovascular en el expediente. Esta condición no confirma ausencia de enfermedad.'}</p></div><span className="route-icon">{careRoute === 'cardiovascular_history_review' ? '↗' : '＋'}</span></section>
      <Score2PureCalculator
        profile={{
          date_of_birth: profile.date_of_birth || null,
          sex_for_reference_model: profile.sex_for_reference_model || null,
          country_code: profile.country_code,
          smoking_status: profile.smoking_status,
          has_hypertension_diagnosis: boolValue(profile.has_hypertension_diagnosis),
          hypertension_type: profile.hypertension_type,
          has_diabetes_diagnosis: boolValue(profile.has_diabetes_diagnosis),
          has_chronic_kidney_disease: boolValue(profile.has_chronic_kidney_disease),
        }}
        observations={observations}
        events={eventList}
        conditions={conditions}
        busy={busy}
        revision={workspaceRevision}
      />
      <div className="grid-two">
        <section className="panel" id="profile"><div className="panel-heading"><div className="panel-title"><span className="panel-icon" aria-hidden="true"><Icon name="user" size={19} /></span><h2>Perfil cardiovascular</h2></div></div><form className="stack" onSubmit={saveProfile}>
          <label>Fecha de nacimiento<input type="date" value={profile.date_of_birth} onChange={(e) => setProfile({...profile, date_of_birth: e.target.value})}/></label>
          <label>Sexo para eventual referencia de modelo<select value={profile.sex_for_reference_model} onChange={(e) => setProfile({...profile, sex_for_reference_model: e.target.value as ProfileForm['sex_for_reference_model']})}><option value="">No informado</option><option value="female">Femenino</option><option value="male">Masculino</option><option value="not_specified">No especificado por la persona</option></select></label>
          <label>País de residencia (ISO 3166-1 alfa-2)<input maxLength={2} value={profile.country_code} onChange={(e) => setProfile({...profile, country_code: e.target.value.toUpperCase()})}/></label>
          <label>Estado de tabaquismo<select value={profile.smoking_status} onChange={(e) => setProfile({...profile, smoking_status: e.target.value as ProfileForm['smoking_status']})}><option value="unknown">No informado</option><option value="never">Nunca</option><option value="former">Exfumador</option><option value="current">Actual</option></select></label>
          <BooleanSelect label="Diagnóstico declarado de hipertensión" value={profile.has_hypertension_diagnosis} onChange={(v) => setProfile({...profile, has_hypertension_diagnosis: v, hypertension_type: v === 'yes' ? profile.hypertension_type : 'unknown'})}/>
          {profile.has_hypertension_diagnosis === 'yes' && <label>Tipo de hipertensión declarado<select value={profile.hypertension_type} onChange={(e) => setProfile({...profile, hypertension_type: e.target.value as ProfileForm['hypertension_type']})}><option value="unknown">No informado / no confirmado</option><option value="primary">Primaria (esencial)</option><option value="secondary">Secundaria</option></select></label>}
          <BooleanSelect label="Diagnóstico declarado de diabetes" value={profile.has_diabetes_diagnosis} onChange={(v) => setProfile({...profile, has_diabetes_diagnosis: v})}/>
          <BooleanSelect label="Diagnóstico declarado de enfermedad renal crónica" value={profile.has_chronic_kidney_disease} onChange={(v) => setProfile({...profile, has_chronic_kidney_disease: v})}/>
          <button disabled={busy}>Guardar perfil</button>
        </form></section>
        <section className="panel" id="register-observation"><div className="panel-heading"><div className="panel-title"><span className="panel-icon" aria-hidden="true"><Icon name="pulse" size={19} /></span><h2>Registrar observación</h2></div></div><form className="stack" onSubmit={addObservation}>
          <label>Parámetro<select value={observationCode} onChange={(e) => updateObservationCode(e.target.value)}>{Object.entries(observationOptions).map(([code, item]) => <option key={code} value={code}>{item.label}</option>)}</select></label>
          <div className="field-row"><label>Valor<input type="number" step="any" min="0" required value={observationValue} onChange={(e) => setObservationValue(e.target.value)}/></label>
            <label>Unidad<select value={observationUnit} onChange={(e) => setObservationUnit(e.target.value)}>{currentUnits.map((unit) => <option key={unit}>{unit}</option>)}</select></label></div>
          <label>Fecha y hora de la medición<input type="datetime-local" required value={observationDate} onChange={(e) => setObservationDate(e.target.value)}/></label>
          <p className="muted small">La unidad y el valor se conservan como fueron ingresados. No se convierten ni interpretan automáticamente.</p>
          <button disabled={busy}>Registrar observación</button>
        </form></section>
      </div>
      <section className="panel" id="events"><div className="panel-heading"><div className="panel-title"><span className="panel-icon" aria-hidden="true"><Icon name="history" size={19} /></span><h2>Antecedentes cardiovasculares declarados</h2></div></div><p className="muted small">La procedencia mostrada es declarada por el titular; Psiquikam Risk no verifica la fuente ni valida clínicamente el antecedente.</p><form className="inline-form" onSubmit={addEvent}>
        <label>Tipo de antecedente<select value={eventType} onChange={(e) => setEventType(e.target.value)}>{eventOptions.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
        <label>Fecha (opcional)<input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)}/></label>
        <button disabled={busy}>Agregar antecedente</button>
      </form>
      <div className="simple-list">{eventList.length === 0 ? <p className="muted">No se han registrado antecedentes.</p> : eventList.map((item) => <div className="list-row" key={item.id}><span>{eventOptions.find(([code]) => code === item.event_type)?.[1] || item.event_type}</span><small>{item.event_date || 'Fecha no informada'} · {item.source === 'self_reported' ? 'Autodeclarado' : 'Origen atribuido: profesional'} · No verificado</small></div>)}</div></section>
      <section className="panel" id="observations"><div className="panel-heading"><div className="panel-title"><span className="panel-icon" aria-hidden="true"><Icon name="list" size={19} /></span><h2>Historial de observaciones</h2></div><div className="history-heading-actions"><span className="count">{observations.length}</span><button type="button" className="secondary small-button" disabled={observations.length === 0} onClick={exportObservationsCsv}>Descargar CSV</button></div></div><p className="muted small">La procedencia de cada observación es atribuida por el titular y no se verifica de forma independiente. Los valores no se validan clínicamente ni se interpretan de forma automática.</p>
        {groupedObservations.length === 0 ? <p className="muted">Todavía no hay observaciones registradas.</p> : <div className="table-wrap"><table><thead><tr><th>Parámetro</th><th>Valor</th><th>Fecha</th><th>Origen</th><th></th></tr></thead><tbody>{groupedObservations.map((item) => <tr key={item.id}><td>{observationOptions[item.code]?.label || item.code}</td><td>{item.value} {item.unit}</td><td>{new Date(item.observed_at).toLocaleString('es-CO')}</td><td>{item.synthetic_demo ? 'Dato sintético de demostración' : item.source === 'manual' ? 'Ingreso manual' : item.source} · No verificado</td><td><button className="text-danger" disabled={busy} onClick={() => void archiveObservation(item.id)}>Archivar</button></td></tr>)}</tbody></table></div>}
      </section>
      <section className="panel" id="conditions">
        <div className="panel-heading"><div className="panel-title"><span className="panel-icon" aria-hidden="true"><Icon name="flask" size={19} /></span><div><p className="eyebrow">REGISTRO DESCRIPTIVO</p><h2>Condiciones de salud declaradas</h2></div></div><span className="count">{conditions.length}</span></div>
        <p className="muted small">Registra condiciones comunicadas por el titular. El origen es autodeclarado y no se verifica clínicamente. El estado permite actualizar el registro sin borrar su trazabilidad.</p>
        <form className="condition-form" onSubmit={addCondition}>
          <label>Condición<select value={conditionCode} onChange={(e) => { const code = e.target.value; setConditionCode(code); setConditionDisplayName(conditionOptions.find(([item]) => item === code)?.[1] || ''); }}>
            {conditionOptions.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></label>
          <label>Nombre o detalle descriptivo<input required maxLength={160} value={conditionDisplayName} onChange={(e) => setConditionDisplayName(e.target.value)} /></label>
          <label>Estado<select value={conditionStatus} onChange={(e) => setConditionStatus(e.target.value as HealthConditionStatus)}><option value="active">Activa</option><option value="resolved">Resuelta</option><option value="unknown">No especificado</option></select></label>
          <label>Fecha de inicio (opcional)<input type="date" value={conditionOnsetDate} onChange={(e) => setConditionOnsetDate(e.target.value)} /></label>
          <button disabled={busy}>Registrar condición</button>
        </form>
        {conditions.length === 0 ? <div className="empty-state"><strong>No hay condiciones declaradas.</strong><span>Los registros que agregues aparecerán aquí.</span></div> : <div className="table-wrap"><table><thead><tr><th>Condición</th><th>Fecha de inicio</th><th>Origen</th><th>Estado registrado</th><th>Acción</th></tr></thead><tbody>
          {conditions.map((item) => <tr key={item.id}><td><strong>{item.display_name}</strong><small className="table-subtext">{item.code}</small></td><td>{item.onset_date || 'No informada'}</td><td>{item.source === 'self_reported' ? 'Autodeclarada' : 'Atribuida a profesional'}</td><td><select aria-label={`Estado de ${item.display_name}`} value={conditionStatusDrafts[item.id] || item.status} onChange={(e) => setConditionStatusDrafts((current) => ({ ...current, [item.id]: e.target.value as HealthConditionStatus }))}><option value="active">Activa</option><option value="resolved">Resuelta</option><option value="unknown">No especificado</option></select></td><td><button type="button" className="secondary small-button" disabled={busy || (conditionStatusDrafts[item.id] || item.status) === item.status} onClick={() => void updateConditionStatus(item)}>Guardar</button></td></tr>)}
        </tbody></table></div>}
        <p className="muted small">Las condiciones declaradas de enfermedad coronaria, enfermedad arterial periférica o diabetes pueden impedir la aplicación de un modelo restringido a prevención primaria. La elegibilidad se valida nuevamente {isServerMode() ? 'en el servidor' : 'en el propio navegador'} al calcular.</p>
      </section>
      <ObservationTrendChart observations={observations} />
      <section className="panel privacy-panel" aria-label="Privacidad y control de tus datos">
        <div className="panel-heading"><div className="panel-title"><span className="panel-icon" aria-hidden="true"><Icon name="shield" size={19} /></span><h2>Privacidad y control de tus datos</h2></div></div>
        <div className="privacy-row"><span className="privacy-icon" aria-hidden="true"><Icon name="refresh" size={18} /></span><div><strong>Vaciar el expediente</strong><p className="muted small">Elimina {isServerMode() ? 'del servidor' : 'de este navegador'} el perfil, las observaciones, las condiciones, los antecedentes y las estimaciones guardadas, incluido el expediente sintético. La cuenta y el consentimiento se conservan; podrás volver a cargar datos o el expediente sintético.</p></div><button className="danger-outline" disabled={busy || (!profileExists && observations.length === 0 && eventList.length === 0 && conditions.length === 0)} onClick={() => void clearWorkspace()}>Vaciar expediente</button></div>
        <div className="privacy-row"><span className="privacy-icon" aria-hidden="true"><Icon name="x" size={18} /></span><div><strong>Retiro del consentimiento</strong><p className="muted small">Al retirar el consentimiento, el acceso al expediente de salud queda suspendido. {isServerMode() ? 'Los datos permanecen en la base de datos hasta que vacíes el expediente o elimines la cuenta.' : 'Los datos permanecen en este navegador hasta que vacíes el expediente o elimines la cuenta.'}</p></div><button className="danger-outline" disabled={busy} onClick={() => void handleConsent(false)}>Retirar consentimiento</button></div>
        <div className="privacy-row"><span className="privacy-icon" aria-hidden="true"><Icon name="trash" size={18} /></span><div><strong>Eliminar cuenta y datos</strong><p className="muted small">{isServerMode() ? 'Elimina del servidor la cuenta y todo el expediente (perfil, observaciones, condiciones, antecedentes, cálculos, consentimientos y auditoría). La acción no se puede deshacer.' : 'Elimina de este navegador la cuenta y todo el expediente (perfil, observaciones, condiciones, antecedentes, cálculos y auditoría). No existe copia en ningún servidor y la acción no se puede deshacer.'}</p></div><button className="danger-outline" disabled={busy} onClick={() => void handleDeleteAccount()}>Eliminar cuenta y datos</button></div>
      </section>
    </>}
    {policyOpen && <PolicyModal onClose={() => setPolicyOpen(false)}/>}
    <footer>Psiquikam Risk · Versión 0.8.0-dev · {isServerMode() ? 'Modo servidor: los datos se guardan en la base de datos del servidor' : 'Modo local: los datos se guardan solo en este navegador'} · <button className="link-button" onClick={() => setPolicyOpen(true)}>Política de privacidad, avisos y fuentes</button></footer>
  </main>;
}

function Brand() {
  return <div className="brand"><img className="brand-logo" src="/brand/psiquikam-risk-horizontal.svg" alt="Psiquikam Risk" /></div>;
}

function Feedback({ message, error }: { message: string; error: string }) {
  return <>{message && <div className="feedback success" role="status">{message}</div>}{error && <div className="feedback failure" role="alert">{error}</div>}</>;
}

function BooleanSelect({ label, value, onChange }: { label: string; value: 'yes' | 'no' | 'unknown'; onChange: (value: 'yes' | 'no' | 'unknown') => void }) {
  return <label>{label}<select value={value} onChange={(e) => onChange(e.target.value as 'yes' | 'no' | 'unknown')}><option value="unknown">No informado</option><option value="yes">Sí</option><option value="no">No</option></select></label>;
}
