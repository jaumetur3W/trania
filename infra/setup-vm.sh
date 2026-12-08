#!/usr/bin/env bash
# setup-vm.sh — Configura la VM GCP para jaumetur.es + Avisa + TranIA
# Ejecutar como root o con sudo en Debian/Ubuntu 22.04+
# Uso: sudo bash setup-vm.sh

set -euo pipefail

DOMAIN="jaumetur.es"
DB_AVISA_USER="avisa_user"
DB_TRANIA_USER="trania_user"
# Cambia estas contraseñas antes de ejecutar
DB_AVISA_PASS="${DB_AVISA_PASS:-cambia_esto_avisa}"
DB_TRANIA_PASS="${DB_TRANIA_PASS:-cambia_esto_trania}"

echo "==> Actualizando paquetes..."
apt-get update -q
apt-get upgrade -y -q

# ── nginx ──────────────────────────────────────────────────────────────────────
echo "==> Instalando nginx..."
apt-get install -y -q nginx

# ── Java 21 ───────────────────────────────────────────────────────────────────
echo "==> Instalando Java 21..."
apt-get install -y -q wget apt-transport-https
wget -qO /etc/apt/keyrings/adoptium.asc \
  https://packages.adoptium.net/artifactory/api/gpg/key/public
echo "deb [signed-by=/etc/apt/keyrings/adoptium.asc] \
  https://packages.adoptium.net/artifactory/deb $(lsb_release -cs) main" \
  > /etc/apt/sources.list.d/adoptium.list
apt-get update -q
apt-get install -y -q temurin-21-jdk

# ── Python 3.12 ───────────────────────────────────────────────────────────────
echo "==> Instalando Python 3.12 (deadsnakes PPA)..."
apt-get install -y -q software-properties-common
add-apt-repository -y ppa:deadsnakes/ppa
apt-get update -q
apt-get install -y -q python3.12 python3.12-venv python3.12-distutils

# ── PostgreSQL 16 ─────────────────────────────────────────────────────────────
echo "==> Instalando PostgreSQL 16..."
apt-get install -y -q gnupg2 lsb-release
install -d /usr/share/postgresql-common/pgdg
curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] \
  https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
  > /etc/apt/sources.list.d/pgdg.list
apt-get update -q
apt-get install -y -q postgresql-16

# ── Certbot ───────────────────────────────────────────────────────────────────
echo "==> Instalando Certbot..."
apt-get install -y -q certbot python3-certbot-nginx

# ── Directorios web ───────────────────────────────────────────────────────────
echo "==> Creando directorios web..."
mkdir -p /var/www/main /var/www/avisa /var/www/trania
chown -R www-data:www-data /var/www

# ── Directorios de apps ───────────────────────────────────────────────────────
mkdir -p /opt/avisa /opt/trania/backend /opt/trania/engines

# ── Bases de datos ────────────────────────────────────────────────────────────
echo "==> Creando bases de datos..."
sudo -u postgres psql <<SQL
CREATE USER ${DB_AVISA_USER} WITH PASSWORD '${DB_AVISA_PASS}';
CREATE DATABASE avisa_db OWNER ${DB_AVISA_USER};

CREATE USER ${DB_TRANIA_USER} WITH PASSWORD '${DB_TRANIA_PASS}';
CREATE DATABASE trania OWNER ${DB_TRANIA_USER};
SQL

# ── Entorno virtual TranIA ────────────────────────────────────────────────────
echo "==> Creando entorno virtual TranIA..."
python3.12 -m venv /opt/trania/.venv

