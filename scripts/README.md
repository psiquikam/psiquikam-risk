# Scripts operativos (Windows PowerShell)

## Verificación local

Desde la carpeta raíz del repositorio:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\verify-local.ps1
```

El script requiere Docker Desktop con Docker Compose v2. Si `.env` no existe, lo crea desde `.env.example` y genera secretos aleatorios locales. Si ya existe, no rota sus secretos: detiene la ejecución si detecta valores de ejemplo. Solo admite configuración de demostración con datos sintéticos. No introducir información sanitaria real.

## Publicación del repositorio

Coloque `Psiquikam_Risk_git_bundle_v0.5.1.bundle` en la raíz de este repositorio (al mismo nivel que `README.md`) o indique una ruta absoluta:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\publish-to-github.ps1
# Alternativamente:
.\scripts\publish-to-github.ps1 -BundlePath 'C:\ruta\Psiquikam_Risk_git_bundle_v0.5.1.bundle'
```

Requisitos: Git, GitHub CLI (`gh`) y sesión iniciada mediante `gh auth login`. El repositorio se crea privado por defecto bajo `psiquikam/psiquikam-risk`. Para hacerlo público, utilizar `-Public` de manera expresa. El script detiene la operación si el repositorio remoto ya existe y nunca sobrescribe un repositorio preexistente.
