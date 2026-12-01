import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { http, type Checkout, type Plan } from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Input, money } from "../ui";
import { Loading, PageHead, packSavings, useAction } from "./common";

interface GymCard { id: string; name: string; city: string | null; training_included?: boolean; already_member?: boolean }
/** Compara sin mayúsculas ni tildes: «Málaga» = «malaga». */
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
type PlanCard = Pick<Plan, "id" | "name" | "description" | "category" | "price_cents" | "currency" | "duration_days">;

/** Pantalla de un usuario registrado que aún no es socio de ningún gimnasio: elige gimnasio y tarifa y paga online. */
export default function JoinGym() {
  const gyms = useApi<GymCard[]>("/onboarding/gyms");
  const [gym, setGym] = useState<GymCard | null>(null);
  const plans = useApi<PlanCard[]>(gym ? `/onboarding/gyms/${gym.id}/plans` : null);
  const act = useAction();
  const nav = useNavigate();
  const { me, refreshMe } = useAuth();
  // Quien ya entrena por su cuenta (espacio personal) llega aquí desde su QR: solo busca gimnasio, no «entrenar sin gimnasio».
  const personal = me?.account_type === "personal";
  // Ya socio de otro gimnasio: añade uno más (una cuenta puede estar en varios a la vez, cada uno con su cuota)
  const another = me?.role === "MEMBER" && me.account_type === "gym";
  const [q, setQ] = useState("");
  const shown = (gyms.data ?? []).filter((g) => !q.trim() || norm(`${g.name} ${g.city ?? ""}`).includes(norm(q.trim())));
  const startAlone = async () => {
    if (await act.run(async () => { await http.post("/me/personal/activate"); await refreshMe(); })) nav("/");
  };
  const join = async (plan: PlanCard) => {
    let url: string | null = null;
    const ok = await act.run(async () => { const c = await http.post<Checkout>("/onboarding/join", { gym_id: gym!.id, plan_id: plan.id }); url = c.checkout_url; });
    if (!ok || !url) return;
    const target = new URL(url, window.location.origin);
    if (target.protocol === "https:" && target.origin !== window.location.origin) window.location.href = target.href;
    else nav(target.pathname + target.search);
  };
  return (
    <>
      <PageHead
        title={another ? "Añadir otro gimnasio" : personal ? "Gimnasios cercanos" : "Únete a un gimnasio"}
        subtitle={another ? "Sigues siendo socio de los tuyos: cada gimnasio tiene su cuota y podrás cambiar de uno a otro desde la barra superior." : "Elige tu gimnasio y tu tarifa. Serás socio en cuanto se confirme el pago."}
      />
      {personal && (
        <Alert tone="info">
          Tu historial se viene contigo: si te unes a un gimnasio conservas todo tu historial de entrenamientos, rutinas, marcas, medidas y datos de salud; pasarán al gimnasio cuando se confirme el pago y tu espacio personal se cerrará. Hasta entonces sigues entrenando como hasta ahora.
        </Alert>
      )}
      {!personal && !another && <>
      <Card title="¿No tienes gimnasio?">
        <div className="row between" style={{ alignItems: "center", flexWrap: "wrap", gap: "var(--space-3)" }}>
          <p className="muted" style={{ margin: 0 }}>
            Entrena por tu cuenta: rutinas inteligentes, registro de series, progreso y recuperación, sin gimnasio vinculado.
          </p>
          <Button onClick={() => void startAlone()} disabled={act.busy}>Entrenar sin gimnasio</Button>
        </div>
      </Card>
      <Card title="Asistente de configuración inicial">
        <div className="row between" style={{ alignItems: "center" }}>
          <p className="muted" style={{ margin: 0 }}>
            ¿Prefieres configurar tu cuenta paso a paso con el asistente guiado (membresía, foto de perfil y medidas corporales)?
          </p>
          <Button onClick={() => window.dispatchEvent(new CustomEvent("trania:open-user-wizard"))}>
            Abrir asistente guiado
          </Button>
        </div>
      </Card>
      </>}
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {!gym ? (
        <>
          <Loading error={gyms.error} loading={gyms.loading} />
          {gyms.data?.length === 0 && <p className="muted">Todavía no hay gimnasios disponibles.</p>}
          {(gyms.data?.length ?? 0) > 0 && (
            <Input aria-label="Buscar gimnasio por nombre o ciudad" placeholder="Busca por ciudad o nombre" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          {(gyms.data?.length ?? 0) > 0 && shown.length === 0 && <p className="muted">Ningún gimnasio coincide con «{q}».</p>}
          <div className="stack">
            {shown.map((g) => (
              <Card key={g.id}><div className="row between"><div><h3>{g.name}</h3><span className="muted">{g.city ?? ""}</span></div>{g.already_member ? <Badge tone="success">Ya eres socio</Badge> : <Button onClick={() => setGym(g)}>Ver tarifas</Button>}</div></Card>
            ))}
          </div>
        </>
      ) : (
        <>
          <Button variant="ghost" onClick={() => setGym(null)}>← Cambiar de gimnasio</Button>
          <h2>{gym.name}</h2>
          {gym.training_included === false && (
            <Alert tone="warning">
              El plan de este gimnasio no incluye rutinas inteligentes: tu historial se conserva, pero no podrás generar rutinas
              nuevas allí hasta que amplíe su plan.
            </Alert>
          )}
          <Loading error={plans.error} loading={plans.loading} />
          {plans.data?.length === 0 && <p className="muted">Este gimnasio no tiene tarifas disponibles online.</p>}
          <div className="stack">
            {plans.data?.map((p) => {
              const saving = packSavings(p, plans.data ?? []);
              return (
                <Card key={p.id}><div className="row between"><div><h3>{p.name}</h3><span className="muted">{p.duration_days} días · {money(p.price_cents, p.currency)}</span>
                  {saving && <p className="pack-saving">Pack de {saving.months} meses · ahorras {money(saving.savings, p.currency)} ({saving.percentage}%) frente a mensualidades</p>}
                  {p.description && <p className="muted">{p.description}</p>}</div><Button onClick={() => join(p)}>Pagar y unirme</Button></div></Card>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
