import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, StatCard } from "../ui";
import Landing from "./landing/Landing";
import Login from "./Login";

type PublicView = "home" | "preview" | "login" | "register";

export default function PublicEntry() {
  const [view, setView] = useState<PublicView>("home");

  if (view === "login" || view === "register") return <Login onBack={() => setView("home")} startRegistering={view === "register"} />;

  if (view === "home") return <Landing onLogin={() => setView("login")} onRegister={() => setView("register")} onPreview={() => setView("preview")} />;

  return (
    <main className="public-page">
      <header className="public-header">
        <div className="brand">Tran<span>IA</span></div>
        <Button variant="secondary" onClick={() => setView("login")}>Iniciar sesión</Button>
      </header>

      <section className="public-preview" aria-label="Vista previa de la aplicación">
        <div className="page-head">
          <div>
            <Badge tone="warning">Vista previa · datos de ejemplo</Badge>
            <h1>Panel del gimnasio</h1>
            <p className="muted">Así se organiza la actividad diaria de tu centro.</p>
          </div>
          <Button variant="secondary" onClick={() => setView("home")}>Volver</Button>
        </div>
        <div className="grid kpis">
          <StatCard icon="users" tone="accent" label="Socios activos" value="248" hint="en el gimnasio" />
          <StatCard icon="tag" label="Membresías vigentes" value="216" hint="planes activos" />
          <StatCard icon="calendar" label="Clases esta semana" value="32" hint="sesiones programadas" />
        </div>
        <Card title="Una plataforma para todo el equipo">
          <p className="muted">Esta vista es una demostración con información ficticia. Inicia sesión para acceder a las funciones y los datos de tu cuenta.</p>
          <div className="public-preview-action">
            <Button onClick={() => setView("login")}>Iniciar sesión para continuar</Button>
          </div>
        </Card>
      </section>
      <footer className="legal-footer muted">
        <Link to="/terminos">Términos y condiciones</Link> · <Link to="/privacidad">Política de privacidad</Link> · <Link to="/seguridad-datos">Seguridad y tratamiento de datos</Link>
      </footer>
    </main>
  );
}
