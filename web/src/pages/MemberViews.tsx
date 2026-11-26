import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  http,
  type BodySummary,
  type Booking,
  type GymClass,
  type Measurement,
  type Member,
  type Membership,
  type Plan,
  type PlanSession,
  type PlanSummary,
  type RecordRow,
  type Schedule,
  type SportProfile,
  type WorkoutLogData,
  type WorkoutPlan,
  type WorkoutSummary,
} from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { pickBadge, pickHomeSession } from "../schedule";
import {
  Alert,
  Badge,
  Button,
  Card,
  ChangePassword,
  Icon,
  LineChart,
  PhotoUploader,
  ProgressBar,
  QrCode,
  SegmentedNav,
  Skeleton,
  SkeletonLines,
  StatCard,
  type SegmentItem,
} from "../ui";
import { Loading, PageHead, dateFmt, dateTimeFmt, useAction } from "./common";
import { GOALS, JOINTS, LEVELS, label } from "./labels";
import { MemberSubscriptions } from "./Subscriptions";
import { ProfileForm } from "./Training";

const daysLeft = (end: string) => Math.max(0, Math.ceil((new Date(`${end}T23:59:59`).getTime() - Date.now()) / 86400000));

/** Perfil completo = nombre y apellidos + al menos una medida de peso registrada. Entonces ya no se sugiere el asistente guiado. */
export function isProfileComplete(me: { first_name?: string; last_name?: string } | null | undefined, measurements: Pick<Measurement, "weight_kg">[] | null | undefined): boolean {
  return Boolean(me?.first_name?.trim() && me?.last_name?.trim() && (measurements ?? []).some((x) => x.weight_kg !== null && x.weight_kg !== undefined));
}

const BOOKING_WINDOW_DAYS = 5; // debe coincidir con TRANIA_BOOKING_WINDOW_DAYS del backend

