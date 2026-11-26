import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { http, refreshTokenStore, tokenStore, type InvitationValidateOut } from "../api";
import { LEGAL_VERSION } from "../legal/entity";
import { Alert, Button, Card, Field, Input } from "../ui";
import { FormBody, Loading, useAction } from "./common";

export default function ActivateAccount() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";

  const [invitation, setInvitation] = useState<InvitationValidateOut | null>(null);
  const [validating, setValidating] = useState(true);
  const [valError, setValError] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const home = import.meta.env.BASE_URL || "/";
  const { run, busy, error } = useAction();

  useEffect(() => {
    if (!token) {
      setValError("No se proporcionó ningún token de invitación.");
      setValidating(false);
      return;
    }
    http
      .get<InvitationValidateOut>(`/auth/invitations/validate?token=${encodeURIComponent(token)}`)
      .then((res) => {
        setInvitation(res);
        setValidating(false);
      })
      .catch((err) => {
        setValError(err instanceof Error ? err.message : "El enlace de invitación no es válido o ha expirado.");
        setValidating(false);
      });
  }, [token]);

  const handleSubmit = async () => {
    if (password.length < 12) {
      alert("La contraseña debe tener al menos 12 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      alert("Las contraseñas no coinciden.");
      return;
    }
    if (!accepted) {
      alert("Debes aceptar los términos y condiciones y la política de privacidad.");
      return;
    }
    const ok = await run(async () => {
      const res = await http.post<{ access_token: string; refresh_token?: string }>("/auth/invitations/accept", {
        token,
        password,
        accept_terms: accepted,
        terms_version: LEGAL_VERSION,
      });
      tokenStore.set(res.access_token);
      if (res.refresh_token) refreshTokenStore.set(res.refresh_token);
      window.location.href = home;
    });
  };

  return (
    <main className="public-page" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "var(--space-4)" }}>
      <header className="public-header" style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
        <div className="brand">Tran<span>IA</span></div>
        <Button variant="secondary" onClick={() => (window.location.href = home)}>Ir al inicio</Button>
      </header>

      <div style={{ maxWidth: 480, width: "100%", marginTop: "var(--space-8)" }}>
        {validating && <Loading loading={true} />}

        {!validating && valError && (
          <Card title="Enlace de invitación no válido">
            <div className="stack" style={{ gap: "var(--space-4)" }}>
              <Alert tone="danger">{valError}</Alert>
              <p className="muted">
                Es posible que esta invitación ya haya sido aceptada previamente o que haya expirado. Si necesitas acceso, solicita un nuevo enlace al administrador de tu centro.
              </p>
              <Button onClick={() => (window.location.href = home)}>Ir a iniciar sesión</Button>
            </div>
          </Card>
        )}

        {!validating && invitation && (
          <Card title="Activa tu cuenta">
            <FormBody onSubmit={handleSubmit} busy={busy} error={error} submitLabel="Activar cuenta y entrar">
              <div className="stack" style={{ gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
                <p>
                  ¡Hola, <strong>{invitation.first_name} {invitation.last_name}</strong>!
                </p>
                <p className="muted">
                  Te damos la bienvenida a {invitation.gym_name ? <strong>{invitation.gym_name}</strong> : "TranIA"}. Establece tu contraseña personal para activar tu cuenta de acceso.
                </p>
                <div style={{ padding: "var(--space-2) var(--space-3)", background: "var(--color-surface-subtle)", borderRadius: "var(--radius-sm)", fontSize: "0.9rem" }}>
                  <strong>Email:</strong> {invitation.email}
                </div>
              </div>

              <Field label="Nueva contraseña (mínimo 12 caracteres)">
                <Input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Introduce tu contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>

              <Field label="Confirma tu contraseña">
                <Input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Repite la contraseña"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </Field>

              <label className="row" style={{ flexWrap: "nowrap", gap: "var(--space-2)", alignItems: "flex-start", fontSize: ".85rem" }}>
                <input type="checkbox" required checked={accepted} onChange={(e) => setAccepted(e.target.checked)} style={{ marginTop: 3 }} />
                <span style={{ flex: 1 }}>He leído y acepto los <Link to="/terminos" target="_blank" rel="noopener noreferrer">términos y condiciones</Link> y la <Link to="/privacidad" target="_blank" rel="noopener noreferrer">política de privacidad</Link>.</span>
              </label>
            </FormBody>
          </Card>
        )}
      </div>
    </main>
  );
}
