import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { http } from "../api";
import { LEGAL_VERSION } from "../legal/entity";
import { useAuth } from "../auth";
import { Alert, Button, Field, Input, PasswordInput } from "../ui";

const devSuperadminEmail = "admin@trania.local";

export default function Login({ onBack, allowRegister = true, audience = "app", startRegistering = false }: { onBack?: () => void; allowRegister?: boolean; audience?: "app" | "admin"; startRegistering?: boolean } = {}) {
  const devSuperadminPassword = import.meta.env.DEV ? import.meta.env.VITE_DEV_SUPERADMIN_PASSWORD : undefined;
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState(startRegistering && allowRegister);   // «Crear mi cuenta» de la portada abre ya el alta
  const [recovering, setRecovering] = useState(false);
  const [names, setNames] = useState({ first_name: "", last_name: "" });
  // independent = entrena ya, sin gimnasio · gym = se unirá a un gimnasio después
  const [accountType, setAccountType] = useState<"independent" | "gym">("independent");
  const [accepted, setAccepted] = useState(false);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setInfo(null);
    try {
      if (recovering) {
        const res = await http.post<{ status: string; message: string }>("/auth/password-reset/request", { email });
        setInfo(res.message);
        return;
      }
      if (registering) {
        await http.post("/auth/register", { email, password, ...names, account_type: accountType, accept_terms: accepted, terms_version: LEGAL_VERSION });
        sessionStorage.setItem("trania_just_registered", "true");
      }
      await login(email, password);
    } catch (err) {
      if (recovering) setError(err instanceof Error ? err.message : "No se pudo enviar el correo de recuperación.");
      else setError(registering ? "No se pudo crear la cuenta (¿email ya registrado o contraseña de menos de 12 caracteres?)" : "Email o contraseña incorrectos");
    } finally { setBusy(false); }
  }
  return (
    <main className="center">
      <form className="card auth-card" onSubmit={onSubmit} aria-label="Iniciar sesión">
        <div><h1 className="brand" style={{ padding: 0, fontSize: "2.2rem" }}>Tran<span>IA</span></h1><p className="muted">{recovering ? "Recupera el acceso a tu cuenta" : audience === "admin" ? "Panel de administración" : "Gestión de gimnasios y entrenamiento inteligente"}</p></div>
        {registering && !recovering && <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nombre"><Input required value={names.first_name} onChange={(e) => setNames({ ...names, first_name: e.target.value })} /></Field>
          <Field label="Apellidos"><Input required value={names.last_name} onChange={(e) => setNames({ ...names, last_name: e.target.value })} /></Field>
        </div>}
        {registering && !recovering && (
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: "var(--space-2)" }}>
            <legend className="muted" style={{ fontSize: ".85rem", marginBottom: "var(--space-1)" }}>¿Cómo quieres usar TranIA?</legend>
            <label className="row" style={{ flexWrap: "nowrap", gap: "var(--space-2)", alignItems: "flex-start" }}>
              <input type="radio" name="account_type" checked={accountType === "independent"} onChange={() => setAccountType("independent")} />
              <span><strong>Entrenar por mi cuenta</strong><br /><span className="muted">Rutinas, progreso y recuperación sin necesidad de gimnasio.</span></span>
            </label>
            <label className="row" style={{ flexWrap: "nowrap", gap: "var(--space-2)", alignItems: "flex-start" }}>
              <input type="radio" name="account_type" checked={accountType === "gym"} onChange={() => setAccountType("gym")} />
              <span><strong>Unirme a un gimnasio</strong><br /><span className="muted">Elegirás gimnasio y tarifa tras crear la cuenta.</span></span>
            </label>
          </fieldset>
        )}
        <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
        {!recovering && <Field label="Contraseña"><PasswordInput required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 12 : undefined} /></Field>}
        {!registering && !recovering && devSuperadminPassword && (
          <aside className="alert warning" aria-label="Acceso temporal de desarrollo">
            <div>
              <strong>Acceso temporal · solo desarrollo local</strong>
              <p>Usuario: <code>{devSuperadminEmail}</code></p>
              <p>Contraseña: <code>{devSuperadminPassword}</code></p>
              <Button className="dev-login-button" type="button" variant="secondary" onClick={() => {
                setEmail(devSuperadminEmail);
                setPassword(devSuperadminPassword);
              }}>Usar este acceso</Button>
            </div>
          </aside>
        )}
        {registering && !recovering && (
          <label className="row" style={{ flexWrap: "nowrap", gap: "var(--space-2)", alignItems: "flex-start", fontSize: ".85rem" }}>
            <input type="checkbox" required checked={accepted} onChange={(e) => setAccepted(e.target.checked)} style={{ marginTop: 3 }} />
            <span style={{ flex: 1 }}>He leído y acepto los <Link to="/terminos" target="_blank" rel="noopener noreferrer">términos y condiciones</Link> y la <Link to="/privacidad" target="_blank" rel="noopener noreferrer">política de privacidad</Link>. Soy mayor de 18 años, o tengo entre 14 y 17 y cuento con la autorización de mis padres o tutores.</span>
          </label>
        )}
        {info && <Alert tone="success">{info}</Alert>}
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" size="lg" disabled={busy || (registering && !recovering && !accepted)}>{busy ? "Un momento…" : recovering ? "Enviar enlace de recuperación" : registering ? "Crear cuenta" : "Entrar"}</Button>
        {recovering ? (
          <Button type="button" variant="ghost" onClick={() => { setRecovering(false); setError(null); setInfo(null); }}>Volver a iniciar sesión</Button>
        ) : (
          <>
            {!registering && <Button type="button" variant="ghost" onClick={() => { setRecovering(true); setError(null); setInfo(null); }}>¿Has olvidado tu contraseña?</Button>}
            {allowRegister && <Button type="button" variant="ghost" onClick={() => { setRegistering(!registering); setError(null); setInfo(null); }}>{registering ? "Ya tengo cuenta" : "Crear una cuenta nueva"}</Button>}
          </>
        )}
        {onBack && !recovering && <Button type="button" variant="secondary" onClick={onBack}>Volver a la portada</Button>}
        <p className="muted" style={{ fontSize: ".8rem", textAlign: "center", margin: 0 }}><Link to="/terminos">Términos</Link> · <Link to="/privacidad">Privacidad</Link> · <Link to="/seguridad-datos">Seguridad</Link> · <Link to="/creditos">Créditos</Link></p>
      </form>
    </main>
  );
}
