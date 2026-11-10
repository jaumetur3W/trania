

def test_invoice_detail_and_printable_render(client, world):
    admin_h = world.h["admin"]
    member_h = world.h["member"]

    # 1. Crear socio y pago cobrado
    m = client.post("/members", json={"first_name": "Laura", "last_name": "Gómez"}, headers=admin_h).json()
    pay = client.post("/payments", json={
        "member_id": m["id"],
        "amount_cents": 4840,
        "method": "card",
        "concept": "Cuota Trimestral Fitness",
        "mark_paid": True,
    }, headers=admin_h).json()
    pid = pay["id"]

    # 2. Emitir factura con IVA al 21% (2100 bp)
    inv_res = client.post(f"/payments/{pid}/invoice", json={"tax_rate_bp": 2100, "customer_tax_id": "12345678Z"}, headers=admin_h)
    assert inv_res.status_code == 201
    inv = inv_res.json()
    inv_id = inv["id"]
    assert inv["tax_rate_bp"] == 2100
    assert inv["customer_tax_id"] == "12345678Z"

    # 3. Consultar detalle enriquecido (GET /invoices/{id})
    detail_res = client.get(f"/invoices/{inv_id}", headers=admin_h)
    assert detail_res.status_code == 200
    d = detail_res.json()
    assert d["number"] == inv["number"]
    assert d["total_cents"] == 4840
    # 4840 / 1.21 = 4000 de base, 840 de cuota IVA
    assert d["subtotal_cents"] == 4000
    assert d["tax_cents"] == 840
    assert d["concept"] == "Cuota Trimestral Fitness"
    assert d["customer_tax_id"] == "12345678Z"

    # 4. Render imprimible / PDF (GET /invoices/{id}/render)
    html_res = client.get(f"/invoices/{inv_id}/render", headers=admin_h)
    assert html_res.status_code == 200
    assert "text/html" in html_res.headers["content-type"]
    html = html_res.text
    assert f"Factura {inv['number']}" in html
    assert "40.00 EUR" in html
    assert "8.40 EUR" in html
    assert "48.40 EUR" in html
    assert "window.print()" in html
    assert "Imprimir / Guardar en PDF" in html

    # 5. Vinculamos al miembro con usuario y comprobamos GET /members/me/invoices
    # Crear un usuario para Laura Gómez y vincularla
    u_res = client.post("/users", json={
        "email": "laura.gomez@test.com",
        "password": "lauralauralaura",
        "first_name": "Laura",
        "last_name": "Gómez",
        "role": "MEMBER",
    }, headers=admin_h).json()
    client.patch(f"/members/{m['id']}", json={"user_id": u_res["id"]}, headers=admin_h)

    # Login como Laura
    login_res = client.post("/auth/login", data={"username": "laura.gomez@test.com", "password": "lauralauralaura"}).json()
    laura_h = {"Authorization": f"Bearer {login_res['access_token']}"}

    # Laura consulta sus facturas
    my_invs_res = client.get("/me/invoices", headers=laura_h)
    assert my_invs_res.status_code == 200
    my_invs = my_invs_res.json()
    assert len(my_invs) == 1
    assert my_invs[0]["id"] == inv_id

    # Laura puede ver y renderizar su propia factura
    assert client.get(f"/invoices/{inv_id}", headers=laura_h).status_code == 200
    assert client.get(f"/invoices/{inv_id}/render", headers=laura_h).status_code == 200

    # Otro miembro (world.h["member"]) NO puede ver la factura de Laura
    assert client.get(f"/invoices/{inv_id}", headers=member_h).status_code == 403
    assert client.get(f"/invoices/{inv_id}/render", headers=member_h).status_code == 403
