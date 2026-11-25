# Manual de despliegue local - Psiquikam Risk

| Control | Valor |
|---|---|
| Identificador | PR-DEP-001 |
| Versión | 1.0 |
| Fecha | 24 de noviembre de 2026 |
| Entorno | Desarrollo local con datos sintéticos |

## 1. Requisitos previos

- Docker Engine y Docker Compose v2 (Docker Desktop en Windows/macOS o Docker Engine en Linux).
- Git.
- Navegador moderno.
- Puerto local 8080 disponible para la aplicación y 8025 para Mailpit.

## 2. Obtener el código

```bash
git clone https://github.com/psiquikam/psiquikam-risk.git
cd psiquikam-risk
```

Si el repositorio remoto no está creado, el árbol de fuentes puede importarse desde el paquete ZIP de entrega a un repositorio Git vacío con el mismo nombre.

## 3. Configuración local

```bash
cp .env.example .env
```

Modificar `APP_SECRET_KEY`, `JWT_SECRET_KEY`, `POSTGRES_ADMIN_PASSWORD` y `APP_DB_PASSWORD` por valores aleatorios locales. Mantener `APP_ENV=development`, `COOKIE_SECURE=false`, `PRIVACY_NOTICE_APPROVED=false` y las versiones `DEV-*` de los avisos para la demostración. No introducir datos reales.

El archivo `.env` está excluido de Git.

## 4. Construcción y arranque

```bash
docker compose build --no-cache
docker compose up -d
docker compose ps
```

El backend espera a PostgreSQL y Redis, ejecuta `alembic upgrade head` y luego inicia Gunicorn. Nginx solo publica frontend en `127.0.0.1:8080`. Mailpit se publica en `127.0.0.1:8025`.

## 5. Verificación

- Aplicación: http://localhost:8080
- Mailpit (correo de verificación/reset): http://localhost:8025
- Liveness: http://localhost:8080/health/live
- Readiness: http://localhost:8080/health/ready

La readiness requiere conexión a PostgreSQL. La ausencia de correo en Mailpit bloquea la verificación de cuenta, pero no genera una sesión ficticia.

## 6. Flujo funcional de demostración

1. Crear una cuenta con correo ficticio del dominio `example.test`.
2. Abrir Mailpit y seguir el enlace de verificación.
3. Iniciar sesión.
4. Leer el aviso de datos de salud.
5. Otorgar autorización explícita para utilizar datos sintéticos de demostración.
6. Registrar perfil, antecedentes y observaciones ficticias.
7. Consultar observaciones y archivar una de ellas.
8. Retirar la autorización y comprobar que los endpoints de salud quedan bloqueados.
9. Cerrar sesión.

## 7. Reinicialización del entorno

```bash
docker compose down
```

Para borrar por completo los datos de demostración locales:

```bash
docker compose down -v
```

La opción `-v` elimina los volúmenes de PostgreSQL y Redis. La operación es destructiva.

## 8. Diagnóstico

```bash
docker compose logs --tail=200 backend
docker compose logs --tail=200 db
docker compose logs --tail=200 frontend
docker compose exec backend alembic current
docker compose exec backend alembic history
```

La credencial de la aplicación es `psiquikam_app`, distinta del superusuario `postgres`. El backend nunca debe ejecutarse con el rol administrador.

## 9. Limitaciones

- El entorno usa avisos de privacidad de desarrollo, no aprobados para producción.
- Solo se admiten datos sintéticos.
- No hay cálculo de riesgo, alertas clínicas, triaje, IA, OCR, carga documental ni integración con dispositivos.
- El modo offline solo conserva el shell estático; el expediente requiere conexión.
- La aplicación no tiene mecanismo completo de consulta, rectificación, supresión o exportación de datos.
- El despliegue productivo está bloqueado hasta resolver todas las puertas de privacidad, seguridad y regulación.

