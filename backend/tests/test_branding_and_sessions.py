import io
import uuid
import pytest
from PIL import Image

from app.core.contrast import calculate_contrast_ratio, evaluate_contrast


def test_contrast_calculation_wcag_standards():
    """Comprueba el cálculo de ratio de contraste según WCAG 2.1."""
    # Blanco sobre negro = 21.0:1
    assert calculate_contrast_ratio("#FFFFFF", "#000000") >= 21.0
    # Negro sobre blanco = 21.0:1
    assert calculate_contrast_ratio("#000000", "#FFFFFF") >= 21.0
    # Texto gris claro sobre fondo oscuro TranIA
    eval_res = evaluate_contrast("#F4F7F8", "#101418")
    assert eval_res["wcag_aa"] is True
    assert eval_res["ratio"] >= 14.0

    # Texto gris bajo sobre blanco (inaccesible)
    eval_bad = evaluate_contrast("#CCCCCC", "#FFFFFF")
    assert eval_bad["wcag_aa"] is False
    assert eval_bad["warning"] is not None


def test_admin_configures_and_reads_branding(client, world):
    """El administrador de un gimnasio configura su Brand System (White Label)

    y comprueba que los valores y el informe de accesibilidad se persisten correctamente.
    """
    admin_h = world.h["admin"]
    gym_id = str(world.a.id)

    # 1. Obtener branding inicial
    res = client.get(f"/gyms/{gym_id}/branding", headers=admin_h)
    assert res.status_code == 200
    data = res.json()
    assert data["gym_id"] == gym_id
    assert "contrast_report" in data

    # 2. Configurar identidad personalizada (Gimnasio Olimpo: negro y dorado)
    update_payload = {
        "name": "Gimnasio Olimpo",
        "short_name": "Olimpo",
        "welcome_title": "Bienvenido a Olimpo",
        "welcome_subtitle": "Fuerza, disciplina y superación",
        "primary_color": "#D4AF37",
        "secondary_color": "#1C1C1C",
        "accent_color": "#FFD700",
        "background_color": "#0D0D0D",
        "surface_color": "#1A1A1A",
        "surface_raised_color": "#262626",
        "border_color": "#333333",
        "text_primary_color": "#FFFFFF",
        "text_secondary_color": "#B3B3B3",
        "button_primary_color": "#D4AF37",
        "button_primary_text_color": "#000000",
    }
    put_res = client.put(f"/gyms/{gym_id}/branding", json=update_payload, headers=admin_h)
    assert put_res.status_code == 200
    updated = put_res.json()
    assert updated["name"] == "Gimnasio Olimpo"
    assert updated["primary_color"] == "#D4AF37"
    assert updated["is_custom"] is True
    assert updated["contrast_report"]["text_on_background"]["wcag_aa"] is True


def test_anti_idor_branding_isolation(client, world):
    """Un administrador no puede ver ni modificar el branding de otro gimnasio."""
    admin_a_h = world.h["admin"]
    gym_b_id = str(world.b.id)

    # Intento de lectura de otro gimnasio por admin A
    res_get = client.get(f"/gyms/{gym_b_id}/branding", headers=admin_a_h)
    assert res_get.status_code in (403, 404)

    # Intento de modificación de otro gimnasio por admin A
    res_put = client.put(
        f"/gyms/{gym_b_id}/branding",
        json={"primary_color": "#FF0000"},
        headers=admin_a_h,
    )
    assert res_put.status_code in (403, 404)


def test_user_receives_automatic_gym_branding(client, world):
    """Un usuario socio recibe automáticamente la configuración visual de su gimnasio."""
    admin_h = world.h["admin"]
    member_h = world.h["member"]
    gym_id = str(world.a.id)

    # El admin configura branding con color azul
    client.put(
        f"/gyms/{gym_id}/branding",
        json={"name": "Titan Gym", "primary_color": "#0066FF"},
        headers=admin_h,
    )

    # El socio consulta /me/branding y recibe Titan Gym
    res = client.get("/me/branding", headers=member_h)
    assert res.status_code == 200
    branding = res.json()
    assert branding["name"] == "Titan Gym"
    assert branding["primary_color"] == "#0066FF"
    assert branding["is_custom"] is True


