import { useState } from "react";
import { http, tokenStore } from "../api";
import { Alert, Button, Field, Input } from ".";

/** Cambio de la contraseña propia. Guarda el token nuevo que devuelve el servidor (las demás sesiones se cierran). */
export function ChangePassword() {
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = again !== "" && again !== next;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mismatch) return;
    setBusy(true); setMsg(null);
    try {
      const r = await http.post<{ access_token: string }>("/auth/change-password", { current_password: cur, new_password: next });
      tokenStore.set(r.access_token);
      setCur(""); setNext(""); setAgain("");
      setMsg({ ok: true, text: "Contraseña actualizada. Tus otras sesiones se han cerrado." });
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); } finally { setBusy(false); }
  };
  return (
    <form className="stack" onSubmit={submit} aria-label="Cambiar contraseña">
      <Field label="Contraseña actual"><Input type="password" required autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
      <Field label="Nueva contraseña (mín. 12 caracteres)"><Input type="password" required minLength={12} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      <Field label="Repite la nueva contraseña" error={mismatch ? "No coincide" : null}><Input type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
      {msg && <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert>}
      <Button type="submit" disabled={busy || mismatch}>{busy ? "Guardando…" : "Cambiar contraseña"}</Button>
    </form>
  );
}
