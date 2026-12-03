/**
 * Superficie pública de la API de Psiquikam Risk (modo dual en tiempo de ejecución).
 *
 * La publicación detecta su arquitectura al arrancar consultando `/api/config`:
 *
 * - **Modo local (predeterminado, sin respuesta o `{ mode: 'local' }`):** cuentas,
 *   expediente y cálculos se procesan y persisten en este navegador (IndexedDB +
 *   Web Crypto), sin peticiones de red. Implementación en `./local/localApi`.
 * - **Modo servidor (versión alterna, `{ mode: 'server' }`):** la cuenta, el
 *   expediente y los cálculos se procesan en la API del mismo origen y se
 *   persisten en PostgreSQL. Implementación en `./serverApi`, misma interfaz.
 *
 * Si la API no responde, la aplicación permanece en modo local: el despliegue
 * nunca queda bloqueado por la indisponibilidad del servidor.
 *
 * Los tipos y firmas de ambas implementaciones son idénticos (verificados en
 * compilación), de modo que los componentes no dependen de la arquitectura.
 */
import * as localApi from './local/localApi';
import * as serverApi from './serverApi';

export type ApiMode = 'local' | 'server';

type ApiSurface = typeof localApi.api;
type RiskSurface = typeof localApi.riskApi;

let mode: ApiMode = 'local';

export function isServerMode(): boolean {
  return mode === 'server';
}

export function getApiMode(): ApiMode {
  return mode;
}

/**
 * Consulta `/api/config` una sola vez al arrancar y activa la implementación
 * correspondiente. Sin respuesta o con error, permanece en modo local.
 */
export async function detectApiMode(): Promise<ApiMode> {
  try {
    const response = await fetch('/api/config', { headers: { Accept: 'application/json' } });
    if (response.ok) {
      const config = await response.json() as { mode?: string };
      mode = config.mode === 'server' ? 'server' : 'local';
    }
  } catch {
    // Sin acceso a la API la aplicación funciona en modo local.
  }
  return mode;
}

function delegate<T extends object>(pick: () => T): T {
  return new Proxy({} as T, {
    get: (_target, property) => {
      const target = pick();
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function currentApi(): ApiSurface {
  return (mode === 'server' ? serverApi.api : localApi.api) as ApiSurface;
}

function currentRiskApi(): RiskSurface {
  return (mode === 'server' ? serverApi.riskApi : localApi.riskApi) as RiskSurface;
}

export const api: ApiSurface = delegate<ApiSurface>(currentApi);
export const riskApi: RiskSurface = delegate<RiskSurface>(currentRiskApi);

export function getAccessToken() {
  return mode === 'server' ? serverApi.getAccessToken() : localApi.getAccessToken();
}

export function setAccessToken(token: string | null) {
  if (mode === 'server') serverApi.setAccessToken(token);
  else localApi.setAccessToken(token);
}

export async function refreshSession(): Promise<boolean> {
  return mode === 'server' ? serverApi.refreshSession() : localApi.refreshSession();
}

export type {
  ApiError,
  ProfilePayload,
  Observation,
  ObservationInput,
  HealthConditionStatus,
  HealthCondition,
  HealthConditionInput,
  Score2MeasurementField,
  MeasurementSourceSnapshot,
  Score2PureInput,
  RiskCalculation,
} from './local/localApi';
