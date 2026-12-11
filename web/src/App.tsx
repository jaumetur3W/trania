import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import { AdminShell, MemberShell, type NavItem } from "./layout/Shell";
import Access from "./pages/Access";
import Classes from "./pages/Classes";
import Dashboard from "./pages/Dashboard";
import Facilities from "./pages/Facilities";
import Gyms from "./pages/Gyms";
import Body from "./pages/Body";
import JoinGym from "./pages/JoinGym";
import PublicEntry from "./pages/PublicEntry";
import Members from "./pages/Members";
import { MemberClasses, MemberHome, MemberProfile } from "./pages/MemberViews";
import Payments from "./pages/Payments";
import Employees from "./pages/Employees";
import Exercises from "./pages/Exercises";
import Plans from "./pages/Plans";
import Users from "./pages/Users";
import WorkoutRunner from "./pages/Workout";
import { MemberTraining, MyTraining } from "./pages/Training";
import Customization from "./pages/Customization";
import GymSubscription from "./pages/GymSubscription";
import { CheckoutResult, DevCheckout, MemberSubscriptions } from "./pages/Subscriptions";
import UserOnboardingWizard from "./pages/UserOnboardingWizard";
import ActivateAccount from "./pages/ActivateAccount";
import ResetPassword from "./pages/ResetPassword";
import ProgressPage from "./pages/Progress";
import { PUBLIC_ROUTES } from "./pages/legal";
import Login from "./pages/Login";
import { StaffProfile, WrongSurface } from "./pages/StaffViews";
import { currentSurface, surfaceForRole } from "./surface";

const ADMIN_NAV: NavItem[] = [
  { to: "/", label: "Panel", icon: "dashboard", permission: "dashboard:read" },
  { to: "/gyms", label: "Gimnasios", icon: "home", permission: "gyms:create" },
  { to: "/subscription", label: "Mi suscripción", icon: "wallet", permission: "gyms:update_own" },
  { to: "/customization", label: "Personalizar app cliente", icon: "sparkles", permission: "gyms:update_own" },
  { to: "/members", label: "Socios", icon: "users", permission: "members:read" },
  { to: "/plans", label: "Membresías", icon: "tag", permission: "plans:manage" },
  { to: "/payments", label: "Pagos", icon: "wallet", permission: "payments:read" },
  { to: "/classes", label: "Clases", icon: "calendar", permission: "classes:read" },
  { to: "/exercises", label: "Ejercicios", icon: "dumbbell", permission: "exercises:read" },
  { to: "/team", label: "Equipo", icon: "user", permission: "employees:read" },
  { to: "/users", label: "Usuarios", icon: "card", permission: "users:read" },
  { to: "/facilities", label: "Instalaciones", icon: "wrench", permission: "facilities:read" },
  { to: "/access", label: "Acceso", icon: "scan", permission: "access:scan" },
];
const MEMBER_NAV: NavItem[] = [
  { to: "/", label: "Inicio", icon: "home" },
  { to: "/training", label: "Entrenar", icon: "dumbbell" },
  { to: "/progress", label: "Progreso", icon: "activity" },
  { to: "/profile", label: "Perfil", icon: "user" },
];
// Trabajadores (entrenadores): su día a día en la app móvil, filtrado por permisos
const STAFF_NAV: NavItem[] = [
  { to: "/", label: "Clientes", icon: "users", permission: "members:read" },
  { to: "/classes", label: "Clases", icon: "calendar", permission: "classes:read" },
  { to: "/access", label: "Acceso", icon: "scan", permission: "access:scan" },
  { to: "/profile", label: "Perfil", icon: "user" },
];

