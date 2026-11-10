import { useState, type FormEvent } from "react";
import { http } from "../api";
import { useAuth } from "../auth";
import { Alert, Button, Field, Input } from "../ui";

const devSuperadminEmail = "admin@trania.local";

export default function Login({ onBack }: { onBack?: () => void } = {}) {
  const devSuperadminPassword = import.meta.env.DEV ? import.meta.env.VITE_DEV_SUPERADMIN_PASSWORD : undefined;
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [names, setNames] = useState({ first_name: "", last_name: "" });
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      if (registering) {
        await http.post("/auth/register", { email, password, ...names });
        sessionStorage.setItem("trania_just_registered", "true");
      }
      await login(email, password);
    } catch { setError(registering ? "No se pudo crear la cuenta (¿email ya registrado o contraseña de menos de 12 caracteres?)" : "Email o contraseña incorrectos"); } finally { setBusy(false); }
  }
  return (
    <main className="center">
      <form className="card auth-card" onSubmit={onSubmit} aria-label="Iniciar sesión">
        <div><h1 className="brand" style={{ padding: 0, fontSize: "2.2rem" }}>Tran<span>IA</span></h1><p className="muted">Gestión de gimnasios y entrenamiento inteligente</p></div>
        {registering && <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nombre"><Input required value={names.first_name} onChange={(e) => setNames({ ...names, first_name: e.target.value })} /></Field>
          <Field label="Apellidos"><Input required value={names.last_name} onChange={(e) => setNames({ ...names, last_name: e.target.value })} /></Field>
        </div>}
        <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Field>
        <Field label="Contraseña"><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 12 : undefined} /></Field>
        {!registering && devSuperadminPassword && (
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
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? "Un momento…" : registering ? "Crear cuenta" : "Entrar"}</Button>
        <Button type="button" variant="ghost" onClick={() => { setRegistering(!registering); setError(null); }}>{registering ? "Ya tengo cuenta" : "Crear una cuenta nueva"}</Button>
        {onBack && <Button type="button" variant="secondary" onClick={onBack}>Volver a la portada</Button>}
      </form>
    </main>
  );
}
