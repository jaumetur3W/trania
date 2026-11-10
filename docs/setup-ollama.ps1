# ==============================================================================
# TranIA — Script de Instalación y Puesta en Marcha de Ollama (Windows)
# Descarga e inicia Ollama con el modelo soberano de pesos abiertos:
# Qwen 2.5 7B Instruct
# ==============================================================================

[CmdletBinding()]
param(
    [string]$ModelName = "qwen2.5:7b-instruct",
    [int]$Port = 11434
)

$ErrorActionPreference = "Stop"

Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host " TRANIA AI — INSTALACIÓN Y CONFIGURACIÓN LOCAL DE OLLAMA" -ForegroundColor Cyan
Write-Host " Modelo: $ModelName | Puerto: $Port" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Cyan

# 1. Comprobar si ollama ya existe en PATH o en AppData
$ollamaCmd = Get-Command "ollama" -ErrorAction SilentlyContinue
$ollamaExe = if ($ollamaCmd) { $ollamaCmd.Source } else { "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" }

if (-not (Test-Path $ollamaExe)) {
    Write-Host "`n[1/3] Descargando e instalando Ollama para Windows..." -ForegroundColor Yellow
    $installerUrl = "https://ollama.ai/download/OllamaSetup.exe"
    $installerPath = "$env:TEMP\OllamaSetup.exe"

    Invoke-WebRequest -Uri $installerUrl -OutFile $installerPath -UseBasicParsing
    Write-Host "  Instalador descargado en $installerPath. Ejecutando instalación silenciosa..." -ForegroundColor Gray
    Start-Process -FilePath $installerPath -ArgumentList "/silent" -Wait

    # Actualizar PATH para la sesión actual
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
} else {
    Write-Host "`n[1/3] Ollama ya está instalado en: $ollamaExe" -ForegroundColor Green
}

# 2. Comprobar si el servicio está corriendo en el puerto 11434
Write-Host "`n[2/3] Verificando servicio Ollama en http://127.0.0.1:$Port..." -ForegroundColor Yellow
$isRunning = $false
try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/version" -TimeoutSec 3 -ErrorAction Stop
    $isRunning = $true
    Write-Host "  Servidor Ollama activo (Versión: $($res.version))." -ForegroundColor Green
} catch {
    Write-Host "  Iniciando servicio de fondo 'ollama serve'..." -ForegroundColor Gray
    Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 4
}

# 3. Descargar pesos abiertos del modelo Qwen 2.5 7B Instruct
Write-Host "`n[3/3] Descargando pesos del modelo '$ModelName' (aproximadamente 4.7 GB)..." -ForegroundColor Yellow
Write-Host "  Este proceso puede tardar varios minutos dependiendo de la conexión." -ForegroundColor Gray

& ollama pull $ModelName

Write-Host "`n========================================================================" -ForegroundColor Green
Write-Host " ✅ MODELO OLLAMA '$ModelName' LISTO PARA TRANIA" -ForegroundColor Green
Write-Host " El backend de TranIA ya puede conectarse a http://127.0.0.1:$Port" -ForegroundColor Green
Write-Host " Puedes verificar el estado ejecutando:" -ForegroundColor Gray
Write-Host "   python backend/scripts/validate_ollama.py" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Green
