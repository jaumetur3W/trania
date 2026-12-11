import { Link } from "react-router-dom";

/** Créditos públicos (se leen sin cuenta). La atribución a RepDB es condición de su licencia gratuita. */
export default function Credits() {
  return (
    <main className="legal-page">
      <header className="legal-header">
        <Link to="/" className="brand" aria-label="TranIA, ir al inicio">Tran<span>IA</span></Link>
      </header>
      <article className="legal">
        <h1>Créditos</h1>
        <h2>Ilustraciones e instrucciones de ejercicios</h2>
        <p>
          Exercise data by <a href="https://repdb.co" target="_blank" rel="noopener noreferrer nofollow">RepDB (repdb.co)</a>.
        </p>
        <p className="muted">
          Las ilustraciones y los textos en español de la biblioteca de ejercicios proceden de la edición gratuita de RepDB, usada con su licencia
          de uso en aplicaciones. Su contenido es informativo y no sustituye el consejo médico: consulta a un profesional antes de empezar un programa de ejercicio.
        </p>
      </article>
      <footer className="legal-footer muted">
        <Link to="/">Volver a TranIA</Link> · <Link to="/terminos">Términos</Link> · <Link to="/privacidad">Privacidad</Link>
      </footer>
    </main>
  );
}
