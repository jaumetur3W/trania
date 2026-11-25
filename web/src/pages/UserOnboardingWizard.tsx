import { useEffect, useState } from "react";
import { http, type Checkout, type Membership, type SportProfile } from "../api";
import { useAuth } from "../auth";
import { Alert, Badge, Button, Field, Icon, Input, Modal, PhotoUploader, Select, money } from "../ui";
import { FormBody, useAction } from "./common";
import { GOALS, LEVELS } from "./labels";

interface GymCard {
  id: string;
  name: string;
  city: string | null;
}

interface PlanCard {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  currency: string;
  duration_days: number;
}

export interface UserOnboardingWizardProps {
  onClose: () => void;
  onComplete?: () => void;
}

type WizardStep = "membership" | "photo" | "measurements" | "sport_profile" | "summary";

export default function UserOnboardingWizard({ onClose, onComplete }: UserOnboardingWizardProps) {
  const { me, refreshMe } = useAuth();
  const [step, setStep] = useState<WizardStep>("membership");

  // Step 1: Membership & Gym
  const [gyms, setGyms] = useState<GymCard[]>([]);
  const [selectedGym, setSelectedGym] = useState<GymCard | null>(null);
  const [plans, setPlans] = useState<PlanCard[]>([]);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [membershipActive, setMembershipActive] = useState(false);

  // Step 2: Photo
  const [photoSaved, setPhotoSaved] = useState(Boolean(me?.has_photo));

  // Step 3: Body measurements
  const [measureForm, setMeasureForm] = useState({
    weight_kg: "",
    height_cm: "",
    waist_cm: "",
    hip_cm: "",
    neck_cm: "",
    body_fat_pct: "",
  });
  const [measureSaved, setMeasureSaved] = useState(false);

  // Step 4: Sports profile
  const [sportForm, setSportForm] = useState({
    goal: "hypertrophy",
    experience_level: "beginner",
    days_per_week: "3",
    session_minutes: "60",
    consent: true,
  });
  const [sportSaved, setSportSaved] = useState(false);
  const [measureReady, setMeasureReady] = useState(false); // medidas recogidas (se guardan tras el perfil)
  const [routineName, setRoutineName] = useState<string | null>(null);

  const act = useAction();
  const genAct = useAction();

  // Permisos del plan comercial del gimnasio: medidas = Wellness; perfil deportivo y rutinas = Inteligencia.
  // Si el plan aún no se conoce (undefined) no se bloquea nada y decide el servidor.
  const features = me?.gym_plan_features;
  const canMeasure = !features || features.includes("wellness");
  const canTrain = !features || features.includes("intelligence");

  // Load gyms or membership status on mount
  useEffect(() => {
    if (me?.gym_id) {
      setMembershipActive(true);
      void http.get<Membership[]>("/me/memberships").then((ms) => {
        if (ms.some((m) => m.status === "active")) {
          setMembershipActive(true);
        }
      }).catch(() => {});
    } else {
      void http.get<GymCard[]>("/onboarding/gyms").then(setGyms).catch(() => {});
    }
  }, [me?.gym_id]);

  // Load plans when a gym is picked
  useEffect(() => {
    if (selectedGym) {
      void http.get<PlanCard[]>(`/onboarding/gyms/${selectedGym.id}/plans`).then(setPlans).catch(() => {});
    }
  }, [selectedGym]);

  // Handle plan purchase / join
  const handleJoinGym = async (plan: PlanCard) => {
    if (!selectedGym) return;
    await act.run(async () => {
      const co = await http.post<Checkout>("/onboarding/join", {
        gym_id: selectedGym.id,
        plan_id: plan.id,
      });
      setCheckout(co);
      // If payment is simulated, we can also provide a 1-click completion
    });
  };

  const handleSimulatePayment = async () => {
    if (!checkout) return;
    await act.run(async () => {
      await http.post(`/me/checkout/${checkout.id}/simulate`);
      await refreshMe();
      setMembershipActive(true);
      setCheckout(null);
    });
  };

  // Step 3: las medidas solo se recogen aquí. El servidor exige perfil deportivo + consentimiento de datos de salud
  // ANTES de aceptarlas (409 si no), así que se guardan al final del paso 4.
  const handleSaveMeasurements = () => {
    setMeasureReady(true);
    setMeasureSaved(false);
    setStep("sport_profile");
  };

  const measurementBody = () => {
    const num = (v: string) => (v === "" ? undefined : Number(v.replace(",", ".")));
    return {
      weight_kg: num(measureForm.weight_kg),
      waist_cm: num(measureForm.waist_cm),
      hip_cm: num(measureForm.hip_cm),
      neck_cm: num(measureForm.neck_cm),
      body_fat_pct: num(measureForm.body_fat_pct),
    };
  };

  // Step 4: perfil deportivo (con consentimiento) y, después, las medidas recogidas en el paso 3
  const handleSaveSportProfile = async () => {
    const num = (v: string) => (v === "" ? null : Number(v.replace(",", ".")));
    const body = {
      goal: sportForm.goal,
      experience_level: sportForm.experience_level,
      days_per_week: Number(sportForm.days_per_week) || 3,
      session_minutes: Number(sportForm.session_minutes) || 60,
      equipment: ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
      limitations: [],
      limitations_note: null,
      height_cm: num(measureForm.height_cm),
      weight_kg: num(measureForm.weight_kg),
      sports_history: null,
      health_data_consent: sportForm.consent,
    };
    await act.run(async () => {
      await http.put("/me/sport-profile", body);
      setSportSaved(true);
      if (canMeasure && measureReady && !measureSaved) {
        await http.put("/me/measurements", measurementBody());
        setMeasureSaved(true);
      }
      setStep("summary");
    });
  };

  // Resumen: genera la primera rutina con el perfil recién guardado
  const handleGenerateRoutine = async () => {
    await genAct.run(async () => {
      const plan = await http.post<{ name: string }>("/me/workout-plans/generate");
      setRoutineName(plan.name);
    });
  };

  const stepsOrder: WizardStep[] = ["membership", "photo", "measurements", "sport_profile", "summary"];
  const currentStepIdx = stepsOrder.indexOf(step);

  return (
    <Modal title="Asistente de configuración de perfil" onClose={onClose}>
      <div className="onboarding-wizard" style={{ display: "grid", gap: "var(--space-4)" }}>
        {/* Wizard progress header */}
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <Badge tone="primary">Bienvenido, {me?.first_name}</Badge>
            <span className="muted" style={{ fontSize: ".85rem" }}>
              Paso {currentStepIdx + 1} de {stepsOrder.length}
            </span>
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            {stepsOrder.map((s, idx) => (
              <span
                key={s}
                style={{
                  width: 24,
                  height: 6,
                  borderRadius: 3,
                  background: idx <= currentStepIdx ? "var(--color-primary)" : "var(--color-border)",
                  transition: "background var(--motion-fast)",
                }}
              />
            ))}
          </div>
        </div>

        {act.error && <Alert tone="danger">{act.error}</Alert>}

        {/* STEP 1: MEMBRESÍA Y GIMNASIO */}
        {step === "membership" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>1. Tu membresía y gimnasio</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Para comenzar a entrenar, selecciona tu centro deportivo y la tarifa que mejor se adapte a ti.
              </p>
            </div>

            {me?.gym_id || membershipActive ? (
              <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                <div className="row" style={{ alignItems: "center", gap: 10 }}>
                  <Icon name="check" size={20} />
                  <div>
                    <strong>{me?.gym_name ?? "Gimnasio asignado"}</strong>
                    <p className="muted" style={{ margin: "2px 0 0", fontSize: ".85rem" }}>
                      Ya formas parte de este gimnasio con tu perfil activo.
                    </p>
                  </div>
                </div>
              </div>
            ) : !selectedGym ? (
              <div className="stack" style={{ gap: "var(--space-3)" }}>
                <strong>Elige tu gimnasio:</strong>
                {gyms.length === 0 ? (
                  <p className="muted">Cargando gimnasios disponibles…</p>
                ) : (
                  <div style={{ display: "grid", gap: 6, maxHeight: 180, overflowY: "auto" }}>
                    {gyms.map((g) => (
                      <div
                        key={g.id}
                        className="row between"
                        style={{
                          padding: "8px 12px",
                          background: "var(--color-surface-raised)",
                          borderRadius: "var(--radius-sm)",
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <strong>{g.name}</strong>
                          {g.city && <span className="muted" style={{ marginLeft: 6, fontSize: ".85rem" }}>({g.city})</span>}
                        </div>
                        <Button size="sm" onClick={() => setSelectedGym(g)}>
                          Ver tarifas
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="stack" style={{ gap: "var(--space-3)" }}>
                <div className="row between" style={{ alignItems: "center" }}>
                  <strong>Tarifas en {selectedGym.name}:</strong>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedGym(null)}>
                    ← Cambiar gimnasio
                  </Button>
                </div>

                {checkout ? (
                  <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                    <p><strong>Pago de membresía en curso</strong></p>
                    <p className="muted" style={{ fontSize: ".85rem", margin: "4px 0 12px" }}>
                      En entorno de pruebas puedes confirmar el cobro directamente para activar tu membresía.
                    </p>
                    <div className="row">
                      <Button onClick={handleSimulatePayment} disabled={act.busy}>
                        ✔ Confirmar pago de prueba
                      </Button>
                      <Button variant="ghost" onClick={() => setCheckout(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 6, maxHeight: 200, overflowY: "auto" }}>
                    {plans.map((p) => (
                      <div
                        key={p.id}
                        className="row between"
                        style={{
                          padding: "8px 12px",
                          background: "var(--color-surface-raised)",
                          borderRadius: "var(--radius-sm)",
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <strong>{p.name}</strong>
                          <div className="muted" style={{ fontSize: ".85rem" }}>
                            {p.duration_days} días · {money(p.price_cents, p.currency)}
                          </div>
                          {p.description && <div className="muted" style={{ fontSize: ".8rem" }}>{p.description}</div>}
                        </div>
                        <Button size="sm" onClick={() => handleJoinGym(p)} disabled={act.busy}>
                          Elegir y pagar
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <span className="muted" style={{ fontSize: ".85rem" }}>
                Puedes pagar ahora o continuar y formalizarlo más tarde en recepción.
              </span>
              <Button onClick={() => setStep("photo")}>
                Siguiente: Foto de perfil →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: FOTO DE PERFIL */}
        {step === "photo" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>2. Tu foto de perfil</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Sube una fotografía tuya. Te servirá de identificación al acceder al centro y para que tus monitores te reconozcan.
              </p>
            </div>

            <div style={{ display: "flex", justifyContent: "center", padding: "var(--space-3) 0" }}>
              <PhotoUploader
                path="/me/photo"
                name={`${me?.first_name} ${me?.last_name}`}
                hasPhoto={Boolean(me?.has_photo || photoSaved)}
                onChanged={() => {
                  setPhotoSaved(true);
                  void refreshMe();
                }}
              />
            </div>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("membership")}>
                ← Volver a membresía
              </Button>
              <Button onClick={() => setStep("measurements")}>
                Siguiente: Mediciones corporales →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: MEDICIONES CORPORALES */}
        {step === "measurements" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>3. Mediciones corporales iniciales</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Registra tus medidas antropométricas actuales. Se utilizarán para calcular tu IMC, % graso orientativo y seguir tu progreso.
              </p>
            </div>

            {!canMeasure ? (
              <Alert tone="info">
                El plan actual de tu gimnasio no incluye el seguimiento de medidas corporales. Puedes continuar sin ellas.
              </Alert>
            ) : (
            <FormBody
              busy={act.busy}
              error={act.error}
              submitLabel="Continuar"
              onSubmit={handleSaveMeasurements}
            >
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Peso corporal (kg)">
                  <Input
                    required
                    inputMode="decimal"
                    placeholder="Ej. 74.5"
                    value={measureForm.weight_kg}
                    onChange={(e) => setMeasureForm({ ...measureForm, weight_kg: e.target.value })}
                  />
                </Field>
                <Field label="Altura (cm)">
                  <Input
                    required
                    inputMode="decimal"
                    placeholder="Ej. 178"
                    value={measureForm.height_cm}
                    onChange={(e) => setMeasureForm({ ...measureForm, height_cm: e.target.value })}
                  />
                </Field>
              </div>

              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Cintura (cm)">
                  <Input
                    inputMode="decimal"
                    placeholder="Ej. 82"
                    value={measureForm.waist_cm}
                    onChange={(e) => setMeasureForm({ ...measureForm, waist_cm: e.target.value })}
                  />
                </Field>
                <Field label="Cadera (cm)">
                  <Input
                    inputMode="decimal"
                    placeholder="Ej. 96"
                    value={measureForm.hip_cm}
                    onChange={(e) => setMeasureForm({ ...measureForm, hip_cm: e.target.value })}
                  />
                </Field>
              </div>

              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Cuello (cm)">
                  <Input
                    inputMode="decimal"
                    placeholder="Ej. 38"
                    value={measureForm.neck_cm}
                    onChange={(e) => setMeasureForm({ ...measureForm, neck_cm: e.target.value })}
                  />
                </Field>
                <Field label="% de grasa estimado (opcional)">
                  <Input
                    inputMode="decimal"
                    placeholder="Ej. 16.5"
                    value={measureForm.body_fat_pct}
                    onChange={(e) => setMeasureForm({ ...measureForm, body_fat_pct: e.target.value })}
                  />
                </Field>
              </div>
            </FormBody>
            )}

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("photo")}>
                ← Volver a foto
              </Button>
              <Button variant="secondary" onClick={() => setStep("sport_profile")}>
                Omitir mediciones por ahora →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 4: PERFIL DEPORTIVO Y OBJETIVOS */}
        {step === "sport_profile" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>4. Perfil deportivo y objetivos</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Cuéntanos tus metas para calibrar tu rutina de entrenamiento inteligente.
              </p>
            </div>

            {!canTrain ? (
              <Alert tone="warning">
                El plan actual de tu gimnasio no incluye el perfil deportivo ni las rutinas personalizadas. Pídele a tu gimnasio que amplíe su plan (Pro o Elite) para poder generarlas.
              </Alert>
            ) : (
            <FormBody
              busy={act.busy}
              error={act.error}
              submitLabel="Guardar perfil deportivo"
              onSubmit={handleSaveSportProfile}
            >
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Objetivo principal">
                  <Select
                    value={sportForm.goal}
                    onChange={(e) => setSportForm({ ...sportForm, goal: e.target.value })}
                  >
                    {Object.entries(GOALS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Nivel de experiencia">
                  <Select
                    value={sportForm.experience_level}
                    onChange={(e) => setSportForm({ ...sportForm, experience_level: e.target.value })}
                  >
                    {Object.entries(LEVELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Días por semana que deseas entrenar">
                  <Input
                    type="number"
                    min="1"
                    max="7"
                    value={sportForm.days_per_week}
                    onChange={(e) => setSportForm({ ...sportForm, days_per_week: e.target.value })}
                  />
                </Field>
                <Field label="Duración por sesión (minutos)">
                  <Input
                    type="number"
                    min="15"
                    max="180"
                    step="5"
                    value={sportForm.session_minutes}
                    onChange={(e) => setSportForm({ ...sportForm, session_minutes: e.target.value })}
                  />
                </Field>
              </div>

              <label className="row" style={{ alignItems: "flex-start", gap: 8, marginTop: 4 }}>
                <input
                  type="checkbox"
                  required
                  checked={sportForm.consent}
                  onChange={(e) => setSportForm({ ...sportForm, consent: e.target.checked })}
                  style={{ marginTop: 3 }}
                />
                <span style={{ fontSize: ".85rem" }}>
                  Consiento el tratamiento de mis datos de salud y medidas corporales para adaptar mi entrenamiento de forma personalizada (RGPD).
                </span>
              </label>
            </FormBody>
            )}

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("measurements")}>
                ← Volver a medidas
              </Button>
              <Button variant="secondary" onClick={() => setStep("summary")}>
                Omitir este paso →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 5: RESUMEN Y FINALIZACIÓN */}
        {step === "summary" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div style={{ textAlign: "center", padding: "var(--space-3) 0" }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  background: "var(--color-primary)",
                  color: "var(--color-primary-contrast)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto var(--space-3)",
                }}
              >
                <Icon name="check" size={32} />
              </div>
              <h2>¡Perfil preparado!</h2>
              <p className="muted" style={{ maxWidth: 460, margin: "8px auto 0" }}>
                Has completado la configuración inicial de tu cuenta en TranIA.
              </p>
            </div>

            <div style={{ display: "grid", gap: 8, background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
              <div className="row between" style={{ alignItems: "center" }}>
                <span>Membresía / Gimnasio</span>
                <Badge tone={me?.gym_id || membershipActive ? "success" : "warning"}>
                  {me?.gym_name ?? (membershipActive ? "Activo" : "Pendiente")}
                </Badge>
              </div>
              <div className="row between" style={{ alignItems: "center" }}>
                <span>Foto de perfil</span>
                <Badge tone={me?.has_photo || photoSaved ? "success" : "neutral"}>
                  {me?.has_photo || photoSaved ? "Subida" : "Sin foto"}
                </Badge>
              </div>
              <div className="row between" style={{ alignItems: "center" }}>
                <span>Mediciones iniciales</span>
                <Badge tone={measureSaved ? "success" : "neutral"}>
                  {measureSaved ? "Registradas" : canMeasure ? "Pendiente" : "No incluido en tu plan"}
                </Badge>
              </div>
              <div className="row between" style={{ alignItems: "center" }}>
                <span>Perfil deportivo</span>
                <Badge tone={sportSaved ? "success" : "neutral"}>
                  {sportSaved ? "Configurado" : canTrain ? "Pendiente" : "No incluido en tu plan"}
                </Badge>
              </div>
            </div>

            {sportSaved && canTrain && (
              <div className="stack" style={{ gap: "var(--space-2)" }}>
                {routineName ? (
                  <Alert tone="success">Rutina generada: <b>{routineName}</b>. La tienes en la sección Entrenamiento.</Alert>
                ) : (
                  <Button variant="secondary" disabled={genAct.busy} onClick={handleGenerateRoutine}>
                    {genAct.busy ? "Generando…" : "Generar mi primera rutina"}
                  </Button>
                )}
                {genAct.error && <Alert tone="danger">{genAct.error}</Alert>}
              </div>
            )}

            <div className="row between" style={{ marginTop: "var(--space-3)" }}>
              <Button variant="ghost" onClick={() => setStep("sport_profile")}>
                ← Revisar datos
              </Button>
              <Button
                size="lg"
                onClick={() => {
                  if (onComplete) onComplete();
                  onClose();
                }}
              >
                ¡Empezar a entrenar!
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
