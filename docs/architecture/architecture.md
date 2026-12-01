# Arquitectura de software - Psiquikam Risk

| Control | Valor |
|---|---|
| Identificador | PR-ARC-001 |
| Versión | 1.1 |
| Fecha | 30 de noviembre de 2026 |
| Estado | Arquitectura implementada en 0.4.0-dev; pendientes validaciones de aceptación y liberación |

## 1. Estilo arquitectónico

Aplicación web progresiva de mismo origen, con frontend React + TypeScript y backend Flask organizado como monolito modular. PostgreSQL almacena cuentas, expediente personal y las instantáneas versionadas de estimaciones experimentales. Docker Compose define el entorno local. Nginx sirve el frontend compilado y enruta `/api/` al backend.

La separación en módulos lógicos evita introducir microservicios, colas o servicios de dominio independientes antes de que exista una necesidad operacional demostrada.

## 2. Componentes

| Componente | Tecnología | Responsabilidad |
|---|---|---|
| Cliente web/PWA | React, TypeScript, Vite | Registro, autenticación, consentimiento, perfil, antecedentes, condiciones declaradas, observaciones, tendencias descriptivas, cálculo experimental e informes. |
| Web server | Nginx | Servir assets, aplicar encabezados, proxy de mismo origen y política de caché. |
| API | Flask | Validación, autenticación, autorización, control de consentimiento y lógica de aplicación. |
| Persistencia | SQLAlchemy 2 | Mapeo relacional y transacciones. |
| Migraciones | Alembic | Evolución versionada del esquema PostgreSQL. |
| Base de datos | PostgreSQL | Cuentas, sesiones, autorizaciones, perfil, eventos, observaciones y auditoría. |
| Rate limiting | Redis + Flask-Limiter | Límites de autenticación y recuperación. |
| Correo | SMTP / Mailpit local | Verificación y restablecimiento. |
| Infraestructura | Docker Compose | Construcción y ejecución de servicios aislados. |

## 3. Estructura del repositorio

```text
psiquikam-risk/
├── backend/
│   ├── app/
│   │   ├── api/                 # blueprints y contratos HTTP
│   │   ├── domain/              # validaciones y reglas no clínicas
│   │   ├── models.py            # entidades SQLAlchemy
│   │   ├── security.py          # contraseñas, JWT, tokens y CSRF
│   │   ├── notices.py           # avisos con versión y hash
│   │   ├── services.py          # correo y auditoría
│   │   └── config.py            # configuración y puertas de liberación
│   ├── migrations/              # Alembic
│   ├── tests/                   # pruebas unitarias
│   ├── Dockerfile
│   └── entrypoint.sh
├── database/
│   └── init-app-role.sh         # rol de aplicación no privilegiado
├── frontend/
│   ├── public/                  # manifest, service worker e iconos
│   ├── src/                     # React + TypeScript
│   ├── Dockerfile
│   └── nginx.conf
├── docs/
│   ├── architecture/
│   ├── clinical/
│   ├── decisions/
│   ├── deployment/
│   ├── requirements/
│   ├── testing/
│   └── validation/
├── .github/workflows/
├── docker-compose.yml
├── .env.example
└── README.md
```

## 4. Contexto y flujo de datos

### 4.1 Registro y acceso

1. El cliente obtiene el aviso de cuenta, versión y hash.
2. La persona acepta el aviso y declara mayoría de edad.
3. El backend normaliza el correo, aplica rate limit y almacena hash Argon2id.
4. El backend registra el evento de cuenta y crea token de verificación aleatorio de un solo uso; solo persiste su hash.
5. El enlace lleva el token en el fragmento URL. El navegador lo extrae y elimina el fragmento de la barra de direcciones.
6. El cliente envía el token a `POST /api/v1/auth/verify-email`.
7. Tras la verificación, el login crea sesión, emite access JWT breve y refresh token rotatorio en cookie HttpOnly.
8. El access token permanece en memoria del cliente; no se escribe en Web Storage.

### 4.2 Consentimiento de salud

1. La persona autenticada consulta aviso y hash de datos de salud.
2. La autorización de salud se otorga con una acción expresa y finalidad `personal_health_record`.
3. La API registra evento `granted` inmutable con versión, hash, finalidad y fecha.
4. Cada solicitud de salud comprueba el último evento y exige `granted`.
5. La retirada registra `withdrawn` y los siguientes accesos de salud se deniegan.
6. La retirada no elimina automáticamente filas; la supresión requiere procedimiento de derechos separado.

### 4.3 Operación de expediente

1. La API valida bearer token, estado de cuenta, sesión y revocación.
2. Deriva el `user_id` de claims firmadas; no confía en un ID enviado por el navegador.
3. En PostgreSQL, establece `app.user_id` con `set_config(..., true)` en la transacción.
4. Verifica consentimiento activo antes de acceder a tablas sanitarias.
5. Consulta/actualiza filas cuyo `user_id` coincide con el titular autenticado.
6. La política RLS aplica una segunda barrera de aislamiento.
7. La auditoría guarda acción y recurso, no valores clínicos.

## 5. Persistencia y políticas de aislamiento

Las entidades se describen en `data-dictionary.csv` y la relación en `diagrams/erd.puml`.