# ── nginx config ──────────────────────────────────────────────────────────────
echo "==> Configurando nginx..."
cat > /etc/nginx/sites-available/${DOMAIN} <<'NGINX'
server {
    listen 80;
    server_name jaumetur.es www.jaumetur.es;

    # jaumetur.es — Astro estático
    location / {
        root /var/www/main;
        try_files $uri $uri/ /index.html;
        expires 1h;
        add_header Cache-Control "public";
    }

    # Avisa PWA — Angular estático
    location /avisa {
        alias /var/www/avisa;
        try_files $uri $uri/ /avisa/index.html;
        expires 1h;
        add_header Cache-Control "public";
    }

    # Avisa API — Spring Boot :8080
    location /avisa/api/ {
        proxy_pass         http://localhost:8080/api/;
        proxy_http_version 1.1;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }

    # TranIA PWA — React estático
    location /trania {
        alias /var/www/trania;
        try_files $uri $uri/ /trania/index.html;
        expires 1h;
        add_header Cache-Control "public";
    }

    # TranIA API — FastAPI :8000. Las rutas de FastAPI NO llevan /api (/auth/login, /members…): nginx quita
    # «/trania/api/» al reenviar (proxy_pass con «/» final). TRANIA_ROOT_PATH=/trania/api en /opt/trania/.env
    # hace que Swagger (si se activa) pida /trania/api/openapi.json.
    location /trania/api/ {
        proxy_pass         http://127.0.0.1:8000/;
        proxy_http_version 1.1;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
NGINX

ln -sf /etc/nginx/sites-available/${DOMAIN} /etc/nginx/sites-enabled/${DOMAIN}
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

# ── Systemd: Avisa backend ────────────────────────────────────────────────────
echo "==> Creando servicio systemd avisa..."
cat > /etc/systemd/system/avisa.service <<'SERVICE'
[Unit]
Description=Avisa Backend (Spring Boot)
After=network.target postgresql.service

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/opt/avisa
ExecStart=/usr/bin/java -jar /opt/avisa/avisa.jar
Restart=on-failure
RestartSec=10
EnvironmentFile=/opt/avisa/.env

[Install]
WantedBy=multi-user.target
SERVICE

# ── Systemd: TranIA backend ───────────────────────────────────────────────────
echo "==> Creando servicio systemd trania..."
cat > /etc/systemd/system/trania.service <<'SERVICE'
[Unit]
Description=TranIA Backend (FastAPI)
After=network.target postgresql.service

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/opt/trania/backend
ExecStart=/opt/trania/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=10
EnvironmentFile=/opt/trania/.env

[Install]
WantedBy=multi-user.target
SERVICE

systemctl daemon-reload
systemctl enable avisa trania

# ── Archivos .env de ejemplo ──────────────────────────────────────────────────
cat > /opt/avisa/.env <<ENV
SPRING_DATASOURCE_PASSWORD=cambia_esto_avisa
AVISA_JWT_SECRET=genera_un_secreto_largo_aqui
AVISA_ADMIN_PASSWORD=cambia_esto_admin
SPRING_MAIL_PASSWORD=password_gmail_app
AVISA_CORS_ORIGENS=https://jaumetur.es
AVISA_IMATGES_EMMAGATZEMATGE=disc
AVISA_IMATGES_DIRECTORI=/opt/avisa/imatges
ENV

cat > /opt/trania/.env <<ENV
# staging o production (en development/test no se exige el secreto JWT y /docs queda abierto)
TRANIA_ENV=production
TRANIA_DATABASE_URL=postgresql+psycopg://trania_user:cambia_esto_trania@localhost:5432/trania
# Obligatorio (>=32 caracteres): python3 -c "import secrets; print(secrets.token_urlsafe(48))"
TRANIA_JWT_SECRET=genera_un_secreto_largo_aqui
TRANIA_ROOT_PATH=/trania/api
# Pagos: "dev" está prohibido en producción; ver backend/.env.example (Stripe, SMTP, CORS, TRANIA_APP_BASE_URL)
# Swagger cerrado por defecto fuera de desarrollo; para una demo: TRANIA_ENABLE_DOCS=true
ENV

echo ""
echo "✓ Setup completado. Próximos pasos:"
echo "  1. Edita /opt/avisa/.env y /opt/trania/.env con los valores reales"
echo "  2. Instala pip deps de TranIA: /opt/trania/.venv/bin/pip install -e /opt/trania/backend"
echo "  3. Obtén SSL: certbot --nginx -d jaumetur.es -d www.jaumetur.es"
echo "  4. Apunta el DNS de jaumetur.es a esta IP: $(curl -s ifconfig.me)"
