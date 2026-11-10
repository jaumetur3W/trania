# 🚀 Despliegue Local de TranIA

Esta guía detalla el funcionamiento del script de despliegue local automatizado de **TranIA**, ubicado en el directorio [`/docs`](file:///c:/Users/User/Desktop/jaumetur3W/trania/docs).

---

## 📋 Resumen del Script

Se proporcionan tres alternativas según cómo prefieras ejecutarlo:
1. **Lanzador directo Windows (sin problemas de permisos):** [`docs/deploy-local.bat`](file:///c:/Users/User/Desktop/jaumetur3W/trania/docs/deploy-local.bat)
2. **Windows PowerShell:** [`docs/deploy-local.ps1`](file:///c:/Users/User/Desktop/jaumetur3W/trania/docs/deploy-local.ps1)
3. **Bash (Linux / macOS / WSL / Git Bash):** [`docs/deploy-local.sh`](file:///c:/Users/User/Desktop/jaumetur3W/trania/docs/deploy-local.sh)

Ambos scripts realizan de forma automatizada e idempotente todo el flujo necesario para poner en marcha el proyecto:
- **Entorno virtual Python:** Crea o valida el `.venv` e instala las dependencias de `engines/` y `backend[dev]`.
- **Base de datos PostgreSQL:** Detecta automáticamente PostgreSQL en los puertos `5432` o `5433` (o arranca contenedor Docker si es necesario) y garantiza la existencia del rol `trania` y la base de datos `trania`.
- **Variables de entorno:** Crea o ajusta `backend/.env` con la cadena de conexión correspondiente y el secreto JWT.
- **Migraciones Alembic:** Aplica todas las migraciones pendientes del esquema (`alembic upgrade head`).
- **Catálogo de ejercicios:** Siembra el catálogo global (`seed-exercises`).
- **Superusuario garantizado:** Crea o actualiza **siempre** la cuenta de `SUPERADMIN` (`ensure-superadmin`) para asegurar el acceso sin importar cuántas veces se ejecute el script.
- **Frontend y servidores:** Instala paquetes npm si faltan e inicia la API de FastAPI y la interfaz web en React / Vite.

---

## 💻 Ejecución Rápida

### En Windows (Recomendado)

**Opción A: Ejecutando el lanzador directo `.bat`** (no requiere cambiar la política de ejecución de PowerShell):
```cmd
.\docs\deploy-local.bat
```

Para usar TranIA también desde un teléfono conectado a la misma Wi-Fi, ejecuta:

```cmd
.\docs\deploy-wifi.bat
```

El modo Wi-Fi detecta la IP privada del PC, expone la API y la web en la red local, y abre Expo en modo LAN para conectar la app móvil. Instala **Expo Go** en el teléfono, escanea el QR que aparece en la ventana de Expo y acepta en el Firewall de Windows el acceso a redes privadas si lo solicita. Para la web, abre en el móvil la dirección `http://<IP-del-PC>:5173` que muestra el script. Ambos dispositivos deben seguir en la misma Wi-Fi; una red de invitados puede impedir que se vean.

El modo Wi-Fi acepta los mismos parámetros del script normal, incluido `-NoLaunch` para preparar sin iniciar los servidores.

**Opción B: Con PowerShell omitiendo la directiva de ejecución:**
```powershell
powershell -ExecutionPolicy Bypass -File .\docs\deploy-local.ps1
```

> **Parámetros opcionales:**
> - `-NoLaunch`: Prepara y migra la base de datos y el superusuario sin arrancar los servidores en primer plano.
> - `-SuperadminEmail "admin@trania.local"`: Especifica un email personalizado para el superusuario.
> - `-SuperadminPassword "TuClaveSegura123"`: Especifica una contraseña personalizada.

Ejemplo solo para preparar la base de datos y superusuario:
```powershell
.\docs\deploy-local.ps1 -NoLaunch
```

---

### En Linux / macOS / WSL / Git Bash

```bash
chmod +x ./docs/deploy-local.sh
./docs/deploy-local.sh
```

> **Parámetros opcionales:**
> - `./docs/deploy-local.sh --no-launch`: Prepara la BD y superusuario sin arrancar servidores.
> - Variables de entorno: `TRANIA_SUPERADMIN_EMAIL` y `TRANIA_SUPERADMIN_PASSWORD`.

---

## 🔑 Credenciales por Defecto del Superusuario

| Campo | Valor por defecto |
|---|---|
| **Email** | `admin@trania.local` |
| **Contraseña** | `I0RUMxv1d9updye5aztUOXX933Rnmux6` |
| **Rol** | `SUPERADMIN` (Acceso completo a todos los gimnasios y plataforma) |

*(Nota: En modo desarrollo local, la pantalla de inicio de sesión de la web incluye un botón directo de acceso rápido que precarga estas credenciales automáticamente).*

---

## 🌐 URLs de Acceso

- **Aplicación Web:** [http://localhost:5173](http://localhost:5173)
- **Documentación Swagger / API:** [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- **Base de datos:** `postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:5432/trania` (o puerto `5433` si se utiliza Docker).