Las tablas con datos vinculados a una persona (`consent_events`, `user_profiles`, `health_conditions`, `cardiovascular_events`, `observations`, `risk_calculations`, `audit_events`) aplican:

- `ENABLE ROW LEVEL SECURITY`;
- `FORCE ROW LEVEL SECURITY`;
- `USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)`;
- `WITH CHECK` con la misma condición.

La conexión de la API y la ejecución de migraciones usan `psiquikam_app`. Este rol es `NOSUPERUSER`, `NOBYPASSRLS`, `NOCREATEDB` y `NOCREATEROLE`. El rol administrador `postgres` solo se utiliza durante la inicialización y no se inyecta al contenedor de backend.

## 6. Autenticación y sesiones

| Elemento | Diseño |
|---|---|
| Password hash | Argon2id; mínimo 12 y máximo 256 caracteres. |
| Access token | JWT HS256, expiración configurable (10 minutos por defecto), claims `sub`, `sid`, `typ`, `iat`, `exp`, `jti`. |
| Refresh token | Opaque aleatorio, hash SHA-256 persistido, rotación por renovación. |
| CSRF | Cookie no HttpOnly y cabecera; comparación constante; para sesión autenticada el hash se compara con `AuthSession.csrf_token_hash`. |
| Cookies | Refresh HttpOnly; SameSite Lax; Secure obligatorio en producción. |
| Verificación/restablecimiento | Token aleatorio, hash persistido, propósito, expiración y consumo de un solo uso. |
| Recuperación | Respuesta pública no enumera existencia de cuenta; restablecer contraseña revoca sesiones previas. |

## 7. Contrato de API y motor experimental

El contrato OpenAPI es `api/openapi.yaml`. Todos los errores siguen `{"error":{"code":"...","message":"..."}}`. Las respuestas API se marcan `Cache-Control: no-store`.

La API incluye operaciones propias para registrar/listar condiciones, actualizar su estado, registrar/listar/archivar observaciones y calcular/consultar estimaciones SCORE2-PURE-CO. La propiedad de cada recurso se deriva de la sesión autenticada; las operaciones de salud exigen consentimiento activo y las actualizaciones de condiciones se auditan.

El único motor incorporado en esta versión es `SCORE2-PURE-CO` `1.0.0`, marcado como experimental y limitado a la elegibilidad implementada por el servicio. La API conserva una instantánea de las variables, el porcentaje obtenido, la identificación del algoritmo y su versión. El registro de enfermedad renal crónica se incorpora como contexto/advertencia cuando aparece en el perfil o en las condiciones declaradas; no se introduce un factor de corrección ni se altera el cálculo por esa declaración.

No se implementan diagnósticos, alertas clínicas, triaje ni prescripción. ASCVD y SCORE2-LAC no forman parte de este incremento. El motor no se encuentra validado ni autorizado para uso asistencial.

## 8. PWA y almacenamiento local

La PWA usa `manifest.webmanifest` y un service worker con caché versionada para el shell estático y los assets de frontend. La navegación usa estrategia network-first; las rutas `/api/` y `/health/` se excluyen expresamente de caché y no se almacenan datos del expediente. Tokens, cookies y expediente no se copian a IndexedDB, Cache Storage, localStorage o sessionStorage.

La disponibilidad offline del Incremento 1 es limitada a la presentación del shell. El expediente requiere conexión. No existe sincronización local diferida de observaciones.

## 9. Configuración y entornos

- `.env.example` contiene valores locales de demostración, nunca secretos productivos.
- `.env` se encuentra excluido de Git.
- Los puertos locales de frontend y Mailpit se enlazan a `127.0.0.1`.
- PostgreSQL y Redis no publican puerto al host en el Compose local.
- La producción requiere TLS y secretos administrados fuera del repositorio.
- `Settings.validate()` bloquea producción si faltan decisiones y aprobaciones de privacidad.

## 10. Decisiones y trade-offs

| Decisión | Motivo | Costo / limitación |
|---|---|---|
| Monolito modular | Reducir complejidad operativa y facilitar evaluación. | Escalado horizontal conjunto hasta que exista evidencia para separar servicios. |
| PWA de mismo origen | Una sola interfaz para escritorio y móvil, sin almacenar expediente offline. | Funciones sin conexión reducidas. |
| PostgreSQL + RLS | Control de acceso por fila como defensa adicional. | Exige contexto transaccional y rol no privilegiado; pruebas deben ejecutarse en PostgreSQL real. |
| Consentimientos versionados | Separar finalidades y conservar evidencia. | Requiere gobernar cambios de avisos y textos. |
| Motor clínico experimental y versionado | Permitir demostración técnica reproducible sin presentarlo como herramienta clínica validada. | Solo se incorpora SCORE2-PURE-CO 1.0.0; requiere revisión clínica y validación independiente antes de cualquier uso asistencial. |

## 11. Restricciones de uso

El sistema es un prototipo de registro personal con datos sintéticos. Los antecedentes son declarados y no equivalen a diagnósticos verificados. El cálculo experimental SCORE2-PURE-CO está implementado, pero no se encuentra validado para uso asistencial. No existen alarmas clínicas, interpretación automática de laboratorio ni prescripción. El uso productivo queda bloqueado por decisiones y controles pendientes.
