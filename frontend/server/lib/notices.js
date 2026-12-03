/**
 * Avisos de tratamiento de datos del modo servidor (versión alterna).
 *
 * A diferencia del modo local (avisos embebidos LOCAL-*), aquí el tratamiento
 * de datos lo realiza un tercero: quien opera el despliegue. Los textos
 * describen exactamente lo que hace esta implementación (API serverless +
 * PostgreSQL administrado), el SHA-256 se calcula sobre el texto exacto y la
 * aceptación registrada guarda la versión y su SHA-256 para trazabilidad.
 *
 * Esta publicación es un entorno de evaluación sin responsable institucional
 * aprobado: el aviso lo indica expresamente.
 */

import crypto from 'node:crypto';

const ACCOUNT_NOTICE_VERSION = 'SERVER-ACCOUNT-1.0.0';
const HEALTH_NOTICE_VERSION = 'SERVER-HEALTH-1.0.0';

const ACCOUNT_NOTICE_TEXT = `AVISO DE TRATAMIENTO DE DATOS PARA LA CUENTA (MODO SERVIDOR): esta publicación funciona con servidor. Al crear una cuenta, el correo electrónico, un hash irreversible de tu contraseña (scrypt con sal aleatoria; la contraseña en texto claro nunca se guarda), la declaración de mayoría de edad, el estado de la cuenta y los registros técnicos de sesión se almacenan en la base de datos PostgreSQL del servicio. Las comunicaciones entre tu navegador y la API viajan cifradas por HTTPS/TLS. Finalidades: crear y administrar la cuenta, autenticar el acceso y conservar la trazabilidad de acciones sobre el expediente. Conservación: los datos permanecen hasta que los elimines con el botón «Eliminar cuenta y datos» de la aplicación. Derechos: puedes consultar, exportar (CSV) y eliminar en cualquier momento toda la información desde la aplicación; la eliminación borra también los registros técnicos. Responsable del tratamiento: quien opera este despliegue del servicio; esta publicación es un entorno de evaluación sin responsable institucional aprobado: no registres datos de salud de terceros y consulta al operador la política aplicable. Uso limitado a personas mayores de 18 años. Cualquier cambio en el tratamiento implicará un aviso con nueva versión antes de aplicar nuevos términos.`;

const HEALTH_NOTICE_TEXT = `AVISO DE TRATAMIENTO DE DATOS DE SALUD (MODO SERVIDOR): el expediente cardiovascular (perfil declarado, observaciones, condiciones declaradas, antecedentes, consentimientos e historial de cálculos) se almacena en la base de datos PostgreSQL del servicio, asociado exclusivamente a tu cuenta. El acceso al expediente exige un consentimiento explícito, separado del aviso de la cuenta, que puedes retirar en cualquier momento; el retiro suspende el acceso al expediente sin borrarlo, y puedes eliminarlo por completo con «Eliminar cuenta y datos». Finalidad: registro y seguimiento personal e informativo del riesgo cardiovascular; contenido educativo, no clínico, que no sustituye la valoración de un profesional de la salud. Sin verificación clínica de los datos declarados. Sin usos publicitarios, venta de datos ni perfiles automatizados. Uso limitado a personas mayores de 18 años. Cada aceptación queda registrada con la versión y el resumen SHA-256 de este aviso.`;

function notice(version, text) {
  return {
    version,
    text,
    sha256: crypto.createHash('sha256').update(text, 'utf8').digest('hex'),
    approved_for_production: true,
  };
}

export function getAccountNotice() {
  return notice(ACCOUNT_NOTICE_VERSION, ACCOUNT_NOTICE_TEXT);
}

export function getHealthNotice() {
  return notice(HEALTH_NOTICE_VERSION, HEALTH_NOTICE_TEXT);
}
