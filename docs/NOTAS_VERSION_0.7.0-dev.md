# Psiquikam Risk 0.7.0-dev

## Calculadora abierta con base científica (PREVENT · percentiles · OMS 2019)

- Nueva vista pública **sin cuenta, sin registro y sin envío de datos** accesible desde la pantalla de inicio («Usar la calculadora abierta»). Todos los cálculos se ejecutan en el navegador; no hay peticiones de red asociadas al cálculo, ni cookies de seguimiento, ni almacenamiento local (verificado en pruebas E2E).
- Puerta de entrada obligatoria: declaración de mayoría de edad (18+), aceptación del aviso de tratamiento de datos local y reconocimiento del aviso médico. La aceptación vive solo en memoria de la pestaña.
- **Ecuaciones PREVENT (AHA 2023)**: riesgo a 10 y 30 años de ECV total, ECV aterosclerótica, insuficiencia cardiaca, cardiopatía coronaria y accidente cerebrovascular, con variantes base, +UACR, +HbA1c y completa, selección automática de modelo y bandas orientativas a 10 años. Coeficientes oficiales con el erratum HbA1c de 2026-10-14.
- **Percentiles de riesgo PREVENT a 30 años** (Khan Lab, 2025) para edades de 30 a 59 años, por desenlace y sexo.
- **Gráficos OMS 2019** con laboratorio y sin laboratorio, recalibración por región (gráficos publicados) o por país (Colombia incluida), año 2017.
- Documentación del motor en `docs/MOTOR_CALCULADORA_ABIERTA.md` y actualización del registro clínico (`docs/clinical/clinical-model-register.md`, v1.3).
- Paquete de validación reproducible en `scripts/domain-validation/`: la implementación se validó contra las fuentes publicadas (481 comprobaciones Python; 8100 comprobaciones TypeScript; error máximo 2,9 × 10⁻¹³) y se verificó la interfaz con navegador real.

## Límites

La calculadora abierta es educativa: no diagnostica, no prescribe y no sustituye la valoración clínica. PREVENT y los percentiles provienen de poblaciones de EE. UU. (sin recalibración colombiana); los modelos OMS recalibran por región/país con datos hasta 2017. El motor autenticado SCORE2-PURE-CO permanece sin cambios.
