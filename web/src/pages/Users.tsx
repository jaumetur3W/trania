import { useState } from "react";
import { http, type Role, type UserAccount } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table } from "../ui";
import { FormBody, Loading, PageHead, useAction } from "./common";

const ROLES: Record<string, string> = { ADMIN: "Administrador", TRAINER: "Entrenador", MEMBER: "Socio", SUPERADMIN: "Superadmin" };

function UserForm({ user, gymId, onDone, onClose }: { user?: UserAccount; gymId: string | null; onDone: () => void; onClose: () => void }) {
  const { me } = useAuth();
  const [f, setF] = useState({ email: user?.email ?? "", first_name: user?.first_name ?? "", last_name: user?.last_name ?? "", role: (user?.role ?? "MEMBER") as Role, password: "", is_active: user?.is_active ?? true });
  const { run, busy, error } = useAction();
  const assignable = me?.role === "SUPERADMIN" ? ["SUPERADMIN", "ADMIN", "TRAINER", "MEMBER"] : ["ADMIN", "TRAINER", "MEMBER"];
  const submit = async () => {
    if (!user && f.role !== "SUPERADMIN" && !gymId) { alert("Elige un gimnasio en la barra superior para crear este usuario."); return; }
    const ok = await run(() => user
      ? http.patch(`/users/${user.id}`, { first_name: f.first_name, last_name: f.last_name, role: f.role, is_active: f.is_active })
      : http.post("/users", { email: f.email, password: f.password, first_name: f.first_name, last_name: f.last_name, role: f.role, gym_id: f.role === "SUPERADMIN" ? null : gymId }));
    if (ok) { onDone(); onClose(); }
  };
  return (
    <Modal title={user ? "Editar usuario" : "Nuevo usuario"} onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nombre"><Input required value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
          <Field label="Apellidos"><Input required value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
        </div>
        <Field label="Email"><Input type="email" required disabled={Boolean(user)} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Rol"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{assignable.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}</Select></Field>
        {!user && <Field label="Contraseña inicial (mín. 12 caracteres)"><Input type="password" required minLength={12} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>}
        {user && <label className="row"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Cuenta activa</label>}
      </FormBody>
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
      const r = await http.post<{ temporary_password: string | null }>(`/users/${user.id}/reset-password`, pw ? { new_password: pw } : {});
      setTemp(r.temporary_password); setDone(true);
    });
  };
  return (
    <Modal title={`Contraseña de ${user.first_name} ${user.last_name}`} onClose={onClose}>
      {done ? (
        <div className="stack">
          <Alert tone="success">Contraseña actualizada. Las sesiones abiertas de este usuario se han cerrado.</Alert>
          {temp && <>
            <Alert tone="warning">Contraseña temporal (se muestra una sola vez). Entrégasela al usuario y pídele que la cambie.</Alert>
            <code style={{ fontSize: "1.2rem", userSelect: "all", padding: "var(--space-3)", background: "var(--color-background)", borderRadius: "var(--radius-md)" }} aria-label="Contraseña temporal">{temp}</code>
          </>}
          <Button onClick={onClose}>Cerrar</Button>
        </div>
      ) : (
        <FormBody onSubmit={submit} busy={busy} error={error} submitLabel={pw ? "Fijar contraseña" : "Generar contraseña temporal"}>
          <Field label="Nueva contraseña (vacío = generar una temporal)"><Input type="password" minLength={12} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Alert tone="info">Al cambiarla, el usuario tendrá que volver a iniciar sesión en todos sus dispositivos.</Alert>
        </FormBody>
      )}
    </Modal>
  );
}

export default function Users() {
  const { me, gymId } = useAuth();
  const isRoot = me?.role === "SUPERADMIN";
  const [filter, setFilter] = useState({ q: "", role: "", scope: "all" });
  const qs = new URLSearchParams({ limit: "200" });
  if (filter.q) qs.set("q", filter.q);
  if (filter.role) qs.set("role", filter.role);
  if (isRoot && filter.scope === "none") qs.set("unaffiliated", "true");
  if (isRoot && filter.scope === "gym" && gymId) qs.set("gym_id", gymId);
  const { data, error, loading, reload } = useApi<UserAccount[]>(`/users?${qs}`);
  const [edit, setEdit] = useState<UserAccount | "new" | null>(null);
  const [reset, setReset] = useState<UserAccount | null>(null);
  const act = useAction();
  const target = isRoot ? gymId : me?.gym_id ?? null;
  return (
    <>
      <PageHead title="Usuarios" subtitle="Cuentas de acceso y contraseñas" action={<Button icon="plus" onClick={() => setEdit("new")}>Nuevo usuario</Button>} />
      <div className="row" style={{ marginBottom: "var(--space-3)" }}>
        <Input aria-label="Buscar usuario" placeholder="Buscar por nombre o email" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        <Select aria-label="Filtrar por rol" value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value })}>
          <option value="">Todos los roles</option>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {isRoot && <Select aria-label="Filtrar por gimnasio" value={filter.scope} onChange={(e) => setFilter({ ...filter, scope: e.target.value })}>
          <option value="all">Todos los gimnasios</option><option value="none">Sin gimnasio</option>{gymId && <option value="gym">Solo el gimnasio seleccionado</option>}
        </Select>}
      </div>
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>{data && <Table rows={data} rowKey={(u) => u.id} columns={[
        { header: "Nombre", cell: (u) => <strong>{u.first_name} {u.last_name}</strong> },
        { header: "Email", cell: (u) => u.email },
        { header: "Gimnasio", cell: (u) => u.gym_name ?? <span className="muted">{u.role === "SUPERADMIN" ? "Plataforma" : "Sin gimnasio"}</span> },
        { header: "Rol", cell: (u) => <Badge tone={u.role === "MEMBER" ? "neutral" : "info"}>{ROLES[u.role]}</Badge> },
        { header: "Estado", cell: (u) => <Badge tone={u.is_active ? "success" : "neutral"}>{u.is_active ? "Activo" : "Inactivo"}</Badge> },
        { header: "", cell: (u) => u.id !== me?.id && (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            <Button size="sm" variant="secondary" onClick={() => setReset(u)}>Contraseña</Button>
            <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${u.first_name}`} onClick={() => setEdit(u)} />
            <Button size="sm" variant="ghost" icon="trash" aria-label={`Dar de baja a ${u.first_name}`} onClick={async () => { if (confirm(`¿Dar de baja la cuenta de ${u.email}?`) && await act.run(() => http.del(`/users/${u.id}`))) reload(); }} />
          </div>) },
      ]} />}</Card>
      {edit && <UserForm user={edit === "new" ? undefined : edit} gymId={target} onDone={reload} onClose={() => setEdit(null)} />}
      {reset && <ResetPasswordModal user={reset} onClose={() => setReset(null)} />}
    </>
  );
}
