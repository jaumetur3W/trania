import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { http, type InvitationResendOut, type Role, type UserAccount } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Icon, Input, Modal, Select, Table } from "../ui";
import { FormBody, Loading, PageHead, dateFmt, useAction } from "./common";

const ROLES: Record<string, string> = {
  ADMIN: "Administrador",
  TRAINER: "Entrenador",
  MEMBER: "Socio",
  SUPERADMIN: "Superadmin",
};

function UserForm({
  user,
  gymId,
  onDone,
  onClose,
}: {
  user?: UserAccount;
  gymId: string | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const { me } = useAuth();
  const [f, setF] = useState({
    email: user?.email ?? "",
    first_name: user?.first_name ?? "",
    last_name: user?.last_name ?? "",
    phone: user?.phone ?? "",
    role: (user?.role ?? "MEMBER") as Role,
    authMode: "invitation" as "invitation" | "password" | "temporary",
    password: "",
    is_active: user?.is_active ?? true,
  });
  const [invitationResult, setInvitationResult] = useState<{ url: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { run, busy, error } = useAction();

  const assignable =
    me?.role === "SUPERADMIN" ? ["SUPERADMIN", "ADMIN", "TRAINER", "MEMBER"] : ["ADMIN", "TRAINER", "MEMBER"];

  const submit = async () => {
    if (!user && f.role !== "SUPERADMIN" && !gymId) {
      alert("Elige un gimnasio en la barra superior para crear este usuario.");
      return;
    }
    if (!user && f.authMode === "password" && (!f.password || f.password.length < 12)) {
      alert("La contraseña manual debe tener al menos 12 caracteres.");
      return;
    }

    const payload: Record<string, unknown> = {
      first_name: f.first_name,
      last_name: f.last_name,
      phone: f.phone || null,
      role: f.role,
    };

    if (user) {
      payload.is_active = f.is_active;
    } else {
      payload.email = f.email;
      payload.gym_id = f.role === "SUPERADMIN" ? null : gymId;
      if (f.authMode === "invitation") {
        payload.send_invitation = true;
      } else if (f.authMode === "password") {
        payload.password = f.password;
      }
    }

    let createdUser = null as UserAccount | null;
    const ok = await run(async () => {
      if (user) {
        await http.patch(`/users/${user.id}`, payload);
      } else {
        createdUser = await http.post<UserAccount>("/users", payload);
      }
    });

    if (ok) {
      onDone();
      if (createdUser && createdUser.invitation_token) {
        const fullUrl = `${window.location.origin}/activate?token=${createdUser.invitation_token}`;
        setInvitationResult({ url: fullUrl, token: createdUser.invitation_token });
      } else {
        onClose();
      }
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (invitationResult) {
    return (
      <Modal title="Usuario creado · Enlace de activación" onClose={onClose}>
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <Alert tone="success">
            La cuenta de usuario se ha creado con éxito con estado <strong>Invitación pendiente</strong>.
          </Alert>
          <p className="muted">
            Comparte el siguiente enlace con el usuario para que active su cuenta y establezca su contraseña:
          </p>
          <div
            style={{
              padding: "var(--space-3)",
              background: "var(--color-surface-subtle)",
              borderRadius: "var(--radius-md)",
              wordBreak: "break-all",
              fontFamily: "monospace",
              fontSize: "0.9rem",
              border: "1px solid var(--color-border)",
            }}
          >
            {invitationResult.url}
          </div>
          <div className="row" style={{ gap: "var(--space-2)" }}>
            <Button
              variant="primary"
              icon="card"
              onClick={() => copyToClipboard(invitationResult.url)}
            >
              {copied ? "¡Enlace copiado!" : "Copiar enlace de invitación"}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={user ? "Editar usuario" : "Nuevo usuario"} onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nombre">
            <Input required value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} />
          </Field>
          <Field label="Apellidos">
            <Input required value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} />
          </Field>
        </div>

        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Email">
            <Input
              type="email"
              required
              disabled={Boolean(user)}
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Field>
          <Field label="Teléfono">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Opcional" />
          </Field>
        </div>

        <Field label="Rol global">
          <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {assignable.map((r) => (
              <option key={r} value={r}>
                {ROLES[r]}
              </option>
            ))}
          </Select>
        </Field>

        {!user && (
          <>
            <Field label="Método de activación / credenciales">
              <Select
                value={f.authMode}
                onChange={(e) => setF({ ...f, authMode: e.target.value as "invitation" | "password" | "temporary" })}
              >
                <option value="invitation">Generar enlace de invitación (Recomendado)</option>
                <option value="temporary">Generar contraseña temporal automática</option>
                <option value="password">Fijar contraseña manual ahora</option>
              </Select>
            </Field>

            {f.authMode === "password" && (
              <Field label="Contraseña inicial (mín. 12 caracteres)">
                <Input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={f.password}
                  onChange={(e) => setF({ ...f, password: e.target.value })}
                />
              </Field>
            )}
          </>
        )}

        {user && (
          <label className="row" style={{ marginTop: "var(--space-2)" }}>
            <input
              type="checkbox"
              checked={f.is_active}
              onChange={(e) => setF({ ...f, is_active: e.target.checked })}
            />
            Cuenta de acceso activa
          </label>
        )}
      </FormBody>
    </Modal>
  );
}

function InvitationModal({
  user,
  onClose,
}: {
  user: UserAccount;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [data, setData] = useState<InvitationResendOut | null>(null);
  const { run, busy, error } = useAction();

  const handleResend = async () => {
    await run(async () => {
      const res = await http.post<InvitationResendOut>(`/users/${user.id}/resend-invitation`);
      setData(res);
    });
  };

  const copyUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const currentUrl = data
    ? `${window.location.origin}${data.invitation_url}`
    : user.invitation_token
    ? `${window.location.origin}/activate?token=${user.invitation_token}`
    : null;

  return (
    <Modal title={`Invitación de ${user.first_name} ${user.last_name}`} onClose={onClose}>
      <div className="stack" style={{ gap: "var(--space-4)" }}>
        {error && <Alert tone="danger">{error}</Alert>}
        {data && <Alert tone="success">Nuevo enlace de activación generado.</Alert>}

        <p className="muted">
          El usuario puede activar su cuenta y definir su contraseña usando este enlace seguro:
        </p>

        {currentUrl ? (
          <>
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
              {currentUrl}
            </div>
            <div className="row" style={{ gap: "var(--space-2)" }}>
              <Button variant="primary" icon="card" onClick={() => copyUrl(currentUrl)}>
                {copied ? "¡Enlace copiado!" : "Copiar enlace"}
              </Button>
              <Button variant="secondary" onClick={handleResend} busy={busy}>
                Regenerar nuevo token
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Cerrar
              </Button>
            </div>
          </>
        ) : (
          <div className="stack">
            <p className="muted">No hay un token activo para este usuario. Puedes generar uno nuevo ahora:</p>
            <Button variant="primary" onClick={handleResend} busy={busy}>
              Generar y enviar invitación
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }: { user: UserAccount; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [temp, setTemp] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { run, busy, error } = useAction();
  const submit = async () => {
    await run(async () => {
      const r = await http.post<{ temporary_password: string | null }>(
        `/users/${user.id}/reset-password`,
        pw ? { new_password: pw } : {}
      );
      setTemp(r.temporary_password);
      setDone(true);
    });
  };
  return (
    <Modal title={`Contraseña de ${user.first_name} ${user.last_name}`} onClose={onClose}>
      {done ? (
        <div className="stack">
          <Alert tone="success">Contraseña actualizada. Las sesiones abiertas de este usuario se han cerrado.</Alert>
          {temp && (
            <>
              <Alert tone="warning">
                Contraseña temporal (se muestra una sola vez). Entrégasela al usuario y pídele que la cambie:
              </Alert>
              <code
                style={{
                  fontSize: "1.2rem",
                  userSelect: "all",
                  padding: "var(--space-3)",
                  background: "var(--color-background)",
                  borderRadius: "var(--radius-md)",
                }}
                aria-label="Contraseña temporal"
              >
                {temp}
              </code>
            </>
          )}
          <Button onClick={onClose}>Cerrar</Button>
        </div>
      ) : (
        <FormBody
          onSubmit={submit}
          busy={busy}
          error={error}
          submitLabel={pw ? "Fijar contraseña" : "Generar contraseña temporal"}
        >
          <Field label="Nueva contraseña (vacío = generar una temporal)">
            <Input
              type="password"
              minLength={12}
              autoComplete="new-password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
          </Field>
          <Alert tone="info">Al cambiarla, el usuario tendrá que volver a iniciar sesión en todos sus dispositivos.</Alert>
        </FormBody>
      )}
    </Modal>
  );
}

export default function Users() {
  const navigate = useNavigate();
  const { me, gymId } = useAuth();
  const isRoot = me?.role === "SUPERADMIN";

  const [filter, setFilter] = useState({
    q: "",
    role: "",
    status: "",
    relationship: "",
    scope: "all",
  });

  const qs = new URLSearchParams({ limit: "200" });
  if (filter.q) qs.set("q", filter.q);
  if (filter.role) qs.set("role", filter.role);
  if (filter.status) qs.set("status", filter.status);
  if (filter.relationship) qs.set("relationship", filter.relationship);
  if (isRoot && filter.scope === "none") qs.set("unaffiliated", "true");
  if (isRoot && filter.scope === "gym" && gymId) qs.set("gym_id", gymId);

  const { data, error, loading, reload } = useApi<UserAccount[]>(`/users?${qs}`);
  const [edit, setEdit] = useState<UserAccount | "new" | null>(null);
  const [reset, setReset] = useState<UserAccount | null>(null);
  const [invitationModalUser, setInvitationModalUser] = useState<UserAccount | null>(null);
  const act = useAction();
  const target = isRoot ? gymId : me?.gym_id ?? null;

  return (
    <>
      <PageHead
        title="Usuarios"
        subtitle="Directorio unificado de identidades, vinculaciones y accesos"
        action={
          <Button icon="plus" onClick={() => setEdit("new")}>
            Nuevo usuario
          </Button>
        }
      />

      <div className="row" style={{ marginBottom: "var(--space-3)", flexWrap: "wrap", gap: "var(--space-2)" }}>
        <Input
          style={{ minWidth: 240, flex: 1 }}
          aria-label="Buscar usuario"
          placeholder="Buscar por nombre, email o ID"
          value={filter.q}
          onChange={(e) => setFilter({ ...filter, q: e.target.value })}
        />

        <Select
          aria-label="Filtrar por rol"
          value={filter.role}
          onChange={(e) => setFilter({ ...filter, role: e.target.value })}
        >
          <option value="">Todos los roles</option>
          {Object.entries(ROLES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filtrar por vinculación"
          value={filter.relationship}
          onChange={(e) => setFilter({ ...filter, relationship: e.target.value })}
        >
          <option value="">Todas las vinculaciones</option>
          <option value="member">Socios</option>
          <option value="employee">Equipo</option>
          <option value="none">Sin vinculación</option>
        </Select>

        <Select
          aria-label="Filtrar por estado"
          value={filter.status}
          onChange={(e) => setFilter({ ...filter, status: e.target.value })}
        >
          <option value="">Todos los estados</option>
          <option value="active">Activo</option>
          <option value="invited">Invitación pendiente</option>
          <option value="blocked">Bloqueado</option>
        </Select>

        {isRoot && (
          <Select
            aria-label="Filtrar por gimnasio"
            value={filter.scope}
            onChange={(e) => setFilter({ ...filter, scope: e.target.value })}
          >
            <option value="all">Todos los gimnasios</option>
            <option value="none">Sin gimnasio</option>
            {gymId && <option value="gym">Solo el gimnasio seleccionado</option>}
          </Select>
        )}
      </div>

      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}

      <Card flush>
        {data && (
          <Table
            rows={data}
            rowKey={(u) => u.id}
            columns={[
              {
                header: "Usuario",
                cell: (u) => (
                  <div>
                    <strong>
                      {u.first_name} {u.last_name}
                    </strong>
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      {u.email} {u.phone ? `· ${u.phone}` : ""}
                    </div>
                  </div>
                ),
              },
              {
                header: "Gimnasio",
                cell: (u) =>
                  u.gym_name ?? (
                    <span className="muted">{u.role === "SUPERADMIN" ? "Plataforma" : "Sin gimnasio"}</span>
                  ),
              },
              {
                header: "Rol global",
                cell: (u) => (
                  <Badge tone={u.role === "MEMBER" ? "neutral" : u.role === "SUPERADMIN" ? "accent" : "info"}>
                    {ROLES[u.role] || u.role}
                  </Badge>
                ),
              },
              {
                header: "Vinculación",
                cell: (u) => (
                  <div className="row" style={{ gap: "var(--space-1)", flexWrap: "wrap" }}>
                    {u.is_member && <Badge tone="accent">Socio</Badge>}
                    {u.is_employee && (
                      <Badge tone="info">
                        Equipo: {u.employee_job_title || "Empleado"}
                      </Badge>
                    )}
                    {!u.is_member && !u.is_employee && (
                      <span className="muted" style={{ fontSize: "0.85rem" }}>
                        Sin vinculación
                      </span>
                    )}
                  </div>
                ),
              },
              {
                header: "Estado",
                cell: (u) => {
                  const st = u.account_status ?? (u.is_active ? "active" : "blocked");
                  if (st === "invited") return <Badge tone="warning">Invitación pendiente</Badge>;
                  if (st === "blocked" || !u.is_active) return <Badge tone="danger">Bloqueado</Badge>;
                  if (st === "unaffiliated") return <Badge tone="neutral">Sin gimnasio</Badge>;
                  return <Badge tone="success">Activo</Badge>;
                },
              },
              {
                header: "Registro",
                cell: (u) => (
                  <span className="muted" style={{ fontSize: "0.85rem" }}>
                    {u.created_at ? dateFmt(u.created_at) : "—"}
                  </span>
                ),
              },
              {
                header: "",
                cell: (u) => (
                  <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: "4px" }}>
                    {u.is_member && (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Ver detalle del socio"
                        onClick={() => navigate(`/members?q=${encodeURIComponent(u.email)}`)}
                      >
                        Socio
                      </Button>
                    )}
                    {u.is_employee && (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Ver detalle en el equipo"
                        onClick={() => navigate(`/team`)}
                      >
                        Equipo
                      </Button>
                    )}
                    {u.account_status === "invited" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setInvitationModalUser(u)}
                      >
                        Invitación
                      </Button>
                    )}
                    {u.id !== me?.id && (
                      <Button size="sm" variant="secondary" onClick={() => setReset(u)}>
                        Contraseña
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="edit"
                      aria-label={`Editar ${u.first_name}`}
                      onClick={() => setEdit(u)}
                    />
                    {u.id !== me?.id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        aria-label={`Dar de baja a ${u.first_name}`}
                        onClick={async () => {
                          if (
                            confirm(`¿Dar de baja la cuenta de ${u.email}? El acceso quedará bloqueado.`) &&
                            (await act.run(() => http.del(`/users/${u.id}`)))
                          ) {
                            reload();
                          }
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
        <UserForm
          user={edit === "new" ? undefined : edit}
          gymId={target}
          onDone={reload}
          onClose={() => setEdit(null)}
        />
      )}

      {reset && <ResetPasswordModal user={reset} onClose={() => setReset(null)} />}

      {invitationModalUser && (
        <InvitationModal user={invitationModalUser} onClose={() => setInvitationModalUser(null)} />
      )}
    </>
  );
}
