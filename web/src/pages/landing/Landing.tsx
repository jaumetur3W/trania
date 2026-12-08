import { Link } from "react-router-dom";
import "./landing.css";
import SetTableDemo from "./SetTableDemo";
import { DecisionsVisual, ProgressVisual, RecoveryVisual } from "./Visuals";
import { useInstall } from "./useInstall";

interface Props {
  onRegister: () => void;
  onLogin: () => void;
  onPreview: () => void;
}

const FAQ = [
  { q: "¿Necesito apuntarme a un gimnasio?", a: "No. Puedes entrenar por tu cuenta y, si más adelante te unes a un gimnasio desde la app, conservas todo tu historial." },
  { q: "¿Usa inteligencia artificial?", a: "Las rutinas y las sugerencias se calculan con reglas deterministas y puedes ver el motivo de cada una. No usamos IA generativa para decidir tu entrenamiento." },
  { q: "¿Qué pasa con mis datos de salud?", a: "Son opcionales y solo los tratamos con tu consentimiento explícito, que puedes retirar cuando quieras. Los detalles están en la política de privacidad." },
  { q: "¿Sustituye a un entrenador o a un médico?", a: "No. Las rutinas son orientativas y no sustituyen el consejo de un profesional sanitario. Si tienes una lesión o una enfermedad, consúltalo antes de empezar." },
  { q: "¿Puedo borrar mi cuenta?", a: "Sí, desde la propia app. Antes puedes descargar una copia de tus datos." },
];