export default function App() {
  const { me, loading, gymId, can } = useAuth();
  const { pathname } = useLocation();   // sin la base (/trania), a diferencia de window.location
  const [showUserWizard, setShowUserWizard] = useState(false);

  useEffect(() => {
    if (me && me.role === "MEMBER") {
      const justRegistered = sessionStorage.getItem("trania_just_registered") === "true";
      const dismissed = localStorage.getItem(`trania_user_wizard_dismissed_${me.id}`);
      const completed = localStorage.getItem(`trania_user_wizard_completed_${me.id}`);
      // El asistente guía el alta en un gimnasio (tarifa, pago): no aplica a quien entrena por su cuenta
      if (me.account_type !== "personal" && (justRegistered || (!dismissed && !completed && me.gym_id === null))) {
        setShowUserWizard(true);
      }
    }
  }, [me?.id, me?.role, me?.gym_id, me?.account_type]);

  useEffect(() => {
    const handleOpen = () => setShowUserWizard(true);
    window.addEventListener("trania:open-user-wizard", handleOpen);
    return () => window.removeEventListener("trania:open-user-wizard", handleOpen);
  }, []);

  const closeUserWizard = () => {
    setShowUserWizard(false);
    sessionStorage.removeItem("trania_just_registered");
    if (me) localStorage.setItem(`trania_user_wizard_dismissed_${me.id}`, "true");
  };

  const completeUserWizard = () => {
    setShowUserWizard(false);
    sessionStorage.removeItem("trania_just_registered");
    if (me) localStorage.setItem(`trania_user_wizard_completed_${me.id}`, "true");
  };

  // Los documentos legales son públicos: se leen sin cuenta (y desde el registro, antes de aceptarlos)
  const LegalPage = PUBLIC_ROUTES[pathname.replace(/\/+$/, "")];
  if (LegalPage) return <LegalPage />;
  if (pathname.startsWith("/activate")) return <ActivateAccount />;
  if (pathname.startsWith("/reset-password")) return <ResetPassword />;
  if (loading) return <p className="center muted" role="status">Cargando…</p>;
  // Panel de administración: sin portada comercial ni registro de socios, directo al acceso
  if (!me) return currentSurface() === "admin" ? <Login allowRegister={false} audience="admin" /> : <PublicEntry />;
  const surface = currentSurface();
  const roleSurface = surfaceForRole(me.role);
  if (surface !== "all" && roleSurface !== surface) return <WrongSurface target={roleSurface} />;
  if (me.role === "TRAINER") {
    return (
      <MemberShell items={STAFF_NAV.filter((i) => !i.permission || can(i.permission))}>
        <Routes>
          <Route path="/" element={<Members />} />
          <Route path="/members/:id" element={<MemberTraining />} />
          <Route path="/classes" element={<Classes />} />
          <Route path="/access" element={<Access />} />
          <Route path="/profile" element={<StaffProfile />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MemberShell>
    );
  }
  if (me.role === "MEMBER" && me.gym_id === null) {
    return (
      <MemberShell items={[{ to: "/", label: "Unirme", icon: "dumbbell" }, { to: "/profile", label: "Perfil", icon: "user" }]}>
        <Routes>
          <Route path="/" element={<JoinGym />} />
          <Route path="/checkout/dev/:id" element={<DevCheckout />} />
          <Route path="/checkout/result" element={<CheckoutResult />} />
          <Route path="/profile" element={<MemberProfile />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {showUserWizard && (
          <UserOnboardingWizard onClose={closeUserWizard} onComplete={completeUserWizard} />
        )}
      </MemberShell>
    );
  }
  if (me.role === "MEMBER") {
    return (
      <MemberShell items={MEMBER_NAV}>
        <Routes>
          <Route path="/" element={<MemberHome />} />
          <Route path="/training" element={<MyTraining />} />
          <Route path="/training/session/:logId" element={<WorkoutRunner />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/classes" element={<MemberClasses />} />
          <Route path="/subscriptions" element={<MemberSubscriptions />} />
          <Route path="/checkout/dev/:id" element={<DevCheckout />} />
          <Route path="/checkout/result" element={<CheckoutResult />} />
          <Route path="/body" element={<ProgressPage />} />
          <Route path="/wellness" element={<ProgressPage />} />
          <Route path="/profile" element={<MemberProfile />} />
          <Route path="/join" element={<JoinGym />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {showUserWizard && (
          <UserOnboardingWizard onClose={closeUserWizard} onComplete={completeUserWizard} />
        )}
      </MemberShell>
    );
  }
  const home = can("dashboard:read") ? <Dashboard /> : <Navigate to="/members" replace />;
  return (
    <AdminShell items={ADMIN_NAV}>
      {/* key = gimnasio de trabajo: al cambiarlo, las pantallas recargan sus datos */}
      <Routes key={gymId ?? "own"}>
        <Route path="/" element={home} />
        <Route path="/gyms" element={can("gyms:create") ? <Gyms /> : <Navigate to="/" replace />} />
        <Route path="/subscription" element={<GymSubscription />} />
        <Route path="/customization" element={<Customization />} />
        <Route path="/members" element={<Members />} />
        <Route path="/members/:id" element={<MemberTraining />} />
        <Route path="/exercises" element={<Exercises />} />
        <Route path="/plans" element={<Plans />} />
        <Route path="/payments" element={<Payments />} />
        <Route path="/classes" element={<Classes />} />
        <Route path="/team" element={<Employees />} />
        <Route path="/users" element={can("users:read") ? <Users /> : <Navigate to="/" replace />} />
        <Route path="/facilities" element={<Facilities />} />
        <Route path="/access" element={<Access />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AdminShell>
  );
}
