import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, SmallInteger, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin
from app.models.gym import Gym
from app.models.rbac import Role


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Cuenta de acceso. SUPERADMIN tiene gym_id NULL; el resto debe tener gimnasio
    (regla validada en el servicio de usuarios).

    En modo Supabase, users.id coincide con auth.users.id y password_hash es NULL.
    """

    __tablename__ = "users"
    __table_args__ = (
        Index(
            "uq_users_email_active",
            text("lower(email)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index("ix_users_gym_id", "gym_id"),
        Index(
            "ix_users_invitation_token",
            "invitation_token",
            unique=True,
            postgresql_where=text("deleted_at IS NULL AND invitation_token IS NOT NULL"),
        ),
    )

    gym_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gyms.id", ondelete="RESTRICT"))
    role_id: Mapped[int] = mapped_column(
        SmallInteger, ForeignKey("roles.id", ondelete="RESTRICT"), nullable=False
    )
    email: Mapped[str] = mapped_column(String(254), nullable=False)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    avatar_path: Mapped[str | None] = mapped_column(String(80))
    # Los tokens emitidos antes de este instante dejan de ser válidos (cambio/restablecimiento de contraseña).
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Aceptación de los términos y la política de privacidad vigentes en ese momento
    terms_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    terms_version: Mapped[str | None] = mapped_column(String(20))

    invitation_token: Mapped[str | None] = mapped_column(String(100))
    invitation_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    invitation_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    role: Mapped[Role] = relationship(lazy="joined")
    gym: Mapped[Gym | None] = relationship(lazy="joined")

    @property
    def invitation_pending(self) -> bool:
        return self.invitation_token is not None and self.invitation_accepted_at is None

    @property
    def account_status(self) -> str:
        if self.deleted_at is not None or not self.is_active:
            return "blocked"
        if self.invitation_pending:
            return "invited"
        if self.gym_id is None and self.role.name != "SUPERADMIN":
            return "unaffiliated"
        return "active"
