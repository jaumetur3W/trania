def test_cors_preflight_allows_put_method(client):
    """Verifica que el método PUT está explícitamente admitido en el preflight CORS,
    evitando el error 'Disallowed CORS method' / 'Failed to fetch' en el navegador.
    """
    res = client.options(
        "/me/measurements",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "authorization, content-type",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
    allowed_methods = res.headers.get("access-control-allow-methods", "")
    assert "PUT" in allowed_methods or allowed_methods == "*"


def test_cors_preflight_allows_dynamic_and_preview_ports(client):
    """Verifica que puertos dinámicos de desarrollo (5174, 5175, 4173, 8081)
    son admitidos correctamente y no devuelven 400 Disallowed CORS origin.
    """
    origins_to_test = [
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://localhost:4173",
        "http://localhost:8081",
        "http://localhost:3000",
    ]
    for origin in origins_to_test:
        res = client.options(
            "/me/recovery",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "PUT",
                "Access-Control-Request-Headers": "authorization, content-type",
            },
        )
        assert res.status_code == 200, f"Fallo CORS para origen {origin}: {res.status_code}"
        assert res.headers.get("access-control-allow-origin") == origin


def test_cors_preflight_allows_all_request_headers(client):
    """Verifica que cabeceras personalizadas o del navegador (Accept, X-Gym-Id, etc.)
    no son rechazadas en el preflight.
    """
    res = client.options(
        "/gyms",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization, content-type, accept, x-requested-with, x-gym-id",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_cors_rejects_unauthorized_external_origin(client):
    """Verifica que dominios externos no autorizados son rechazados por CORS."""
    res = client.options(
        "/me/measurements",
        headers={
            "Origin": "https://attacker-site.com",
            "Access-Control-Request-Method": "PUT",
        },
    )
    assert res.status_code == 400 or "access-control-allow-origin" not in res.headers


def test_real_put_measurements_with_cors_origin(client, world):
    """Verifica que una petición PUT real con cabecera Origin (como la que envía el navegador)
    guarda en base de datos correctamente y devuelve las cabeceras CORS de respuesta.
    """
    h_member = world.h["member"]
    profile = {
        "goal": "fat_loss",
        "experience_level": "intermediate",
        "days_per_week": 3,
        "session_minutes": 60,
        "health_data_consent": True,
        "height_cm": 178,
        "weight_kg": 75,
    }
    client.post(
        "/members",
        json={"first_name": "Socio", "last_name": "CORS", "sex": "male", "user_id": str(world.users["member"].id)},
        headers=world.h["admin"],
    )
    p_res = client.put(
        "/me/sport-profile",
        json=profile,
        headers={**h_member, "Origin": "http://localhost:5173"},
    )
    assert p_res.status_code == 200
    assert p_res.headers.get("access-control-allow-origin") == "http://localhost:5173"

    m_res = client.put(
        "/me/measurements",
        json={"weight_kg": 74.5, "waist_cm": 82.0},
        headers={**h_member, "Origin": "http://localhost:5173"},
    )
    assert m_res.status_code == 200
    assert m_res.headers.get("access-control-allow-origin") == "http://localhost:5173"
    saved = m_res.json()
    assert saved["weight_kg"] == 74.5
    assert saved["waist_cm"] == 82.0
