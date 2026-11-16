import { useEffect, useState } from "react";
import { http, type Equipment, type Employee, type Gym, type Member, type Plan, type Room } from "../api";
import { Alert, Badge, Button, Field, Icon, Input, Modal, QrCode, Select, Textarea } from "../ui";
import { FormBody, useAction } from "./common";

const EQUIPMENT_CATS: Record<string, string> = {
  machine: "Máquina",
  bench: "Banco",
  barbell: "Barra",
  dumbbell: "Mancuerna",
  pulley: "Polea",
  accessory: "Accesorio",
  other: "Otro",
};

const POPULAR_MACHINES = [
  { name: "Prensa de piernas 45°", category: "machine" },
  { name: "Jalón al pecho / Polea alta", category: "pulley" },
  { name: "Remo en polea baja", category: "pulley" },
  { name: "Rack de sentadillas / Jaula", category: "machine" },
  { name: "Press banca plano olímpico", category: "bench" },
  { name: "Banco ajustable multiposición", category: "bench" },
  { name: "Juego de mancuernas 2.5 - 30 kg", category: "dumbbell" },
  { name: "Barra olímpica 20 kg y discos", category: "barbell" },
  { name: "Cinta de correr profesional", category: "machine" },
  { name: "Bicicleta estática indoor", category: "machine" },
  { name: "Máquina extensión de cuádriceps", category: "machine" },
  { name: "Máquina curl femoral tumbado", category: "machine" },
] as const;

const POPULAR_SPECIALTIES = [
  "Fuerza y musculación",
  "Hipertrofia",
  "Pérdida de grasa",
  "Cross-training",
  "Pilates y movilidad",
  "Ciclo indoor",
];

const PLAN_PRESETS = [
  { name: "Cuota Mensual Completa", priceEur: "39.90", duration_days: 30, description: "Acceso libre a sala y clases" },
  { name: "Plan Trimestral Ahorro", priceEur: "99.90", duration_days: 90, description: "3 meses de acceso completo" },
  { name: "Cuota Anual Premium", priceEur: "349.00", duration_days: 365, description: "Todo el año al mejor precio" },
  { name: "Bono 10 Sesiones", priceEur: "60.00", duration_days: 60, description: "10 accesos sin compromiso" },
];

export interface GymOnboardingWizardProps {
  gym: Gym;
  onClose: () => void;
  onComplete?: () => void;
}

type WizardStep = "equipment" | "trainers" | "plans" | "rooms" | "members" | "classes" | "qr" | "summary";

interface MembersImportResult {
  created: number;
  skipped_duplicates: number;
  payments_registered: number;
  errors: string[];
}

