"""Alta de máquinas escaneando su QR: propuesta de ficha editable, y que el servidor no sirva de puente a la red interna."""
import pytest

from app.modules.facilities import scan

PAGE = """<html><head>
<title>Chest Press Selection 700 | Technogym</title>
<meta property="og:site_name" content="Technogym">
<meta property="og:description" content="Máquina de press de pecho con selector de carga.">
</head><body></body></html>"""

JSONLD = """<html><head><title>Otra cosa</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
{"@type":"Product","name":"Leg Curl Pro","brand":{"@type":"Brand","name":"Matrix"},"serialNumber":"LC-2291"}]}
</script></head></html>"""


# ------------------------------------------------------------------------------------------ análisis puro


def test_analyze_page_with_known_brand():
    out = scan.analyze("https://www.technogym.com/es/p/chest-press-700", PAGE)
    assert out["brand"] == "Technogym" and out["confidence"]["brand"] == "high"
    assert out["name"] == "Chest Press Selection 700"  # sin el « | Technogym » del título
    assert out["category"] == "machine"
    assert out["info_url"] == "https://www.technogym.com/es/p/chest-press-700"
    assert "selector de carga" in out["notes"] and out["warnings"] == []


def test_analyze_prefers_jsonld_product_and_reads_serial():
    out = scan.analyze("https://example.org/qr/abc", JSONLD)
    assert (out["name"], out["brand"], out["serial_number"]) == ("Leg Curl Pro", "Matrix", "LC-2291")
    assert out["confidence"]["name"] == "high"


def test_analyze_without_page_falls_back_to_url_slug_and_warns():
    out = scan.analyze("https://www.lifefitness.com/products/lat-pulldown-9931?sn=SN-77821", None)
    assert out["brand"] == "Life Fitness"
    assert out["name"] == "Lat pulldown"  # el id numérico se descarta
    assert out["category"] == "pulley"
    assert out["serial_number"] == "SN-77821"
    assert out["warnings"] and out["confidence"]["name"] == "low"


def test_analyze_bare_domain_and_free_text():
    assert scan.analyze("matrixfitness.com/es/leg-press", None)["info_url"] == "https://matrixfitness.com/es/leg-press"
    text = scan.analyze("Banco regulable Panatta", None)
    assert text["info_url"] is None and text["name"] == "Banco regulable Panatta" and text["category"] == "bench"


def test_analyze_unknown_site_keeps_category_low_confidence():
    out = scan.analyze("https://example.org/a1b2c3d4e5f6", None)
    assert out["name"] == "Máquina nueva" and out["category"] == "machine" and out["confidence"]["category"] == "low"


@pytest.mark.parametrize("bad", ["javascript:alert(1)", "data:text/html,<b>x</b>", "WIFI:S:red;T:WPA;P:clave;;",
                                 "file:///etc/passwd", "mailto:a@b.c"])
def test_non_link_schemes_are_refused(bad):
    with pytest.raises(scan.ScanError):
        scan.normalize_content(bad)


# --------------------------------------------------------------------------------------------------- SSRF


@pytest.mark.parametrize("url", [
    "http://localhost/admin", "http://127.0.0.1/", "http://10.0.0.5/x", "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://[::ffff:127.0.0.1]/",
    "http://user:pw@example.com/", "https://example.com:8443/", "ftp://example.com/",
])
def test_internal_destinations_are_blocked(url):
    with pytest.raises(scan._Blocked):
        scan.check_url(url)


def test_fetch_never_connects_to_private_address():
    final, html = scan.fetch_page("http://127.0.0.1:80/")
    assert html is None


# --------------------------------------------------------------------------------------------- endpoint


def test_scan_endpoint_proposes_without_saving(client, world, monkeypatch):
    h = world.h["admin"]
    monkeypatch.setattr(scan, "check_url", lambda url: ("www.technogym.com", None))
    monkeypatch.setattr(scan, "fetch_page", lambda url: (url, PAGE))
    r = client.post("/equipment/scan", json={"content": "https://www.technogym.com/es/p/chest-press-700"}, headers=h)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["fetched"] is True and body["brand"] == "Technogym" and body["already_registered"] is False
    assert client.get("/equipment", headers=h).json() == []  # escanear no crea nada

    # El administrador corrige el nombre y guarda: marca y enlace se conservan.
    created = client.post("/equipment", headers=h, json={
        "name": "Chest Press 700 (zona A)", "category": body["category"], "brand": body["brand"],
        "info_url": body["info_url"], "serial_number": body["serial_number"], "notes": body["notes"]})
    assert created.status_code == 201
    assert created.json()["brand"] == "Technogym" and created.json()["info_url"] == body["info_url"]

    again = client.post("/equipment/scan", json={"content": body["info_url"]}, headers=h)
    assert again.json()["already_registered"] is True
    other_gym = client.post("/equipment/scan", json={"content": body["info_url"]}, headers=world.h["admin_b"])
    assert other_gym.json()["already_registered"] is False


def test_scan_endpoint_rejects_private_links_and_needs_permission(client, world):
    h = world.h["admin"]
    r = client.post("/equipment/scan", json={"content": "http://169.254.169.254/latest/meta-data/"}, headers=h)
    assert r.status_code == 422 and "No se puede leer" in r.json()["detail"]
    assert client.post("/equipment/scan", json={"content": "javascript:alert(1)"}, headers=h).status_code == 422
    assert client.post("/equipment/scan", json={"content": "https://example.com"}).status_code in (401, 403)
    assert client.post("/equipment/scan", json={"content": "https://example.com"},
                       headers=world.h["member"]).status_code == 403


def test_info_url_must_be_http(client, world):
    h = world.h["admin"]
    bad = client.post("/equipment", json={"name": "X", "category": "machine", "info_url": "javascript:alert(1)"}, headers=h)
    assert bad.status_code == 422
