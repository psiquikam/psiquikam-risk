export type ApiError = { error?: { code?: string; message?: string } };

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
  me: () => request<{ user: { id: string; email: string; status: string } }>('/api/v1/me'),
  consents: () => request<{ active: boolean; notice: { version: string; text: string; sha256: string; approved_for_production: boolean }; items: Array<{ action: string; notice_version: string; recorded_at: string }> }>('/api/v1/me/consents'),
  grantConsent: () => request('/api/v1/me/consents', { method: 'POST', body: JSON.stringify({ action: 'granted', purposes: ['personal_health_record'], explicit: true }) }),
  withdrawConsent: () => request('/api/v1/me/consents', { method: 'POST', body: JSON.stringify({ action: 'withdrawn', explicit: true }) }),
  profile: () => request<{ profile: ProfilePayload | null; exists: boolean }>('/api/v1/me/profile'),
  saveProfile: (profile: ProfilePayload) => request<{ profile: ProfilePayload }>('/api/v1/me/profile', { method: 'PUT', body: JSON.stringify(profile) }),
  observations: () => request<{ items: Observation[] }>('/api/v1/me/observations'),
  addObservation: (payload: ObservationInput) => request('/api/v1/me/observations', { method: 'POST', body: JSON.stringify(payload) }),
  archiveObservation: (id: string) => request(`/api/v1/me/observations/${id}`, { method: 'DELETE' }),
  events: () => request<{ items: Array<{ id: string; event_type: string; event_date: string | null; source: string; details: string | null }>; care_route: string }>('/api/v1/me/events'),
  addEvent: (payload: { event_type: string; event_date?: string; source?: string }) => request('/api/v1/me/events', { method: 'POST', body: JSON.stringify(payload) }),
  conditions: () => request<{ items: HealthCondition[] }>('/api/v1/me/conditions'),
  seedDemoWorkspace: () => request<{ message: string; demo_pack: string; profile_created: boolean; observations_created: number; conditions_created: number; cardiovascular_events_created: number }>('/api/v1/me/demo-data/seed', { method: 'POST', body: '{}' }),
  addCondition: (payload: HealthConditionInput) => request<{ id: string; code: string; status: string }>('/api/v1/me/conditions', { method: 'POST', body: JSON.stringify(payload) }),
  updateConditionStatus: (id: string, status: HealthConditionStatus) => request<HealthCondition>(`/api/v1/me/conditions/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  requestPasswordReset: (email: string) => request<{ message: string }>('/api/v1/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email }) }, false),
  resetPassword: (token: string, new_password: string) => request('/api/v1/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, new_password }) }, false),
};

export type ProfilePayload = {
  date_of_birth?: string | null;
  sex_for_reference_model?: 'female' | 'male' | 'not_specified' | null;
  country_code?: string;
  smoking_status?: 'never' | 'former' | 'current' | 'unknown';
  has_hypertension_diagnosis?: boolean | null;
  hypertension_type?: 'primary' | 'secondary' | 'unknown';
  has_diabetes_diagnosis?: boolean | null;
  has_chronic_kidney_disease?: boolean | null;
  care_route?: string;
  route_note?: string;
};

export type Observation = { id: string; code: string; value: string; unit: string; observed_at: string; source: string; synthetic_demo?: boolean };
export type ObservationInput = { code: string; value: number; unit: string; observed_at: string; source: string };
export type HealthConditionStatus = 'active' | 'resolved' | 'unknown';
export type HealthCondition = { id: string; code: string; display_name: string; status: HealthConditionStatus; source: 'self_reported' | 'clinician_reported'; onset_date: string | null };
export type HealthConditionInput = { code: string; display_name: string; status: HealthConditionStatus; source: 'self_reported'; onset_date?: string | null };

export type Score2MeasurementField = 'systolic_bp_mmhg' | 'total_cholesterol' | 'hdl_cholesterol';
export type MeasurementSourceSnapshot = {
  source_type: 'manual' | 'observation';
  observation_id?: string;
  observed_at?: string;
  recorded_source?: string;
  recorded_value: string;
  recorded_unit: string;
  synthetic_demo?: boolean;
};

export type Score2PureInput = {
  systolic_bp_mmhg: number;
  total_cholesterol: number;
  total_cholesterol_unit: 'mg/dL' | 'mmol/L';
  hdl_cholesterol: number;
  hdl_cholesterol_unit: 'mg/dL' | 'mmol/L';
  current_statin_use: boolean;
  measurement_observation_ids?: Partial<Record<Score2MeasurementField, string>>;
};

export type RiskCalculation = {
  id: string;
  model_code: string;
  model_version: string;
  risk_percent: number;
  horizon_years: number;
  computed_at: string;
  inputs: {
    age_years: number;
    sex_for_reference_model: 'female' | 'male';
    smoking_status: string;
    systolic_bp_mmhg: number;
    total_cholesterol_mmol_l: number;
    hdl_cholesterol_mmol_l: number;
    uncalibrated_score2_percent: number;
    high_risk_region_score2_percent: number;
    colombia_correction_factor: number;
    current_statin_use: boolean;
    hypertension_declared: boolean;
    hypertension_type: 'primary' | 'secondary' | 'unknown';
    diabetes_declared: boolean;
    chronic_kidney_disease_declared: boolean | null;
    country_code: string;
    measurement_sources?: Partial<Record<Score2MeasurementField, MeasurementSourceSnapshot>>;
  };
};

export const riskApi = {
  calculateScore2Pure: (payload: Score2PureInput) =>
    request<{ calculation: RiskCalculation }>('/api/v1/me/risk-calculations', {
      method: 'POST', body: JSON.stringify(payload),
    }),
  riskHistory: () => request<{ items: RiskCalculation[] }>('/api/v1/me/risk-calculations'),
};
