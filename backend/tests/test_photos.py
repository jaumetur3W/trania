import io
import os
from pathlib import Path

import pytest
from PIL import Image

from app.core.media import photo_file


def png(size=(300, 200), color=(200, 30, 30), mode="RGB") -> bytes:
    buf = io.BytesIO()
    Image.new(mode, size, color).save(buf, "PNG")
    return buf.getvalue()


def jpeg_with_exif(size=(800, 400)) -> bytes:
    img = Image.new("RGB", size, (10, 120, 200))
    exif = Image.Exif()
    exif[0x010F] = "FabricanteSecreto"          # Make
    exif[0x0112] = 6                            # Orientation: rotar 90°
    exif[0x8825] = {1: "N", 2: (41.0, 23.0, 0.0), 3: "E", 4: (2.0, 9.0, 0.0)}   # GPS
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def upload(client, url, data: bytes, name="foto.png", ctype="image/png", headers=None):
    return client.put(url, files={"file": (name, data, ctype)}, headers=headers)


def media_files():
    return sorted(Path(os.environ["TRANIA_MEDIA_DIR"]).glob("*.jpg"))


@pytest.fixture
def mem(client, world):
    m = client.post("/members", json={"first_name": "Ana", "last_name": "L"}, headers=world.h["admin"]).json()
    return m


def test_staff_uploads_member_photo_and_it_is_normalised(client, world, mem):
    h = world.h["admin"]
    before = len(media_files())
    assert upload(client, f"/members/{mem['id']}/photo", png((1600, 900)), headers=h).status_code == 204
    assert len(media_files()) == before + 1
    r = client.get(f"/members/{mem['id']}/photo", headers=h)
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg" and r.content[:2] == b"\xff\xd8"
    assert r.headers["x-content-type-options"] == "nosniff" and "private" in r.headers["cache-control"]
    img = Image.open(io.BytesIO(r.content))
    assert max(img.size) <= 512
    assert client.get(f"/members/{mem['id']}", headers=h).json()["has_photo"] is True


def test_exif_metadata_is_stripped_and_orientation_applied(client, world, mem):
    h = world.h["admin"]
    assert upload(client, f"/members/{mem['id']}/photo", jpeg_with_exif((800, 400)), "a.jpg", "image/jpeg", h).status_code == 204
    img = Image.open(io.BytesIO(client.get(f"/members/{mem['id']}/photo", headers=h).content))
    assert len(img.getexif()) == 0 and "exif" not in img.info          # ni GPS ni fabricante
    assert img.size[1] > img.size[0]                                   # la rotación EXIF se aplicó (era apaisada)
    raw = client.get(f"/members/{mem['id']}/photo", headers=h).content
    assert b"FabricanteSecreto" not in raw and b"GPS" not in raw


