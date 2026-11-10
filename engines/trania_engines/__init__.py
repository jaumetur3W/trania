"""Motores de TranIA Intelligence. Funciones deterministas y explicables, sin I/O."""

from trania_engines.autoregulation import (
    AutoregulatedSession,
    DailyWellnessInput,
    autoregulate_session,
)
from trania_engines.periodization import (
    MesocyclePlan,
    MesocycleWeek,
    generate_mesocycle,
)

__version__ = "0.2.0"

__all__ = [
    "AutoregulatedSession",
    "DailyWellnessInput",
    "MesocyclePlan",
    "MesocycleWeek",
    "autoregulate_session",
    "generate_mesocycle",
]
