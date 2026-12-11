/**
 * Cliente HTTP del modo servidor (versión alterna de Psiquikam Risk).
 *
 * Se activa en tiempo de ejecución cuando `/api/config` responde
 * `{ mode: 'server' }` (ver `./api.ts`): la cuenta, el expediente y los
 * cálculos se procesan en la API serverless del mismo origen y se persisten
 * en PostgreSQL. Todas las solicitudes usan rutas relativas del mismo origen.
 *
 * Los tipos y firmas son idénticos a los del modo local (`./local/localApi`)
 * para que los componentes no dependan de la arquitectura de persistencia.
 */
import type {
  ApiError,
  ProfilePayload,
  Observation,
  ObservationInput,
  HealthConditionStatus,
  HealthCondition,
  HealthConditionInput,
  Score2PureInput,
  RiskCalculation,
} from './local/localApi';

let accessToken: string | null = null;
let csrfToken: string | null = null;

function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  const item = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : null;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

async function request<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase())) {
    csrfToken = readCookie('csrf_token');
    if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
  }

  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  if (response.status === 401 && retry && path !== '/api/v1/auth/login' && path !== '/api/v1/auth/refresh') {
    const refreshed = await refreshSession();
    if (refreshed) return request<T>(path, options, false);
  }
  const data = (await response.json().catch(() => ({}))) as T & ApiError;
  if (!response.ok) {
    const error = new Error(data.error?.message || 'No fue posible completar la solicitud');
    Object.assign(error, { status: response.status, code: data.error?.code });
    throw error;
  }
  return data;
}

export async function refreshSession(): Promise<boolean> {
  csrfToken = readCookie('csrf_token');
  if (!csrfToken) return false;
  try {
    const response = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-CSRF-Token': csrfToken },
    });
    if (!response.ok) {
      accessToken = null;
      return false;
    }
    const data = await response.json() as { access_token: string };
    accessToken = data.access_token;
    return true;
  } catch {
    accessToken = null;
    return false;
  }
}

export const api = {
  privacyNotice: () => request<{ version: string; text: string; sha256: string; approved_for_production: boolean }>('/api/v1/auth/privacy-notice', {}, false),
  register: (email: string, password: string, adult_attested: boolean, account_notice_accepted: boolean) => request<{ message: string }>('/api/v1/auth/register', { method: 'POST', body: JSON.stringify({ email, password, adult_attested, account_notice_accepted }) }, false),
  resendVerification: (email: string) => request<{ message: string }>('/api/v1/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email }) }, false),
  verifyEmail: (token: string) => request<{ message: string }>('/api/v1/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) }, false),
  login: async (email: string, password: string) => {
    const data = await request<{ access_token: string }>('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false);
    setAccessToken(data.access_token);
  },
  logout: async () => {
    try { await request('/api/v1/auth/logout', { method: 'POST', body: '{}' }, false); } finally { setAccessToken(null); }
  },
  me: () => request<{ user: { id: string; email: string; status: 'active' } }>('/api/v1/me'),
  consents: () => request<{ active: boolean; notice: { version: string; text: string; sha256: string; approved_for_production: boolean }; items: Array<{ action: 'granted' | 'withdrawn'; notice_version: string; recorded_at: string }> }>('/api/v1/me/consents'),
  grantConsent: () => request<void>('/api/v1/me/consents', { method: 'POST', body: JSON.stringify({ action: 'granted', purposes: ['personal_health_record'], explicit: true }) }),
  withdrawConsent: () => request<void>('/api/v1/me/consents', { method: 'POST', body: JSON.stringify({ action: 'withdrawn', explicit: true }) }),
  profile: () => request<{ profile: ProfilePayload | null; exists: boolean }>('/api/v1/me/profile'),
  saveProfile: (profile: ProfilePayload) => request<{ profile: ProfilePayload }>('/api/v1/me/profile', { method: 'PUT', body: JSON.stringify(profile) }),
  observations: () => request<{ items: Array<Observation & { synthetic_demo: boolean }> }>('/api/v1/me/observations'),
  addObservation: (payload: ObservationInput) => request<void>('/api/v1/me/observations', { method: 'POST', body: JSON.stringify(payload) }),
  archiveObservation: (id: string) => request<void>(`/api/v1/me/observations/${id}`, { method: 'DELETE' }),
  events: () => request<{ items: Array<{ id: string; event_type: string; event_date: string | null; source: string; details: string | null }>; care_route: string }>('/api/v1/me/events'),
  addEvent: (payload: { event_type: string; event_date?: string; source?: string }) => request<void>('/api/v1/me/events', { method: 'POST', body: JSON.stringify(payload) }),
  conditions: () => request<{ items: HealthCondition[] }>('/api/v1/me/conditions'),
  seedDemoWorkspace: () => request<{ message: string; demo_pack: string; profile_created: boolean; observations_created: number; conditions_created: number; cardiovascular_events_created: number }>('/api/v1/me/demo-data/seed', { method: 'POST', body: '{}' }),
  addCondition: (payload: HealthConditionInput) => request<void>('/api/v1/me/conditions', { method: 'POST', body: JSON.stringify(payload) }),
  updateConditionStatus: (id: string, status: HealthConditionStatus) => request<void>(`/api/v1/me/conditions/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  requestPasswordReset: (email: string) => request<{ message: string; reset_url?: string }>('/api/v1/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email }) }, false),
  resetPassword: (token: string, new_password: string) => request<{ message: string }>('/api/v1/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, new_password }) }, false),
  /** Vacía el expediente conservando la cuenta y el consentimiento (par con el modo local). */
  clearExpediente: () => request<{ message: string; cleared: { profile: number; observations: number; health_conditions: number; cardiovascular_events: number; risk_calculations: number } }>('/api/v1/me/expediente', { method: 'DELETE' }),
  /** Derecho de supresión: elimina del servidor la cuenta y todo el expediente. */
  deleteAccount: () => request<{ message: string }>('/api/v1/me/account', { method: 'DELETE' }),
  /** La exportación JSON completa del expediente no tiene endpoint en el servidor; usa la exportación CSV. */
  exportWorkspace: async (): Promise<Record<string, unknown>> => {
    throw new Error('La exportación JSON completa no está disponible en el modo servidor; utilice la exportación CSV de observaciones.');
  },
};

export const riskApi = {
  calculateScore2Pure: (payload: Score2PureInput) =>
    request<{ calculation: RiskCalculation }>('/api/v1/me/risk-calculations', {
      method: 'POST', body: JSON.stringify(payload),
    }),
  riskHistory: () => request<{ items: RiskCalculation[] }>('/api/v1/me/risk-calculations'),
};

export type EmbeddedNotice = {
  version: string;
  text: string;
  sha256: string;
  approved_for_production: boolean;
};

/**
 * Avisos de tratamiento de datos vigentes en el servidor, para el modo
 * servidor (el PolicyModal los muestra en lugar de los embebidos locales).
 */
export async function fetchServerNotices(): Promise<{ account: EmbeddedNotice; health: EmbeddedNotice }> {
  const [account, health] = await Promise.all([
    request<EmbeddedNotice>('/api/v1/auth/privacy-notice', {}, false),
    request<EmbeddedNotice>('/api/v1/notices/health-data', {}, false),
  ]);
  return { account, health };
}
