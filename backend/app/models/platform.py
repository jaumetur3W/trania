from datetime import date

from sqlalchemy import Date, Integer, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class SiteVisit(Base):
    """Contador diario de visitas a la web: un entero por día, SIN identificadores (ni IP, ni navegador, ni cookie).
    Es medición agregada y anónima de la audiencia; no permite reconocer a nadie."""

    __tablename__ = "site_visits"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    views: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
