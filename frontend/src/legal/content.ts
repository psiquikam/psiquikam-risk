/**
 * Textos legales y divulgativos compartidos de Psiquikam Risk.
 *
 * Una única fuente de verdad para el aviso médico, la política de privacidad
 * y las fuentes científicas: tanto la calculadora abierta como la aplicación
 * con cuenta muestran exactamente los mismos textos.
 *
 * Los avisos de tratamiento de datos (cuenta y datos de salud) viven en
 * local/notices.ts porque se registran con versión y SHA-256.
 */

export const MEDICAL_DISCLAIMER = `Psiquikam Risk es una herramienta informativa y educativa basada en modelos matemáticos publicados y validados en la literatura científica. No es un dispositivo médico, no emite diagnósticos, no prescribe tratamientos y no sustituye el criterio de un profesional de la salud.

Las cifras resultantes son probabilidades poblacionales estimadas: indican la proporción esperada de personas con características similares que presentarían el evento en el horizonte indicado. No predicen con certeza lo que ocurrirá en tu caso individual.

Cada modelo tiene limitaciones conocidas: PREVENT fue derivado y validado en cohortes de población de Estados Unidos y puede calibrar de forma distinta en poblaciones latinoamericanas; los gráficos OMS 2019 están recalibrados por región o país con datos hasta 2017; SCORE2-PURE aplica la recalibración publicada para Colombia; los percentiles comparan con la población de Estados Unidos. Ninguna estimación reemplaza una valoración clínica integral.

Ante síntomas, resultados de laboratorio anormales o dudas sobre tu riesgo cardiovascular, consulta a un médico. Si presentas dolor torácico, dificultad respiratoria súbita o signos de evento cardiovascular, busca atención de urgencias de inmediato.`;

export const PRIVACY_POLICY_TEXT = `POLÍTICA DE PRIVACIDAD Y TRATAMIENTO DE DATOS (MODO LOCAL)

1. Principio arquitectónico. Psiquikam Risk funciona íntegramente en tu navegador. La cuenta, el expediente cardiovascular y los cálculos se procesan y almacenan en la base de datos local (IndexedDB) de este navegador. No se envía información a ningún servidor: no hay peticiones de red asociadas a la cuenta ni al expediente, no se usan cookies de seguimiento ni analíticas de terceros. El único archivo técnico descargable es el propio paquete de la aplicación.

2. Responsable del tratamiento. Al no existir transmisión ni acceso por terceros, el responsable material de los datos eres tú: quien controle este dispositivo controla la información. El desarrollo de la aplicación no recibe copia alguna de tus datos y por tanto no los trata ni los cede.

3. Datos de la cuenta. Correo electrónico, hash irreversible de la contraseña (PBKDF2-SHA256 con sal aleatoria de 128 bits y 210.000 iteraciones; la contraseña en texto claro nunca se guarda), estado de la cuenta, aceptación del aviso y registros técnicos de sesión (token, fecha de creación y expiración). Finalidad: crear y administrar la cuenta, autenticar el acceso y conservar la trazabilidad de acciones.

4. Datos de salud (opcionales). Con autorización expresa separada: perfil declarado, antecedentes cardiovasculares, condiciones, observaciones con fecha/unidad/procedencia y resultados de cálculos de riesgo. Finalidad: registro y seguimiento personal longitudinal y estimación de riesgo con modelos publicados, ejecutados en tu dispositivo. Nunca se usan para diagnóstico, triaje, prescripción ni decisiones terapéuticas.

5. Conservación. Los datos permanecen en este navegador hasta que los elimines. Puedes eliminar la cuenta y todo su contenido con el botón «Eliminar cuenta y datos» de la aplicación, o borrando los datos del sitio en la configuración del navegador. La eliminación del expediente también se puede realizar archivando o suprimiendo registros individuales.

6. Derechos. Acceso y portabilidad: desde la propia aplicación puedes consultar y exportar tus observaciones (CSV) y el expediente completo (JSON). Rectificación: puedes editar el perfil y los registros en cualquier momento. Supresión: inmediata y local, sin trámites. Retiro del consentimiento de salud: suspende el acceso al expediente desde la interfaz y puede reactivarse con nueva aceptación.

7. Seguridad. Contraseñas con hash y sal únicos, sesiones con token aleatorio de 256 bits y expiración de 14 días renovable, aislamiento de registros por cuenta en toda operación y auditoría de acciones sin copiar valores clínicos. Al no haber canal de red, la exposición a interceptación o filtración por terceros es nula; la protección física del dispositivo (bloqueo de pantalla) es tu responsabilidad.

8. Menores. El uso está limitado a personas mayores de 18 años; el registro exige una declaración expresa de mayoría de edad.

9. Cambios del aviso. Cualquier cambio en el tratamiento de datos implicará un aviso con nueva versión dentro de la aplicación antes de aplicar nuevos términos; las versiones aceptadas quedan registradas con su SHA-256.

10. Contacto. Para dudas sobre esta política o sobre los modelos implementados, consulta la sección «Fuentes y validación» de la calculadora abierta de la aplicación.`;