@pytest.mark.parametrize("data,name,ctype,status", [
    (b"", "v.png", "image/png", 422),
    (b"esto no es una imagen", "fake.png", "image/png", 422),
    (b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", "x.svg", "image/svg+xml", 422),
    (b"GIF89a\x01\x00\x01\x00\x00\x00\x00;", "a.gif", "image/gif", 422),
    (b"%PDF-1.4 ...", "a.pdf", "application/pdf", 422),
])
def test_rejects_invalid_files(client, world, mem, data, name, ctype, status):
    assert upload(client, f"/members/{mem['id']}/photo", data, name, ctype, world.h["admin"]).status_code == status


def test_gif_is_unsupported_even_if_valid(client, world, mem):
    buf = io.BytesIO()
    Image.new("P", (10, 10)).save(buf, "GIF")
    assert upload(client, f"/members/{mem['id']}/photo", buf.getvalue(), "a.gif", "image/gif", world.h["admin"]).status_code == 415


def test_size_limit_and_decompression_bomb(client, world, mem):
    h, url = world.h["admin"], f"/members/{mem['id']}/photo"
    assert upload(client, url, b"\x89PNG" + b"0" * (2 * 1024 * 1024 + 10), headers=h).status_code == 413
    bomb = png((9000, 9000), 0, "L")                                    # 81 Mpx, comprime a muy poco
    assert len(bomb) < 2 * 1024 * 1024
    assert upload(client, url, bomb, headers=h).status_code == 422


def test_transparent_png_is_flattened(client, world, mem):
    h = world.h["admin"]
    assert upload(client, f"/members/{mem['id']}/photo", png((50, 50), (0, 0, 0, 0), "RGBA"), headers=h).status_code == 204
    img = Image.open(io.BytesIO(client.get(f"/members/{mem['id']}/photo", headers=h).content))
    assert img.mode == "RGB" and img.getpixel((5, 5))[0] > 240           # transparente -> blanco


def test_replace_and_delete_remove_old_files(client, world, mem):
    h, url = world.h["admin"], f"/members/{mem['id']}/photo"
    base = len(media_files())
    upload(client, url, png(), headers=h)
    upload(client, url, png(color=(1, 2, 3)), headers=h)
    assert len(media_files()) == base + 1                                # el anterior se borró
    assert client.delete(url, headers=h).status_code == 204
    assert len(media_files()) == base
    assert client.get(url, headers=h).status_code == 404
    assert client.get(f"/members/{mem['id']}", headers=h).json()["has_photo"] is False


def test_permissions_and_tenant_isolation(client, world, mem):
    url = f"/members/{mem['id']}/photo"
    upload(client, url, png(), headers=world.h["admin"])
    hb = world.h["admin_b"]
    assert client.get(url, headers=hb).status_code == 404
    assert upload(client, url, png(), headers=hb).status_code == 404
    assert client.delete(url, headers=hb).status_code == 404
    assert upload(client, url, png(), headers=world.h["trainer"]).status_code == 403     # no puede editar socios
    assert client.get(url, headers=world.h["member"]).status_code == 403                 # ni ver fichas ajenas
    assert client.get(url).status_code == 401                                            # nunca pública
    assert upload(client, url, png(), headers=world.h["root"]).status_code == 204        # SUPERADMIN: acceso a todos los gimnasios


def test_trainer_sees_any_client_photo_of_their_gym(client, world):
    h = world.h["admin"]
    emp = client.post("/employees", json={"first_name": "T", "last_name": "P", "is_trainer": True, "user_id": str(world.users["trainer"].id)}, headers=h).json()
    mine = client.post("/members", json={"first_name": "Mio", "last_name": "L", "trainer_id": emp["id"]}, headers=h).json()
    other = client.post("/members", json={"first_name": "Otro", "last_name": "L"}, headers=h).json()
    for m in (mine, other):
        upload(client, f"/members/{m['id']}/photo", png(), headers=h)
    assert client.get(f"/members/{mine['id']}/photo", headers=world.h["trainer"]).status_code == 200
    assert client.get(f"/members/{other['id']}/photo", headers=world.h["trainer"]).status_code == 200   # entrenador general


def test_own_photo_is_shared_with_linked_member(client, world):
    h, hm = world.h["admin"], world.h["member"]
    m = client.post("/members", json={"first_name": "Yo", "last_name": "L", "user_id": str(world.users["member"].id)}, headers=h).json()
    assert client.get("/me/photo", headers=hm).status_code == 404
    assert client.get("/auth/me", headers=hm).json()["has_photo"] is False
    assert upload(client, "/me/photo", png(), headers=hm).status_code == 204
    assert client.get("/auth/me", headers=hm).json()["has_photo"] is True
    assert client.get("/me/photo", headers=hm).headers["content-type"] == "image/jpeg"
    assert client.get(f"/members/{m['id']}", headers=h).json()["has_photo"] is True       # misma foto en la ficha
    # el personal reemplaza la foto de la ficha: el fichero compartido sigue en uso por la cuenta
    before = len(media_files())
    upload(client, f"/members/{m['id']}/photo", png(color=(9, 9, 9)), headers=h)
    assert len(media_files()) == before + 1
    assert client.delete("/me/photo", headers=hm).status_code == 204
    assert client.get("/auth/me", headers=hm).json()["has_photo"] is False


def test_any_staff_user_can_set_own_avatar(client, world):
    ht = world.h["trainer"]
    assert upload(client, "/me/photo", png(), headers=ht).status_code == 204
    assert client.get("/auth/me", headers=ht).json()["has_photo"] is True
    assert client.get("/me/photo", headers=ht).status_code == 200
    assert client.get("/me/photo", headers=world.h["admin"]).status_code == 404            # no se mezcla con otras cuentas


def test_path_traversal_is_impossible():
    for bad in ("../etc/passwd", "/etc/passwd", "..", "a/../../x", "", None):
        with pytest.raises(Exception) as e:
            photo_file(bad)
        assert getattr(e.value, "status_code", None) == 404