def test_toggle_and_reset_branding(client, world):
    """Desactivar la personalización vuelve al branding por defecto; reactivarla o resetearla funciona."""
    admin_h = world.h["admin"]
    member_h = world.h["member"]
    gym_id = str(world.a.id)

    # Configurar
    client.put(
        f"/gyms/{gym_id}/branding",
        json={"name": "Custom Gym", "primary_color": "#E63946"},
        headers=admin_h,
    )

    # Desactivar branding
    patch_res = client.patch(
        f"/gyms/{gym_id}/branding/status",
        json={"is_active": False},
        headers=admin_h,
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["is_active"] is False

    # El socio ahora recibe el branding predeterminado de TranIA
    member_res = client.get("/me/branding", headers=member_h)
    assert member_res.status_code == 200
    assert member_res.json()["is_custom"] is False
    assert member_res.json()["primary_color"] == "#B7F529"

    # Reset a valores predeterminados
    reset_res = client.post(f"/gyms/{gym_id}/branding/reset", headers=admin_h)
    assert reset_res.status_code == 200
    assert reset_res.json()["primary_color"] == "#B7F529"


def test_brand_asset_upload_and_serving(client, world):
    """Subida de logotipo con transparencia PNG y comprobación de servicio estático seguro."""
    admin_h = world.h["admin"]
    gym_id = str(world.a.id)

    # Generar imagen PNG con transparencia en memoria
    img = Image.new("RGBA", (200, 100), color=(0, 0, 0, 0))
    # Dibujar un pixel con color
    img.putpixel((10, 10), (255, 215, 0, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    png_bytes = buf.getvalue()

    # Subir como logotipo principal
    res = client.post(
        f"/gyms/{gym_id}/branding/asset",
        data={"asset_type": "logo"},
        files={"file": ("logo.png", png_bytes, "image/png")},
        headers=admin_h,
    )
    assert res.status_code == 200
    asset_url = res.json()["logo_url"]
    assert asset_url is not None
    assert "/branding/assets/" in asset_url

    # Descargar el recurso estático servido
    filename = asset_url.split("/")[-1]
    asset_res = client.get(f"/branding/assets/{filename}")
    assert asset_res.status_code == 200
    assert asset_res.headers.get("content-type") == "image/png"
    assert "public" in asset_res.headers.get("cache-control", "")


def test_persistent_sessions_refresh_and_rotation(client, world):
    """Comprueba el ciclo de vida de sesiones persistentes:

    login -> refresh token -> rotación -> reutilización detectada -> revocación.
    """
    # 1. Login obtiene access_token y refresh_token
    login_res = client.post(
        "/auth/login",
        data={"username": world.users["member"].email, "password": "correct-horse-battery"},
    )
    assert login_res.status_code == 200
    tokens = login_res.json()
    assert "access_token" in tokens
    assert "refresh_token" in tokens
    initial_refresh = tokens["refresh_token"]

    # 2. Usar refresh token para renovar sesión
    refresh_res = client.post("/auth/refresh", json={"refresh_token": initial_refresh})
    assert refresh_res.status_code == 200
    new_tokens = refresh_res.json()
    assert "access_token" in new_tokens
    assert "refresh_token" in new_tokens
    rotated_refresh = new_tokens["refresh_token"]
    assert rotated_refresh != initial_refresh

    # 3. Intentar reutilizar el token anterior (Token Reuse Detection) -> debe ser rechazado
    reuse_res = client.post("/auth/refresh", json={"refresh_token": initial_refresh})
    assert reuse_res.status_code == 401

    # 4. Revocación de sesiones por parte de admin
    user_id = str(world.users["member"].id)
    revoke_res = client.post(f"/users/{user_id}/revoke-sessions", headers=world.h["admin"])
    assert revoke_res.status_code == 200
    assert revoke_res.json()["status"] == "ok"

    # 5. El refresh token rotado ya no puede ser usado
    after_revoke_res = client.post("/auth/refresh", json={"refresh_token": rotated_refresh})
    assert after_revoke_res.status_code == 401
