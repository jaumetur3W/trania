"""Fuente única de verdad de roles y permisos.

La migración inicial siembra las tablas `roles`, `permissions` y `role_permissions`
a partir de una copia literal de este mapa; un test comprueba que ambas coinciden.
La autorización se evalúa en backend con este mapa (sin consulta por petición).
"""
from enum import StrEnum


class Role(StrEnum):
    SUPERADMIN = "SUPERADMIN"
    ADMIN = "ADMIN"
    TRAINER = "TRAINER"
    MEMBER = "MEMBER"


class Permission(StrEnum):
    GYMS_CREATE = "gyms:create"
    GYMS_READ_ALL = "gyms:read_all"
    GYMS_READ_OWN = "gyms:read_own"
    GYMS_UPDATE = "gyms:update"          # cualquier gimnasio
    GYMS_UPDATE_OWN = "gyms:update_own"  # solo su gimnasio (configuración)
    GYMS_DEACTIVATE = "gyms:deactivate"
    USERS_CREATE = "users:create"
    USERS_READ = "users:read"            # listar/consultar usuarios de su ámbito
    USERS_UPDATE = "users:update"
    USERS_DEACTIVATE = "users:deactivate"
    AUDIT_READ = "audit:read"
    # --- Fase 2 ---
    MEMBERS_CREATE = "members:create"
    MEMBERS_READ = "members:read"        # TRAINER: todos los socios de su gimnasio (entrenadores generales)
    MEMBERS_UPDATE = "members:update"
    MEMBERS_DELETE = "members:delete"
    EMPLOYEES_READ = "employees:read"
    EMPLOYEES_MANAGE = "employees:manage"
    PLANS_READ = "plans:read"
    PLANS_MANAGE = "plans:manage"
    MEMBERSHIPS_READ = "memberships:read"
    MEMBERSHIPS_MANAGE = "memberships:manage"
    PAYMENTS_READ = "payments:read"
    PAYMENTS_MANAGE = "payments:manage"  # registrar, cobrar, devolver, facturar
    REPORTS_READ = "reports:read"
    FACILITIES_READ = "facilities:read"
    FACILITIES_MANAGE = "facilities:manage"
    EQUIPMENT_MANAGE = "equipment:manage"  # alta/edición de máquinas y material (ADMIN y TRAINER)
    CLASSES_READ = "classes:read"
    CLASSES_MANAGE = "classes:manage"
    BOOKINGS_MANAGE = "bookings:manage"  # reservar/cancelar por cualquier socio
    BOOKINGS_SELF = "bookings:self"      # el socio gestiona sus propias reservas
    ATTENDANCE_MANAGE = "attendance:manage"
    ACCESS_SCAN = "access:scan"
    ACCESS_READ = "access:read"
    DASHBOARD_READ = "dashboard:read"
    # --- Compra online ---
    CHECKOUT_SELF = "checkout:self"
    # --- Fase 3: inteligencia deportiva ---
    EXERCISES_READ = "exercises:read"
    EXERCISES_MANAGE = "exercises:manage"
    SPORT_READ = "sport:read"            # perfil deportivo de los socios de su ámbito
    SPORT_WRITE = "sport:write"
    WORKOUTS_READ = "workouts:read"
    WORKOUTS_GENERATE = "workouts:generate"
    WORKOUTS_SELF = "workouts:self"      # el socio gestiona su propio perfil y rutinas


P = Permission
_PHASE1_ADMIN = {P.GYMS_READ_OWN, P.GYMS_UPDATE_OWN, P.USERS_CREATE, P.USERS_READ,
                 P.USERS_UPDATE, P.USERS_DEACTIVATE, P.AUDIT_READ}
_PHASE2_ADMIN = {
    P.MEMBERS_CREATE, P.MEMBERS_READ, P.MEMBERS_UPDATE, P.MEMBERS_DELETE, P.EMPLOYEES_READ,
    P.EMPLOYEES_MANAGE, P.PLANS_READ, P.PLANS_MANAGE, P.MEMBERSHIPS_READ, P.MEMBERSHIPS_MANAGE,
    P.PAYMENTS_READ, P.PAYMENTS_MANAGE, P.REPORTS_READ, P.FACILITIES_READ, P.FACILITIES_MANAGE, P.EQUIPMENT_MANAGE,
    P.CLASSES_READ, P.CLASSES_MANAGE, P.BOOKINGS_MANAGE, P.ATTENDANCE_MANAGE, P.ACCESS_SCAN,
    P.ACCESS_READ, P.DASHBOARD_READ, P.EXERCISES_READ, P.EXERCISES_MANAGE, P.SPORT_READ, P.SPORT_WRITE,
    P.WORKOUTS_READ, P.WORKOUTS_GENERATE,
}
ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.SUPERADMIN: frozenset(Permission),
    Role.ADMIN: frozenset(_PHASE1_ADMIN | _PHASE2_ADMIN),
    Role.TRAINER: frozenset({
        P.GYMS_READ_OWN, P.MEMBERS_READ, P.PLANS_READ, P.MEMBERSHIPS_READ, P.FACILITIES_READ,
        P.CLASSES_READ, P.BOOKINGS_MANAGE, P.ATTENDANCE_MANAGE, P.ACCESS_SCAN,
        P.EXERCISES_READ, P.EXERCISES_MANAGE, P.EQUIPMENT_MANAGE, P.SPORT_READ, P.SPORT_WRITE,
        P.WORKOUTS_READ, P.WORKOUTS_GENERATE,
    }),
    Role.MEMBER: frozenset({P.GYMS_READ_OWN, P.PLANS_READ, P.CLASSES_READ, P.BOOKINGS_SELF, P.CHECKOUT_SELF,
                         P.EXERCISES_READ, P.WORKOUTS_SELF}),
}

# Qué roles puede asignar cada rol al crear/editar usuarios.
ASSIGNABLE_ROLES: dict[Role, frozenset[Role]] = {
    Role.SUPERADMIN: frozenset(Role),
    Role.ADMIN: frozenset({Role.ADMIN, Role.TRAINER, Role.MEMBER}),
    Role.TRAINER: frozenset(),
    Role.MEMBER: frozenset(),
}
