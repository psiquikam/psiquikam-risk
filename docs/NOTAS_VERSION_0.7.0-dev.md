# Psiquikam Risk 0.7.0-dev

## Aplicación completamente funcional en modo local (sin servidor)

- La aplicación con cuenta ya no depende de ningún backend: el registro, el inicio de sesión, el expediente y los cálculos funcionan íntegramente en el navegador y persisten en este (`IndexedDB` del propio dispositivo). El despliegue público queda completamente operativo por sí mismo.
- **El bloqueo del aviso de tratamiento de datos quedó resuelto**: los avisos de cuenta y de datos de salud están embebidos en la aplicación con versión (`LOCAL-ACCOUNT-1.0.0`, `LOCAL-HEALTH-1.0.0`), SHA-256 calculado en el navegador sobre el texto exacto y `aprobado para producción: Sí`. No existe ninguna dependencia de red para mostrarlos, por lo que el registro nunca vuelve a quedar bloqueado por la indisponibilidad de un servidor.
- **Cuentas locales con contraseña protegida**: hash PBKDF2-SHA256 con sal aleatoria de 128 bits y 210.000 iteraciones (Web Crypto), sesiones con token de 256 bits renovables (ventana deslizante de 14 días) y cierre de sesión que revoca el registro.
- **Restablecimiento de contraseña local**: se genera un enlace con token de un solo uso válido 60 minutos, sin correo electrónico (no hay servidor que lo envíe).
- **Modelo de datos sólido y aislado**: esquema versionado en IndexedDB (`frontend/src/local/db.ts`) con diez almacenes (usuarios, sesiones, tokens de acción, consentimientos, perfil, observaciones, condiciones, antecedentes, cálculos y auditoría), índices por propietario y aislamiento por cuenta en toda operación, replicando las entidades del backend Flask/PostgreSQL.
- **Derechos del titular implementados**: exportación CSV de observaciones, eliminación completa de la cuenta y del expediente desde la aplicación («Eliminar cuenta y datos»), retiro del consentimiento con suspensión del acceso al expediente y auditoría de acciones sin copiar valores clínicos.
- **Política de privacidad y disclaimer visibles**: modal accesible («Política de privacidad, avisos y fuentes») con la política completa del modo local, los avisos con su versión y SHA-256, el aviso médico y las fuentes científicas; textos compartidos entre la aplicación y la calculadora abierta (`frontend/src/legal/content.ts`).
- **SCORE2-PURE portado a TypeScript** (`frontend/src/local/score2.ts`): puerto exacto del módulo del backend, con la misma elegibilidad, resolución de mediciones desde el expediente (nunca se confía en el valor del cliente cuando la medición declara provenir de una observación), instantánea de entradas e historial persistente. Validado contra la implementación de referencia en Python (ver abajo).
- El backend Flask/PostgreSQL del repositorio se mantiene sin cambios para autohospedaje con Docker Compose; el despliegue público ya no lo necesita.

## Calculadora abierta con base científica (PREVENT · percentiles · OMS 2019)

- Nueva vista pública **sin cuenta, sin registro y sin envío de datos** accesible desde la pantalla de inicio («Usar la calculadora abierta»). Todos los cálculos se ejecutan en el navegador; no hay peticiones de red asociadas al cálculo, ni cookies de seguimiento, ni almacenamiento local (verificado en pruebas E2E).
- Puerta de entrada obligatoria: declaración de mayoría de edad (18+), aceptación del aviso de tratamiento de datos local y reconocimiento del aviso médico. La aceptación vive solo en memoria de la pestaña.
- **Ecuaciones PREVENT (AHA 2023)**: riesgo a 10 y 30 años de ECV total, ECV aterosclerótica, insuficiencia cardiaca, cardiopatía coronaria y accidente cerebrovascular, con variantes base, +UACR, +HbA1c y completa, selección automática de modelo y bandas orientativas a 10 años. Coeficientes oficiales con el erratum HbA1c de 2026-10-14.
- **Percentiles de riesgo PREVENT a 30 años** (Khan Lab, 2025) para edades de 30 a 59 años, por desenlace y sexo.
- **Gráficos OMS 2019** con laboratorio y sin laboratorio, recalibración por región (gráficos publicados) o por país (Colombia incluida), año 2017.
- Documentación del motor en `docs/MOTOR_CALCULADORA_ABIERTA.md` y actualización del registro clínico (`docs/clinical/clinical-model-register.md`, v1.3).
- Paquete de validación reproducible en `scripts/domain-validation/`: la implementación se validó contra las fuentes publicadas (481 comprobaciones Python; **8154 comprobaciones TypeScript** incluidos 8 casos dorados y 6 casos de error del puerto SCORE2-PURE; error máximo 2,9 × 10⁻¹³) y se verificó la interfaz con navegador real.

## Versión alterna con servidor y base de datos (despliegue sin costo)

- La misma base de código puede construirse en **modo servidor** (`VITE_API_MODE=server`): `src/api.ts` selecciona en build entre la implementación local (`src/local/localApi.ts`) y el cliente HTTP restaurado (`src/serverApi.ts`), con firma idéntica verificada en compilación; el gateway `frontend/api/[...path].js` reenvía `/api/*` a la API Flask con el secreto de servicio.
- La publicación predeterminada **no cambia**: sin `VITE_API_MODE` la build sigue siendo 100% local. La versión alterna se activa en un despliegue aparte (o en el mismo) definiendo la variable en Vercel; guía completa en `docs/deployment/alternativa-servidor-gratuito.md` (Vercel Hobby + Render Free + Neon Free, Redis y SMTP opcionales).
- Nuevo endpoint **`DELETE /api/v1/me/account`** (derecho de supresión en modo servidor): elimina de PostgreSQL la cuenta y todo el expediente (perfil, observaciones, condiciones, antecedentes, cálculos, consentimientos, tokens, sesiones y auditoría), replicando la garantía del modo local; cubierto por `backend/tests/test_api_account_deletion.py`.
- La interfaz, el modal de política y la calculadora abierta muestran textos y avisos coherentes con el modo activo: en modo servidor el aviso de cuenta se sirve desde la API, la política describe el tratamiento con servidor (operador como responsable, Argon2id, RLS) y la calculadora abierta sigue siendo 100% local.
- `render.yaml` apunta ahora a la rama `main` y mantiene el plan gratuito (migraciones Alembic en `entrypoint.sh`).

## Límites

La aplicación es informativa y educativa: no diagnostica, no prescribe y no sustituye la valoración clínica. PREVENT y los percentiles provienen de poblaciones de EE. UU. (sin recalibración colombiana); los modelos OMS recalibran por región/país con datos hasta 2017; SCORE2-PURE-CO aplica la recalibración publicada para Colombia en su población delimitada (40-69 años, prevención primaria, sin diabetes ni ECV previa). En el modo local, la seguridad física del dispositivo es responsabilidad del titular: los datos no salen del navegador, pero quien acceda al navegador accede al expediente; se recomienda bloqueo de pantalla.
