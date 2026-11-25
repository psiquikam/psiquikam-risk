[CmdletBinding()]
param(
    [string]$BundlePath = (Join-Path $PSScriptRoot '..\Psiquikam_Risk_git_bundle_v0.5.1.bundle'),
    [string]$RepositoryFullName = 'psiquikam/psiquikam-risk',
    [switch]$Public
)

$ErrorActionPreference = 'Stop'

function Assert-Command([string]$Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "No se encontró '$Name'. Instale Git y GitHub CLI antes de continuar."
    }
}

Assert-Command 'git'
Assert-Command 'gh'

if (-not (Test-Path -LiteralPath $BundlePath -PathType Leaf)) {
    throw "No se encontró el Git Bundle: $BundlePath. Pase -BundlePath con la ruta correcta."
}

$authOutput = & gh auth status 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "GitHub CLI no tiene una sesión autenticada. Ejecute 'gh auth login'. Detalle: $authOutput"
}

if ($RepositoryFullName -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
    throw 'RepositoryFullName debe tener el formato propietario/repositorio.'
}

$existing = & gh repo view $RepositoryFullName --json name 2>$null
if ($LASTEXITCODE -eq 0) {
    throw "El repositorio $RepositoryFullName ya existe. No se sobrescribió ni se modificó. Revise el remoto antes de publicar."
}

$worktree = Join-Path ([System.IO.Path]::GetTempPath()) ("psiquikam-risk-publish-" + [guid]::NewGuid().ToString('N'))
try {
    & git clone --branch main --single-branch $BundlePath $worktree
    if ($LASTEXITCODE -ne 0) { throw 'No fue posible clonar el Git Bundle.' }
    & git -C $worktree remote remove origin
    if ($LASTEXITCODE -ne 0) { throw 'No fue posible retirar el origen local del Git Bundle antes de configurar GitHub.' }

    $visibility = if ($Public) { '--public' } else { '--private' }
    & gh repo create $RepositoryFullName $visibility --source $worktree --remote origin --push --description 'Psiquikam Risk: plataforma personal de registro y seguimiento de información cardiovascular.'
    if ($LASTEXITCODE -ne 0) { throw 'GitHub CLI no pudo crear el repositorio o publicar la rama main.' }

    $published = & gh repo view $RepositoryFullName --json name,url,visibility,defaultBranchRef
    if ($LASTEXITCODE -ne 0) { throw 'No fue posible verificar el repositorio después de la publicación.' }
    Write-Host 'Repositorio creado y rama main publicada:' -ForegroundColor Green
    Write-Host $published
}
finally {
    if (Test-Path -LiteralPath $worktree) {
        Remove-Item -LiteralPath $worktree -Recurse -Force
    }
}
