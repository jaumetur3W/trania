"""Crea una cuenta personal de demostración con ~6 semanas de uso realista.

    python scripts/seed_demo_user.py --email prueba@d.d --password pruebaprueba

Usa la API en marcha (por defecto http://127.0.0.1:8000) para que todo pase por las reglas reales (marcas personales,
recomendaciones, consentimientos, auditoría) y después fecha cada entreno en el pasado. Solo datos de DEMOSTRACIÓN: los
«dispositivos» de salud son inventados. No se ejecuta nunca desde la aplicación; es una herramienta de desarrollo.
"""
import argparse
import random
import sys
from datetime import UTC, datetime, timedelta

import httpx
from sqlalchemy import text

from app.core.db import _session_factory
from app.core.legal import LEGAL_VERSION

WEEKDAYS = (0, 1, 3, 4)  # lunes, martes, jueves, viernes
WEEKS = 6

# (palabras del nombre del ejercicio, kg de partida); 0 = peso corporal. Lo específico primero.
BASE_KG: list[tuple[tuple[str, ...], float]] = [
    (("dominada", "flexion", "flexión", "fondos", "plancha", "abdominal", "crunch", "elevación de piernas", "elevacion de piernas"), 0),
    (("peso muerto rumano",), 70), (("peso muerto",), 90), (("sentadilla",), 80), (("prensa",), 140), (("hip thrust", "puente de glúteo"), 80),
    (("press de banca", "press banca"), 60), (("press inclinado",), 45), (("press militar", "press de hombro"), 35),
    (("remo",), 55), (("jalón", "jalon"), 55), (("curl",), 18), (("tríceps", "triceps", "extensión", "extension"), 22),
    (("elevaciones laterales", "elevación lateral", "pájaros", "pajaros"), 8), (("gemelo", "talones"), 60),
    (("zancada", "búlgara", "bulgara"), 20), (("mancuerna",), 22), (("curl femoral", "femoral"), 35),
]


def base_kg(name: str, role: str) -> float:
    n = name.lower()
    for words, kg in BASE_KG:
        if any(w in n for w in words):
            return kg
    return {"main": 50.0, "secondary": 35.0, "accessory": 15.0}.get(role, 20.0)


def round_kg(x: float) -> float:
    return 0.0 if x <= 0 else round(x / 2.5) * 2.5 if x > 20 else round(x)