export const PRIVACY_POLICY_SERVER_TEXT = `POLÍTICA DE PRIVACIDAD Y TRATAMIENTO DE DATOS (MODO SERVIDOR — VERSIÓN ALTERNA)

1. Principio arquitectónico. Esta publicación funciona con servidor: la cuenta, el expediente cardiovascular y los cálculos se procesan en la API de la aplicación (funciones serverless del mismo despliegue) y se almacenan en una base de datos PostgreSQL administrada. Las comunicaciones entre tu navegador y la API viajan cifradas por HTTPS/TLS. La calculadora abierta sigue ejecutándose íntegramente en tu navegador y no envía datos.

2. Responsable del tratamiento. El responsable es quien opera esta instancia del servicio (el operador del despliegue). Esta publicación es un entorno de evaluación sin responsable institucional aprobado: no registres datos de salud de terceros y consulta al operador la política aplicable antes de introducir información sensible.

3. Datos de la cuenta. Correo electrónico, hash de la contraseña con scrypt y sal aleatoria (la contraseña en texto claro nunca se guarda), declaración de mayoría de edad, estado de la cuenta y registros técnicos de sesión (tokens opacos con protección CSRF y trazabilidad de acciones). Finalidad: crear y administrar la cuenta, autenticar el acceso y conservar la trazabilidad. Esta versión no requiere verificación por correo; el restablecimiento de contraseña usa un enlace de un solo uso, válido 60 minutos, que la aplicación entrega directamente al titular de la sesión que lo solicita.

4. Datos de salud (opcionales). Con autorización expresa separada: perfil declarado, antecedentes cardiovasculares, condiciones, observaciones con fecha/unidad/procedencia y resultados de cálculos de riesgo. Finalidad: registro y seguimiento personal longitudinal y estimación de riesgo con modelos publicados, con resolución de las mediciones desde el expediente en el servidor. Nunca se usan para diagnóstico, triaje, prescripción ni decisiones terapéuticas.

5. Conservación. Los datos permanecen en la base de datos hasta que los elimines con «Eliminar cuenta y datos» (supresión completa de la cuenta y del expediente) o mediante archivo o supresión de registros individuales. Las copias de seguridad y la retención adicional dependen del operador del despliegue.

6. Derechos. Acceso y portabilidad: exportación CSV de observaciones desde la aplicación. Rectificación: edición del perfil y de los registros en cualquier momento. Supresión: «Eliminar cuenta y datos» elimina del servidor la cuenta y todo el expediente. Retiro del consentimiento de salud: suspende el acceso al expediente desde la interfaz y puede reactivarse con nueva aceptación.

7. Seguridad. Contraseñas con hash scrypt (parámetros de la guía OWASP) y comparación en tiempo constante, sesiones con tokens opacos de 256 bits guardados solo como hash SHA-256, ventana renovable de 14 días con revocación al cerrar sesión o restablecer la contraseña, doble comprobación CSRF en las operaciones de escritura y aislamiento por cuenta aplicado en la capa de acceso a datos (toda consulta filtra por titular del expediente). La seguridad del canal depende de HTTPS/TLS; la seguridad de la base de datos y del despliegue es responsabilidad del operador.

8. Menores. El uso está limitado a personas mayores de 18 años; el registro exige una declaración expresa de mayoría de edad.

9. Cambios del aviso. Cualquier cambio en el tratamiento de datos implicará un aviso con nueva versión antes de aplicar nuevos términos; las versiones aceptadas quedan registradas con su versión.

10. Contacto. Para dudas sobre esta política o sobre los modelos implementados, consulta al operador de esta instancia o la sección «Fuentes y validación» de la calculadora abierta.`;

