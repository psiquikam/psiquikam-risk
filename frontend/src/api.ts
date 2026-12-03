/**
 * Superficie pública de la API de Psiquikam Risk.
 *
 * La aplicación publica dos arquitecturas intercambiables en tiempo de build:
 *
 * - **Modo local (predeterminado):** cuentas, expediente y cálculos se
 *   procesan y persisten en este navegador (IndexedDB + Web Crypto), sin
 *   peticiones de red. Implementación en `./local/localApi.ts`.
 * - **Modo servidor (versión alterna):** se activa definiendo la variable de
 *   build `VITE_API_MODE=server`; la cuenta, el expediente y los cálculos se
 *   procesan en la API Flask y persisten en PostgreSQL. Implementación en
 *   `./serverApi.ts`, consume rutas relativas del mismo origen a través del
 *   gateway `api/[...path].js`.
 *
 * Los tipos y firmas de ambas implementaciones son idénticos, de modo que los
 * componentes no dependen de la arquitectura de persistencia. Las anotaciones
 * de tipo de esta superficie verifican esa igualdad en compilación.
 */
import * as localApi from './local/localApi';
import * as serverApi from './serverApi';

const serverMode = import.meta.env.VITE_API_MODE === 'server';

export const api: typeof localApi.api = serverMode ? serverApi.api : localApi.api;
export const riskApi: typeof localApi.riskApi = serverMode ? serverApi.riskApi : localApi.riskApi;
export const getAccessToken: typeof localApi.getAccessToken = serverMode ? serverApi.getAccessToken : localApi.getAccessToken;
export const setAccessToken: typeof localApi.setAccessToken = serverMode ? serverApi.setAccessToken : localApi.setAccessToken;
export const refreshSession: typeof localApi.refreshSession = serverMode ? serverApi.refreshSession : localApi.refreshSession;

/** Indica si esta build consume la API del servidor (versión alterna). */
export const isServerMode: boolean = serverMode;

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
