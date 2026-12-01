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
import { doneThisWeek, pickBadge, pickHomeSession } from "../schedule";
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
  WorkoutCard,
  type SegmentItem,
} from "../ui";
import { Loading, PageHead, dateFmt, dateTimeFmt, useAction } from "./common";
import { GOALS, JOINTS, LEVELS, label } from "./labels";
import { MemberSubscriptions } from "./Subscriptions";
import { ProfileForm, WeekStrip } from "./Training";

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
  // Sesiones de la rutina ya hechas esta semana (lunes–domingo)
  const weekDone = doneThisWeek(history.data ?? []);
  const planSessions = fullPlan.data?.sessions ?? [];
  const weekCount = planSessions.filter((x) => weekDone.has(x.id) || weekDone.has(x.name)).length;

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

  return (
    <>
      <PageHead
        title={`Hola, ${me?.first_name}`}
        subtitle={subtitle}
      />

      <div className="home-grid">
      {ms.error && <div className="home-alert"><Alert tone="danger">{ms.error}</Alert></div>}

      {!personal && ms.data && !activeMembership && (
        <Card className="home-alert" title="Asistente de configuración de perfil">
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

      {/* --- 1. RUTINA DE HOY / SESIÓN EN CURSO --- */}
      <div className="home-hero">
      {currentWorkout.data ? (
        <div className="card workout">
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <div className="stack" style={{ gap: 2 }}>
              <span className="eyebrow">Sesión en curso</span>
              <h3>{currentWorkout.data.session_name}</h3>
            </div>
            <Badge tone="primary">En curso</Badge>
          </div>
          <p className="muted" style={{ margin: 0 }}>Tienes una sesión de entrenamiento iniciada. Continúa registrando tus series.</p>
          <Button size="lg" icon="play" onClick={() => nav(`/training/session/${currentWorkout.data!.id}`)}>
            Continuar entrenamiento
          </Button>
        </div>
      ) : (currentWorkout.loading && !currentWorkout.data) || planLoading ? (
        <Card
          className="workout"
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
        <>
          <WorkoutCard
            eyebrow={pick.mode === "today" ? "Tu entrenamiento de hoy" : "Tu siguiente sesión"}
            link={<Link className="btn ghost sm" to="/training">Ver rutina completa</Link>}
            title={pick.session.name}
            badge={pickBadge(pick) || (pick.mode === "today" ? "Hoy" : "Siguiente")}
            badgeTone={pick.mode === "today" ? "primary" : "neutral"}
            exercises={pick.session.exercises.length}
            minutes={pick.session.est_minutes}
            note={pick.mode === "next" ? (pick.restDay ? "Hoy no tienes sesión programada." : "Hoy ya has entrenado. ¡Buen trabajo!") : undefined}
            preview={pick.session.exercises.map((e) => e.exercise_name)}
            action={<Button size="lg" icon="play" variant="primary" onClick={() => startSession(pick.session)} disabled={startAct.busy}>Empezar sesión</Button>}
          />
          {startAct.error && <Alert tone="danger">{startAct.error}</Alert>}
        </>
      ) : activePlanId ? (
        // Hay rutina activa pero no se pudo leer (o aún carga): no decir que no existe
        <Card title="Tu entrenamiento de hoy" action={<Link className="btn ghost sm" to="/training">Ver rutina</Link>}>
          <Loading error={fullPlan.error} loading={fullPlan.loading} />
        </Card>
      ) : (
        <Card
          className="workout"
          title="Tu entrenamiento de hoy"
          action={<Link className="btn primary" to="/training">Configurar rutina</Link>}
        >
          <p className="muted" style={{ margin: 0 }}>
            Aún no tienes una rutina activa. Completa tu perfil deportivo para que TranIA Intelligence diseñe tu plan personalizado.
          </p>
        </Card>
      )}
      </div>

      {/* --- 2. TU SEMANA --- */}
      {planSessions.some((x) => x.weekday != null) && (
        <Card className="home-week" title="Tu semana" action={<span className="muted num">{weekCount}/{planSessions.length} sesiones</span>}>
          <WeekStrip sessions={planSessions} done={weekDone} openId={null} onPick={() => nav("/training")} />
          <ProgressBar label="Sesiones de la semana" value={weekCount} max={Math.max(1, planSessions.length)} />
        </Card>
      )}

      {/* --- 3. ESTADÍSTICAS --- */}
      <div className="grid kpis home-stats">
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
          label="Esta semana"
          loading={history.loading && !history.data}
          value={planSessions.length ? `${weekCount}/${planSessions.length}` : completedSessions.length}
          hint={completedSessions.length ? `${completedSessions.length} entrenos en total` : "Sin sesiones aún"}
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
        <Card className="home-chart" title="Seguimiento de peso corporal">
          <Skeleton height={160} />
        </Card>
      ) : weightPoints.length > 1 ? (
        <Card
          className="home-chart"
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
          className="home-chart"
          title="Seguimiento de peso corporal"
          action={<Link className="btn secondary" to="/progress?tab=body">Registrar medidas</Link>}
        >
          <p className="muted" style={{ margin: 0 }}>
            {bodySum.data?.goal_feedback || "Registra periódicamente tu peso para calcular el ritmo de adaptación física y composición corporal."}
          </p>
        </Card>
      )}

      {/* --- 4. GIMNASIO: acceso y suscripción en una sola tarjeta (quien entrena por su cuenta ve la puerta para unirse a uno) --- */}
      <Card className="home-gym" title={personal ? "Entrenas por tu cuenta" : "Mi gimnasio"}>
        {personal ? (
          <div className="stack" style={{ gap: "var(--space-3)" }}>
            <p className="muted" style={{ margin: 0 }}>
              Entrenas por tu cuenta. Si te apuntas a un gimnasio tendrás tu código QR de acceso, clases y tu historial se viene contigo.
            </p>
            <div><Link className="btn primary" to="/join">Unirme a un gimnasio</Link></div>
          </div>
        ) : noGym ? (
          <div className="stack" style={{ gap: "var(--space-3)" }}>
            <p className="muted" style={{ margin: 0, fontSize: "0.85rem", lineHeight: 1.4 }}>
              Aún no tienes gimnasio. El código QR de acceso se genera cuando eres socio de uno.
            </p>
            <div><Button variant="secondary" icon="search" onClick={() => nav("/join")}>Ver gimnasios cercanos</Button></div>
          </div>
        ) : (
          <div className="gym-pass">
            <div className="gym-pass-qr">
              {qr.error ? (
                <p className="muted">{qr.error}</p>
              ) : qr.loading && !qr.data ? (
                <Skeleton width={112} height={112} style={{ borderRadius: "var(--radius-md)" }} />
              ) : (
                <QrCode value={qr.data?.access_code} size={112} label="Tu código QR de acceso" />
              )}
              <span className="muted">Toca el QR para ampliarlo</span>
            </div>
            <div className="gym-pass-info">
              {ms.loading && !ms.data ? (
                <>
                  <Skeleton width="60%" height={18} />
                  <Skeleton width="85%" height={14} />
                  <Skeleton width="100%" height={8} rounded />
                </>
              ) : (
                <>
                  <div className="row between">
                    <strong>{activeMembership ? (planTarifa?.name ?? "Tarifa vigente") : "Sin membresía"}</strong>
                    <Badge tone={activeMembership ? (activeMembership.status === "cancelling" ? "warning" : "success") : "neutral"}>
                      {activeMembership ? (activeMembership.status === "cancelling" ? "Baja programada" : "Activa") : "Inactiva"}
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
                  <Link className="btn secondary sm" to="/profile?tab=subscription" style={{ alignSelf: "flex-start" }}>
                    Gestionar suscripción y pagos
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </Card>
      </div>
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
