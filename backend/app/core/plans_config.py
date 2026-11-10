from dataclasses import dataclass


@dataclass(frozen=True)
class PlanDefinition:
    name: str
    max_members: int | None
    max_trainers: int | None
    features: list[str]


COMMERCIAL_PLANS: dict[str, PlanDefinition] = {
    "free": PlanDefinition(
        name="Free",
        max_members=50,
        max_trainers=2,
        features=["members", "scheduling", "classes", "billing", "qr"],
    ),
    "pro": PlanDefinition(
        name="Pro",
        max_members=250,
        max_trainers=10,
        features=[
            "members",
            "scheduling",
            "classes",
            "billing",
            "qr",
            "intelligence",
            "tracking",
            "wellness",
        ],
    ),
    "elite": PlanDefinition(
        name="Elite",
        max_members=None,
        max_trainers=None,
        features=[
            "members",
            "scheduling",
            "classes",
            "billing",
            "qr",
            "intelligence",
            "tracking",
            "wellness",
            "custom_branding",
            "advanced_analytics",
            "priority_support",
        ],
    ),
}


def get_plan_definition(tier: str) -> PlanDefinition:
    return COMMERCIAL_PLANS.get(tier, COMMERCIAL_PLANS["free"])
