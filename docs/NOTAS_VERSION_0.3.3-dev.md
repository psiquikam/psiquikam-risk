# Notas de versión — Psiquikam Risk 0.3.3-dev

**Tipo de entrega:** recuperación del flujo de verificación de cuentas pendientes.
**Base:** `0.3.2-dev`.

## Reenvío de verificación

- Se incorpora `POST /api/v1/auth/resend-verification`.
- La respuesta es no enumerativa para direcciones desconocidas, cuentas activas y cuentas pendientes.
- Para una cuenta pendiente se invalidan los enlaces de verificación previos y se emite un token opaco nuevo con vigencia de 30 minutos.
- Se registra el evento de auditoría sin almacenar el token en claro.
- El endpoint tiene límite de cinco solicitudes por hora.
- La pantalla de inicio de sesión incorpora **Reenviar verificación**; basta con introducir el correo de la cuenta pendiente.
- Se agregan pruebas para el reenvío, invalidación del token anterior y respuesta no enumerativa.

## Alcance

Esta versión continúa siendo una demostración técnica con datos sintéticos. No está autorizada para registrar información sanitaria real ni para uso asistencial.
