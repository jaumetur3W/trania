"""Prueba real de escritura y lectura de registros a través de los endpoints de FastAPI."""

import json
import urllib.request
import urllib.error
import urllib.parse
import sys

BASE_URL = "http://127.0.0.1:8000"

def do_request(method: str, path: str, token: str = None, data: dict = None):
    url = f"{BASE_URL}{path}"
    headers = {
        "Origin": "http://localhost:5173",
        "Content-Type": "application/json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    
    body = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            content = resp.read().decode("utf-8")
            return resp.status, json.loads(content) if content else {}
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(err_body)
        except Exception:
            parsed = {"raw": err_body}
        return exc.code, parsed
    except Exception as exc:
        return 0, {"error": str(exc)}

def main():
    print("=" * 70)
    print("TRANIA — PRUEBA REAL DE ESCRITURA Y LECTURA (CRUD ENDPOINTS)")
    print("=" * 70)

    # 1. Login Superadmin
    login_data = urllib.parse.urlencode({
        "username": "admin@trania.local",
        "password": "I0RUMxv1d9updye5aztUOXX933Rnmux6",
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE_URL}/auth/login",
        data=login_data,
        headers={"Content-Type": "application/x-www-form-urlencoded", "Origin": "http://localhost:5173"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req) as resp:
            token_resp = json.loads(resp.read().decode("utf-8"))
            token = token_resp["access_token"]
            print("1. [LOGIN OK] Token obtenido para admin@trania.local")
    except Exception as exc:
        print("1. [LOGIN ERROR]", exc)
        return

    # 2. ESCRITURA: Crear un gimnasio seguro de prueba
    gym_payload = {
        "name": "Gym Diagnostico Real",
        "city": "Madrid",
        "admin_password": "DiagAdminPass123!",
        "additional_rooms": 1,
        "pulleys": 1,
        "benches": 1,
        "barbells": 1,
        "dumbbells": 1,
        "machines": 1,
        "accessories": 1,
    }
    code, gym = do_request("POST", "/gyms", token=token, data=gym_payload)
    print(f"2. [POST /gyms] Status: {code}")
    if code != 201 and code != 200:
        print("   Detalle error:", gym)
        return
    gym_id = gym["id"]
    print(f"   -> Gimnasio creado: ID {gym_id} (slug: {gym['slug']})")

    # 3. LECTURA: Leer el gimnasio creado
    code, fetched_gym = do_request("GET", f"/gyms/{gym_id}", token=token)
    print(f"3. [GET /gyms/{gym_id}] Status: {code} | Nombre: {fetched_gym.get('name')}")

    # 4. ACTUALIZACIÓN (PATCH): Modificar nombre
    code, patched_gym = do_request("PATCH", f"/gyms/{gym_id}", token=token, data={"name": "Gym Diag Modificado"})
    print(f"4. [PATCH /gyms/{gym_id}] Status: {code} | Nuevo Nombre: {patched_gym.get('name')}")

    # 5. ESCRITURA: Crear socio (POST /members)
    member_payload = {
        "first_name": "Juan",
        "last_name": "Perez",
        "email": f"juan.perez.{gym['slug']}@trania.net",
        "phone": "+34600112233",
    }
    code, member = do_request("POST", f"/members?gym_id={gym_id}", token=token, data=member_payload)
    print(f"5. [POST /members] Status: {code}")
    if code not in [200, 201]:
        print("   Detalle error:", member)
    else:
        member_id = member["id"]
        print(f"   -> Socio creado: ID {member_id} | Código acceso: {member.get('access_code')}")

        # 6. LECTURA: Listar socios
        code, members_list = do_request("GET", f"/members?gym_id={gym_id}", token=token)
        print(f"6. [GET /members] Status: {code} | Total socios en gym: {len(members_list) if isinstance(members_list, list) else 'N/A'}")

    # 7. ESCRITURA: Crear usuario socio con mensualidad automática
    uwm_payload = {
        "email": f"usuario.socio.{gym['slug']}@trania.net",
        "password": "PasswordSocio123!",
        "first_name": "Carlos",
        "last_name": "Gomez",
        "phone": "+34611223344",
        "membership_type": "standard",
        "monthly_fee": 39.99,
    }
    code, uwm = do_request("POST", f"/members/user-with-membership?gym_id={gym_id}", token=token, data=uwm_payload)
    print(f"7. [POST /members/user-with-membership] Status: {code}")
    if code not in [200, 201]:
        print("   Detalle error:", uwm)
    else:
        print(f"   -> Usuario socio creado: ID {uwm.get('user', {}).get('id')} | Member ID: {uwm.get('member', {}).get('id')}")

    # 8. ESCRITURA PUT (Medidas corporales del socio)
    # Iniciamos sesión como el socio recién creado
    u_data = urllib.parse.urlencode({
        "username": f"usuario.socio.{gym['slug']}@trania.net",
        "password": "PasswordSocio123!",
    }).encode("utf-8")
    req_u = urllib.request.Request(
        f"{BASE_URL}/auth/login",
        data=u_data,
        headers={"Content-Type": "application/x-www-form-urlencoded", "Origin": "http://localhost:5173"},
        method="POST",
    )
    with urllib.request.urlopen(req_u) as resp_u:
        socio_token = json.loads(resp_u.read().decode("utf-8"))["access_token"]

    body_payload = {
        "weight_kg": 75.5,
        "waist_cm": 82.0,
        "hip_cm": 95.0,
        "neck_cm": 38.0,
        "body_fat_pct": 16.5,
    }
    code, m_resp = do_request("PUT", "/me/measurements", token=socio_token, data=body_payload)
    print(f"8. [PUT /me/measurements] Status: {code} (esperado 200/201)")
    if code not in [200, 201]:
        print("   Detalle error:", m_resp)

    # 9. Limpieza segura del registro de prueba para no dejar datos espurios
    code, del_resp = do_request("DELETE", f"/gyms/{gym_id}", token=token)
    print(f"9. [LIMPIEZA DELETE /gyms/{gym_id}] Status: {code} (gym de prueba eliminado limpiamente)")

if __name__ == "__main__":
    main()
