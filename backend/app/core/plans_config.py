from dataclasses import dataclass, field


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
        description="Gestión básica de gimnasio, socios y clases. Hasta 50 socios y 2 entrenadores. Sin Wellness ni Coach IA.",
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
            "coach",
            "wellness",
        ],
        description="Crecimiento acelerado con Inteligencia Deportiva, TranIA Coach (IA propia) y Módulo Wellness & Recuperación. Hasta 250 socios y 10 entrenadores.",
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
            "coach",
            "wellness",
            "custom_branding",
            "advanced_analytics",
            "priority_support",
        ],
        description="Plataforma sin límites con Brand System / White Label personalizado, socios y entrenadores ilimitados y soporte prioritario.",
    ),
}


def get_plan_definition(tier: str | None) -> PlanDefinition:
    if not tier:
        return COMMERCIAL_PLANS["free"]
    return COMMERCIAL_PLANS.get(tier.lower(), COMMERCIAL_PLANS["free"])
