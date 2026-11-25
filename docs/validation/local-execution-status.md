# Estado de verificación local del artefacto v0.5

Fecha de ejecución: 24 de noviembre de 2026.

## Comprobaciones ejecutadas

- Integridad del Git Bundle base v0.5: correcta; contiene `refs/heads/main` en el commit `200b62e27cab852572b7062c0d8b1df55e0118f3`. El bundle v0.5.1 incorpora el commit de los scripts operativos y se verifica después de generarlo.
- Extracción del paquete ZIP: correcta.
- `scripts/validate_artifacts.py`: aprobado; referencias OpenAPI, servicios Compose, rol PostgreSQL restringido, declaraciones RLS forzadas, exclusión de datos API de la caché PWA y búsqueda de secretos.
- Backend `pytest`: 25 aprobadas, 3 omitidas por falta de `TEST_DATABASE_URL`.

## Comprobaciones no ejecutadas

- Docker Compose: Docker Engine/CLI no están disponibles en el entorno de verificación.
- PostgreSQL real y Row-Level Security: no se ejecutaron las tres pruebas de integración.
- Dependencias Python de runtime: no se pudieron instalar porque el entorno no tiene acceso a PyPI; Flask y psycopg no están instalados en la imagen de verificación.
- `npm install` y `npm run build`: instalación de paquetes agotó el tiempo por falta de conectividad de red; no se certifica la compilación de React/TypeScript.
- Prueba de interfaz en navegador: no ejecutada.
- Publicación GitHub: requiere crear el repositorio remoto. La conexión GitHub disponible permite consultar y modificar contenido de repositorios existentes, pero no expone la operación de creación de repositorios. Se incluye `scripts/publish-to-github.ps1` para ejecutar la publicación desde una estación autenticada.

## Conclusión

La verificación estática y las pruebas unitarias disponibles pasan. No se certifica la integración completa ni la aptitud para producción. La aplicación permanece restringida a datos sintéticos. No se habilitan cálculos de riesgo cardiovascular ni decisiones clínicas automatizadas.
