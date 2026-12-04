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
 * El modo detectado se recuerda en el navegador (`localStorage`). Si la API
 * no responde, se conserva el último modo conocido: un despliegue con base de
 * datos sigue en modo servidor (las acciones muestran el error de conexión en
 * lugar de escribir en el navegador) y uno sin base de datos permanece en
 * local. El despliegue nunca queda bloqueado por la indisponibilidad del
 * servidor.
 *
 * Los tipos y firmas de ambas implementaciones son idénticos (verificados en
 * compilación), de modo que los componentes no dependen de la arquitectura.
 */
import * as localApi from './local/localApi';
import * as serverApi from './serverApi';

export type ApiMode = 'local' | 'server';

type ApiSurface = typeof localApi.api;
type RiskSurface = typeof localApi.riskApi;

const REMEMBERED_MODE_KEY = 'psiquikam.api.mode';

/** Modo recordado del último arranque en el que /api/config respondió. */
function rememberedMode(): ApiMode {
  try {
    return window.localStorage.getItem(REMEMBERED_MODE_KEY) === 'server' ? 'server' : 'local';
  } catch {
    return 'local';
  }
}

function rememberMode(next: ApiMode): void {
  try {
    if (next === 'server') window.localStorage.setItem(REMEMBERED_MODE_KEY, 'server');
    else window.localStorage.removeItem(REMEMBERED_MODE_KEY);
  } catch {
    // Sin almacenamiento disponible: vale la memoria del arranque actual.
  }
}

// Arranque en el último modo conocido: un despliegue configurado con base de
// datos es servidor por defecto incluso antes de que responda /api/config.
let mode: ApiMode = rememberedMode();

export function isServerMode(): boolean {
  return mode === 'server';
}

export function getApiMode(): ApiMode {
  return mode;
}

/**
 * Consulta `/api/config` al arrancar, activa la implementación correspondiente
 * y recuerda el resultado. Sin respuesta o con error se conserva el último
 * modo conocido (sticky): en un despliegue con base de datos los datos nunca
 * derivan en silencio al almacenamiento local del navegador; en uno sin base
 * de datos — que nunca recordó «server» — o en el primer arranque sin
 * respuesta, la aplicación permanece en modo local.
 */
export async function detectApiMode(): Promise<ApiMode> {
  try {
    const response = await fetch('/api/config', { headers: { Accept: 'application/json' } });
    if (response.ok) {
      const config = await response.json() as { mode?: string };
      mode = config.mode === 'server' ? 'server' : 'local';
      rememberMode(mode);
    }
  } catch {
    // Sin acceso a la API se conserva el modo recordado.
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
