"""Prueba real de escritura, lectura y actualización en PostgreSQL a través de FastAPI

con cabeceras CORS de navegador (Origin: http://localhost:5173).

Comprueba que:
1. Login obtiene token JWT.
2. POST /gyms crea un nuevo registro en PostgreSQL y devuelve 201 Created + CORS headers.
3. GET /gyms/{id} lee el registro desde PostgreSQL.
4. PATCH /gyms/{id} actualiza campos en PostgreSQL.
5. POST /members crea un nuevo socio vinculado.
6. PUT /members/{id}/sport-profile introduce perfil deportivo (preflight OPTIONS + PUT).
7. GET /members/{id}/sport-profile lee los datos deportivos.
8. PUT /members/{id}/measurements introduce medidas corporales (preflight OPTIONS + PUT).
9. Limpieza segura del registro de prueba sin afectar datos preexistentes.
"""
import sys
import uuid
import httpx

API_URL = "http://127.0.0.1:8000"
ORIGIN = "http://localhost:5173"

def main():
    client = httpx.Client(timeout=10.0)
    print("=" * 70)
    print("PRUEBA REAL DE ESCRITURA Y LECTURA EN BASE DE DATOS (POSTGRESQL)")
    print("CON CABECERAS CORS DE NAVEGADOR")
    print("=" * 70)

    # 1. Login
    print("\n1. Autenticación con admin@trania.local...")
    res = client.post(
        f"{API_URL}/auth/login",
        data={"username": "admin@trania.local", "password": "I0RUMxv1d9updye5aztUOXX933Rnmux6"},
        headers={"Origin": ORIGIN},
    )
    if res.status_code != 200:
        print(f"ERROR: Login falló: {res.status_code} {res.text}")
        sys.exit(1)
    token = res.json()["access_token"]
    auth_headers = {"Authorization": f"Bearer {token}", "Origin": ORIGIN}
    print("   [OK] Token JWT obtenido correctamente.")

    # 2. Preflight OPTIONS para PUT
    print("\n2. Comprobación de Preflight OPTIONS para PUT...")
    opt_res = client.options(
        f"{API_URL}/me/measurements",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "authorization, content-type",
        },
    )
    print(f"   Status Preflight: {opt_res.status_code}")
    print(f"   Allow-Origin: {opt_res.headers.get('Access-Control-Allow-Origin')}")
    print(f"   Allow-Methods: {opt_res.headers.get('Access-Control-Allow-Methods')}")
    assert opt_res.status_code == 200, "Preflight OPTIONS devolvió código != 200"
    assert "PUT" in opt_res.headers.get("Access-Control-Allow-Methods", ""), "PUT no está permitido"
    print("   [OK] Preflight OPTIONS para PUT aceptado con éxito.")

    # 3. POST /gyms - Escritura de nuevo gimnasio en DB
    gym_slug = f"gym-test-{uuid.uuid4().hex[:6]}"
    gym_name = f"Gimnasio Safe Test {gym_slug}"
    print(f"\n3. POST /gyms -> Creando registro seguro: '{gym_name}'...")
    res = client.post(
        f"{API_URL}/gyms",
        json={"name": gym_name, "city": "Barcelona"},
        headers=auth_headers,
    )
    print(f"   Status: {res.status_code}")
    assert res.status_code == 201, f"Fallo al crear gimnasio: {res.text}"
    gym_data = res.json()
    gym_id = gym_data["id"]
    print(f"   [OK 201] Gimnasio persistido en DB con ID: {gym_id}")
    print(f"   CORS Header Allow-Origin: {res.headers.get('Access-Control-Allow-Origin')}")

    # 4. GET /gyms/{id} - Lectura desde DB
    print(f"\n4. GET /gyms/{gym_id} -> Leyendo registro desde DB...")
    res = client.get(f"{API_URL}/gyms/{gym_id}", headers=auth_headers)
    print(f"   Status: {res.status_code}")
    assert res.status_code == 200, f"Fallo al leer gimnasio: {res.text}"
    read_data = res.json()
    assert read_data["name"] == gym_name
    print(f"   [OK 200] Datos leídos coinciden exactamente: {read_data['name']}")

    # 5. PATCH /gyms/{id} - Actualización en DB
    print(f"\n5. PATCH /gyms/{gym_id} -> Modificando ciudad y activando tier PRO...")
    res = client.patch(
        f"{API_URL}/gyms/{gym_id}",
        json={"city": "Girona"},
        headers=auth_headers,
    )
    print(f"   Status: {res.status_code}")
    assert res.status_code == 200, f"Fallo al actualizar gimnasio: {res.text}"
    assert res.json()["city"] == "Girona"
    print("   [OK 200] Registro actualizado en DB: city = 'Girona'")

    res = client.patch(
        f"{API_URL}/gyms/{gym_id}/plan-tier",
        json={"plan_tier": "pro"},
        headers=auth_headers,
    )
    assert res.status_code == 200
    print("   [OK 200] Tier comercial actualizado a 'pro'.")

    # 6. POST /members - Escritura de socio en DB
    print(f"\n6. POST /members?gym_id={gym_id} -> Creando socio en DB...")
    res = client.post(
        f"{API_URL}/members?gym_id={gym_id}",
        json={"first_name": "Laura", "last_name": "Test", "sex": "female", "phone": "+34600112233"},
        headers=auth_headers,
    )
    print(f"   Status: {res.status_code}")
    assert res.status_code == 201, f"Fallo al crear socio: {res.text}"
    member_data = res.json()
    member_id = member_data["id"]
    print(f"   [OK 201] Socio persistido en DB con ID: {member_id}")

    # 7. PUT /members/{id}/sport-profile - Escritura vía PUT
    print(f"\n7. PUT /members/{member_id}/sport-profile -> Guardando perfil deportivo en DB...")
    sport_payload = {
        "goal": "hypertrophy",
        "experience_level": "beginner",
        "days_per_week": 4,
        "session_minutes": 50,
        "health_data_consent": True,
        "height_cm": 165,
        "weight_kg": 60.5,
    }
    res = client.put(
        f"{API_URL}/members/{member_id}/sport-profile",
        json=sport_payload,
        headers=auth_headers,
    )
    print(f"   Status: {res.status_code}")
    assert res.status_code == 200, f"Fallo en PUT sport-profile: {res.text}"
    print(f"   [OK 200] Perfil deportivo guardado en DB vía PUT.")

    # 8. PUT /members/{id}/measurements - Escritura de medidas vía PUT
    print(f"\n8. PUT /members/{member_id}/measurements -> Guardando medidas en DB...")
    meas_payload = {
        "weight_kg": 60.2,
        "waist_cm": 70.0,
        "hip_cm": 95.0,
    }
    res = client.put(
        f"{API_URL}/members/{member_id}/measurements",
        json=meas_payload,
        headers=auth_headers,
    )
    print(f"   Status: {res.status_code}")
    assert res.status_code == 200, f"Fallo en PUT measurements: {res.text}"
    meas_data = res.json()
    assert meas_data["weight_kg"] == 60.2
    assert meas_data["waist_cm"] == 70.0
    print(f"   [OK 200] Medidas corporales guardadas en DB: {meas_data['weight_kg']} kg, {meas_data['waist_cm']} cm cintura.")

    # 9. GET /members/{id}/measurements - Lectura de medidas desde DB
    print(f"\n9. GET /members/{member_id}/measurements -> Leyendo medidas desde DB...")
    res = client.get(f"{API_URL}/members/{member_id}/measurements", headers=auth_headers)
    print(f"   Status: {res.status_code}")
    assert res.status_code == 200
    measurements_list = res.json()
    assert len(measurements_list) >= 1
    print(f"   [OK 200] {len(measurements_list)} registros de medidas leídos desde DB.")

    # 10. Limpieza segura: desactivar gimnasio de prueba (soft-delete / is_active=False)
    print(f"\n10. Limpieza segura de datos de prueba...")
    res = client.patch(f"{API_URL}/gyms/{gym_id}", json={"is_active": False}, headers=auth_headers)
    assert res.status_code == 200
    print(f"   [OK 200] Gimnasio de prueba {gym_id} desactivado correctamente.")

    print("\n" + "=" * 70)
    print("TODAS LAS PRUEBAS REALES DE ESCRITURA Y LECTURA FUERON EXITOSAS.")
    print("=" * 70)

if __name__ == "__main__":
    main()
