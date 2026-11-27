import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import backendLegal from "../../../../backend/app/core/legal.py?raw";
import { ENTITY, ENTITY_COMPLETE, LEGAL_PAGES, LEGAL_VERSION, SUBPROCESSORS } from "../../legal/entity";
import { LEGAL_ROUTES } from "./index";

// Sin sesión: los documentos legales deben poder leerse antes de crear la cuenta.
vi.mock("../../auth", () => ({ useAuth: () => ({ me: null, loading: false, gymId: null, can: () => false, login: vi.fn(), logout: vi.fn() }) }));

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

describe("documentos legales públicos", () => {
  it.each([
    ["/terminos", "Términos y condiciones de uso"],
    ["/privacidad", "Política de privacidad"],
    ["/seguridad-datos", "Seguridad y tratamiento de datos"],
    ["/encargo-tratamiento", "Contrato de encargo del tratamiento (gimnasios)"],
    ["/privacidad/", "Política de privacidad"],          // con barra final
  ])("%s se muestra sin iniciar sesión", (path, title) => {
    at(path);
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Versión ${LEGAL_VERSION}`))).toBeInTheDocument();
    // navegación entre todos los documentos
    const nav = screen.getByRole("navigation", { name: "Documentos legales" });
    for (const p of LEGAL_PAGES) expect(within(nav).getByRole("link", { name: p.label })).toHaveAttribute("href", p.path);
  });

  it("las rutas legales coinciden con la navegación", () => {
    expect(Object.keys(LEGAL_ROUTES).sort()).toEqual(LEGAL_PAGES.map((p) => p.path).sort());
  });

  it("mientras falten datos del titular se avisa de que es un borrador y se resaltan; completos, el aviso desaparece", () => {
    const { container } = at("/terminos");
    expect(Boolean(screen.queryByText("Borrador."))).toBe(!ENTITY_COMPLETE);
    const pending = Object.values(ENTITY).filter((v) => v.startsWith("[")).length;
    expect(container.querySelectorAll("mark.legal-todo").length > 0).toBe(pending > 0);
    expect(container.textContent).toContain(ENTITY.name);
  });

  it("la versión de los textos coincide con la del servidor (se guarda con cada aceptación)", () => {
    expect(backendLegal).toContain(`LEGAL_VERSION = "${LEGAL_VERSION}"`);
  });
});

describe("contenido imprescindible", () => {
  it("términos: titular, edad, aviso de salud, desistimiento y ley aplicable", () => {
    const { container } = at("/terminos");
    const text = container.textContent ?? "";
    for (const s of ["Quiénes somos", "14 años", "no presta asistencia sanitaria", "Derecho de desistimiento", "14 días naturales", "Ley aplicable"]) expect(text).toContain(s);
  });

  it("privacidad: responsable/encargado, datos de salud con consentimiento explícito, derechos, AEPD y cookies", () => {
    const { container } = at("/privacidad");
    const text = container.textContent ?? "";
    for (const s of ["encargado del tratamiento", "consentimiento explícito", "retirar el consentimiento", "Eliminar mi cuenta", "Descargar mis datos", "Agencia Española de Protección de Datos", "No usamos cookies ni herramientas de analítica", "no necesitas aceptar un banner", "Apple Salud y Health Connect", "por separado para cada categoría", "borramos lo importado de esa categoría", "no los usamos para publicidad", "Enlaces de restablecimiento de contraseña", "contador diario agregado y anónimo", "sin cookies, sin guardar tu dirección IP"]) expect(text).toContain(s);
    expect(text).not.toMatch(/\b(lower_back|hypertrophy)\b/);
  });

  it("seguridad: medidas, roles, proveedores, incidentes en 72 h y contacto de vulnerabilidades", () => {
    const { container } = at("/seguridad-datos");
    const text = container.textContent ?? "";
    for (const s of ["Argon2id", "72 horas", "Proveedores que intervienen", "vulnerabilidad", "Recuperar la contraseña", "no se revela qué correos están registrados", "Datos de salud importados"]) expect(text).toContain(s);
    for (const p of SUBPROCESSORS) expect(text).toContain(p.purpose);
  });

  it("contrato de encargo: artículo 28 RGPD, subencargados, brechas y fin del servicio", () => {
    const { container } = at("/encargo-tratamiento");
    const text = container.textContent ?? "";
    for (const s of ["artículo 28", "Subencargados", "violación de seguridad", "Fin del servicio"]) expect(text).toContain(s);
  });
});