export type ScientificSource = {
  title: string;
  citation: string;
  note: string;
  url: string;
};

export const SCIENTIFIC_SOURCES: ScientificSource[] = [
  {
    title: 'Ecuaciones PREVENT (Asociación Americana del Corazón, 2023)',
    citation: 'Khan SS, Matsushita K, Sang Y, et al. «Development and Validation of the American Heart Association\'s PREVENT Equations». Circulation. 2023;148(24):1094-1107.',
    note: 'Coeficientes transcritos del paquete R preventr (licencia MIT), que los toma de las tablas suplementarias oficiales. Incluye erratum del 14-10-2026 para los términos de HbA1c.',
    url: 'https://doi.org/10.1161/CIRCULATIONAHA.123.067626',
  },
  {
    title: 'Percentiles de riesgo PREVENT a 30 años',
    citation: 'Khan NW, et al. «Age- and Sex-Specific Population-Based Percentiles of 30-Year Cardiovascular Disease Risk with the PREVENT Equations». J Am Coll Cardiol. 2025.',
    note: 'Tablas tomadas del repositorio nwkhanlab/preventpercentiles.',
    url: 'https://doi.org/10.1016/j.jacc.2025.09.1509',
  },
  {
    title: 'Gráficos de riesgo cardiovascular de la OMS (2019)',
    citation: 'Kaptoge S, Pennells L, De Bacquer D, et al. «World Health Organization cardiovascular disease risk charts: revised models to estimate risk in 21 global regions». Lancet Glob Health. 2019;7(10):e1332-e1345.',
    note: 'Coeficientes y calibraciones transcritos del paquete R WHORiskCalculator (licencia MIT), que reproduce la implementación Stata whocvdrisk de los autores. Año de recalibración: 2017, el último disponible.',
    url: 'https://doi.org/10.1016/S2214-109X(19)30318-3',
  },
  {
    title: 'SCORE2-PURE Colombia',
    citation: 'SCORE2 Working Group (Hageman et al., Eur Heart J 2021) con los factores de recalibración por sexo para Colombia (0,75 mujeres; 0,61 hombres) recomendados por la guía IETS GPC vigente.',
    note: 'Implementación local del módulo del expediente, validada contra la implementación de referencia del repositorio.',
    url: 'https://doi.org/10.1093/eurheartj/ehab158',
  },
  {
    title: 'Guías ESC 2021 de prevención cardiovascular (fuente del contenido educativo)',
    citation: 'Visseren FLJ, Mach F, Smulders YM, et al. «2021 ESC Guidelines on cardiovascular disease prevention in clinical practice». Eur Heart J. 2021;42(34):3227–3337.',
    note: 'Fuente de las cifras de referencia, el plan profundo de recomendaciones (cesación, presión, lípidos, peso, actividad, sueño y estrés) y el marco de categorías presentado como contexto educativo. Ninguna cifra se aplica como diagnóstico ni prescripción.',
    url: 'https://academic.oup.com/eurheartj/article/42/34/3227/6358713',
  },
  {
    title: 'Guía alimentaria AHA 2021 (fuente del plan alimentario)',
    citation: 'Lichtenstein AH, Appel LJ, Vadiveloo M, et al. «2021 Dietary Guidance to Improve Cardiovascular Health: A Scientific Statement From the American Heart Association». Circulation. 2021;144:e472–e487.',
    note: 'Fuente de las 10 características del patrón alimentario cardiosaludable de la sección «Alimentación para la salud cardiovascular», combinadas con las cantidades de referencia de las guías ESC 2021.',
    url: 'https://doi.org/10.1161/CIR.0000000000001031',
  },
];
