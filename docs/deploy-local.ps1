<#
.SYNOPSIS
    Script de despliegue local de TranIA con base de datos y creacion asegurada de superusuario.

.DESCRIPTION
    1. Comprueba o crea el entorno virtual (.venv) con Python y dependencias necesarias.
    2. Comprueba o inicia PostgreSQL (Docker o servicio local) y garantiza la existencia de la base de datos 'trania'.
    3. Configura el archivo backend/.env si no existe.
    4. Ejecuta las migraciones de base de datos con Alembic (alembic upgrade head).
    5. Siembra el catalogo global de ejercicios (seed-exercises).
    6. Crea o verifica SIEMPRE la cuenta de Superusuario (SUPERADMIN).
    7. Inicia el servidor backend (FastAPI / Uvicorn en http://127.0.0.1:8000).
    8. Inicia el servidor frontend (React / Vite en http://localhost:5173).

.PARAMETER SuperadminEmail
    Email del superusuario (por defecto: admin@trania.local)

.PARAMETER SuperadminPassword
    Contrasena del superusuario (por defecto: I0RUMxv1d9updye5aztUOXX933Rnmux6)

.PARAMETER DbPort
    Puerto especifico de PostgreSQL si se desea forzar (por defecto: 0 = autodetecta 5432 o 5433)

.PARAMETER Lan
    Expone web y API en la red local e inicia Expo para conectarse desde un telefono con Expo Go.
#>

[CmdletBinding()]
param (
    [string]$SuperadminEmail = "admin@trania.local",
    [string]$SuperadminPassword = "I0RUMxv1d9updye5aztUOXX933Rnmux6",
    [int]$DbPort = 0,
    [switch]$NoLaunch,
    [switch]$Lan
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $PSScriptRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "       Despliegue Local de TranIA - Entorno Completo      " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Directorio raiz: $RootDir" -ForegroundColor Gray

$LanAddress = $null
if ($Lan) {
    $LanAddress = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -match '^192\.168\.|^10\.|^172\.(1[6-9]|2[0-9]|3[01])\.' -and $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Docker' } |
        Sort-Object @{ Expression = { if ($_.InterfaceAlias -match 'Wi-?Fi|Wireless|WLAN') { 0 } else { 1 } } } |
        Select-Object -First 1 -ExpandProperty IPAddress
    if (-not $LanAddress) {
        throw "No se encontro una IP IPv4 privada activa. Conecta el PC a la misma red Wi-Fi que el telefono y vuelve a intentarlo."
    }
    Write-Host "Modo Wi-Fi activado. IP de este PC: $LanAddress" -ForegroundColor Cyan
}

# -----------------------------------------------------------------------------
# 1. Python y Entorno Virtual
# -----------------------------------------------------------------------------
Write-Host "`n[1/6] Verificando entorno virtual de Python..." -ForegroundColor Yellow
$VenvDir = Join-Path $RootDir ".venv"
$Python = Join-Path $VenvDir "Scripts\python.exe"
$Alembic = Join-Path $VenvDir "Scripts\alembic.exe"

if (-not (Test-Path $Python)) {
    Write-Host "Creando entorno virtual en $VenvDir..." -ForegroundColor Gray
    python -m venv $VenvDir
}

# Verificar o instalar paquetes de desarrollo
Write-Host "Verificando dependencias de Python..." -ForegroundColor Gray
& $Python -m pip install -q -e "$RootDir\engines" -e "$RootDir\backend[dev]"

# -----------------------------------------------------------------------------
# 2. Base de Datos PostgreSQL
# -----------------------------------------------------------------------------
Write-Host "`n[2/6] Verificando base de datos PostgreSQL..." -ForegroundColor Yellow

# Script de deteccion y preparacion de base de datos
$dbInitScript = @"
import psycopg
import sys

ports = [$DbPort] if $DbPort > 0 else [5432, 5433]
connected_port = None

for port in ports:
    for user, pw in [('trania', 'trania_dev_pw'), ('postgres', 'postgres'), ('postgres', 'admin'), ('postgres', '')]:
        try:
            c = psycopg.connect(f'host=127.0.0.1 port={port} user={user} password={pw} dbname=postgres', connect_timeout=2)
            c.autocommit = True
            with c.cursor() as cur:
                cur.execute("SELECT 1 FROM pg_roles WHERE rolname='trania'")
                if not cur.fetchone():
                    cur.execute("CREATE ROLE trania WITH LOGIN PASSWORD 'trania_dev_pw' SUPERUSER CREATEDB;")
                    print(f"Rol 'trania' creado en puerto {port}")
                
                cur.execute("SELECT 1 FROM pg_database WHERE datname='trania'")
                if not cur.fetchone():
                    cur.execute("CREATE DATABASE trania OWNER trania;")
                    print(f"Base de datos 'trania' creada en puerto {port}")

                cur.execute("SELECT 1 FROM pg_database WHERE datname='trania_test_p5'")
                if not cur.fetchone():
                    cur.execute("CREATE DATABASE trania_test_p5 OWNER trania;")
            c.close()
            connected_port = port
            break
        except Exception:
            continue
    if connected_port:
        break

if connected_port:
    print(f"DB_PORT_DETECTED:{connected_port}")
    sys.exit(0)
else:
    print("NO_DB_FOUND")
    sys.exit(1)
"@

$detectedPort = 5432
$dbCheckOutput = $dbInitScript | & $Python -

if ($LASTEXITCODE -ne 0) {
    Write-Host "PostgreSQL no responde en puertos 5432 ni 5433." -ForegroundColor Yellow
    
    $hasDocker = Get-Command docker -ErrorAction SilentlyContinue
    if ($hasDocker) {
        Write-Host "Intentando iniciar contenedor PostgreSQL con Docker Compose..." -ForegroundColor Gray
        try {
            docker compose -f "$RootDir\infra\docker-compose.yml" up -d
            Start-Sleep -Seconds 3
            $detectedPort = 5433
            $dbCheckOutput = $dbInitScript | & $Python -
        } catch {
            Write-Host "Docker no pudo iniciar el contenedor." -ForegroundColor Yellow
        }
    }
}

if ($dbCheckOutput -match "DB_PORT_DETECTED:(\d+)") {
    $detectedPort = [int]$matches[1]
    Write-Host "[OK] PostgreSQL conectado correctamente en puerto $detectedPort." -ForegroundColor Green
} else {
    Write-Host "[AVISO] No se pudo auto-configurar PostgreSQL. Usando puerto $detectedPort por defecto." -ForegroundColor Yellow
}

# -----------------------------------------------------------------------------
# 3. Archivo de Entorno backend/.env
# -----------------------------------------------------------------------------
Write-Host "`n[3/6] Configurando variables de entorno (backend/.env)..." -ForegroundColor Yellow
$BackendEnv = Join-Path $RootDir "backend\.env"
$DatabaseUrl = "postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:$detectedPort/trania"

if (-not (Test-Path $BackendEnv)) {
    Write-Host "Creando backend/.env desde plantilla..." -ForegroundColor Gray
    $envContent = @"
TRANIA_ENV=development
TRANIA_DATABASE_URL=$DatabaseUrl
TRANIA_AUTH_PROVIDER=local
TRANIA_JWT_SECRET=supersecretlocalkeysupersecretlocalkey123456789
TRANIA_JWT_AUDIENCE=trania
TRANIA_ACCESS_TOKEN_MINUTES=60
TRANIA_CORS_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173"]
TRANIA_PAYMENT_PROVIDER=dev
TRANIA_APP_BASE_URL=http://localhost:5173
"@
    Set-Content -Path $BackendEnv -Value $envContent -Encoding Ascii
} else {
    $currentContent = Get-Content -Path $BackendEnv -Raw
    if ($currentContent -match "TRANIA_DATABASE_URL=.*") {
        $updatedContent = $currentContent -replace "TRANIA_DATABASE_URL=.*", "TRANIA_DATABASE_URL=$DatabaseUrl"
        Set-Content -Path $BackendEnv -Value $updatedContent -Encoding Ascii
    }
}

# -----------------------------------------------------------------------------
# 4. Migraciones y Datos Semilla
# -----------------------------------------------------------------------------
Write-Host "`n[4/6] Ejecutando migraciones Alembic y sembrando ejercicios..." -ForegroundColor Yellow
Push-Location "$RootDir\backend"
try {
    & $Alembic upgrade head
    & $Python -m app.cli seed-exercises
} finally {
    Pop-Location
}

# -----------------------------------------------------------------------------
# 5. Asegurar SIEMPRE el Superusuario
# -----------------------------------------------------------------------------
Write-Host "`n[5/6] Creando / asegurando cuenta de Superusuario..." -ForegroundColor Yellow
Push-Location "$RootDir\backend"
try {
    & $Python -m app.cli ensure-superadmin --email $SuperadminEmail --first-name "Super" --last-name "Admin" --password $SuperadminPassword
} finally {
    Pop-Location
}
Write-Host "[OK] Superusuario garantizado: $SuperadminEmail" -ForegroundColor Green

# -----------------------------------------------------------------------------
# 6. Preparacion y Despliegue de Servicios
# -----------------------------------------------------------------------------
Write-Host "`n[6/6] Preparando frontend web y arrancando servicios..." -ForegroundColor Yellow

$WebDir = Join-Path $RootDir "web"
if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
    Write-Host "Instalando paquetes npm del frontend..." -ForegroundColor Gray
    npm.cmd --prefix $WebDir install
}

$MobileDir = Join-Path $RootDir "mobile"
if ($Lan -and -not (Test-Path (Join-Path $MobileDir "node_modules"))) {
    Write-Host "Instalando paquetes npm de la app movil..." -ForegroundColor Gray
    npm.cmd --prefix $MobileDir install --install-links=false
}

$RunDir = Join-Path $RootDir ".run"
if (-not (Test-Path $RunDir)) { New-Item -ItemType Directory -Path $RunDir -Force | Out-Null }

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "         TranIA Desplegado y Listo para Usar              " -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""
if ($Lan) {
    Write-Host "  Web en el telefono: http://${LanAddress}:5173" -ForegroundColor Cyan
    Write-Host "  API desde telefono: http://${LanAddress}:8000" -ForegroundColor Cyan
    Write-Host "  Expo Go:            escanea el QR de Expo que aparecera en una ventana nueva" -ForegroundColor Cyan
} else {
    Write-Host "  Frontend Web:       http://localhost:5173" -ForegroundColor Cyan
    Write-Host "  Backend API Docs:   http://127.0.0.1:8000/docs" -ForegroundColor Cyan
}
Write-Host "  Base de datos:      $DatabaseUrl" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Credenciales de Acceso Superadministrador:" -ForegroundColor Yellow
Write-Host "     Usuario / Email:    $SuperadminEmail" -ForegroundColor White
Write-Host "     Contrasena:         $SuperadminPassword" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Green

if ($NoLaunch) {
    Write-Host "`nModo sin arranque (-NoLaunch). Puedes iniciar manualmente:" -ForegroundColor Gray
    Write-Host "  Backend: cd backend; ..\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000" -ForegroundColor Gray
    Write-Host "  Frontend: npm.cmd --prefix web run dev" -ForegroundColor Gray
    exit 0
}

Write-Host "`nIniciando servidores en segundo plano..." -ForegroundColor Gray

$apiHost = if ($Lan) { "0.0.0.0" } else { "127.0.0.1" }
$apiProcess = Start-Process -FilePath $Python -ArgumentList "-m uvicorn app.main:app --host $apiHost --port 8000 --reload" -WorkingDirectory "$RootDir\backend" -PassThru -WindowStyle Hidden
$apiProcess.Id | Out-File (Join-Path $RunDir "api.pid")
Write-Host "[OK] Servidor Backend iniciado (PID: $($apiProcess.Id))" -ForegroundColor Green

if ($Lan) {
    Write-Host "Abriendo Expo para el telefono. Asegurate de tener Expo Go instalado y estar en la misma Wi-Fi." -ForegroundColor Yellow
    $env:EXPO_PUBLIC_API_URL = "http://${LanAddress}:8000"
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "set EXPO_PUBLIC_API_URL=http://${LanAddress}:8000&& node node_modules/expo/bin/cli start --lan" -WorkingDirectory $MobileDir
    $env:VITE_API_URL = "http://${LanAddress}:8000"
}

Write-Host "[OK] Iniciando Frontend Web (Vite)..." -ForegroundColor Green
Push-Location $WebDir
try {
    if ($Lan) { npm.cmd run dev -- --host 0.0.0.0 }
    else { npm.cmd run dev }
} finally {
    Pop-Location
    if (-not $apiProcess.HasExited) {
        Stop-Process -Id $apiProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
