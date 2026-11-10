import { useEffect, useState } from "react";
import { http, type Employee, type FinePermissions, type Schedule, type ShiftSchedule, type UserLookupOut } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table } from "../ui";
import { FormBody, Loading, PageHead, dateTimeFmt, useAction } from "./common";

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

function defaultWeekSchedule(): ShiftSchedule[] {
  return WEEKDAYS.map((name, i) => ({
    day: i,
    name,
    enabled: i < 5, // Lunes a Viernes por defecto
    start_time: "08:00",
    end_time: "15:00",
  }));
}

function EmployeeForm({
  employee,
  onDone,
  onClose,
}: {
  employee?: Employee;
  onDone: () => void;
  onClose: () => void;
}) {
  const [accountMode, setAccountMode] = useState<"create" | "link">("create");
  const [selectedUser, setSelectedUser] = useState<UserLookupOut | null>(null);
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupResults, setLookupResults] = useState<UserLookupOut[]>([]);
  const [searching, setSearching] = useState(false);

  const [authMethod, setAuthMethod] = useState<"invitation" | "temporary" | "password">("invitation");
  const [password, setPassword] = useState("");

  const [f, setF] = useState({
    first_name: employee?.first_name ?? "",
    last_name: employee?.last_name ?? "",
    email: employee?.email ?? "",
    phone: "",
    job_title: employee?.job_title ?? "",
    is_trainer: employee?.is_trainer ?? true,
    specialties: employee?.specialties.join(", ") ?? "",
  });

  const [perms, setPerms] = useState<FinePermissions>({
    can_manage_classes: Boolean(employee?.fine_permissions?.can_manage_classes),
    can_manage_members: Boolean(employee?.fine_permissions?.can_manage_members),
    can_view_reports: Boolean(employee?.fine_permissions?.can_view_reports),
  });

  const [successInfo, setSuccessInfo] = useState<{
    temporary_password?: string | null;
    invitation_url?: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const { run, busy, error } = useAction();

  // Búsqueda en vivo de usuarios existentes para incorporar al equipo
  useEffect(() => {
    if (employee || accountMode !== "link") return;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const qParam = lookupQuery ? `?q=${encodeURIComponent(lookupQuery)}` : "";
        const res = await http.get<UserLookupOut[]>(`/users/lookup${qParam}`);
        setLookupResults(res);
      } catch {
        setLookupResults([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [lookupQuery, accountMode, employee]);

  const selectExistingUser = (u: UserLookupOut) => {
    setSelectedUser(u);
    setF((cur) => ({
      ...cur,
      first_name: u.first_name,
      last_name: u.last_name,
      email: u.email,
      phone: u.phone ?? cur.phone,
    }));
  };

  const copyText = (txt: string) => {
    navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const submit = async () => {
    if (!employee) {
      if (accountMode === "create") {
        if (!f.email) {
          alert("El email es obligatorio para crear la cuenta de usuario del empleado.");
          return;
        }
        if (authMethod === "password" && (!password || password.length < 12)) {
          alert("La contraseña debe tener al menos 12 caracteres.");
          return;
        }
      } else if (accountMode === "link" && !selectedUser) {
        alert("Selecciona un usuario existente para incorporar.");
        return;
      }
    }

    const body: Record<string, unknown> = {
      first_name: f.first_name,
      last_name: f.last_name,
      email: f.email || null,
      phone: f.phone || null,
      job_title: f.job_title || null,
      is_trainer: f.is_trainer,
      specialties: f.specialties
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      fine_permissions: perms,
    };

    if (!employee) {
      if (accountMode === "create") {
        body.create_user = true;
        if (authMethod === "invitation") {
          body.send_invitation = true;
        } else if (authMethod === "password") {
          body.password = password;
        }
      } else if (accountMode === "link" && selectedUser) {
        body.user_id = selectedUser.id;
      }
    }

    let created: (Employee & { temporary_password?: string | null; invitation_url?: string | null }) | undefined;
    const ok = await run(async () => {
      const res = employee
        ? await http.patch<Employee>(`/employees/${employee.id}`, body)
        : await http.post<Employee & { temporary_password?: string | null; invitation_url?: string | null }>("/employees", body);
      created = res;
    });

    if (ok && created) {
      if (created.temporary_password || created.invitation_url) {
        setSuccessInfo({
          temporary_password: created.temporary_password,
          invitation_url: created.invitation_url
            ? `${window.location.origin}${created.invitation_url}`
            : null,
        });
        onDone();
      } else {
        onDone();
        onClose();
      }
    }
  };

  if (successInfo) {
    return (
      <Modal title="Miembro del equipo dado de alta" onClose={onClose}>
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <Alert tone="success">
            Ficha de empleado y cuenta de usuario creadas y vinculadas correctamente.
          </Alert>

          {successInfo.invitation_url && (
            <div className="stack" style={{ gap: "var(--space-2)" }}>
              <p className="muted">
                Comparte este enlace con el empleado para que active su cuenta y establezca su contraseña:
              </p>
              <div
                style={{
                  padding: "var(--space-3)",
                  background: "var(--color-surface-subtle)",
                  borderRadius: "var(--radius-md)",
                  wordBreak: "break-all",
                  fontFamily: "monospace",
                  fontSize: "0.85rem",
                  border: "1px solid var(--color-border)",
                }}
              >
                {successInfo.invitation_url}
              </div>
              <Button variant="primary" icon="card" onClick={() => copyText(successInfo.invitation_url!)}>
                {copied ? "¡Enlace copiado!" : "Copiar enlace de invitación"}
              </Button>
            </div>
          )}

          {successInfo.temporary_password && (
            <div className="stack" style={{ gap: "var(--space-2)" }}>
              <Alert tone="warning">
                Contraseña temporal generada para el usuario. Se muestra una sola vez:
              </Alert>
              <code
                style={{
                  fontSize: "1.2rem",
                  userSelect: "all",
                  padding: "var(--space-3)",
                  background: "var(--color-background)",
                  borderRadius: "var(--radius-md)",
                  textAlign: "center",
                }}
              >
                {successInfo.temporary_password}
              </code>
              <Button variant="primary" onClick={() => copyText(successInfo.temporary_password!)}>
                {copied ? "¡Contraseña copiada!" : "Copiar contraseña temporal"}
              </Button>
            </div>
          )}

          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={employee ? "Editar empleado" : "Nuevo miembro del equipo"} onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        {!employee && (
          <div style={{ marginBottom: "var(--space-4)" }}>
            <label style={{ fontSize: "0.85rem", fontWeight: 600, display: "block", marginBottom: "var(--space-2)" }}>
              Tipo de incorporación
            </label>
            <div className="row" style={{ gap: "var(--space-2)" }}>
              <Button
                type="button"
                variant={accountMode === "create" ? "primary" : "secondary"}
                onClick={() => {
                  setAccountMode("create");
                  setSelectedUser(null);
                }}
              >
                Opción 1: Crear nuevo usuario
              </Button>
              <Button
                type="button"
                variant={accountMode === "link" ? "primary" : "secondary"}
                onClick={() => setAccountMode("link")}
              >
                Opción 2: Incorporar usuario existente
              </Button>
            </div>
          </div>
        )}

        {!employee && accountMode === "link" && (
          <div
            style={{
              padding: "var(--space-3)",
              background: "var(--color-surface-subtle)",
              borderRadius: "var(--radius-md)",
              marginBottom: "var(--space-4)",
              border: "1px solid var(--color-border)",
            }}
          >
            <strong>Buscar usuario en TranIA</strong>
            <p className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 8px 0" }}>
              Busca cuentas registradas en la plataforma para incorporarlas al equipo de este gimnasio:
            </p>
            <Input
              placeholder="Buscar por email, nombre o ID..."
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
            />

            {searching && <p className="muted" style={{ fontSize: "0.85rem", marginTop: "4px" }}>Buscando...</p>}

            {selectedUser && (
              <div
                style={{
                  marginTop: "var(--space-2)",
                  padding: "var(--space-2) var(--space-3)",
                  background: "var(--color-surface)",
                  borderRadius: "var(--radius-sm)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  border: "1px solid var(--color-accent)",
                }}
              >
                <div>
                  <Badge tone="accent">Usuario seleccionado</Badge>
                  <div style={{ fontWeight: 600, marginTop: "2px" }}>
                    {selectedUser.first_name} {selectedUser.last_name}
                  </div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>{selectedUser.email}</div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setSelectedUser(null)}>
                  Cambiar
                </Button>
              </div>
            )}

            {!selectedUser && lookupResults.length > 0 && (
              <div className="stack" style={{ gap: "4px", marginTop: "var(--space-2)", maxHeight: 180, overflowY: "auto" }}>
                {lookupResults.map((u) => {
                  const isBlocked = !u.can_link || u.link_status === "already_employee";
                  return (
                    <div
                      key={u.id}
                      style={{
                        padding: "6px 10px",
                        background: "var(--color-surface)",
                        borderRadius: "var(--radius-sm)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: "0.85rem",
                      }}
                    >
                      <div>
                        <strong>{u.first_name} {u.last_name}</strong> · <span className="muted">{u.email}</span>
                        {u.gym_name && <span className="muted"> ({u.gym_name})</span>}
                      </div>
                      {isBlocked ? (
                        <Badge tone="neutral">Ya en el equipo</Badge>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => selectExistingUser(u)}>
                          Incorporar
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nombre">
            <Input
              required
              value={f.first_name}
              onChange={(e) => setF({ ...f, first_name: e.target.value })}
              disabled={Boolean(selectedUser)}
            />
          </Field>
          <Field label="Apellidos">
            <Input
              required
              value={f.last_name}
              onChange={(e) => setF({ ...f, last_name: e.target.value })}
              disabled={Boolean(selectedUser)}
            />
          </Field>
        </div>

        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Email">
            <Input
              type="email"
              required={!employee && accountMode === "create"}
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
              disabled={Boolean(selectedUser)}
            />
          </Field>
          <Field label="Teléfono">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </Field>
        </div>

        <Field label="Puesto / Función">
          <Input
            value={f.job_title}
            onChange={(e) => setF({ ...f, job_title: e.target.value })}
            placeholder="Ej. Entrenador Personal, Fisioterapeuta, Recepción"
          />
        </Field>

        <Field label="Especialidades (separadas por comas)">
          <Input
            value={f.specialties}
            onChange={(e) => setF({ ...f, specialties: e.target.value })}
            placeholder="Ej. Hipertrofia, Fuerza, Readaptación"
          />
        </Field>

        <label className="row" style={{ marginTop: "var(--space-1)" }}>
          <input
            type="checkbox"
            checked={f.is_trainer}
            onChange={(e) => setF({ ...f, is_trainer: e.target.checked })}
          />{" "}
          Es profesor / entrenador (rol TRAINER con acceso a clientes y rutinas)
        </label>
        {employee && employee.is_trainer && !f.is_trainer && (
          <Alert tone="warning">Al dejar de ser entrenador se desasignan sus clientes.</Alert>
        )}

        {!employee && accountMode === "create" && (
          <div style={{ marginTop: "var(--space-3)", marginBottom: "var(--space-2)" }}>
            <Field label="Método de activación / credenciales">
              <Select
                value={authMethod}
                onChange={(e) => setAuthMethod(e.target.value as "invitation" | "temporary" | "password")}
              >
                <option value="invitation">Generar enlace de activación / invitar (Recomendado)</option>
                <option value="temporary">Generar contraseña temporal automática</option>
                <option value="password">Fijar contraseña manual ahora</option>
              </Select>
            </Field>

            {authMethod === "password" && (
              <Field label="Contraseña inicial (mín. 12 caracteres)">
                <Input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Mín. 12 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            )}
          </div>
        )}

        <div
          style={{
            marginTop: "var(--space-4)",
            paddingTop: "var(--space-3)",
            borderTop: "1px solid var(--color-border)",
          }}
        >
          <strong style={{ fontSize: "0.9rem" }}>Permisos delegados adicionales</strong>
          <p className="muted" style={{ margin: "2px 0 8px 0", fontSize: "0.8rem" }}>
            Habilita capacidades de gestión sin necesidad de asignar rol completo de administrador.
          </p>
          <div className="stack" style={{ gap: "var(--space-2)" }}>
            <label className="row">
              <input
                type="checkbox"
                checked={perms.can_manage_classes}
                onChange={(e) => setPerms({ ...perms, can_manage_classes: e.target.checked })}
              />
              Gestión de clases y programación de sesiones
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={perms.can_manage_members}
                onChange={(e) => setPerms({ ...perms, can_manage_members: e.target.checked })}
              />
              Alta y gestión de socios del centro
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={perms.can_view_reports}
                onChange={(e) => setPerms({ ...perms, can_view_reports: e.target.checked })}
              />
              Consulta de informes y recaudación económica
            </label>
          </div>
        </div>
      </FormBody>
    </Modal>
  );
}

function WorkScheduleModal({
  employee,
  onDone,
  onClose,
}: {
  employee: Employee;
  onDone: () => void;
  onClose: () => void;
}) {
  const [schedule, setSchedule] = useState<ShiftSchedule[]>(() => {
    if (employee.work_schedule && employee.work_schedule.length > 0) {
      return WEEKDAYS.map((name, i) => {
        const found = employee.work_schedule?.find((s) => s.day === i);
        return found ?? { day: i, name, enabled: false, start_time: "08:00", end_time: "15:00" };
      });
    }
    return defaultWeekSchedule();
  });
  const { run, busy, error } = useAction();

  const applyTemplate = (type: "morning" | "afternoon" | "weekend") => {
    if (type === "morning") {
      setSchedule(
        WEEKDAYS.map((name, i) => ({
          day: i,
          name,
          enabled: i < 5,
          start_time: "07:00",
          end_time: "15:00",
        }))
      );
    } else if (type === "afternoon") {
      setSchedule(
        WEEKDAYS.map((name, i) => ({
          day: i,
          name,
          enabled: i < 5,
          start_time: "14:00",
          end_time: "22:00",
        }))
      );
    } else {
      setSchedule(
        WEEKDAYS.map((name, i) => ({
          day: i,
          name,
          enabled: i >= 5,
          start_time: "09:00",
          end_time: "14:00",
        }))
      );
    }
  };

  const updateDay = (day: number, patch: Partial<ShiftSchedule>) => {
    setSchedule((prev) => prev.map((s) => (s.day === day ? { ...s, ...patch } : s)));
  };

  const submit = async () => {
    if (await run(() => http.patch(`/employees/${employee.id}`, { work_schedule: schedule }))) {
      onDone();
      onClose();
    }
  };

  return (
    <Modal title={`Horario laboral · ${employee.first_name} ${employee.last_name}`} onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <div className="row" style={{ gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-2)" }}>
          <span className="muted" style={{ fontSize: "0.85rem", alignSelf: "center" }}>
            Plantillas:
          </span>
          <Button type="button" size="sm" variant="secondary" onClick={() => applyTemplate("morning")}>
            Mañanas (07-15h)
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => applyTemplate("afternoon")}>
            Tardes (14-22h)
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => applyTemplate("weekend")}>
            Fines de semana
          </Button>
        </div>

        <div className="stack" style={{ gap: "var(--space-2)" }}>
          {schedule.map((shift) => (
            <div
              key={shift.day}
              style={{
                display: "grid",
                gridTemplateColumns: "110px 1fr 1fr",
                alignItems: "center",
                gap: "var(--space-2)",
                padding: "8px 12px",
                borderRadius: "var(--radius-md)",
                background: shift.enabled ? "var(--color-surface-raised)" : "transparent",
                border: "1px solid",
                borderColor: shift.enabled ? "var(--color-border)" : "transparent",
                opacity: shift.enabled ? 1 : 0.6,
              }}
            >
              <label className="row" style={{ fontWeight: 600, fontSize: "0.9rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={shift.enabled}
                  onChange={(e) => updateDay(shift.day, { enabled: e.target.checked })}
                />
                {WEEKDAYS[shift.day]}
              </label>

              <div>
                <Input
                  type="time"
                  disabled={!shift.enabled}
                  value={shift.start_time}
                  onChange={(e) => updateDay(shift.day, { start_time: e.target.value })}
                />
              </div>

              <div>
                <Input
                  type="time"
                  disabled={!shift.enabled}
                  value={shift.end_time}
                  onChange={(e) => updateDay(shift.day, { end_time: e.target.value })}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="row" style={{ justifyContent: "flex-end", gap: "var(--space-2)", marginTop: "var(--space-4)" }}>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            Guardar horario
          </Button>
        </div>
      </FormBody>
    </Modal>
  );
}

function AgendaModal({ e, onClose }: { e: Employee; onClose: () => void }) {
  const { data, error, loading } = useApi<Schedule[]>(`/employees/${e.id}/schedule`);
  return (
    <Modal title={`Agenda · ${e.first_name} ${e.last_name}`} onClose={onClose}>
      <Loading error={error} loading={loading} />
      {data && (
        <Table
          rows={data}
          rowKey={(s) => s.id}
          empty="Sin sesiones próximas"
          columns={[
            { header: "Horario", cell: (s) => dateTimeFmt(s.starts_at) },
            {
              header: "Ocupación",
              numeric: true,
              cell: (s) => (
                <span className="num">
                  {s.booked_count}/{s.capacity}
                </span>
              ),
            },
          ]}
        />
      )}
    </Modal>
  );
}

export default function Employees() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const { data, error, loading, reload } = useApi<Employee[]>(needsGym ? null : "/employees");
  const [edit, setEdit] = useState<Employee | "new" | null>(null);
  const [agenda, setAgenda] = useState<Employee | null>(null);
  const [scheduleModal, setScheduleModal] = useState<Employee | null>(null);
  const act = useAction();
  if (needsGym)
    return (
      <>
        <PageHead title="Equipo" />
        <Alert tone="info">Elige un gimnasio en la barra superior.</Alert>
      </>
    );
  const manage = can("employees:manage");

  const scheduleSummary = (emp: Employee) => {
    const active = (emp.work_schedule ?? []).filter((s) => s.enabled);
    if (!active.length) return "Sin turno";
    const days = active.map((s) => WEEKDAYS[s.day].slice(0, 2)).join(", ");
    return `${days} (${active[0].start_time} - ${active[0].end_time})`;
  };

  return (
    <>
      <PageHead
        title="Equipo"
        subtitle="Empleados, turnos de trabajo y profesores de clase"
        action={
          manage && (
            <Button icon="plus" onClick={() => setEdit("new")}>
              Nuevo empleado
            </Button>
          )
        }
      />
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>
        {data && (
          <Table
            rows={data}
            rowKey={(x) => x.id}
            empty="Aún no hay empleados"
            columns={[
              {
                header: "Nombre",
                cell: (x) => (
                  <strong>
                    {x.first_name} {x.last_name}
                  </strong>
                ),
              },
              { header: "Puesto", cell: (x) => x.job_title ?? "—" },
              {
                header: "Rol",
                cell: (x) =>
                  x.is_trainer ? <Badge tone="primary">Profesor</Badge> : <Badge>Personal</Badge>,
              },
              {
                header: "Horario semanal",
                cell: (x) => (
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    {scheduleSummary(x)}
                  </span>
                ),
              },
              {
                header: "Especialidades",
                cell: (x) => (x.specialties.length ? x.specialties.join(", ") : "—"),
              },
              {
                header: "",
                cell: (x) => (
                  <div
                    className="row"
                    style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: "var(--space-1)" }}
                  >
                    {manage && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="clock"
                        onClick={() => setScheduleModal(x)}
                      >
                        Horario
                      </Button>
                    )}
                    {x.is_trainer && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="calendar"
                        onClick={() => setAgenda(x)}
                      >
                        Agenda
                      </Button>
                    )}
                    {manage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="edit"
                        aria-label={`Editar ${x.first_name}`}
                        onClick={() => setEdit(x)}
                      />
                    )}
                    {manage && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        aria-label={`Dar de baja a ${x.first_name}`}
                        onClick={async () => {
                          if (
                            confirm(
                              `¿Dar de baja a ${x.first_name}? Deja de formar parte del equipo de este gimnasio pero su cuenta de usuario se conserva.`
                            ) &&
                            (await act.run(() => http.del(`/employees/${x.id}`)))
                          )
                            reload();
                        }}
                      />
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>
      {edit && (
        <EmployeeForm
          employee={edit === "new" ? undefined : edit}
          onDone={reload}
          onClose={() => setEdit(null)}
        />
      )}
      {agenda && <AgendaModal e={agenda} onClose={() => setAgenda(null)} />}
      {scheduleModal && (
        <WorkScheduleModal
          employee={scheduleModal}
          onDone={reload}
          onClose={() => setScheduleModal(null)}
        />
      )}
    </>
  );
}
