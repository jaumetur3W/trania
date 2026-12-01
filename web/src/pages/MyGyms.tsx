import { useNavigate } from "react-router-dom";
import { http, type Me } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Select, money } from "../ui";
import { dateFmt, useAction } from "./common";

/** Un gimnasio del que soy socio: una cuenta puede estar en varios a la vez, cada uno con su cuota. */
export interface MyGym {
  id: string; name: string; city: string | null; is_current: boolean;
  plan_name: string | null; valid_until: string | null; price_cents: number | null; currency: string | null; primary_color: string | null;
}

/** Los socios de un gimnasio (no los espacios personales) pueden tener varios gimnasios. */
const hasGyms = (me: Me | null) => me?.role === "MEMBER" && me.account_type === "gym";

/** Cambia el gimnasio activo y recarga la app: marca, QR, rutinas y reservas pasan a ser los de ese gimnasio. */
function useSwitchGym() {
  const act = useAction();
  const switchTo = async (id: string) => {
    if (await act.run(() => http.post<Me>(`/me/gyms/${id}/switch`))) window.location.assign(import.meta.env.BASE_URL || "/");
  };
  return { switchTo, ...act };
}

/** Selector de la barra superior: solo aparece cuando soy socio de más de un gimnasio. */
export function GymSwitcher() {
  const { me } = useAuth();
  const gyms = useApi<MyGym[]>(hasGyms(me) ? "/me/gyms" : null);
  const { switchTo, busy } = useSwitchGym();
  if (!gyms.data || gyms.data.length < 2) return null;
  const current = gyms.data.find((g) => g.is_current)?.id ?? "";
  return (
    <Select aria-label="Mi gimnasio" title="Cambiar de gimnasio" value={current} disabled={busy}
      onChange={(e) => e.target.value !== current && void switchTo(e.target.value)} style={{ maxWidth: 190 }}>
      {gyms.data.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
    </Select>
  );
}

/** «Mis gimnasios»: cada gimnasio con su cuota vigente, para cambiar de uno a otro o añadir otro. */
export function MyGymsCard() {
  const { me } = useAuth();
  const gyms = useApi<MyGym[]>(hasGyms(me) ? "/me/gyms" : null);
  const { switchTo, busy, error } = useSwitchGym();
  const nav = useNavigate();
  if (!hasGyms(me)) return null;
  const list = gyms.data ?? [];
  const monthly = list.reduce((sum, g) => sum + (g.price_cents ?? 0), 0);
  return (
    <Card title="Mis gimnasios" action={<Button size="sm" variant="secondary" icon="plus" onClick={() => nav("/join")}>Añadir otro gimnasio</Button>}>
      {error && <Alert tone="danger">{error}</Alert>}
      <p className="muted">Puedes ser socio de varios gimnasios a la vez (por ejemplo, uno entre semana y otro el fin de semana). Cada uno tiene su cuota, su QR y su rutina de clases.</p>
      <div className="stack">
        {list.map((g) => (
          <div key={g.id} className="row between" style={{ alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
            <div className="row" style={{ alignItems: "center", gap: "var(--space-3)" }}>
              <span aria-hidden="true" style={{ width: 10, height: 36, borderRadius: 6, background: g.primary_color ?? "var(--color-primary)" }} />
              <div>
                <strong>{g.name}</strong>{g.is_current && <> <Badge tone="success">Activo ahora</Badge></>}
                <div className="muted">
                  {g.city ? `${g.city} · ` : ""}
                  {g.plan_name ? `${g.plan_name} · ${money(g.price_cents ?? 0, g.currency ?? "EUR")} · hasta el ${dateFmt(g.valid_until)}` : "Sin cuota vigente"}
                </div>
              </div>
            </div>
            {!g.is_current && <Button size="sm" disabled={busy} onClick={() => void switchTo(g.id)}>Cambiar a este</Button>}
          </div>
        ))}
      </div>
      {list.length > 1 && <p className="muted" style={{ marginBottom: 0 }}>Pagas en total {money(monthly, list[0]?.currency ?? "EUR")} entre tus {list.length} gimnasios.</p>}
    </Card>
  );
}
