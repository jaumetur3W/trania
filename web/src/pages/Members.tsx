import { useState } from "react";
import { Link } from "react-router-dom";
import { http, type Member, type Plan, type UserAccount } from "../api";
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
  const accounts = useApi<UserAccount[]>(member ? null : `/users?role=MEMBER&unlinked_member=true&limit=200${me?.role === "SUPERADMIN" && gymId ? `&gym_id=${gymId}` : ""}`);
  const plans = useApi<Plan[]>(member ? null : "/plans");
  const [accountMode, setAccountMode] = useState<"create" | "link" | "none">("create");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [planId, setPlanId] = useState("");
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);

  const pick = (id: string) => {
    setUserId(id);
    const u = accounts.data?.find((a) => a.id === id);
    if (u) setF((cur) => ({ ...cur, first_name: u.first_name, last_name: u.last_name, email: u.email, phone: u.phone ?? cur.phone }));
  };
  const [f, setF] = useState({ first_name: member?.first_name ?? "", last_name: member?.last_name ?? "", email: member?.email ?? "", phone: member?.phone ?? "", notes: member?.notes ?? "", status: member?.status ?? "active" });
  const { run, busy, error } = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async () => {
    if (!member && accountMode === "create") {
      if (!f.email) {
        alert("El email es obligatorio para crear la cuenta de usuario.");
        return;
      }
      if (password && password.length < 12) {
        alert("La contraseña debe tener al menos 12 caracteres.");
        return;
      }
    }
    const body: Record<string, unknown> = {
      ...f,
      email: f.email || null,
      phone: f.phone || null,
      notes: f.notes || null,
    };
    if (!member) {
      if (accountMode === "create") {
        body.create_user = true;
        if (password) body.password = password;
      } else if (accountMode === "link" && userId) {
        body.user_id = userId;
      }
      if (planId) {
        body.plan_id = planId;
      }
    }
    let res: (Member & { temporary_password?: string | null }) | undefined;
    const ok = await run(async () => {
      const created = member
        ? await http.patch<Member>(`/members/${member.id}`, body)
        : await http.post<Member & { temporary_password?: string | null }>("/members", body);
      res = created;
    });
    const createdMember = res as (Member & { temporary_password?: string | null }) | undefined;
    if (ok && createdMember) {
      if (createdMember.temporary_password) {
        setCreatedPassword(createdMember.temporary_password);
        onDone();
      } else {
        onDone();
        onClose();
      }
    }
  };
  return (
    <Modal title={member ? "Editar socio" : "Nuevo socio"} onClose={onClose}>
      {member && <PhotoUploader path={`/members/${member.id}/photo`} name={`${member.first_name} ${member.last_name}`} hasPhoto={Boolean(member.has_photo)} onChanged={onDone} />}
      {createdPassword ? (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <Alert tone="success">Socio y cuenta de usuario creados con la mensualidad seleccionada.</Alert>
          <Alert tone="warning">Contraseña temporal generada para el usuario. Compártela con el socio para su primer acceso a la app:</Alert>
          <code style={{ fontSize: "1.2rem", userSelect: "all", padding: "var(--space-3)", background: "var(--color-background)", borderRadius: "var(--radius-md)" }} aria-label="Contraseña generada">{createdPassword}</code>
          <Button onClick={onClose}>Cerrar</Button>
        </div>
      ) : (
        <FormBody onSubmit={submit} busy={busy} error={error}>
          {!member && (
            <Field label="Acceso a la app de socios">
              <Select
                aria-label="Acceso a la app de socios"
                value={accountMode}
                onChange={(e) => {
                  const m = e.target.value as "create" | "link" | "none";
                  setAccountMode(m);
                  if (m !== "link") setUserId("");
                }}
              >
                <option value="create">Crear nuevo usuario (acceso a la app Trania)</option>
                <option value="link">Vincular usuario registrado existente</option>
                <option value="none">Sin cuenta (solo ficha interna de socio)</option>
              </Select>
            </Field>
          )}

          {!member && accountMode === "link" && (
            <Field label="Usuario existente de la app">
              <Select aria-label="Usuario existente" value={userId} onChange={(e) => pick(e.target.value)}>
                <option value="">Selecciona un usuario no vinculado...</option>
                {accounts.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.first_name} {a.last_name} · {a.email}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <div className="grid two" style={{ gap: "var(--space-3)" }}>
            <Field label="Nombre"><Input required value={f.first_name} onChange={set("first_name")} /></Field>
            <Field label="Apellidos"><Input required value={f.last_name} onChange={set("last_name")} /></Field>
          </div>
          <Field label="Email">
            <Input
              type="email"
              required={!member && accountMode === "create"}
              value={f.email}
              onChange={set("email")}
            />
          </Field>

          {!member && accountMode === "create" && (
            <Field label="Contraseña inicial del usuario (mín. 12 caracteres)">
              <div className="row" style={{ gap: "var(--space-2)" }}>
                <Input
                  type={showPassword ? "text" : "password"}
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Mín. 12 caracteres (o pulsar Generar)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    const gen = generateSecurePassword();
                    setPassword(gen);
                    setShowPassword(true);
                  }}
                >
                  Generar
                </Button>
              </div>
            </Field>
          )}

          <Field label="Teléfono"><Input value={f.phone} onChange={set("phone")} /></Field>

          {!member && (
            <Field label="Tarifa / Mensualidad inicial">
              <Select
                aria-label="Tarifa o mensualidad"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                <option value="">Sin mensualidad inicial</option>
                {plans.data?.filter((p) => p.is_active).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {(p.price_cents / 100).toFixed(2)} € ({p.duration_days} días)
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {member && <Field label="Estado"><Select value={f.status} onChange={set("status")}><option value="active">Activo</option><option value="inactive">Inactivo</option></Select></Field>}
          <Field label="Notas"><Textarea value={f.notes} onChange={set("notes")} /></Field>
        </FormBody>
      )}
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
  if (needsGym) return <><PageHead title="Socios" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  return (
    <>
      <PageHead title="Socios" subtitle={me?.role === "TRAINER" ? "Tus clientes asignados" : "Gestión de socios del gimnasio"}
        action={can("members:create") && <Button icon="plus" onClick={() => setEdit("new")}>Nuevo socio</Button>} />
      <Card flush>
        <div className="toolbar" style={{ padding: "var(--space-4)" }}>
          <Field label="Buscar"><Input placeholder="Nombre, apellidos o email" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
          <Field label="Estado"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos</option><option value="active">Activos</option><option value="inactive">Inactivos</option></Select></Field>
        </div>
        <Loading error={error} loading={loading} />
        {del.error && <Alert tone="danger">{del.error}</Alert>}
        {data && <Table rows={data} rowKey={(m) => m.id} empty="No hay socios con esos filtros" columns={[
          { header: "Nombre", cell: (m) => <div className="row" style={{ flexWrap: "nowrap" }}><Avatar name={`${m.first_name} ${m.last_name}`} path={m.has_photo ? `/members/${m.id}/photo` : null} size={32} /><strong>{m.first_name} {m.last_name}</strong></div> },
          { header: "Email", cell: (m) => m.email ?? <span className="muted">—</span> },
          { header: "Estado", cell: (m) => <Badge tone={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Activo" : "Inactivo"}</Badge> },
          { header: "Alta", cell: (m) => dateFmt(m.joined_at) },
          { header: "", cell: (m) => (
            <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
              {can("sport:read") && <Link className="btn ghost sm icon" aria-label={`Rutina de ${m.first_name}`} title="Perfil deportivo y rutina" to={`/members/${m.id}`}><Icon name="dumbbell" size={16} /></Link>}
              <Button size="sm" variant="ghost" icon="scan" aria-label={`QR de ${m.first_name}`} onClick={() => setQr(m)} />
              {can("members:update") && <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${m.first_name}`} onClick={() => setEdit(m)} />}
              {can("members:delete") && <Button size="sm" variant="ghost" icon="trash" aria-label={`Dar de baja a ${m.first_name}`}
                onClick={async () => { if (confirm(`¿Dar de baja a ${m.first_name} ${m.last_name}? Se conserva su historial.`) && await del.run(() => http.del(`/members/${m.id}`))) reload(); }} />}
            </div>) },
        ]} />}
      </Card>
      {edit && <MemberForm member={edit === "new" ? undefined : edit} onDone={reload} onClose={() => setEdit(null)} />}
      {qr && <QrModal member={qr} onClose={() => setQr(null)} />}
    </>
  );
}
