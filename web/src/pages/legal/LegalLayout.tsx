import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { ENTITY, ENTITY_COMPLETE, LEGAL_DATE_LABEL, LEGAL_PAGES, LEGAL_VERSION, isPlaceholder } from "../../legal/entity";

/** Valor de un dato del titular; si aún es un marcador, sale resaltado para que no pase desapercibido. */
export function Ent({ k }: { k: keyof typeof ENTITY }) {
  const v = ENTITY[k];
  return isPlaceholder(v) ? <mark className="legal-todo">{v}</mark> : <>{v}</>;
}

/** Texto cualquiera que puede ser un marcador pendiente. */
export function Todo({ children }: { children: string }) {
  return isPlaceholder(children) ? <mark className="legal-todo">{children}</mark> : <>{children}</>;
}

/** Página pública de un documento legal: sin sesión, con navegación entre documentos y versión visible. */
export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal-page">
      <header className="legal-header">
        <Link to="/" className="brand" aria-label="TranIA, ir al inicio">Tran<span>IA</span></Link>
        <nav aria-label="Documentos legales" className="legal-nav">
          {LEGAL_PAGES.map((p) => <NavLink key={p.path} to={p.path}>{p.label}</NavLink>)}
        </nav>
      </header>
      <article className="legal">
        {!ENTITY_COMPLETE && (
          <aside className="alert warning" role="note">
            <div><strong>Borrador.</strong> Faltan por completar los datos del titular (los marcados en amarillo). Este texto no debe publicarse tal cual: completa <code>web/src/legal/entity.ts</code> y haz que lo revise un profesional jurídico.</div>
          </aside>
        )}
        <h1>{title}</h1>
        <p className="muted">Versión {LEGAL_VERSION} · actualizado el {LEGAL_DATE_LABEL}</p>
        {children}
      </article>
      <footer className="legal-footer muted">
        <Link to="/">Volver a TranIA</Link> · <Link to="/terminos">Términos</Link> · <Link to="/privacidad">Privacidad</Link> · <Link to="/seguridad-datos">Seguridad</Link> · <Link to="/creditos">Créditos</Link>
      </footer>
    </main>
  );
}
