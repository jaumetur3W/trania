from app.core.permissions import Role
from app.dev_seed import reset_dev_data


def test_reset_dev_data_creates_one_gym_with_all_roles(client, db, make_user):
    make_user("root@example.com", Role.SUPERADMIN)
    out = reset_dev_data(db)
    assert out["kept_superadmins"] == 1
    login = lambda e, p: client.post("/auth/login", data={"username": e, "password": p})  # noqa: E731
    h = {"Authorization": "Bearer " + login("admin@traniagym.com", "adminadmin123").json()["access_token"]}
    users = client.get("/users?limit=200", headers=h).json()
    assert {u["role"] for u in users} == {"ADMIN", "TRAINER", "MEMBER"} and len(users) == 9
    assert len({u["gym_id"] for u in users}) == 1
    assert login("valentina@traniagym.com", "valentinavalentina").status_code == 200
    assert login("carolina@traniagym.com", "carolinacarolina").status_code == 200
    # todos los socios tienen ficha: ninguna cuenta libre; un usuario nuevo sí aparece como disponible
    assert client.get("/users?role=MEMBER&unlinked_member=true", headers=h).json() == []
    client.post("/users", json={"email": "nuevo@traniagym.com", "password": "nuevonuevonuevo", "first_name": "N",
                                "last_name": "U", "role": "MEMBER"}, headers=h)
    free = client.get("/users?role=MEMBER&unlinked_member=true", headers=h).json()
    assert [u["email"] for u in free] == ["nuevo@traniagym.com"]
    r = client.post("/members", json={"first_name": "N", "last_name": "U", "user_id": free[0]["id"]}, headers=h)
    assert r.status_code == 201
    assert client.get("/users?role=MEMBER&unlinked_member=true", headers=h).json() == []
    assert len(client.get("/members?limit=50", headers=h).json()) == 7
