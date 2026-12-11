import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { useBrand } from "../brand";
import { useApi } from "../hooks";
import { http, type Gym, type PlanUsage } from "../api";
import { Alert, Avatar, Button, ChangePassword, Icon, Input, Modal, PhotoUploader, QrCode, Select, type IconName } from "../ui";
import { GymSwitcher } from "../pages/MyGyms";

export interface NavItem { to: string; label: string; icon: IconName; permission?: string }

/** Marca de la cabecera: logo o nombre propios del gimnasio; si no, el nombre «TranIA» en texto (sin imagen: un <img>
 *  con `BASE_URL` falló en producción porque la base es «/trania» sin barra final y la ruta salía «/tranialogo-mark.svg»). */
export function BrandHeaderLogo({ style }: { style?: React.CSSProperties }) {
  const { brand } = useBrand();
  if (brand.logo_url) {
    return (
      <div className="brand" style={{ padding: 0, display: "flex", alignItems: "center", ...style }}>
        <img
          src={brand.logo_url}
          alt={brand.name}
          style={{ maxHeight: 36, maxWidth: 160, objectFit: "contain" }}
        />
      </div>
    );
  }
  if (brand.is_custom && brand.name) {
    return (
      <div className="brand" style={{ padding: 0, ...style }}>
        {brand.name}
      </div>
    );
  }
  return (
    <div className="brand" style={{ padding: 0, ...style }}>
      <span>Tran<span>IA</span></span>
    </div>
  );
}

