import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import type { Gym } from "../api";
import { Avatar, Button, ChangePassword, Icon, Modal, PhotoUploader, QrCode, Select, type IconName } from "../ui";

export interface NavItem { to: string; label: string; icon: IconName; permission?: string }

function MyPhotoModal({ onClose }: { onClose: () => void }) {
  const { me, refreshMe } = useAuth();
  return (
    <Modal title="Mi cuenta" onClose={onClose}>
      <PhotoUploader path="/me/photo" name={`${me?.first_name} ${me?.last_name}`} hasPhoto={Boolean(me?.has_photo)} onChanged={() => void refreshMe()} />
      <h3>Cambiar contraseña</h3>
      <ChangePassword />
    </Modal>
  );
}

function MyQrModal({ onClose }: { onClose: () => void }) {
  const qr = useApi<{ access_code: string }>("/me/qr");
  return (
    <Modal title="Mi código QR" onClose={onClose}>
      <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
        {qr.loading && !qr.data ? <p className="muted" role="status">Cargando…</p> : qr.error ? <p className="muted">{qr.error}</p> : <QrCode value={qr.data?.access_code} size={260} label="Tu código QR de acceso" />}
      </div>
    </Modal>
  );
}

function GymPicker() {
  const { gymId, setGymId } = useAuth();
  const { data } = useApi<Gym[]>("/gyms");
  return (
    <Select aria-label="Gimnasio de trabajo" value={gymId ?? ""} onChange={(e) => setGymId(e.target.value || null)} style={{ minWidth: 180 }}>
      <option value="">Elige un gimnasio…</option>
      {data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
    </Select>
  );
}

/** Panel administrativo: sidebar + barra superior; en móvil, cajón lateral y navegación inferior. */
export function AdminShell({ items, children }: { items: NavItem[]; children: ReactNode }) {
  const { me, logout, can } = useAuth();
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const visible = items.filter((i) => !i.permission || can(i.permission));
  const links = (cls?: string) => (
    <nav className={cls ?? "nav"} aria-label="Principal" onClick={() => setOpen(false)}>
      {visible.map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"}><Icon name={i.icon} />{i.label}</NavLink>)}
    </nav>
  );
  return (
    <div className="app">
      <aside className={`sidebar${open ? " open" : ""}`}>
        <div className="brand">Tran<span>IA</span></div>
        {links()}
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="row">
            <Button className="menu-btn" variant="ghost" icon="menu" aria-label="Abrir menú" onClick={() => setOpen((o) => !o)} />
            {me?.role === "SUPERADMIN" && <GymPicker />}
          </div>
          <div className="row">
            <button className="avatar" aria-label="Cambiar mi foto" onClick={() => setPhoto(true)}>{me && <Avatar name={`${me.first_name} ${me.last_name}`} path={me.has_photo ? "/me/photo" : null} />}</button>
            <div className="muted" style={{ fontSize: ".85rem", display: "flex", alignItems: "center", gap: 6 }}>
              <span>{me?.first_name} · {me?.role}</span>
              <Button
                variant="ghost"
                size="sm"
                icon="scan"
                aria-label="Ver mi QR de acceso"
                title="Ver mi QR de acceso"
                onClick={() => setQrOpen(true)}
              />
            </div>
            <Button variant="ghost" size="sm" icon="logout" onClick={logout}>Salir</Button>
          </div>
        </header>
        <main className="content">{children}</main>
        {photo && <MyPhotoModal onClose={() => setPhoto(false)} />}
        {qrOpen && <MyQrModal onClose={() => setQrOpen(false)} />}
        <nav className="bottomnav" aria-label="Navegación inferior">
          {visible.slice(0, 5).map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"}><Icon name={i.icon} />{i.label}</NavLink>)}
        </nav>
      </div>
    </div>
  );
}

/** Vista del socio: pensada para móvil (navegación inferior), misma identidad visual. */
export function MemberShell({ items, children }: { items: NavItem[]; children: ReactNode }) {
  const { me, logout } = useAuth();
  const [qrOpen, setQrOpen] = useState(false);
  return (
    <div className="main" style={{ maxWidth: 720, margin: "0 auto" }}>
      <header className="topbar">
        <div className="brand" style={{ padding: 0 }}>Tran<span>IA</span></div>
        <div className="row">
          {me && <Avatar name={`${me.first_name} ${me.last_name}`} path={me.has_photo ? "/me/photo" : null} size={32} />}
          <span className="muted" style={{ fontSize: ".85rem", display: "flex", alignItems: "center", gap: 6 }}>
            <span>{me?.first_name}</span>
            <Button
              variant="ghost"
              size="sm"
              icon="scan"
              aria-label="Ver mi QR de acceso"
              title="Ver mi QR de acceso"
              onClick={() => setQrOpen(true)}
            />
          </span>
          <Button variant="ghost" size="sm" icon="logout" onClick={logout} aria-label="Salir" />
        </div>
      </header>
      <main className="content" style={{ paddingBottom: 96 }}>{children}</main>
      {qrOpen && <MyQrModal onClose={() => setQrOpen(false)} />}
      <nav className="bottomnav" style={{ display: "grid" }} aria-label="Navegación del socio">
        {items.map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"}><Icon name={i.icon} />{i.label}</NavLink>)}
      </nav>
    </div>
  );
}