export default function GymOnboardingWizard({ gym, onClose, onComplete }: GymOnboardingWizardProps) {
  const [step, setStep] = useState<WizardStep>("equipment");

  // Data for this gym
  const [rooms, setRooms] = useState<Room[]>([]);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [trainers, setTrainers] = useState<Employee[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Forms
  const [eqForm, setEqForm] = useState({ name: "", category: "machine", room_id: "" });
  const [trainerForm, setTrainerForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    job_title: "Entrenador personal",
    specialties: "",
    is_trainer: true,
  });
  const [planForm, setPlanForm] = useState({
    name: "Cuota Mensual",
    priceEur: "39.90",
    duration_days: "30",
    description: "Acceso completo a las instalaciones",
  });
  const [roomForm, setRoomForm] = useState({ name: "", capacity: "20" });
  const [members, setMembers] = useState<Member[]>([]);
  const [memberForm, setMemberForm] = useState({ first_name: "", last_name: "", email: "", phone: "" });
  const [csvText, setCsvText] = useState("");
  const [importResult, setImportResult] = useState<MembersImportResult | null>(null);
  const [classForm, setClassForm] = useState({ name: "", duration_minutes: "60", default_trainer_id: "" });
  const [classesCreated, setClassesCreated] = useState<string[]>([]);
  const [qrMemberId, setQrMemberId] = useState("");
  const [qrCode, setQrCode] = useState<string | null>(null);

  const act = useAction();

  // Load existing data for this gym
  const loadGymData = async () => {
    try {
      const [r, eq, emp, pl] = await Promise.all([
        http.get<Room[]>(`/rooms?gym_id=${gym.id}`),
        http.get<Equipment[]>(`/equipment?gym_id=${gym.id}`),
        http.get<Employee[]>(`/employees?gym_id=${gym.id}`),
        http.get<Plan[]>(`/plans?gym_id=${gym.id}`),
      ]);
      setRooms(r);
      setEquipmentList(eq);
      setTrainers(emp.filter((e) => e.is_trainer));
      setPlans(pl);
      setMembers(await http.get<Member[]>(`/members?gym_id=${gym.id}`));
      if (r.length > 0 && !eqForm.room_id) {
        setEqForm((prev) => ({ ...prev, room_id: r[0].id }));
      }
    } catch {
      // Ignorar fallos de carga inicial silenciosa
    } finally {
      setLoadingInitial(false);
    }
  };

  useEffect(() => {
    void loadGymData();
  }, [gym.id]);

  // Step 1: Add equipment
  const handleAddEquipment = async (name: string, category: string, roomId?: string) => {
    const targetRoomId = roomId || eqForm.room_id || (rooms.length > 0 ? rooms[0].id : null);
    await act.run(async () => {
      await http.post(`/equipment?gym_id=${gym.id}`, {
        name,
        category,
        room_id: targetRoomId || null,
      });
      const updated = await http.get<Equipment[]>(`/equipment?gym_id=${gym.id}`);
      setEquipmentList(updated);
      setEqForm({ ...eqForm, name: "" });
    });
  };

  // Step 2: Add trainer
  const handleAddTrainer = async () => {
    if (!trainerForm.first_name || !trainerForm.last_name) return;
    await act.run(async () => {
      const specs = trainerForm.specialties
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await http.post(`/employees?gym_id=${gym.id}`, {
        first_name: trainerForm.first_name.trim(),
        last_name: trainerForm.last_name.trim(),
        email: trainerForm.email.trim() || null,
        job_title: trainerForm.job_title.trim() || null,
        specialties: specs,
        is_trainer: true,
      });
      const updated = await http.get<Employee[]>(`/employees?gym_id=${gym.id}`);
      setTrainers(updated.filter((e) => e.is_trainer));
      setTrainerForm({
        first_name: "",
        last_name: "",
        email: "",
        job_title: "Entrenador personal",
        specialties: "",
        is_trainer: true,
      });
    });
  };

  // Step 3: Add plan
  const handleAddPlan = async (name: string, priceEur: string, durationDays: number, desc?: string) => {
    const cents = Math.round(Number(priceEur) * 100);
    if (!name || isNaN(cents) || cents <= 0) return;
    await act.run(async () => {
      await http.post(`/plans?gym_id=${gym.id}`, {
        name,
        price_cents: cents,
        duration_days: durationDays,
        category: "access",
        description: desc || null,
      });
      const updated = await http.get<Plan[]>(`/plans?gym_id=${gym.id}`);
      setPlans(updated);
      setPlanForm({
        name: "",
        priceEur: "39.90",
        duration_days: "30",
        description: "",
      });
    });
  };

  // Step 5: Members (manual or CSV import from Glofox / Mindbody / Excel)
  const loadMembers = async () => {
    setMembers(await http.get<Member[]>(`/members?gym_id=${gym.id}`));
  };

  const handleAddMember = async () => {
    if (!memberForm.first_name || !memberForm.last_name) return;
    await act.run(async () => {
      await http.post(`/members?gym_id=${gym.id}`, {
        first_name: memberForm.first_name.trim(),
        last_name: memberForm.last_name.trim(),
        email: memberForm.email.trim() || null,
        phone: memberForm.phone.trim() || null,
      });
      await loadMembers();
      setMemberForm({ first_name: "", last_name: "", email: "", phone: "" });
    });
  };

  const handleCsvFile = async (file: File | undefined) => {
    if (file) setCsvText(await file.text());
  };

  const handleImportCsv = async () => {
    if (!csvText.trim()) return;
    await act.run(async () => {
      const res = await http.post<MembersImportResult>("/members/import", { csv: csvText });
      setImportResult(res);
      setCsvText("");
      await loadMembers();
    });
  };

  // Step 6: Class
  const handleAddClass = async () => {
    if (!classForm.name.trim()) return;
    await act.run(async () => {
      await http.post(`/classes?gym_id=${gym.id}`, {
        name: classForm.name.trim(),
        duration_minutes: Number(classForm.duration_minutes) || 60,
        default_trainer_id: classForm.default_trainer_id || null,
      });
      setClassesCreated((prev) => [...prev, classForm.name.trim()]);
      setClassForm({ name: "", duration_minutes: "60", default_trainer_id: "" });
    });
  };

  // Step 7: QR de acceso
  const handleShowQr = async () => {
    if (!qrMemberId) return;
    await act.run(async () => {
      const res = await http.get<{ access_code: string }>(`/members/${qrMemberId}/qr?gym_id=${gym.id}`);
      setQrCode(res.access_code);
    });
  };

  // Step 4: Add room
  const handleAddRoom = async () => {
    if (!roomForm.name) return;
    await act.run(async () => {
      await http.post(`/rooms?gym_id=${gym.id}`, {
        name: roomForm.name.trim(),
        capacity: Number(roomForm.capacity) || 20,
      });
      const updated = await http.get<Room[]>(`/rooms?gym_id=${gym.id}`);
      setRooms(updated);
      setRoomForm({ name: "", capacity: "20" });
    });
  };

  const stepsOrder: WizardStep[] = ["equipment", "trainers", "plans", "rooms", "members", "classes", "qr", "summary"];
  const currentStepIdx = stepsOrder.indexOf(step);

  return (
    <Modal title={`Configuración de ${gym.name}`} onClose={onClose}>
      <div className="onboarding-wizard" style={{ display: "grid", gap: "var(--space-4)" }}>
        {/* Wizard progress header */}
        <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <Badge tone="primary">Asistente de Gimnasio</Badge>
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

        {/* STEP 1: ENUMERAR MÁQUINAS Y EQUIPAMIENTO */}
        {step === "equipment" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>1. Enumerar máquinas y equipamiento</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Registra la maquinaria de sala para que los socios sepan con qué material entrenar y el sistema pueda generar rutinas guiadas.
              </p>
            </div>

            {/* Minimum units recap */}
            <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-3)", borderRadius: "var(--radius-md)" }}>
              <div className="row between" style={{ alignItems: "center" }}>
                <div>
                  <span className="muted" style={{ fontSize: ".8rem" }}>Unidades mínimas iniciales creadas:</span>
                  <div style={{ margin: "4px 0 0", fontSize: ".85rem", display: "grid", gap: 2 }}>
                    <span>✔ <strong>1 Administrador:</strong> <code>{gym.admin_email || `admin@${gym.slug}.trania`}</code></span>
                    <span>✔ <strong>1 Sala:</strong> Sala principal</span>
                  </div>
                </div>
                <Badge tone="success">Creadas</Badge>
              </div>
            </div>

            {/* Quick add popular machines */}
            <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-3)", borderRadius: "var(--radius-md)" }}>
              <strong style={{ fontSize: ".9rem", display: "block", marginBottom: 8 }}>
                ⚡ Añadir máquinas habituales con 1 clic:
              </strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {POPULAR_MACHINES.map((m) => {
                  const alreadyCount = equipmentList.filter((e) => e.name === m.name).length;
                  return (
                    <Button
                      key={m.name}
                      size="sm"
                      variant={alreadyCount > 0 ? "secondary" : "ghost"}
                      disabled={act.busy}
                      onClick={() => handleAddEquipment(m.name, m.category)}
                    >
                      <Icon name="plus" size={14} /> {m.name} {alreadyCount > 0 ? `(${alreadyCount})` : ""}
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* Custom machine form */}
            <FormBody
              busy={act.busy}
              error={act.error}
              submitLabel="Añadir máquina personalizada"
              onSubmit={() => handleAddEquipment(eqForm.name, eqForm.category, eqForm.room_id)}
            >
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Nombre del equipo o máquina">
                  <Input
                    required
                    placeholder="Ej. Prensa inclinada Hammer"
                    value={eqForm.name}
                    onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })}
                  />
                </Field>
                <Field label="Tipo de equipamiento">
                  <Select
                    value={eqForm.category}
                    onChange={(e) => setEqForm({ ...eqForm, category: e.target.value })}
                  >
                    {Object.entries(EQUIPMENT_CATS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              {rooms.length > 1 && (
                <Field label="Sala">
                  <Select
                    value={eqForm.room_id}
                    onChange={(e) => setEqForm({ ...eqForm, room_id: e.target.value })}
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </Select>
                </Field>
              )}
            </FormBody>

            {/* Live equipment list */}
            <div>
              <div className="row between" style={{ marginBottom: 6 }}>
                <strong>Máquinas y material registrado ({equipmentList.length})</strong>
              </div>
              {equipmentList.length === 0 ? (
                <p className="muted" style={{ fontSize: ".85rem" }}>
                  Aún no has añadido máquinas. Puedes usar las opciones rápidas de arriba o el formulario.
                </p>
              ) : (
                <div style={{ maxHeight: 150, overflowY: "auto", display: "grid", gap: 4 }}>
                  {equipmentList.map((e) => (
                    <div
                      key={e.id}
                      className="row between"
                      style={{
                        padding: "4px 8px",
                        background: "var(--color-surface-raised)",
                        borderRadius: "var(--radius-sm)",
                        fontSize: ".85rem",
                      }}
                    >
                      <span>{e.name}</span>
                      <Badge tone="neutral">{EQUIPMENT_CATS[e.category] ?? e.category}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <span className="muted" style={{ fontSize: ".85rem" }}>
                {equipmentList.length > 0 ? `✔ ${equipmentList.length} máquinas listas` : "Puedes continuar y añadir más luego"}
              </span>
              <Button onClick={() => setStep("trainers")}>
                Siguiente: Entrenadores →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: CREAR ENTRENADORES */}
        {step === "trainers" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>2. Crear entrenadores y monitores</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Da de alta a los entrenadores del gimnasio para que puedan impartir clases, supervisar socios y preparar rutinas.
              </p>
            </div>

            <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-3)", borderRadius: "var(--radius-md)" }}>
              <div className="row between" style={{ alignItems: "center" }}>
                <div>
                  <span className="muted" style={{ fontSize: ".8rem" }}>Administrador asignado al crear el gimnasio:</span>
                  <p style={{ margin: "2px 0 0", fontWeight: 600 }}><code>{gym.admin_email || `admin@${gym.slug}.trania`}</code></p>
                </div>
                <Badge tone="success">ADMIN</Badge>
              </div>
            </div>

            <FormBody busy={act.busy} error={act.error} submitLabel="Crear entrenador" onSubmit={handleAddTrainer}>
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Nombre">
                  <Input
                    required
                    placeholder="Ej. Laura"
                    value={trainerForm.first_name}
                    onChange={(e) => setTrainerForm({ ...trainerForm, first_name: e.target.value })}
                  />
                </Field>
                <Field label="Apellidos">
                  <Input
                    required
                    placeholder="Ej. Gómez Sanz"
                    value={trainerForm.last_name}
                    onChange={(e) => setTrainerForm({ ...trainerForm, last_name: e.target.value })}
                  />
                </Field>
              </div>

              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Email de contacto">
                  <Input
                    type="email"
                    placeholder="laura@gimnasio.com"
                    value={trainerForm.email}
                    onChange={(e) => setTrainerForm({ ...trainerForm, email: e.target.value })}
                  />
                </Field>
                <Field label="Puesto / Cargo">
                  <Input
                    placeholder="Entrenador personal"
                    value={trainerForm.job_title}
                    onChange={(e) => setTrainerForm({ ...trainerForm, job_title: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Especialidades">
                <Input
                  placeholder="Fuerza, Hipertrofia, Pilates..."
                  value={trainerForm.specialties}
                  onChange={(e) => setTrainerForm({ ...trainerForm, specialties: e.target.value })}
                />
              </Field>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: -4 }}>
                {POPULAR_SPECIALTIES.map((spec) => (
                  <button
                    type="button"
                    key={spec}
                    className="badge"
                    style={{ cursor: "pointer", border: "none" }}
                    onClick={() => {
                      const current = trainerForm.specialties ? trainerForm.specialties.split(",").map((s) => s.trim()) : [];
                      if (!current.includes(spec)) {
                        setTrainerForm({
                          ...trainerForm,
                          specialties: [...current, spec].join(", "),
                        });
                      }
                    }}
                  >
                    + {spec}
                  </button>
                ))}
              </div>
            </FormBody>

            {/* Live trainers list */}
            <div>
              <strong style={{ fontSize: ".9rem", display: "block", marginBottom: 6 }}>
                Entrenadores dados de alta ({trainers.length})
              </strong>
              {trainers.length === 0 ? (
                <p className="muted" style={{ fontSize: ".85rem" }}>
                  Aún no has añadido entrenadores. Rellena los datos de arriba para añadir al primer entrenador.
                </p>
              ) : (
                <div style={{ maxHeight: 150, overflowY: "auto", display: "grid", gap: 4 }}>
                  {trainers.map((t) => (
                    <div
                      key={t.id}
                      className="row between"
                      style={{
                        padding: "6px 8px",
                        background: "var(--color-surface-raised)",
                        borderRadius: "var(--radius-sm)",
                        fontSize: ".85rem",
                      }}
                    >
                      <div>
                        <strong>{t.first_name} {t.last_name}</strong>
                        <span className="muted" style={{ marginLeft: 6 }}>{t.job_title ?? "Entrenador"}</span>
                      </div>
                      <Badge tone="primary">Profesor</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("equipment")}>
                ← Volver a máquinas
              </Button>
              <Button onClick={() => setStep("plans")}>
                Siguiente: Membresías →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: CREAR PLANES Y TARIFAS */}
        {step === "plans" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>3. Crear planes y tarifas de socios</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Define las tarifas para que los nuevos usuarios puedan abonarse y acceder al gimnasio.
              </p>
            </div>

            {/* Quick preset plans */}
            <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-3)", borderRadius: "var(--radius-md)" }}>
              <strong style={{ fontSize: ".9rem", display: "block", marginBottom: 8 }}>
                ⚡ Crear tarifas habituales con 1 clic:
              </strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 6 }}>
                {PLAN_PRESETS.map((p) => {
                  const already = plans.some((pl) => pl.name === p.name);
                  return (
                    <Button
                      key={p.name}
                      size="sm"
                      variant={already ? "secondary" : "ghost"}
                      disabled={act.busy}
                      onClick={() => handleAddPlan(p.name, p.priceEur, p.duration_days, p.description)}
                    >
                      <Icon name="plus" size={14} /> {p.name} ({p.priceEur} €) {already ? "✔" : ""}
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* Custom plan form */}
            <FormBody
              busy={act.busy}
              error={act.error}
              submitLabel="Crear tarifa personalizada"
              onSubmit={() => handleAddPlan(planForm.name, planForm.priceEur, Number(planForm.duration_days), planForm.description)}
            >
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Nombre de la tarifa">
                  <Input
                    required
                    placeholder="Ej. Cuota Mensual Estándar"
                    value={planForm.name}
                    onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                  />
                </Field>
                <Field label="Precio (€)">
                  <Input
                    required
                    type="number"
                    step="0.01"
                    min="1"
                    value={planForm.priceEur}
                    onChange={(e) => setPlanForm({ ...planForm, priceEur: e.target.value })}
                  />
                </Field>
              </div>

              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Duración (días)">
                  <Input
                    required
                    type="number"
                    min="1"
                    max="1000"
                    value={planForm.duration_days}
                    onChange={(e) => setPlanForm({ ...planForm, duration_days: e.target.value })}
                  />
                </Field>
                <Field label="Descripción corta">
                  <Input
                    placeholder="Incluye acceso libre a la sala de fitness"
                    value={planForm.description}
                    onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                  />
                </Field>
              </div>
            </FormBody>

            {/* Live plans list */}
            <div>
              <strong style={{ fontSize: ".9rem", display: "block", marginBottom: 6 }}>
                Planes disponibles ({plans.length})
              </strong>
              {plans.length === 0 ? (
                <p className="muted" style={{ fontSize: ".85rem" }}>
                  Aún no has creado tarifas. Añade al menos una para que los socios puedan pagar y registrarse.
                </p>
              ) : (
                <div style={{ maxHeight: 150, overflowY: "auto", display: "grid", gap: 4 }}>
                  {plans.map((p) => (
                    <div
                      key={p.id}
                      className="row between"
                      style={{
                        padding: "6px 8px",
                        background: "var(--color-surface-raised)",
                        borderRadius: "var(--radius-sm)",
                        fontSize: ".85rem",
                      }}
                    >
                      <div>
                        <strong>{p.name}</strong>
                        <span className="muted" style={{ marginLeft: 6 }}>{p.duration_days} días</span>
                      </div>
                      <Badge tone="success">{(p.price_cents / 100).toFixed(2)} €</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("trainers")}>
                ← Volver a entrenadores
              </Button>
              <Button onClick={() => setStep("rooms")}>
                Siguiente: Salas →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 4: SALAS E INSTALACIONES */}
        {step === "rooms" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>4. Salas y espacios de entrenamiento</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Comprueba las salas donde se realizarán las actividades o añade salas adicionales si tu centro tiene varios espacios.
              </p>
            </div>

            <div style={{ display: "grid", gap: 6 }}>
              <strong>Salas actuales ({rooms.length}):</strong>
              {rooms.map((r) => (
                <div
                  key={r.id}
                  className="row between"
                  style={{
                    padding: "8px 12px",
                    background: "var(--color-surface-raised)",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <div>
                    <strong>{r.name}</strong>
                    <span className="muted" style={{ marginLeft: 8, fontSize: ".85rem" }}>
                      Capacidad: {r.capacity} personas
                    </span>
                  </div>
                  <Badge tone="info">Activa</Badge>
                </div>
              ))}
            </div>

            <FormBody busy={act.busy} error={act.error} submitLabel="Añadir sala adicional" onSubmit={handleAddRoom}>
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Nombre de sala">
                  <Input
                    placeholder="Ej. Sala Ciclo Indoor o Sala Pilates"
                    value={roomForm.name}
                    onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })}
                  />
                </Field>
                <Field label="Aforo / Capacidad">
                  <Input
                    type="number"
                    min="1"
                    value={roomForm.capacity}
                    onChange={(e) => setRoomForm({ ...roomForm, capacity: e.target.value })}
                  />
                </Field>
              </div>
            </FormBody>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("plans")}>
                ← Volver a tarifas
              </Button>
              <Button onClick={() => setStep("members")}>
                Siguiente: socios →
              </Button>
            </div>
          </div>
        )}

        {/* STEP 5: RESUMEN Y FINALIZACIÓN */}
        {step === "members" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>5. Tus primeros socios</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                Añade socios a mano o importa tu lista desde Glofox, Mindbody o Excel (CSV). Si el CSV trae importe, se registra como pago histórico.
              </p>
            </div>

            <strong>Socios actuales ({members.length}):</strong>

            <FormBody busy={act.busy} error={act.error} submitLabel="Añadir socio" onSubmit={handleAddMember}>
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Nombre">
                  <Input value={memberForm.first_name} onChange={(e) => setMemberForm({ ...memberForm, first_name: e.target.value })} />
                </Field>
                <Field label="Apellidos">
                  <Input value={memberForm.last_name} onChange={(e) => setMemberForm({ ...memberForm, last_name: e.target.value })} />
                </Field>
                <Field label="Email (opcional)">
                  <Input type="email" value={memberForm.email} onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })} />
                </Field>
                <Field label="Teléfono (opcional)">
                  <Input value={memberForm.phone} onChange={(e) => setMemberForm({ ...memberForm, phone: e.target.value })} />
                </Field>
              </div>
            </FormBody>

            <div className="stack" style={{ gap: "var(--space-2)" }}>
              <strong>Importar desde CSV</strong>
              <Field label="Archivo CSV (UTF-8)">
                <Input type="file" accept=".csv,text/csv" onChange={(e) => void handleCsvFile(e.target.files?.[0])} />
              </Field>
              <Textarea rows={4} placeholder="first name,last name,email,mobile phone,start date,amount" value={csvText} onChange={(e) => setCsvText(e.target.value)} />
              <div>
                <Button variant="ghost" disabled={!csvText.trim() || act.busy} onClick={() => void handleImportCsv()}>
                  Importar socios
                </Button>
              </div>
              {importResult && (
                <Alert tone="success">
                  Importados: {importResult.created} · Duplicados omitidos: {importResult.skipped_duplicates} · Pagos históricos: {importResult.payments_registered}
                  {importResult.errors.length > 0 && (
                    <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: ".85rem" }}>
                      {importResult.errors.slice(0, 5).map((err) => <li key={err}>{err}</li>)}
                    </ul>
                  )}
                </Alert>
              )}
            </div>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("rooms")}>
                ← Volver a salas
              </Button>
              <Button onClick={() => setStep("classes")}>
                Siguiente: clases →
              </Button>
            </div>
          </div>
        )}

        {step === "classes" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>6. Primera clase</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>Crea una clase para empezar a programar sesiones y reservas.</p>
            </div>

            {classesCreated.length > 0 && (
              <div style={{ display: "grid", gap: 6 }}>
                {classesCreated.map((name, idx) => (
                  <div key={`${name}-${idx}`} className="row between" style={{ padding: "8px 12px", background: "var(--color-surface-raised)", borderRadius: "var(--radius-sm)" }}>
                    <strong>{name}</strong>
                    <Badge tone="info">Creada</Badge>
                  </div>
                ))}
              </div>
            )}

            <FormBody busy={act.busy} error={act.error} submitLabel="Crear clase" onSubmit={handleAddClass}>
              <div className="grid two" style={{ gap: "var(--space-3)" }}>
                <Field label="Nombre de la clase">
                  <Input placeholder="Ej. Spinning 18:00" value={classForm.name} onChange={(e) => setClassForm({ ...classForm, name: e.target.value })} />
                </Field>
                <Field label="Duración (minutos)">
                  <Input type="number" min="1" value={classForm.duration_minutes} onChange={(e) => setClassForm({ ...classForm, duration_minutes: e.target.value })} />
                </Field>
                <Field label="Entrenador (opcional)">
                  <Select value={classForm.default_trainer_id} onChange={(e) => setClassForm({ ...classForm, default_trainer_id: e.target.value })}>
                    <option value="">Sin asignar</option>
                    {trainers.map((t) => <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>)}
                  </Select>
                </Field>
              </div>
            </FormBody>

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("members")}>
                ← Volver a socios
              </Button>
              <Button onClick={() => setStep("qr")}>
                Siguiente: QR de acceso →
              </Button>
            </div>
          </div>
        )}

        {step === "qr" && (
          <div className="stack" style={{ gap: "var(--space-4)" }}>
            <div>
              <h3>7. QR de acceso</h3>
              <p className="muted" style={{ margin: "4px 0 0" }}>Genera el código QR de un socio para comprobar el acceso desde la app.</p>
            </div>

            {members.length === 0 ? (
              <Alert tone="warning">Todavía no hay socios. Vuelve al paso anterior para añadir uno.</Alert>
            ) : (
              <div className="stack" style={{ gap: "var(--space-3)" }}>
                <Field label="Socio">
                  <Select
                    value={qrMemberId}
                    onChange={(e) => {
                      setQrMemberId(e.target.value);
                      setQrCode(null);
                    }}
                  >
                    <option value="">Elige un socio…</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{m.first_name} {m.last_name}</option>)}
                  </Select>
                </Field>
                <div>
                  <Button disabled={!qrMemberId || act.busy} onClick={() => void handleShowQr()}>
                    Generar QR de acceso
                  </Button>
                </div>
                {act.error && <Alert tone="danger">{act.error}</Alert>}
                {qrCode && <QrCode value={qrCode} size={200} label="Código QR de acceso" />}
              </div>
            )}

            <div className="row between" style={{ marginTop: "var(--space-2)" }}>
              <Button variant="ghost" onClick={() => setStep("classes")}>
                ← Volver a clases
              </Button>
              <Button onClick={() => setStep("summary")}>
                Ver resumen y finalizar →
              </Button>
            </div>
          </div>
        )}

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
              <h2>¡Gimnasio configurado con éxito!</h2>
              <p className="muted" style={{ maxWidth: 460, margin: "8px auto 0" }}>
                El perfil de <strong>{gym.name}</strong> está listo: {members.length} socios, {classesCreated.length} clases creadas en esta sesión y QR de acceso disponible.
              </p>
            </div>

            <div className="grid two" style={{ gap: "var(--space-3)" }}>
              <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)", gridColumn: "1 / -1" }}>
                <div className="row between" style={{ alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Icon name="user" size={20} />
                    <div>
                      <strong>Cuenta de Administrador del Gimnasio</strong>
                      <p className="muted" style={{ margin: "2px 0 0", fontSize: ".85rem" }}>
                        <code>{gym.admin_email || `admin@${gym.slug}.trania`}</code>
                      </p>
                    </div>
                  </div>
                  <Badge tone="success">ADMIN Activo</Badge>
                </div>
              </div>

              <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Icon name="dumbbell" size={20} />
                  <strong>Equipamiento</strong>
                </div>
                <p style={{ fontSize: "1.5rem", fontWeight: 700, margin: "8px 0 2px" }}>{equipmentList.length}</p>
                <span className="muted" style={{ fontSize: ".85rem" }}>Máquinas y accesorios</span>
              </div>

              <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Icon name="users" size={20} />
                  <strong>Entrenadores</strong>
                </div>
                <p style={{ fontSize: "1.5rem", fontWeight: 700, margin: "8px 0 2px" }}>{trainers.length}</p>
                <span className="muted" style={{ fontSize: ".85rem" }}>Monitores y profesores</span>
              </div>

              <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Icon name="tag" size={20} />
                  <strong>Tarifas y planes</strong>
                </div>
                <p style={{ fontSize: "1.5rem", fontWeight: 700, margin: "8px 0 2px" }}>{plans.length}</p>
                <span className="muted" style={{ fontSize: ".85rem" }}>Membresías activas</span>
              </div>

              <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Icon name="home" size={20} />
                  <strong>Instalaciones</strong>
                </div>
                <p style={{ fontSize: "1.5rem", fontWeight: 700, margin: "8px 0 2px" }}>{rooms.length}</p>
                <span className="muted" style={{ fontSize: ".85rem" }}>Salas de entrenamiento</span>
              </div>
            </div>

            <div className="row between" style={{ marginTop: "var(--space-3)" }}>
              <Button variant="ghost" onClick={() => setStep("qr")}>
                ← Revisar pasos
              </Button>
              <Button
                size="lg"
                onClick={() => {
                  if (onComplete) onComplete();
                  onClose();
                }}
              >
                Comenzar a gestionar el gimnasio
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
