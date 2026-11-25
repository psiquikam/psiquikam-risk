[CmdletBinding()]
param(
    [int]$StartupTimeoutSeconds = 240
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location $RepoRoot
try {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker CLI no está instalado o no está en PATH.'
    }
    & docker compose version
    if ($LASTEXITCODE -ne 0) { throw 'Se requiere Docker Compose v2.' }

    $envPath = Join-Path $RepoRoot '.env'
    $createdEnv = -not (Test-Path -LiteralPath $envPath)
    if ($createdEnv) {
        Copy-Item (Join-Path $RepoRoot '.env.example') $envPath
    }

    $envText = Get-Content -LiteralPath $envPath -Raw
    if ($envText -match 'APP_ENV=production|ALLOW_SYNTHETIC_HEALTH_DATA=false') {
        throw 'La configuración no corresponde al entorno local de datos sintéticos.'
    }

    function New-Secret {
        $bytes = New-Object byte[] 48
        $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
    }
    function Set-EnvValue([string]$Text, [string]$Key, [string]$Value) {
        $pattern = '(?m)^' + [regex]::Escape($Key) + '=.*$'
        if ($Text -match $pattern) { return [regex]::Replace($Text, $pattern, ($Key + '=' + $Value)) }
        return $Text.TrimEnd() + "`r`n$Key=$Value`r`n"
    }

    if ($createdEnv) {
        $appSecret = New-Secret
        $jwtSecret = New-Secret
        $adminPassword = New-Secret
        $appPassword = New-Secret
        $envText = Set-EnvValue $envText 'APP_SECRET_KEY' $appSecret
        $envText = Set-EnvValue $envText 'JWT_SECRET_KEY' $jwtSecret
        $envText = Set-EnvValue $envText 'POSTGRES_ADMIN_PASSWORD' $adminPassword
        $envText = Set-EnvValue $envText 'APP_DB_PASSWORD' $appPassword
        $envText = Set-EnvValue $envText 'DATABASE_URL' ("postgresql+psycopg://psiquikam_app:{0}@db:5432/psiquikam_risk" -f $appPassword)
        [System.IO.File]::WriteAllText($envPath, $envText, (New-Object System.Text.UTF8Encoding($false)))
    } else {
        if ($envText -match 'change-this|local_pg_admin_password_change|local_app_db_password_change') {
            throw 'El archivo .env existente conserva secretos de ejemplo. Realice una copia de seguridad y configure secretos locales nuevos antes de ejecutar.'
        }
    }

    & docker compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'La configuración Docker Compose no es válida.' }

    & docker compose up --build -d
    if ($LASTEXITCODE -ne 0) { throw 'No fue posible iniciar los servicios.' }

    $deadline = (Get-Date).AddSeconds($StartupTimeoutSeconds)
    $ready = $false
    while ((Get-Date) -lt $deadline) {
        try {
            $health = Invoke-RestMethod -Uri 'http://localhost:8080/health/ready' -TimeoutSec 5
            if ($health.status -eq 'ready' -and $health.database -eq 'ok') { $ready = $true; break }
        } catch { Start-Sleep -Seconds 4 }
    }
    if (-not $ready) {
        & docker compose ps
        & docker compose logs --tail=120 backend db redis frontend
        throw 'La API no alcanzó estado ready dentro del tiempo establecido.'
    }

    $home = Invoke-WebRequest -Uri 'http://localhost:8080/' -TimeoutSec 10
    if ($home.StatusCode -ne 200) { throw 'La interfaz web no respondió HTTP 200.' }

    Write-Host 'Verificación local completada:' -ForegroundColor Green
    Write-Host '  Aplicación: http://localhost:8080'
    Write-Host '  API readiness: http://localhost:8080/health/ready'
    Write-Host '  Mailpit: http://localhost:8025'
    Write-Host '  Solo datos sintéticos; no introducir datos de salud reales.' -ForegroundColor Yellow
    Write-Host 'Para detener los servicios: docker compose down'
}
finally {
    Pop-Location
}
