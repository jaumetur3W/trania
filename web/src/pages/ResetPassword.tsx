import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { http } from "../api";
import { Alert, Button, Card, Field, Input } from "../ui";
import { FormBody, Loading, useAction } from "./common";

/** Restablecimiento de contraseña desde el enlace enviado por correo SMTP. */
export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";

  const [validating, setValidating] = useState(true);
  const [firstName, setFirstName] = useState<string>("");
  const [valError, setValError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [done, setDone] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const home = import.meta.env.BASE_URL || "/";
  const { run, busy, error } = useAction();

  useEffect(() => {
    if (!token) {
      setValError("No se proporcionó ningún token de recuperación.");
      setValidating(false);
      return;
    }
    http
      .get<{ valid: boolean; first_name?: string }>(`/auth/password-reset/validate?token=${encodeURIComponent(token)}`)
      .then((res) => {
        setFirstName(res.first_name ?? "");
        setValidating(false);
      })
      .catch((err) => {
        setValError(err instanceof Error ? err.message : "El enlace de recuperación no es válido o ha caducado.");
        setValidating(false);
      });
  }, [token]);

  const handleSubmit = async () => {
    setLocalError(null);
    if (password.length < 12) {
      setLocalError("La contraseña debe tener al menos 12 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setLocalError("Las contraseñas no coinciden.");
      return;
    }
    if (await run(() => http.post("/auth/password-reset/confirm", { token, new_password: password }))) {
      setDone(true);
    }
  };

  return (
    <main className="public-page" style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "var(--space-4)" }}>
      <header className="public-header" style={{ position: "absolute", top: 0, left: 0, right: 0 }}>
        <div className="brand">Tran<span>IA</span></div>
        <Button variant="secondary" onClick={() => (window.location.href = home)}>Ir al inicio</Button>
      </header>

      <div style={{ maxWidth: 460, width: "100%", marginTop: "var(--space-8)" }}>
        {validating && <Loading loading={true} />}

        {!validating && valError && (
          <Card title="Enlace de recuperación no válido">
            <div className="stack" style={{ gap: "var(--space-4)" }}>
              <Alert tone="danger">{valError}</Alert>
              <p className="muted">
                El enlace puede haber caducado o ya haberse utilizado. Solicita un nuevo correo desde la pantalla de acceso.
              </p>
              <Button onClick={() => (window.location.href = home)}>Volver al acceso</Button>
            </div>
          </Card>
        )}

        {!validating && !valError && done && (
          <Card title="Contraseña actualizada">
            <div className="stack" style={{ gap: "var(--space-4)" }}>
              <Alert tone="success">
                Tu contraseña se ha restablecido correctamente. Ya puedes iniciar sesión con la nueva clave.
              </Alert>
              <Button onClick={() => (window.location.href = home)}>Iniciar sesión</Button>
            </div>
          </Card>
        )}

        {!validating && !valError && !done && (
          <Card title="Elige una nueva contraseña">
            <FormBody onSubmit={handleSubmit} busy={busy} error={localError ?? error} submitLabel="Guardar nueva contraseña">
              {firstName && <p className="muted" style={{ margin: 0 }}>Hola, <strong>{firstName}</strong>. Introduce tu nueva contraseña de acceso.</p>}
              <Field label="Nueva contraseña (mín. 12 caracteres)">
                <Input type="password" required minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              </Field>
              <Field label="Confirmar nueva contraseña">
                <Input type="password" required minLength={12} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" />
              </Field>
            </FormBody>
          </Card>
        )}
      </div>
    </main>
  );
}