function ShareIcon() {
  return (
    <svg className="lp-inline-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  );
}

/** Portada pública: lo primero que ve quien llega sin cuenta. La pieza central es una tabla de series que se puede tocar. */
export default function Landing({ onRegister, onLogin, onPreview }: Props) {
  const { installed, install } = useInstall();
  // Diálogo nativo si el navegador lo permite; si no, lleva a la guía paso a paso
  async function onInstall() {
    if (!(await install())) document.getElementById("instalar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <div className="lp">
      <header className="lp-top">
        <div className="brand" style={{ padding: 0 }}>Tran<span>IA</span></div>
        <nav className="lp-top-actions" aria-label="Acceso">
          {!installed && <button type="button" className="lp-btn lp-btn-ghost lp-top-install" onClick={onInstall}>Instala la app</button>}
          <button type="button" className="lp-btn lp-btn-ghost" onClick={onLogin}>Iniciar sesión</button>
          <button type="button" className="lp-btn lp-btn-primary" onClick={onRegister}>Crear mi cuenta</button>
        </nav>
      </header>

      <main>
        <section className="lp-hero" aria-labelledby="lp-h1">
          <div className="lp-hero-copy">
            <h1 id="lp-h1">Un plan de entrenamiento que te explica cada decisión</h1>
            <p className="lp-lead">
              TranIA arma tu rutina con reglas claras, te propone subir peso cuando llegas al objetivo y ajusta la carga a cómo te recuperas. Con gimnasio o sin él.
            </p>
            <div className="lp-cta">
              <button type="button" className="lp-btn lp-btn-primary lp-btn-lg" onClick={onRegister}>Crear mi cuenta</button>
              <button type="button" className="lp-btn lp-btn-outline lp-btn-lg" onClick={onLogin}>Ya tengo cuenta</button>
            </div>
            <p className="lp-small">No hace falta tarjeta para crearla.</p>
          </div>
          <SetTableDemo />
        </section>

        <section className="lp-section" aria-labelledby="lp-features">
          <h2 id="lp-features" className="lp-h2">Entrenar con criterio, no a ciegas</h2>

          <article className="lp-feature">
            <div className="lp-feature-text">
              <h3>Cada decisión tiene su motivo</h3>
              <p>Tu rutina no sale de una caja negra. Ves por qué hay cada ejercicio, cuántas series y cuánto descanso, y puedes cambiarlo a tu gusto: quitar, añadir, reordenar o mover un día.</p>
            </div>
            <DecisionsVisual />
          </article>

          <article className="lp-feature lp-feature-flip">
            <div className="lp-feature-text">
              <h3>Sube el peso cuando toca</h3>
              <p>Cuando llegas al tope de repeticiones con margen, TranIA te sugiere cuántos kilos más. Tú decides: nada cambia sin que lo aceptes.</p>
            </div>
            <ProgressVisual />
          </article>

          <article className="lp-feature">
            <div className="lp-feature-text">
              <h3>Se adapta a cómo te recuperas</h3>
              <p>Cuéntale cómo has dormido y qué agujetas tienes, o conecta Apple Salud y Health Connect. Si vienes cansado, baja el volumen; si vienes fresco, te deja apretar.</p>
            </div>
            <RecoveryVisual />
          </article>
        </section>

        <section className="lp-section lp-split" aria-labelledby="lp-who">
          <h2 id="lp-who" className="lp-h2">Con gimnasio o sin él</h2>
          <div className="lp-split-cols">
            <div>
              <h3>Entrenas por tu cuenta</h3>
              <p>Rutinas, registro de series, progreso y recuperación en el móvil. Tus datos son privados: ningún gimnasio los ve. Si algún día te apuntas a uno, te llevas tu historial.</p>
              <button type="button" className="lp-btn lp-btn-primary" onClick={onRegister}>Empezar a entrenar</button>
            </div>
            <div>
              <h3>Tienes un gimnasio</h3>
              <p>Socios, membresías, clases, acceso con QR y cobros online en un solo panel. Tus socios entrenan con la app y tus entrenadores ven a sus clientes.</p>
              <button type="button" className="lp-btn lp-btn-outline" onClick={onPreview}>Ver el panel por dentro</button>
            </div>
          </div>
        </section>

        <section className="lp-section" aria-labelledby="lp-steps">
          <h2 id="lp-steps" className="lp-h2">Empieza en tres pasos</h2>
          <ol className="lp-steps">
            <li><span className="lp-step-n" aria-hidden="true">1</span><div><h3>Crea tu cuenta</h3><p>Solo con tu email y una contraseña.</p></div></li>
            <li><span className="lp-step-n" aria-hidden="true">2</span><div><h3>Cuéntanos tu objetivo y tu material</h3><p>Hipertrofia, fuerza, pérdida de grasa… y las máquinas que tienes a mano.</p></div></li>
            <li><span className="lp-step-n" aria-hidden="true">3</span><div><h3>Entrena y registra tus series</h3><p>Cada serie con un toque. TranIA se encarga del resto.</p></div></li>
          </ol>
        </section>

        {!installed && (
          <section className="lp-section" id="instalar" aria-labelledby="lp-install">
            <h2 id="lp-install" className="lp-h2">Instala TranIA en tu móvil</h2>
            <p className="lp-install-lead">Sin tienda de aplicaciones: se añade a tu pantalla de inicio y se abre como una app, sin barras del navegador.</p>
            <div className="lp-install-cols">
              <div>
                <h3>iPhone (Safari)</h3>
                <ol className="lp-install-steps">
                  <li>Pulsa el botón <strong>Compartir</strong> <ShareIcon /> en la barra inferior de Safari.</li>
                  <li>Desplaza hacia abajo y elige <strong>Añadir a pantalla de inicio</strong>.</li>
                  <li>Toca <strong>Añadir</strong>, arriba a la derecha.</li>
                  <li>Abre TranIA desde el nuevo icono.</li>
                </ol>
              </div>
              <div>
                <h3>Android (Chrome)</h3>
                <ol className="lp-install-steps">
                  <li>Toca el menú <strong>⋮</strong> de Chrome, arriba a la derecha.</li>
                  <li>Elige <strong>Instalar aplicación</strong> o <strong>Añadir a la pantalla de inicio</strong>.</li>
                  <li>Confirma con <strong>Instalar</strong>.</li>
                  <li>Abre TranIA desde el nuevo icono.</li>
                </ol>
                <button type="button" className="lp-btn lp-btn-outline" onClick={onInstall}>Instalar ahora</button>
              </div>
            </div>
          </section>
        )}

        <section className="lp-section lp-faq" aria-labelledby="lp-faq">
          <h2 id="lp-faq" className="lp-h2">Preguntas frecuentes</h2>
          <div>
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-final" aria-labelledby="lp-final">
          <h2 id="lp-final">Tu próximo entrenamiento, con un plan que puedes entender</h2>
          <div className="lp-cta">
            <button type="button" className="lp-btn lp-btn-primary lp-btn-lg" onClick={onRegister}>Crear mi cuenta</button>
            <button type="button" className="lp-btn lp-btn-outline lp-btn-lg" onClick={onLogin}>Ya tengo cuenta</button>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="brand" style={{ padding: 0 }}>Tran<span>IA</span></div>
        <nav aria-label="Información legal">
          <Link to="/terminos">Términos y condiciones</Link>
          <Link to="/privacidad">Política de privacidad</Link>
          <Link to="/seguridad-datos">Seguridad y tratamiento de datos</Link>
        </nav>
      </footer>
    </div>
  );
}
