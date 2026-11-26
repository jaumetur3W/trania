import { useAuth } from "../auth";
import { Button, Card } from "../ui";
import { ChangePassword, PhotoUploader } from "../ui";
import { PageHead } from "./common";
import { otherSurfaceUrl, type RealSurface } from "../surface";

/** Perfil del trabajador (entrenador) en la app: cuenta, foto, contraseña y salida. */
export function StaffProfile() {
  const { me, refreshMe, logout } = useAuth();
  return (
    <>
      <PageHead title="Perfil" subtitle="Tu cuenta de trabajador, seguridad y datos de acceso" />
      <div className="stack" style={{ gap: "var(--space-4)" }}>
        <Card title="Foto de perfil">
          <PhotoUploader path="/me/photo" name={`${me?.first_name} ${me?.last_name}`} hasPhoto={Boolean(me?.has_photo)} onChanged={() => void refreshMe()} />
        </Card>
        <Card title="Datos de la cuenta">
          <div className="stack">
            <div><span className="muted">Nombre</span><p>{me?.first_name} {me?.last_name}</p></div>
            <div><span className="muted">Email</span><p>{me?.email}</p></div>
            {me?.gym_name && <div><span className="muted">Gimnasio</span><p>{me.gym_name}</p></div>}
            <div><span className="muted">Rol</span><p>Entrenador</p></div>
          </div>
        </Card>
        <Card title="Cambiar contraseña"><ChangePassword /></Card>
        <div><Button variant="danger" icon="logout" onClick={logout}>Cerrar sesión</Button></div>
      </div>
    </>
  );
}

/** Quien entra con un rol que pertenece a la otra aplicación: explicación + enlace + salir. */
export function WrongSurface({ target }: { target: RealSurface }) {
  const { me, logout } = useAuth();
  const url = otherSurfaceUrl(target);
  const isAdminTarget = target === "admin";
  return (
    <main className="center">
      <section className="card auth-card" aria-label="Aplicación incorrecta">
        <h1 className="brand" style={{ padding: 0, fontSize: "1.8rem" }}>Tran<span>IA</span></h1>
        <h2>{isAdminTarget ? "Esta cuenta usa el panel de administración" : "Esta cuenta usa la app de clientes y trabajadores"}</h2>
        <p className="muted">
          {me?.first_name}, tu cuenta ({isAdminTarget ? "administrador" : me?.role === "TRAINER" ? "entrenador" : "socio"}) se gestiona desde
          {isAdminTarget ? " el panel de administración (web o aplicación de escritorio)." : " la app móvil de TranIA."}
        </p>
        {url && <a className="btn primary" href={url}>{isAdminTarget ? "Abrir el panel de administración" : "Abrir la app"}</a>}
        <Button variant="secondary" icon="logout" onClick={logout}>Cerrar sesión</Button>
      </section>
    </main>
  );
}
