/**
 * Superficie pública de la API de Psiquikam Risk.
 *
 * La implementación es íntegramente LOCAL: cuentas, expediente y cálculos se
 * procesan y persisten en este navegador (IndexedDB + Web Crypto), sin
 * peticiones de red. No existe servidor de aplicaciones ni de base de datos;
 * los datos no salen del dispositivo.
 *
 * Los tipos y firmas se mantienen idénticos a los del cliente HTTP original
 * para que los componentes no dependan de la arquitectura de persistencia.
 * La implementación vive en ./local/localApi.ts; el modelo de datos, en
 * ./local/db.ts; la criptografía de contraseñas y sesiones, en ./local/crypto.ts.
 */
export {
  api,
  riskApi,
  getAccessToken,
  setAccessToken,
  refreshSession,
} from './local/localApi';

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
