import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { http, type Member, type Plan, type UserLookupOut } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Avatar, Badge, Button, Card, Field, Icon, Input, Modal, PhotoUploader, QrCode, Select, Table, Textarea } from "../ui";
import { FormBody, Loading, PageHead, dateFmt, useAction } from "./common";

function generateSecurePassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*";
  const arr = new Uint8Array(14);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

function QrModal({ member, onClose }: { member: Member; onClose: () => void }) {
  const { data, error } = useApi<{ access_code: string }>(`/members/${member.id}/qr`);
  return (
    <Modal title={`QR de acceso · ${member.first_name}`} onClose={onClose}>
      {error && <Alert tone="danger">{error}</Alert>}
      {data && <QrCode value={data.access_code} size={220} label="Código QR de acceso" />}
      <p className="muted">Código personal de acceso. Si se compromete, genera uno nuevo desde la ficha del socio.</p>
    </Modal>
  );
}

function MemberForm({ member, onDone, onClose }: { member?: Member; onDone: () => void; onClose: () => void }) {
  const { me, gymId } = useAuth();
  const plans = useApi<Plan[]>(member ? null : "/plans");

  const [accountMode, setAccountMode] = useState<"create" | "link">("create");
  const [selectedUser, setSelectedUser] = useState<UserLookupOut | null>(null);
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupResults, setLookupResults] = useState<UserLookupOut[]>([]);
  const [searching, setSearching] = useState(false);

  const [authMethod, setAuthMethod] = useState<"invitation" | "temporary" | "password">("invitation");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [planId, setPlanId] = useState("");

  const [successInfo, setSuccessInfo] = useState<{
    temporary_password?: string | null;
    invitation_url?: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const [f, setF] = useState({
    first_name: member?.first_name ?? "",
    last_name: member?.last_name ?? "",
    email: member?.email ?? "",
    phone: member?.phone ?? "",
    birth_date: "",
    emergency_contact: "",
    notes: member?.notes ?? "",
    status: member?.status ?? "active",
  });

  const { run, busy, error } = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  // Búsqueda en vivo de usuarios existentes para vincular
  useEffect(() => {
    if (member || accountMode !== "link") return;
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
  }, [lookupQuery, accountMode, member]);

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
    if (!member) {
      if (accountMode === "create") {
        if (!f.email) {
          alert("El email es obligatorio para crear la cuenta de usuario del socio.");
          return;
        }
        if (authMethod === "password" && (!password || password.length < 12)) {
          alert("La contraseña debe tener al menos 12 caracteres.");
          return;
        }
      } else if (accountMode === "link") {
        if (!selectedUser) {
          alert("Selecciona un usuario existente para vincular.");
          return;
        }
      }
    }

    const body: Record<string, unknown> = {
      ...f,
      email: f.email || null,
      phone: f.phone || null,
      notes: f.notes || null,
      birth_date: f.birth_date || null,
      emergency_contact: f.emergency_contact || null,
    };

    if (!member) {
      if (accountMode === "create") {
        body.create_user = true;
        if (password) {
          body.password = password;
        } else if (authMethod === "invitation") {
          body.send_invitation = true;
        }
      } else if (accountMode === "link" && selectedUser) {
        body.user_id = selectedUser.id;
      }

      if (planId) {
        body.plan_id = planId;
      }
    }

    let createdMember: (Member & { temporary_password?: string | null; invitation_url?: string | null }) | undefined;
    const ok = await run(async () => {
      const res = member
        ? await http.patch<Member>(`/members/${member.id}`, body)
        : await http.post<Member & { temporary_password?: string | null; invitation_url?: string | null }>("/members", body);
      createdMember = res;
    });

    if (ok && createdMember) {
      if (createdMember.temporary_password || createdMember.invitation_url) {
        setSuccessInfo({
          temporary_password: createdMember.temporary_password,
          invitation_url: createdMember.invitation_url
            ? `${window.location.origin}${createdMember.invitation_url}`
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
      <Modal title="Socio creado con éxito" onClose={onClose}>
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <Alert tone="success">
            Ficha de socio y cuenta de acceso creadas y vinculadas correctamente.
          </Alert>

          {successInfo.invitation_url && (
            <div className="stack" style={{ gap: "var(--space-2)" }}>
              <p className="muted">
                Comparte este enlace de activación con el socio para que establezca su contraseña personal:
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
              <Button
                variant="primary"
                icon="card"
                onClick={() => copyText(successInfo.invitation_url!)}
              >
                {copied ? "¡Enlace copiado!" : "Copiar enlace de activación"}
              </Button>
            </div>
          )}

          {successInfo.temporary_password && (
            <div className="stack" style={{ gap: "var(--space-2)" }}>
              <Alert tone="warning">
                Contraseña temporal generada para el usuario. Se muestra una única vez. Entrégasela al socio:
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
              <Button
                variant="primary"
                onClick={() => copyText(successInfo.temporary_password!)}
              >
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
    <Modal title={member ? "Editar socio" : "Nuevo socio"} onClose={onClose}>
      {member && (
        <PhotoUploader
          path={`/members/${member.id}/photo`}
          name={`${member.first_name} ${member.last_name}`}
          hasPhoto={Boolean(member.has_photo)}
          onChanged={onDone}
        />
      )}

      <FormBody onSubmit={submit} busy={busy} error={error}>
        {!member && (
          <div style={{ marginBottom: "var(--space-3)" }}>
            <Field label="Acceso a la app de socios">
              <Select
                aria-label="Acceso a la app de socios"
                value={accountMode}
                onChange={(e) => {
                  const m = e.target.value as "create" | "link";
                  setAccountMode(m);
                  if (m !== "link") setSelectedUser(null);
                }}
              >
                <option value="create">Crear nuevo usuario (Opción 1: Acceso a TranIA)</option>
                <option value="link">Vincular usuario registrado existente (Opción 2)</option>
              </Select>
            </Field>
          </div>
        )}

        {!member && accountMode === "link" && (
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
              Busca cuentas registradas por email, nombre o ID para vincularlas a este gimnasio sin duplicar identidades:
            </p>
            <Input
              placeholder="Buscar por email o nombre..."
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
                  const isBlocked = !u.can_link || u.link_status === "already_member";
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
                        <Badge tone="neutral">Ya vinculado</Badge>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => selectExistingUser(u)}>
                          Vincular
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
            <Input required value={f.first_name} onChange={set("first_name")} disabled={Boolean(selectedUser)} />
          </Field>
          <Field label="Apellidos">
            <Input required value={f.last_name} onChange={set("last_name")} disabled={Boolean(selectedUser)} />
          </Field>
        </div>

        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Email">
            <Input
              type="email"
              required={!member && accountMode === "create"}
              value={f.email}
              onChange={set("email")}
              disabled={Boolean(selectedUser)}
            />
          </Field>
          <Field label="Teléfono">
            <Input value={f.phone} onChange={set("phone")} />
          </Field>
        </div>

        {!member && accountMode === "create" && (
          <div style={{ marginTop: "var(--space-2)", marginBottom: "var(--space-3)" }}>
            <Field label="Contraseña inicial del usuario (mín. 12 caracteres)">
              <div className="row" style={{ gap: "var(--space-2)" }}>
                <Input
                  type={showPassword ? "text" : "password"}
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Mín. 12 caracteres (o pulsar Generar)"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (e.target.value) setAuthMethod("password");
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const gen = generateSecurePassword();
                    setPassword(gen);
                    setShowPassword(true);
                    setAuthMethod("password");
                  }}
                >
                  Generar
                </Button>
              </div>
            </Field>

            {!password && (
              <Field label="Método de activación alternativo">
                <Select
                  value={authMethod}
                  onChange={(e) => setAuthMethod(e.target.value as "invitation" | "temporary" | "password")}
                >
                  <option value="invitation">Generar enlace de activación / invitar (Recomendado)</option>
                  <option value="temporary">Generar contraseña temporal automática</option>
                </Select>
              </Field>
            )}
          </div>
        )}

        {!member && (
          <Field label="Membresía / Tarifa inicial (Opcional)">
            <Select aria-label="Tarifa o mensualidad" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">Sin mensualidad inicial (asignar más tarde)</option>
              {plans.data
                ?.filter((p) => p.is_active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {(p.price_cents / 100).toFixed(2)} € ({p.duration_days} días)
                  </option>
                ))}
            </Select>
          </Field>
        )}

        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Fecha de nacimiento">
            <Input type="date" value={f.birth_date} onChange={set("birth_date")} />
          </Field>
          <Field label="Contacto de emergencia">
            <Input value={f.emergency_contact} onChange={set("emergency_contact")} placeholder="Nombre y teléfono" />
          </Field>
        </div>

        {member && (
          <Field label="Estado">
            <Select value={f.status} onChange={set("status")}>
              <option value="active">Activo</option>
              <option value="inactive">Inactivo</option>
            </Select>
          </Field>
        )}

        <Field label="Notas y observaciones">
          <Textarea value={f.notes} onChange={set("notes")} />
        </Field>
      </FormBody>
    </Modal>
  );
}

export default function Members() {
  const { me, gymId, can } = useAuth();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [edit, setEdit] = useState<Member | "new" | null>(null);
  const [qr, setQr] = useState<Member | null>(null);
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const path = `/members?limit=200${q ? `&q=${encodeURIComponent(q)}` : ""}${status ? `&status=${status}` : ""}`;
  const { data, error, loading, reload } = useApi<Member[]>(needsGym ? null : path);
  const del = useAction();

  if (needsGym)
    return (
      <>
        <PageHead title="Socios" />
        <Alert tone="info">Elige un gimnasio en la barra superior.</Alert>
      </>
    );

  return (
    <>
      <PageHead
        title="Socios"
        subtitle={me?.role === "TRAINER" ? "Tus clientes asignados" : "Gestión de socios del gimnasio"}
        action={
          can("members:create") && (
            <Button icon="plus" onClick={() => setEdit("new")}>
              Nuevo socio
            </Button>
          )
        }
      />
      <Card flush>
        <div className="toolbar" style={{ padding: "var(--space-4)" }}>
          <Field label="Buscar">
            <Input placeholder="Nombre, apellidos o email" value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
          <Field label="Estado">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </Select>
          </Field>
        </div>
        <Loading error={error} loading={loading} />
        {del.error && <Alert tone="danger">{del.error}</Alert>}
        {data && (
          <Table
            rows={data}
            rowKey={(m) => m.id}
            empty="No hay socios con esos filtros"
            columns={[
              {
                header: "Nombre",
                cell: (m) => (
                  <div className="row" style={{ flexWrap: "nowrap" }}>
                    <Avatar
                      name={`${m.first_name} ${m.last_name}`}
                      path={m.has_photo ? `/members/${m.id}/photo` : null}
                      size={32}
                    />
                    <strong>
                      {m.first_name} {m.last_name}
                    </strong>
                  </div>
                ),
              },
              { header: "Email", cell: (m) => m.email ?? <span className="muted">—</span> },
              {
                header: "Estado",
                cell: (m) => (
                  <Badge tone={m.status === "active" ? "success" : "neutral"}>
                    {m.status === "active" ? "Activo" : "Inactivo"}
                  </Badge>
                ),
              },
              { header: "Alta", cell: (m) => dateFmt(m.joined_at) },
              {
                header: "",
                cell: (m) => (
                  <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                    {can("sport:read") && (
                      <Link
                        className="btn ghost sm icon"
                        aria-label={`Rutina de ${m.first_name}`}
                        title="Perfil deportivo y rutina"
                        to={`/members/${m.id}`}
                      >
                        <Icon name="dumbbell" size={16} />
                      </Link>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="scan"
                      aria-label={`QR de ${m.first_name}`}
                      onClick={() => setQr(m)}
                    />
                    {can("members:update") && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="edit"
                        aria-label={`Editar ${m.first_name}`}
                        onClick={() => setEdit(m)}
                      />
                    )}
                    {can("members:delete") && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        aria-label={`Dar de baja a ${m.first_name}`}
                        onClick={async () => {
                          if (
                            confirm(
                              `¿Dar de baja a ${m.first_name} ${m.last_name}? Se revoca su membresía en este centro pero su cuenta de usuario se preserva.`
                            ) &&
                            (await del.run(() => http.del(`/members/${m.id}`)))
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
      {edit && <MemberForm member={edit === "new" ? undefined : edit} onDone={reload} onClose={() => setEdit(null)} />}
      {qr && <QrModal member={qr} onClose={() => setQr(null)} />}
    </>
  );
}
