#!/usr/bin/env bash
# ==============================================================================
# TranIA — Script de Instalación y Puesta en Marcha de Ollama (Linux / Cloud GPU)
# Descarga e inicia Ollama con el modelo soberano de pesos abiertos:
# Qwen 2.5 7B Instruct
# ==============================================================================

set -euo pipefail

MODEL_NAME="${1:-qwen2.5:7b-instruct}"
PORT="${2:-11434}"

echo "========================================================================"
echo " TRANIA AI — INSTALACIÓN Y CONFIGURACIÓN DE OLLAMA (LINUX / STAGING)"
echo " Modelo: ${MODEL_NAME} | Puerto: ${PORT}"
echo "========================================================================"

# 1. Comprobar instalación de Ollama
if ! command -v ollama &> /dev/null; then
    echo -e "\n[1/3] Instalando Ollama vía script oficial..."
    curl -fsSL https://ollama.ai/install.sh | sh
else
    echo -e "\n[1/3] Ollama ya está instalado en el sistema ($(which ollama))."
fi

# 2. Iniciar servicio si no está corriendo
echo -e "\n[2/3] Verificando servicio Ollama en http://127.0.0.1:${PORT}..."
if ! curl -sf "http://127.0.0.1:${PORT}/api/version" > /dev/null 2>&1; then
    echo "  Iniciando servicio de fondo 'ollama serve'..."
    nohup ollama serve > /tmp/ollama.log 2>&1 &
    sleep 4
fi

# 3. Descargar el modelo
echo -e "\n[3/3] Descargando pesos del modelo '${MODEL_NAME}'..."
ollama pull "${MODEL_NAME}"

echo "========================================================================"
echo " ✅ MODELO OLLAMA '${MODEL_NAME}' LISTO PARA TRANIA"
echo " Backend URL: http://127.0.0.1:${PORT}"
echo "========================================================================"
