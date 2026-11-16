from dataclasses import dataclass


@dataclass(frozen=True)
class PlanDefinition:
    name: str
    price_cents: int
    currency: str
    billing_period: str
    max_members: int | None
    max_trainers: int | None
    features: list[str]
    description: str


COMMERCIAL_PLANS: dict[str, PlanDefinition] = {
    "free": PlanDefinition(
        name="Free",
        price_cents=0,
        currency="EUR",
        billing_period="month",
        max_members=50,
        max_trainers=2,
        features=["members", "scheduling", "classes", "billing", "qr", "exercises", "basic_training"],
        description="Gestión básica de gimnasio, socios y clases. Hasta 50 socios y 2 entrenadores. Sin Wellness ni inteligencia deportiva.",
    ),
    # Plan para entrenadores personales: motores de entrenamiento y gestión de sus propios clientes,
    # sin módulos de gestión de gimnasio (clases, reservas, facturación, QR de acceso, tornos).
    "solo": PlanDefinition(
        name="Solo",
        price_cents=3500,
        currency="EUR",
        billing_period="month",
        max_members=30,
        max_trainers=1,
        features=["members", "exercises", "basic_training", "intelligence", "tracking"],
        description="Para entrenadores personales: motores de entrenamiento (progresión 1RM Epley, periodización, autorregulación) y hasta 30 clientes. Sin módulos de gestión de gimnasio.",
    ),
    "pro": PlanDefinition(
        name="Pro",
        price_cents=4900,
        currency="EUR",
        billing_period="month",
        max_members=250,
        max_trainers=10,
        features=[
            "members",
            "scheduling",
            "classes",
            "billing",
            "qr",
            "exercises",
            "basic_training",
            "intelligence",
            "tracking",
            "explainability",
            "wellness",
        ],
        description="Crecimiento acelerado con inteligencia deportiva determinista (progresión 1RM Epley, periodización), autorregulación diaria, readiness score y explicabilidad técnica de cada decisión, más el Módulo Wellness & Recuperación. Hasta 250 socios y 10 entrenadores.",
    ),
    "elite": PlanDefinition(
        name="Elite",
        price_cents=9900,
        currency="EUR",
        billing_period="month",
        max_members=None,
        max_trainers=None,
        features=[
            "members",
            "scheduling",
            "classes",
            "billing",
            "qr",
            "exercises",
            "basic_training",
            "intelligence",
            "tracking",
            "explainability",
            "wellness",
            "custom_branding",
            "advanced_analytics",
            "priority_support",
        ],
        description="Todo lo de Pro (inteligencia determinista, autorregulación, readiness score y explicabilidad técnica) más Brand System / White Label personalizado, socios y entrenadores ilimitados y soporte prioritario.",
    ),
    # Plan interno de los espacios personales (personas que entrenan sin gimnasio). No se vende a gimnasios.
    "personal": PlanDefinition(
        name="Personal",
        price_cents=0,
        currency="EUR",
        billing_period="month",
        max_members=1,
        max_trainers=0,
        features=[
            "exercises",
            "basic_training",
            "intelligence",
            "tracking",
            "explainability",
            "wellness",
        ],
        description="Entrena por tu cuenta, sin gimnasio: rutinas, progresión, autorregulación, readiness y explicabilidad.",
    ),
}

# Planes que un gimnasio puede contratar (el plan 'personal' es interno de los espacios personales).
GYM_PLAN_TIERS = ("free", "solo", "pro", "elite")


def get_plan_definition(tier: str | None) -> PlanDefinition:
    if not tier:
        return COMMERCIAL_PLANS["free"]
    return COMMERCIAL_PLANS.get(tier.lower(), COMMERCIAL_PLANS["free"])
