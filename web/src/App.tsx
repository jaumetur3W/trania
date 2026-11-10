import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import { AdminShell, MemberShell, type NavItem } from "./layout/Shell";
import Access from "./pages/Access";
import Classes from "./pages/Classes";
import Dashboard from "./pages/Dashboard";
import Facilities from "./pages/Facilities";
import Gyms from "./pages/Gyms";
import Body from "./pages/Body";
import JoinGym from "./pages/JoinGym";
import Login from "./pages/Login";
import Members from "./pages/Members";
import { MemberClasses, MemberHome, MemberProfile } from "./pages/MemberViews";
import Payments from "./pages/Payments";
import Employees from "./pages/Employees";
import Exercises from "./pages/Exercises";
import Plans from "./pages/Plans";
import Users from "./pages/Users";
import WorkoutRunner from "./pages/Workout";
import { MemberTraining, MyTraining } from "./pages/Training";
import { CheckoutResult, DevCheckout, MemberSubscriptions } from "./pages/Subscriptions";

const ADMIN_NAV: NavItem[] = [
  { to: "/", label: "Panel", icon: "dashboard", permission: "dashboard:read" },
  { to: "/gyms", label: "Gimnasios", icon: "home", permission: "gyms:create" },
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
  { to: "/classes", label: "Clases", icon: "calendar" },
  { to: "/subscriptions", label: "Suscripciones", icon: "tag" },
  { to: "/profile", label: "Perfil", icon: "user" },
];

export default function App() {
  const { me, loading, gymId, can } = useAuth();
  if (loading) return <p className="center muted" role="status">Cargando…</p>;
  if (!me) return <Login />;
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
          <Route path="/classes" element={<MemberClasses />} />
          <Route path="/subscriptions" element={<MemberSubscriptions />} />
          <Route path="/checkout/dev/:id" element={<DevCheckout />} />
          <Route path="/checkout/result" element={<CheckoutResult />} />
          <Route path="/body" element={<Body />} />
          <Route path="/profile" element={<MemberProfile />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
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