function MyPhotoModal({ onClose }: { onClose: () => void }) {
  const { me, refreshMe } = useAuth();
  const [downloading, setDownloading] = useState(false);

  const handleExport = async () => {
    setDownloading(true);
    try {
      const data = await http.get("/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mis_datos_trania_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert("No se pudieron exportar los datos en este momento");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal title="Mi cuenta" onClose={onClose}>
      <PhotoUploader path="/me/photo" name={`${me?.first_name} ${me?.last_name}`} hasPhoto={Boolean(me?.has_photo)} onChanged={() => void refreshMe()} />
      <h3>Cambiar contraseña</h3>
      <ChangePassword />
      {me?.role === "MEMBER" && (
        <div style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid var(--border, #e2e8f0)" }}>
          <h3>Privacidad y RGPD</h3>
          <p className="muted" style={{ fontSize: "0.85rem", marginBottom: 12 }}>
            Descarga una copia completa de todos tus datos personales, entrenamientos, marcas y salud (Art. 20 RGPD).
          </p>
          <Button variant="secondary" icon="download" onClick={handleExport} disabled={downloading}>
            {downloading ? "Generando exportación…" : "Descargar mis datos (JSON)"}
          </Button>
          <DeleteAccount />
        </div>
      )}
      <p className="muted" style={{ fontSize: ".8rem", marginTop: 16 }}>
        <Link to="/terminos" target="_blank" rel="noopener noreferrer">Términos y condiciones</Link> · <Link to="/privacidad" target="_blank" rel="noopener noreferrer">Política de privacidad</Link> · <Link to="/seguridad-datos" target="_blank" rel="noopener noreferrer">Seguridad y tratamiento de datos</Link> · <Link to="/creditos" target="_blank" rel="noopener noreferrer">Créditos</Link>
      </p>
    </Modal>
  );
}

/** Derecho de supresión (art. 17 RGPD) desde la propia aplicación: pide confirmación escrita y cierra la sesión. */
export const DELETE_WORD = "ELIMINAR";
function DeleteAccount() {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true); setError(null);
    try {
      await http.post("/me/anonymize");
      logout();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar la cuenta. Inténtalo de nuevo o escríbenos.");
    } finally { setBusy(false); }
  };
  if (!open) {
    return <div style={{ marginTop: 12 }}><Button variant="danger" icon="trash" onClick={() => setOpen(true)}>Eliminar mi cuenta</Button></div>;
  }
  return (
    <div className="stack" style={{ marginTop: 12, gap: "var(--space-3)" }} role="group" aria-label="Eliminar mi cuenta">
      <Alert tone="danger">
        Se anonimizarán tus datos personales, se eliminarán tus medidas corporales, registros de bienestar y limitaciones, y se cerrará tu cuenta. <strong>No se puede deshacer.</strong> Las facturas se conservan, sin tus datos de contacto, por obligación legal. Si eres socio de un gimnasio, perderás el acceso a él.
      </Alert>
      <label className="field"><span>Escribe {DELETE_WORD} para confirmar</span>
        <Input aria-label="Confirmación para eliminar la cuenta" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
      </label>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="row" style={{ gap: "var(--space-2)" }}>
        <Button variant="danger" disabled={word.trim().toUpperCase() !== DELETE_WORD || busy} onClick={() => void confirm()}>{busy ? "Eliminando…" : "Eliminar definitivamente"}</Button>
        <Button variant="ghost" onClick={() => { setOpen(false); setWord(""); setError(null); }}>Cancelar</Button>
      </div>
    </div>
  );
}

function GymPlanBadge() {
  const { gymId, can } = useAuth();
  const { data } = useApi<PlanUsage>(gymId ? `/gyms/${gymId}/plan-usage` : null);
  if (!data) return null;
  const isWarn = Boolean(data.members_quota_reached);
  const badge = (
    <span
      title={`Capacidad: ${data.active_members}/${data.max_members ?? "∞"} socios, ${data.active_trainers}/${data.max_trainers ?? "∞"} entrenadores (Clic para gestionar suscripción)`}
      style={{
        fontSize: "0.78rem",
        fontWeight: 600,
        padding: "4px 10px",
        borderRadius: "var(--radius-pill)",
        border: "1px solid",
        borderColor: isWarn
          ? "color-mix(in srgb, var(--color-warning) 50%, transparent)"
          : "color-mix(in srgb, var(--color-secondary) 50%, transparent)",
        background: isWarn
          ? "color-mix(in srgb, var(--color-warning) 16%, var(--color-surface-raised))"
          : "color-mix(in srgb, var(--color-secondary) 16%, var(--color-surface-raised))",
        color: isWarn ? "var(--color-warning)" : "var(--color-text-primary)",
        letterSpacing: "0.01em",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        cursor: "pointer",
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: isWarn ? "var(--color-warning)" : "var(--color-secondary)",
          display: "inline-block",
        }}
      />
      Plan {data.plan_name} · {data.active_members}/{data.max_members ?? "∞"} socios
    </span>
  );

  if (can("gyms:update_own")) {
    return (
      <NavLink to="/subscription" style={{ textDecoration: "none" }}>
        {badge}
      </NavLink>
    );
  }
  return badge;
}

function MyQrModal({ onClose }: { onClose: () => void }) {
  const { me } = useAuth();
  const nav = useNavigate();
  // Sin gimnasio no hay QR de acceso: ni quien entrena por su cuenta (espacio personal) ni quien aún no se ha unido a uno.
  // En su lugar se le ofrece unirse a un gimnasio.
  const noGym = me?.role === "MEMBER" && (me.account_type === "personal" || me.gym_id == null);
  const qr = useApi<{ access_code: string }>(noGym ? null : "/me/qr");
  if (noGym) {
    return (
      <Modal title="Mi código QR" onClose={onClose}>
        <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
          <Icon name="scan" size={40} />
          <h3>Aún no tienes gimnasio</h3>
          <p className="muted">
            El código QR de acceso se genera cuando eres socio de un gimnasio. Ahora entrenas por tu cuenta; si te unes a uno,
            conservarás todo tu historial de entrenamientos.
          </p>
          <Button onClick={() => { onClose(); nav("/join"); }}>Ver gimnasios cercanos</Button>
          <Button variant="ghost" onClick={onClose}>Ahora no</Button>
        </div>
      </Modal>
    );
  }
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
      {visible.map((i) => <NavLink key={i.to} to={i.to} end={i.to === "/"} title={i.label}><Icon name={i.icon} /><span className="nav-label">{i.label}</span></NavLink>)}
    </nav>
  );
  const { brand } = useBrand();
  const mark = (brand.is_custom && brand.name ? brand.name.trim()[0] : "T")?.toUpperCase() ?? "T";
  return (
    <div className="app">
      {/* Raíl estrecho de iconos: se despliega con el ratón o el teclado (en móvil es el cajón de siempre) */}
      <aside className={`sidebar${open ? " open" : ""}`}>
        <div className="sidebar-brand">
          <span className="rail-mark" aria-hidden="true">{mark}</span>
          <div className="rail-full"><BrandHeaderLogo style={{ padding: 0 }} /></div>
        </div>
        {links()}
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="row" style={{ alignItems: "center", gap: 12 }}>
            <Button className="menu-btn" variant="ghost" icon="menu" aria-label="Abrir menú" onClick={() => setOpen((o) => !o)} />
            {me?.role === "SUPERADMIN" && <GymPicker />}
            <GymPlanBadge />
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

/** Vista del socio: responsive, desktop con barra superior y móvil con barra inferior de 5 accesos. */
export function MemberShell({ items, children }: { items: NavItem[]; children: ReactNode }) {
  const { me, logout } = useAuth();
  const [photo, setPhoto] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  return (
    <div className="member-shell">
      <header className="topbar member-topbar">
        <div className="row" style={{ gap: "var(--space-4)" }}>
          <BrandHeaderLogo />
          <nav className="member-desktop-nav" aria-label="Navegación principal">
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === "/"} className="member-nav-link">
                <Icon name={i.icon} />
                <span>{i.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="row">
          <GymSwitcher />
          <button className="avatar" aria-label="Mi cuenta y privacidad" onClick={() => setPhoto(true)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer" }}>
            {me && <Avatar name={`${me.first_name} ${me.last_name}`} path={me.has_photo ? "/me/photo" : null} size={32} />}
          </button>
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
      <main className="content member-content">{children}</main>
      {photo && <MyPhotoModal onClose={() => setPhoto(false)} />}
      {qrOpen && <MyQrModal onClose={() => setQrOpen(false)} />}
      <nav className="bottomnav member-bottomnav" aria-label="Navegación del socio">
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/"}>
            <Icon name={i.icon} />
            <span>{i.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