class Demo:
    def __init__(self, base: str, email: str, password: str):
        self.http = httpx.Client(base_url=base, timeout=30)
        self.email, self.password = email, password
        self.rng = random.Random(42)  # determinista: mismos datos en cada ejecución
        self.done: dict[str, int] = {}  # veces que se ha hecho cada ejercicio (para la progresión)

    def call(self, method: str, url: str, ok=(200, 201, 204), **kw):
        r = self.http.request(method, url, **kw)
        if r.status_code not in ok:
            sys.exit(f"{method} {url} → {r.status_code}: {r.text[:300]}")
        return r.json() if r.content else None

    # ------------------------------------------------------------------ cuenta
    def account(self) -> None:
        r = self.http.post("/auth/register", json={
            "email": self.email,
            "password": self.password,
            "first_name": "Prueba",
            "last_name": "Demo",
            "account_type": "independent",
            "accept_terms": True,
            "terms_version": LEGAL_VERSION,
        })
        if r.status_code == 409:
            sys.exit(f"Ya existe {self.email}. Bórrala antes si quieres regenerar los datos.")
        if r.status_code != 201:
            sys.exit(f"Registro → {r.status_code}: {r.text[:300]}")
        tok = self.http.post("/auth/login", data={"username": self.email, "password": self.password}).json()["access_token"]
        self.http.headers["Authorization"] = f"Bearer {tok}"
        with _session_factory()() as db:
            self.member_id = db.execute(text("select m.id from members m join users u on u.id=m.user_id where u.email=:e"),
                                        {"e": self.email.lower()}).scalar_one()

    def profile_and_plan(self) -> list[dict]:
        self.call("PUT", "/me/sport-profile", json={
            "goal": "hypertrophy", "experience_level": "intermediate", "days_per_week": 4, "session_minutes": 60,
            "equipment": ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"], "limitations": [],
            "limitations_note": None, "height_cm": 178, "weight_kg": 79.2, "health_data_consent": True,
            "sports_history": "Entreno con pesas desde hace 2 años, 4 días por semana. Objetivo: ganar masa muscular limpia."})
        plan = self.call("POST", "/me/workout-plans/generate", json={"name": "Hipertrofia torso/pierna"})
        return sorted(plan["sessions"], key=lambda s: s["day_index"])

    # ------------------------------------------------------------------ entrenos
    def session_dates(self) -> list[datetime]:
        today = datetime.now(UTC).replace(hour=17, minute=30, second=0, microsecond=0)
        out = []
        for back in range(WEEKS * 7, 0, -1):  # hasta ayer: hoy queda libre para que Inicio proponga la siguiente
            d = today - timedelta(days=back)
            if d.weekday() in WEEKDAYS and self.rng.random() > 0.08:  # alguna falta, como en la vida real
                out.append(d + timedelta(minutes=self.rng.randint(-40, 90)))
        return out

    def weight_reps(self, name: str, role: str, reps_min: int, reps_max: int) -> tuple[float, int]:
        k = self.done.get(name, 0)
        span = reps_max - reps_min + 1
        reps = reps_min + (k % span)  # doble progresión: sube repeticiones y, al llegar al tope, la carga
        kg = base_kg(name, role)
        return (round_kg(kg + (2.5 if kg >= 20 else 1) * (k // span)) if kg else 0.0), reps

    def workout(self, session: dict, when: datetime) -> None:
        t0 = datetime.now(UTC)
        log = self.call("POST", "/me/workouts/start", json={"session_id": session["id"]})
        for i, el in enumerate(log["exercises"]):
            kg, reps = self.weight_reps(el["exercise_name"], session["exercises"][i]["role"] if i < len(session["exercises"]) else "secondary",
                                        el["reps_min"], el["reps_max"])
            if i == 0 and kg > 0:  # calentamiento del primer ejercicio
                self.call("POST", f"/me/workouts/{log['id']}/exercises/{el['id']}/sets",
                          json={"reps": 10, "weight_kg": round_kg(kg * 0.5), "is_warmup": True})
            for s in range(el["target_sets"]):
                r = max(el["reps_min"], reps - (1 if s == el["target_sets"] - 1 and self.rng.random() < .5 else 0))
                self.call("POST", f"/me/workouts/{log['id']}/exercises/{el['id']}/sets",
                          json={"reps": r, "weight_kg": kg, "rir": 1 if s == el["target_sets"] - 1 else 2})
            self.done[el["exercise_name"]] = self.done.get(el["exercise_name"], 0) + 1
        notes = self.rng.choice([None, None, None, "Buen día, fuerte.", "Algo cansado, sueño justo.", "Subí peso en el principal."])
        self.call("POST", f"/me/workouts/{log['id']}/finish", json={"feeling": self.rng.choice([3, 4, 4, 5]), "notes": notes})
        start, end = when, when + timedelta(minutes=self.rng.randint(52, 68))
        with _session_factory()() as db:  # fechar en el pasado ANTES del siguiente entreno: las comparaciones usan el historial
            p = {"id": log["id"], "s": start, "e": end, "t0": t0, "m": self.member_id, "sid": session["id"]}
            db.execute(text("update workout_logs set started_at=:s, finished_at=:e where id=:id"), p)
            db.execute(text("update workout_sessions set performed_at=:e where id=:sid"), p)
            db.execute(text("update personal_records set achieved_at=:e where member_id=:m and achieved_at>=:t0"), p)
            db.execute(text("update recommendations set created_at=:e where member_id=:m and created_at>=:t0"), p)
            db.commit()

    # ------------------------------------------------------------------ cuerpo, recuperación, salud
    def body(self) -> None:
        for w in range(WEEKS + 1):
            day = (datetime.now(UTC) - timedelta(days=(WEEKS - w) * 7 + 1)).date()
            f = w / WEEKS
            data = {"measured_on": day.isoformat(), "weight_kg": round(79.2 + 2.2 * f + self.rng.uniform(-.3, .3), 1),  # volumen limpio: +~2 kg en 6 semanas
                    "body_fat_pct": round(17.8 + 0.4 * f + self.rng.uniform(-.2, .2), 1)}
            if w % 2 == 0:
                data.update(waist_cm=round(85.5 + 1.5 * f, 1), hip_cm=99.0, neck_cm=38.0,
                            chest_cm=round(102 + 1.2 * f, 1), arm_cm=round(35.5 + .8 * f, 1), thigh_cm=round(58 + .9 * f, 1))
            self.call("PUT", "/me/measurements", json=data)

    def health(self) -> None:
        for c in ("body", "recovery", "activity", "nutrition"):
            self.call("PUT", f"/me/health/consents/{c}")
        self.call("PUT", "/me/nutrition/target", json={"calories": 2650, "protein_g": 165, "carbs_g": 300, "fat_g": 75})
        today = datetime.now(UTC).date()
        samples = []
        for back in range(1, 22):
            d = (today - timedelta(days=back)).isoformat()
            tired = back in (3, 4, 11)
            row = {
                "sleep_hours": round(self.rng.uniform(5.4, 6.4) if tired else self.rng.uniform(6.8, 8.3), 1),
                "resting_hr": round(self.rng.uniform(58, 62) if tired else self.rng.uniform(52, 57)),
                "hrv_ms": round(self.rng.uniform(40, 46) if tired else self.rng.uniform(54, 70)),
                "steps": round(self.rng.uniform(6000, 13500)), "active_kcal": round(self.rng.uniform(350, 760)),
                "calories": round(self.rng.uniform(2350, 2900)), "protein_g": round(self.rng.uniform(130, 175)),
                "carbs_g": round(self.rng.uniform(240, 340)), "fat_g": round(self.rng.uniform(60, 90)),
                "fiber_g": round(self.rng.uniform(20, 38)), "water_ml": round(self.rng.uniform(1800, 3200)),
            }
            samples += [{"kind": k, "day": d, "value": v, "source": "health_connect", "device": "Demo"} for k, v in row.items()]
        for i in range(0, len(samples), 500):
            self.call("POST", "/me/health/samples", json={"samples": samples[i:i + 500]})

    def recovery(self) -> None:
        today = datetime.now(UTC).date()
        for back in range(14, 0, -1):  # el pulso y la HRV se completan solos desde lo sincronizado ese día
            tired = back in (3, 4, 11)
            self.call("PUT", "/me/recovery", json={
                "checkin_on": (today - timedelta(days=back)).isoformat(),
                "sleep_hours": round(self.rng.uniform(5.4, 6.4) if tired else self.rng.uniform(6.8, 8.3), 1),
                "sleep_quality": 2 if tired else self.rng.choice([3, 4, 4, 5]), "soreness": self.rng.choice([3, 4]) if tired else self.rng.choice([1, 2, 2, 3]),
                "stress": 4 if tired else self.rng.choice([1, 2, 2, 3]), "energy": 2 if tired else self.rng.choice([3, 4, 4, 5])})


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--email", default="prueba@d.d")
    ap.add_argument("--password", default="pruebaprueba")
    ap.add_argument("--base-url", default="http://127.0.0.1:8000")
    a = ap.parse_args()
    d = Demo(a.base_url, a.email, a.password)
    d.account()
    sessions = d.profile_and_plan()
    dates = d.session_dates()
    for i, when in enumerate(dates):
        d.workout(sessions[i % len(sessions)], when)
    d.body()
    d.health()
    d.recovery()
    print(f"Listo: {a.email} · {len(dates)} entrenos · {WEEKS + 1} registros de medidas · 21 días de salud y nutrición")


if __name__ == "__main__":
    main()
