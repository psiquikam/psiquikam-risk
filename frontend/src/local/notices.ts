/**
 * Avisos de tratamiento de datos embebidos en la aplicación (modo local).
 *
 * El aviso se entrega desde el propio paquete JavaScript, no desde un
 * servidor: no existe dependencia de red para mostrarlo, por lo que el
 * registro nunca queda bloqueado por la indisponibilidad de un backend.
 * El SHA-256 del texto se calcula en el navegador con la misma función
 * SHA-256 que usa el backend (Web Crypto en lugar de hashlib), de modo
 * que el resumen mostrado siempre corresponde exactamente al texto que
 * el titular leyó y aceptó.
 *
 * La versión se incrementa en cada cambio de texto; la aceptación
 * registrada guarda la versión y su SHA-256 para trazabilidad.
 */
import { sha256Hex } from './crypto';

export type EmbeddedNotice = {
  version: string;
  text: string;
  sha256: string;
  approved_for_production: boolean;
};

const ACCOUNT_NOTICE_VERSION = 'LOCAL-ACCOUNT-1.0.0';
const HEALTH_NOTICE_VERSION = 'LOCAL-HEALTH-1.0.0';

const ACCOUNT_NOTICE_TEXT = `AVISO DE TRATAMIENTO DE DATOS PARA LA CUENTA (MODO LOCAL): Psiquikam Risk funciona por completo en tu navegador. Al crear una cuenta, el correo electrónico, un hash irreversible de tu contraseña (PBKDF2-SHA256 con sal aleatoria; la contraseña en texto claro nunca se guarda), el estado de la cuenta y los registros técnicos de sesión se almacenan exclusivamente en la base de datos local (IndexedDB) de este navegador. No se envía ninguna información a servidores: no hay peticiones de red asociadas a la cuenta, no se usan cookies de seguimiento ni analíticas de terceros. Finalidades: crear y administrar la cuenta, autenticar el acceso y conservar la trazabilidad de acciones sobre el expediente. Conservación: los datos permanecen en este navegador hasta que los elimines con el botón «Eliminar cuenta y datos» de la aplicación o borrando los datos del sitio en la configuración del navegador. Derechos: puedes consultar, exportar (CSV) y eliminar en cualquier momento toda la información desde la propia aplicación o desde la configuración del navegador, sin intermediarios ni trámites. Al ser un tratamiento exclusivamente local, el acceso físico a los datos solo lo tiene quien use este dispositivo: protégelo con bloqueo de pantalla. La cuenta está limitada a personas mayores de 18 años. La aceptación de este aviso no autoriza el tratamiento de datos de salud, que requiere una autorización expresa, opcional y separada dentro de la aplicación.`;

const HEALTH_NOTICE_TEXT = `AVISO DE DATOS DE SALUD (MODO LOCAL): El registro de información cardiovascular es opcional y requiere esta autorización expresa, distinta e independiente de la aceptación del aviso de cuenta. No existe obligación de suministrar datos sensibles para crear o utilizar la cuenta. Los datos del expediente (perfil declarado, antecedentes, condiciones y observaciones con fecha, unidad y procedencia) y los resultados de los cálculos se almacenan exclusivamente en la base de datos local (IndexedDB) de este navegador: no se transmiten a ningún servidor y ninguna tercera persona u organización accede a ellos. Finalidades: registro y seguimiento personal longitudinal y cálculo de estimaciones de riesgo con modelos matemáticos publicados (SCORE2-PURE Colombia, PREVENT, OMS 2019), ejecutados íntegramente en tu dispositivo. Los datos no se usan para diagnóstico, triaje, prescripción ni decisiones terapéuticas. Retiro: puedes retirar la autorización en cualquier momento; el retiro suspende el acceso al expediente desde la interfaz. Eliminación y exportación: puedes exportar las observaciones en CSV y eliminar toda la información con el botón «Eliminar cuenta y datos» o desde la configuración del navegador. La calidad de cada estimación depende de la calidad y unidades de los datos que registres: verifícalos antes de calcular.`;

async function buildNotice(version: string, text: string, approved: boolean): Promise<EmbeddedNotice> {
  return { version, text, sha256: await sha256Hex(text), approved_for_production: approved };
}

let accountNoticePromise: Promise<EmbeddedNotice> | null = null;
let healthNoticePromise: Promise<EmbeddedNotice> | null = null;

/** Aviso de tratamiento de datos de la cuenta (pantalla de registro). */
export function getAccountPrivacyNotice(): Promise<EmbeddedNotice> {
  accountNoticePromise ??= buildNotice(ACCOUNT_NOTICE_VERSION, ACCOUNT_NOTICE_TEXT, true);
  return accountNoticePromise;
}

/** Aviso y autorización de datos de salud (expediente personal). */
export function getHealthDataNotice(): Promise<EmbeddedNotice> {
  healthNoticePromise ??= buildNotice(HEALTH_NOTICE_VERSION, HEALTH_NOTICE_TEXT, true);
  return healthNoticePromise;
}

export const NOTICE_VERSIONS = {
  account: ACCOUNT_NOTICE_VERSION,
  health: HEALTH_NOTICE_VERSION,
} as const;