export function MemberHome() {
  const { me } = useAuth();
  const nav = useNavigate();
  const startAct = useAction();

  // 1. Datos deportivos y de entrenamiento
  const currentWorkout = useApi<WorkoutLogData | null>("/me/workouts/current");
  const plans = useApi<PlanSummary[]>("/me/workout-plans");
  const activePlanId = plans.data?.find((p) => p.status === "active")?.id;
  const fullPlan = useApi<WorkoutPlan | null>(activePlanId ? `/workout-plans/${activePlanId}` : null);
  const history = useApi<WorkoutSummary[]>("/me/workouts");
  const records = useApi<RecordRow[]>("/me/records");

  // 2. Datos corporales y estadísticas
  const bodySum = useApi<BodySummary>("/me/body-summary");
  const measurements = useApi<Measurement[]>("/me/measurements?limit=10");

  // 3. Acceso y membresía (sección secundaria)
  // Quien entrena por su cuenta no tiene gimnasio: ni membresía, ni QR de acceso, ni clases.
  const personal = me?.account_type === "personal";
  // Sin gimnasio (espacio personal o aún sin unirse a uno) no hay QR de acceso: se ofrece unirse a uno.
  const noGym = personal || me?.gym_id == null;
  const ms = useApi<Membership[]>(personal ? null : "/me/memberships");
  const planTarifas = useApi<Plan[]>(personal ? null : "/plans");
  const qr = useApi<{ access_code: string }>(noGym ? null : "/me/qr");
  const bookings = useApi<Booking[]>(personal ? null : "/me/bookings");

  const activeMembership = ms.data?.find((m) => m.status === "active" || m.status === "cancelling");
  const planTarifa = planTarifas.data?.find((p) => p.id === activeMembership?.plan_id);

  // Si hoy ya ha registrado un entrenamiento se muestra «Tu siguiente sesión»; si no, «Tu entrenamiento de hoy».
  // Con rutina activa pero sin su detalle todavía (también el render previo a que empiece la petición) sigue cargando
  const planLoading = plans.loading || history.loading || (Boolean(activePlanId) && !fullPlan.data && !fullPlan.error);
  const pick = fullPlan.data ? pickHomeSession(fullPlan.data.sessions, history.data ?? []) : null;
  const completedSessions = (history.data ?? []).filter((w) => w.status === "completed");

  const weightPoints = [...(measurements.data ?? [])]
    .filter((m) => m.weight_kg !== null)
    .sort((a, b) => a.measured_on.localeCompare(b.measured_on))
    .map((m) => ({
      label: new Date(m.measured_on).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }),
      value: m.weight_kg!,
    }));

  const startSession = async (s: PlanSession) => {
    let id: string | null = null;
    if (await startAct.run(async () => {
      id = (await http.post<WorkoutLogData>("/me/workouts/start", { session_id: s.id })).id;
    }) && id) {
      nav(`/training/session/${id}`);
    }
  };

  const subtitle = currentWorkout.data
    ? "Tienes una sesión iniciada lista para continuar"
    : pick
    ? (pick.mode === "next" ? "Ya entrenaste hoy · siguiente sesión lista" : "Tu sesión de hoy está lista")
    : "Tu resumen de entrenamiento y progreso";

  const quickItems = personal
    ? [
        { to: "/training", icon: "dumbbell" as const, title: "Mi rutina", sub: "Plan y sesiones" },
        { to: "/progress?tab=body", icon: "activity" as const, title: "Medidas", sub: "Peso y perímetros" },
        { to: "/progress?tab=recovery", icon: "sparkles" as const, title: "Recuperación", sub: "Check-in diario" },
        { to: "/training?tab=catalog", icon: "chart" as const, title: "Ejercicios", sub: "Técnica y catálogo" },
      ]
    : [
        { to: "/training?tab=classes", icon: "calendar" as const, title: "Clases", sub: "Reservar plaza" },
        { to: "/progress?tab=body", icon: "activity" as const, title: "Medidas", sub: "Peso y perímetros" },
        { to: "/progress?tab=recovery", icon: "sparkles" as const, title: "Recuperación", sub: "Check-in diario" },
        { to: "/training?tab=catalog", icon: "dumbbell" as const, title: "Ejercicios", sub: "Técnica y catálogo" },
      ];

  return (
    <>
      <PageHead
        title={`Hola, ${me?.first_name}`}
        subtitle={subtitle}
      />

      {ms.error && <Alert tone="danger">{ms.error}</Alert>}

      {!personal && ms.data && !activeMembership && (
        <Card title="Asistente de configuración de perfil">
          <div className="row between" style={{ alignItems: "center" }}>
            <p className="muted" style={{ margin: 0 }}>
              No tienes una membresía vigente. Completa la configuración de tu cuenta y elige tu tarifa con el asistente paso a paso.
            </p>
            <Button onClick={() => window.dispatchEvent(new CustomEvent("trania:open-user-wizard"))}>
              Abrir asistente guiado
            </Button>
          </div>
        </Card>
      )}

      {/* --- PRIORIDAD 1: RUTINA DE HOY / SESIÓN ACTIVA --- */}
      {currentWorkout.data ? (
        <Card className="hero-workout-card">
          <div className="row between" style={{ alignItems: "center", flexWrap: "wrap", gap: "var(--space-3)" }}>
            <div>
              <Badge tone="primary">En curso</Badge>
              <h2 style={{ margin: "var(--space-2) 0 4px" }}>{currentWorkout.data.session_name}</h2>
              <p className="muted" style={{ margin: 0 }}>Tienes una sesión de entrenamiento iniciada.</p>
            </div>
            <Button size="lg" onClick={() => nav(`/training/session/${currentWorkout.data!.id}`)}>
              Continuar entrenamiento
            </Button>
          </div>
        </Card>
      ) : (currentWorkout.loading && !currentWorkout.data) || planLoading ? (
        <Card
          className="hero-workout-card"
          title={<Skeleton width={190} height={22} />}
          action={<Skeleton width={130} height={30} />}
        >
          <div className="row between" style={{ alignItems: "center", marginBottom: "var(--space-3)", flexWrap: "wrap", gap: "var(--space-3)" }}>
            <div className="stack" style={{ flex: 1, minWidth: 180, gap: "var(--space-2)" }}>
              <Skeleton width={96} height={20} rounded />
              <Skeleton width="55%" height={22} />
              <Skeleton width="42%" height={14} />
            </div>
            <Skeleton width={156} height={48} style={{ borderRadius: "var(--radius-lg)" }} />
          </div>
          <div className="row" style={{ gap: "var(--space-2)" }}>
            <Skeleton width={110} height={22} rounded />
            <Skeleton width={130} height={22} rounded />
            <Skeleton width={104} height={22} rounded />
          </div>
        </Card>
      ) : pick ? (
        <Card
          className="hero-workout-card"
          title={pick.mode === "today" ? "Tu entrenamiento de hoy" : "Tu siguiente sesión"}
          action={<Link className="btn ghost sm" to="/training">Ver rutina completa</Link>}
        >
          <div className="row between" style={{ alignItems: "center", marginBottom: "var(--space-3)", flexWrap: "wrap", gap: "var(--space-3)" }}>
            <div>
              {pickBadge(pick) && <Badge tone={pick.mode === "today" ? "primary" : "neutral"}>{pickBadge(pick)}</Badge>}
              <h3 style={{ margin: "var(--space-1) 0 4px" }}>{pick.session.name}</h3>
              <span className="muted" style={{ fontSize: "0.85rem" }}>
                {pick.session.exercises.length} ejercicios · ~{pick.session.est_minutes} min estimados
              </span>
              {pick.mode === "next" && (
                <p className="muted" style={{ fontSize: "0.85rem", margin: "4px 0 0" }}>
                  {pick.restDay ? "Hoy no tienes sesión programada." : "Hoy ya has entrenado. ¡Buen trabajo!"}
                </p>
              )}
            </div>
            <Button size="lg" variant={pick.mode === "today" ? "primary" : "secondary"} onClick={() => startSession(pick.session)} disabled={startAct.busy}>
              Empezar sesión
            </Button>
          </div>
          {startAct.error && <Alert tone="danger">{startAct.error}</Alert>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
            {pick.session.exercises.map((e, idx) => (
              <Badge key={idx} tone={e.role === "main" ? "primary" : e.role === "secondary" ? "info" : "neutral"}>
                {e.exercise_name} ({e.sets}×{e.reps_min}{e.reps_min !== e.reps_max ? `–${e.reps_max}` : ""})
              </Badge>
            ))}
          </div>
        </Card>
      ) : activePlanId ? (
        // Hay rutina activa pero no se pudo leer (o aún carga): no decir que no existe
        <Card title="Tu entrenamiento de hoy" action={<Link className="btn ghost sm" to="/training">Ver rutina</Link>}>
          <Loading error={fullPlan.error} loading={fullPlan.loading} />
        </Card>
      ) : (
        <Card
          className="hero-workout-card"
          title="Tu entrenamiento de hoy"
          action={<Link className="btn primary" to="/training">Configurar rutina</Link>}
        >
          <p className="muted" style={{ margin: 0 }}>
            Aún no tienes una rutina activa. Completa tu perfil deportivo para que TranIA Intelligence diseñe tu plan personalizado.
          </p>
        </Card>
      )}

      {/* --- ACCESOS DIRECTOS ÚNICOS (SIN DUPLICADOS) --- */}
      <div className="quick-grid" aria-label="Accesos directos del socio">
        {quickItems.map((item) => (
          <Link key={item.to} to={item.to} className="quick-card">
            <div className="quick-icon-wrap"><Icon name={item.icon} size={18} /></div>
            <span className="quick-title">{item.title}</span>
            <span className="quick-sub">{item.sub}</span>
          </Link>
        ))}
      </div>

      {/* --- PRIORIDAD 2: ESTADÍSTICAS Y SEGUIMIENTO DE PESO --- */}
      <div className="grid kpis">
        <StatCard
          tone="accent"
          icon="activity"
          label="Peso actual"
          loading={bodySum.loading && !bodySum.data}
          value={bodySum.data?.latest?.weight_kg ? `${bodySum.data.latest.weight_kg} kg` : "—"}
          hint={
            bodySum.data?.weight_change_30d !== null && bodySum.data?.weight_change_30d !== undefined
              ? `${bodySum.data.weight_change_30d > 0 ? "+" : ""}${bodySum.data.weight_change_30d} kg en 30 días`
              : "Registra tu peso en Progreso"
          }
        />
        <StatCard
          tone="info"
          icon="dumbbell"
          label="Entrenamientos"
          loading={history.loading && !history.data}
          value={completedSessions.length}
          hint={history.data?.length ? `${history.data.length} sesiones iniciadas` : "Sin sesiones aún"}
        />
        <StatCard
          icon="chart"
          label="Marcas (PRs)"
          loading={records.loading && !records.data}
          value={records.data?.length ?? 0}
          hint="Récords registrados"
        />
        {!personal && (
          <StatCard
            icon="calendar"
            label="Clases reservadas"
            loading={bookings.loading && !bookings.data}
            value={bookings.data?.length ?? 0}
            hint={<Link to="/training?tab=classes">Ver calendario</Link>}
          />
        )}
      </div>

      {measurements.loading && !measurements.data ? (
        <Card title="Seguimiento de peso corporal">
          <Skeleton height={160} />
        </Card>
      ) : weightPoints.length > 1 ? (
        <Card
          title="Seguimiento de peso corporal"
          action={<Link className="btn ghost" to="/progress?tab=body">Ver analítica completa</Link>}
        >
          <LineChart
            label="Evolución reciente de peso"
            data={weightPoints}
            autoBounds={true}
            format={(v) => `${v} kg`}
            tone="primary"
          />
        </Card>
      ) : (
        <Card
          title="Seguimiento de peso corporal"
          action={<Link className="btn secondary" to="/progress?tab=body">Registrar medidas</Link>}
        >
          <p className="muted" style={{ margin: 0 }}>
            {bodySum.data?.goal_feedback || "Registra periódicamente tu peso para calcular el ritmo de adaptación física y composición corporal."}
          </p>
        </Card>
      )}

      {/* Quien entrena por su cuenta no tiene QR de acceso: en su lugar, la puerta para unirse a un gimnasio */}
      {personal && (
        <Card title="Entrenas por tu cuenta">
          <div className="row between" style={{ alignItems: "center", flexWrap: "wrap", gap: "var(--space-3)" }}>
            <p className="muted" style={{ margin: 0, flex: 1, minWidth: 200 }}>
              Entrenas por tu cuenta. Si te apuntas a un gimnasio tendrás tu código QR de acceso, clases y tu historial se viene contigo.
            </p>
            <Link className="btn primary" to="/join">Unirme a un gimnasio</Link>
          </div>
        </Card>
      )}

      {/* --- SECCIÓN SECUNDARIA: ACCESO Y MEMBRESÍA (Tiene su propio apartado) --- */}
      {!personal && <div className="grid two">
        <Card title="Acceso al gimnasio">
          {noGym ? (
            <div className="stack" style={{ gap: "var(--space-3)" }}>
              <p className="muted" style={{ margin: 0, fontSize: "0.85rem", lineHeight: 1.4 }}>
                Aún no tienes gimnasio. El código QR de acceso se genera cuando eres socio de uno.
              </p>
              <div><Button variant="secondary" icon="search" onClick={() => nav("/join")}>Ver gimnasios cercanos</Button></div>
            </div>
          ) : (
            <div className="row" style={{ alignItems: "center", gap: "var(--space-4)", flexWrap: "wrap" }}>
              {qr.error ? (
                <p className="muted">{qr.error}</p>
              ) : qr.loading && !qr.data ? (
                <Skeleton width={140} height={140} style={{ borderRadius: "var(--radius-md)" }} />
              ) : (
                <QrCode value={qr.data?.access_code} size={140} label="Tu código QR de acceso" />
              )}
              <div style={{ flex: 1, minWidth: 170, display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem", lineHeight: 1.4 }}>
                  Muestra este código en recepción o escanéalo en el torno. Haz clic en el QR para ampliarlo y ver tu código de acceso.
                </p>
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Tu suscripción"
        >
          {ms.loading && !ms.data ? (
            <div className="stack" style={{ gap: "var(--space-3)" }}>
              <div className="row between">
                <Skeleton width="45%" height={18} />
                <Skeleton width={68} height={20} rounded />
              </div>
              <Skeleton width="75%" height={14} />
              <Skeleton width="100%" height={8} rounded />
              <Skeleton width={190} height={36} style={{ borderRadius: "var(--radius-md)" }} />
            </div>
          ) : (
            <div className="stack" style={{ gap: "var(--space-3)" }}>
              <div className="row between">
                <strong>{activeMembership ? (planTarifa?.name ?? "Tarifa vigente") : "Sin membresía"}</strong>
                <Badge tone={activeMembership ? (activeMembership.status === "cancelling" ? "warning" : "success") : "neutral"}>
                  {activeMembership
                    ? activeMembership.status === "cancelling"
                      ? "Baja programada"
                      : "Activa"
                    : "Inactiva"}
                </Badge>
              </div>
              {activeMembership ? (
                <>
                  <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                    Válida hasta el {dateFmt(activeMembership.end_date)} ({daysLeft(activeMembership.end_date)} días restantes).
                  </p>
                  {planTarifa && (
                    <ProgressBar
                      label="Periodo de membresía consumido"
                      tone="info"
                      value={planTarifa.duration_days - daysLeft(activeMembership.end_date)}
                      max={planTarifa.duration_days}
                    />
                  )}
                </>
              ) : (
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>
                  Elige un plan de acceso o bonos para entrenar en el centro.
                </p>
              )}
              <Link className="btn secondary" to="/profile?tab=subscription" style={{ alignSelf: "flex-start", marginTop: "var(--space-1)" }}>
                Gestionar suscripción y pagos
              </Link>
            </div>
          )}
        </Card>
      </div>}
    </>
  );
}

export function MemberClasses({ embedded = false }: { embedded?: boolean }) {
  const sched = useApi<Schedule[]>("/schedules");
  const classes = useApi<GymClass[]>("/classes");
  const mine = useApi<Booking[]>("/me/bookings");
  const act = useAction();
  const cname = (id: string) => classes.data?.find((c) => c.id === id)?.name ?? "Clase";
  const booking = (sid: string) => mine.data?.find((b) => b.schedule_id === sid);
  const reload = () => { sched.reload(); mine.reload(); };
  const limit = Date.now() + BOOKING_WINDOW_DAYS * 86400000;
  const upcoming = sched.data?.filter((s) => new Date(s.starts_at).getTime() <= limit);
  return (
    <>
      {!embedded && <PageHead title="Clases" subtitle={`Reserva tu plaza (hasta ${BOOKING_WINDOW_DAYS} días de antelación)`} />}
      {sched.error && <Alert tone="danger">{sched.error}</Alert>}
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {upcoming?.length === 0 && !sched.loading && <Card><p className="muted" style={{ margin: 0 }}>No hay sesiones programadas en este momento.</p></Card>}
      <div className="stack">
        {sched.loading && !sched.data ? (
          [0, 1, 2].map((i) => (
            <Card key={i}>
              <div className="row between" style={{ marginBottom: "var(--space-2)" }}>
                <Skeleton width={160} height={20} />
                <Skeleton width={76} height={20} rounded />
              </div>
              <Skeleton width={140} height={14} style={{ marginBottom: "var(--space-3)" }} />
              <Skeleton width="100%" height={8} rounded style={{ marginBottom: "var(--space-3)" }} />
              <Skeleton width={110} height={36} />
            </Card>
          ))
        ) : upcoming?.map((s) => {
          const b = booking(s.id);
          const full = s.booked_count >= s.capacity;
          return (
            <Card key={s.id}>
              <div className="row between"><h3>{cname(s.class_id)}</h3>{b && <Badge tone={b.status === "booked" ? "success" : "warning"}>{b.status === "booked" ? "Reservada" : "En espera"}</Badge>}</div>
              <p className="muted">{dateTimeFmt(s.starts_at)}</p>
              <div style={{ margin: "var(--space-3) 0" }}><ProgressBar label="Ocupación" value={s.booked_count} max={s.capacity} /><span className="muted" style={{ fontSize: ".78rem" }}>{s.booked_count}/{s.capacity} plazas</span></div>
              {b ? <Button variant="secondary" onClick={async () => { if (await act.run(() => http.del(`/bookings/${b.id}`))) reload(); }}>Cancelar reserva</Button>
                : <Button onClick={async () => { if (await act.run(() => http.post(`/schedules/${s.id}/bookings`, {}))) reload(); }}>{full ? "Apuntarme a la lista de espera" : "Reservar"}</Button>}
            </Card>
          );
        })}
      </div>
    </>
  );
}

type ProfileSubTab = "account" | "subscription" | "sport";

const PROFILE_TABS: SegmentItem<ProfileSubTab>[] = [
  { key: "account", label: "Mi cuenta", icon: "user" },
  { key: "subscription", label: "Membresía y Pagos", icon: "wallet" },
  { key: "sport", label: "Perfil deportivo", icon: "dumbbell" },
];

export function MemberProfile() {
  const { me, refreshMe, logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const subTab: ProfileSubTab = rawTab === "subscription" || rawTab === "sport" ? rawTab : "account";
  const handleTabChange = (t: ProfileSubTab) => {
    setSearchParams(t === "account" ? {} : { tab: t }, { replace: true });
  };

  const m = useApi<Member>("/me/member");
  const sp = useApi<SportProfile>("/me/sport-profile");
  const weights = useApi<Measurement[]>("/me/measurements?limit=100");
  // Mientras carga no se muestra la sugerencia (evita que parpadee y desaparezca)
  const showAssistant = !weights.loading && !weights.error && !isProfileComplete(me, weights.data);
  const [editingSport, setEditingSport] = useState(false);
  const tabs = me?.account_type === "personal" ? PROFILE_TABS.filter((t) => t.key !== "subscription") : PROFILE_TABS;

  return (
    <>
      <PageHead
        title="Perfil"
        subtitle={
          subTab === "account"
            ? "Tu cuenta personal, seguridad y datos de acceso"
            : subTab === "subscription"
            ? "Estado de tu membresía, pagos y tarifas disponibles"
            : "Tus objetivos, nivel, disponibilidad y molestias registradas"
        }
      />

      <SegmentedNav
        items={tabs}
        activeKey={subTab}
        onChange={handleTabChange}
        ariaLabel="Subsecciones de perfil"
      />

      {subTab === "account" && (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          {m.error && <Alert tone="danger">{m.error}</Alert>}
          {showAssistant && (
            <Card title="Asistente de configuración guiada">
              <div className="row between" style={{ alignItems: "center" }}>
                <div>
                  <p className="muted" style={{ margin: 0 }}>
                    Completa tu perfil con tu nombre y tu peso para empezar a ver tu evolución. El asistente te guía paso a paso.
                  </p>
                </div>
                <Button onClick={() => window.dispatchEvent(new CustomEvent("trania:open-user-wizard"))}>
                  Abrir asistente guiado
                </Button>
              </div>
            </Card>
          )}
          <Card title="Foto de perfil">
            <PhotoUploader path="/me/photo" name={`${me?.first_name} ${me?.last_name}`} hasPhoto={Boolean(me?.has_photo)} onChanged={() => void refreshMe()} />
          </Card>
          <Card title="Datos de la cuenta">
            <div className="stack">
              <div><span className="muted">Nombre</span><p>{me?.first_name} {me?.last_name}</p></div>
              <div><span className="muted">Email</span><p>{me?.email}</p></div>
              <div>
                <span className="muted">Socio desde</span>
                <p>{m.loading && !m.data ? <Skeleton width={96} height={16} /> : dateFmt(m.data?.joined_at ?? null)}</p>
              </div>
              <div><span className="muted">Rol</span><p>Socio</p></div>
            </div>
          </Card>
          <Card title="Cambiar contraseña"><ChangePassword /></Card>
          <Card title="Mis datos y privacidad">
            <p className="muted">La exportación y eliminación de tus datos (RGPD) se gestiona de forma centralizada según los derechos ARCO.</p>
          </Card>
          <div>
            <Button variant="danger" icon="logout" onClick={logout}>
              Cerrar sesión
            </Button>
          </div>
        </div>
      )}

      {subTab === "subscription" && (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <MemberSubscriptions embedded />
        </div>
      )}

      {subTab === "sport" && (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          {sp.error && <Alert tone="danger">{sp.error}</Alert>}
          <Card
            title="Perfil deportivo y objetivos"
            action={sp.data && !editingSport && (
              <Button size="sm" variant="secondary" icon="edit" onClick={() => setEditingSport(true)}>
                Editar
              </Button>
            )}
          >
            {sp.loading && !sp.data ? (
              <div className="stack" style={{ gap: "var(--space-4)" }}>
                <div className="grid kpis">
                  <StatCard label="Objetivo" value="" loading tone="accent" />
                  <StatCard label="Nivel" value="" loading />
                  <StatCard label="Disponibilidad" value="" loading tone="info" />
                  <StatCard label="Molestias" value="" loading />
                </div>
                <SkeletonLines lines={2} widths={["60%", "45%"]} />
              </div>
            ) : editingSport || !sp.data ? (
              <ProfileForm
                base="/me"
                profile={sp.data}
                onSaved={() => {
                  setEditingSport(false);
                  sp.reload();
                }}
              />
            ) : (
              <div className="stack" style={{ gap: "var(--space-4)" }}>
                <div className="grid kpis">
                  <StatCard label="Objetivo" value={GOALS[sp.data.goal] ?? sp.data.goal} tone="accent" />
                  <StatCard label="Nivel" value={LEVELS[sp.data.experience_level] ?? sp.data.experience_level} />
                  <StatCard label="Disponibilidad" value={`${sp.data.days_per_week} días`} hint={`${sp.data.session_minutes} min/sesión`} tone="info" />
                  <StatCard label="Molestias" value={sp.data.limitations.length || "Ninguna"} hint={sp.data.limitations.map((l) => label(JOINTS, l)).join(", ") || undefined} />
                </div>
                <div>
                  <span className="muted">Altura y peso inicial: </span>
                  <strong>{sp.data.height_cm ? `${sp.data.height_cm} cm` : "—"}</strong> · <strong>{sp.data.weight_kg ? `${sp.data.weight_kg} kg` : "—"}</strong>
                </div>
                {sp.data.sports_history && (
                  <div>
                    <span className="muted">Historial deportivo: </span>
                    <p>{sp.data.sports_history}</p>
                  </div>
                )}
                {sp.data.limitations_note && (
                  <div>
                    <span className="muted">Notas sobre molestias: </span>
                    <p>{sp.data.limitations_note}</p>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
