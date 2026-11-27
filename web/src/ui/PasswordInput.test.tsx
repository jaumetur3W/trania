import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ChangePassword } from "./ChangePassword";
import { Field, PasswordInput } from ".";

function Demo({ onSubmit = () => {} }: { onSubmit?: () => void }) {
  const [v, setV] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Field label="Contraseña"><PasswordInput value={v} onChange={(e) => setV(e.target.value)} autoComplete="current-password" /></Field>
      <button type="submit">Entrar</button>
    </form>
  );
}

describe("campo de contraseña con ojo", () => {
  it("empieza oculta y el ojo la muestra y la vuelve a ocultar sin perder lo escrito", async () => {
    render(<Demo />);
    const field = screen.getByLabelText("Contraseña");
    expect(field).toHaveAttribute("type", "password");
    await userEvent.type(field, "clave-secreta-1");

    await userEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(field).toHaveAttribute("type", "text");
    expect(field).toHaveValue("clave-secreta-1");
    expect(screen.queryByRole("button", { name: "Mostrar contraseña" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(field).toHaveAttribute("type", "password");
    expect(field).toHaveValue("clave-secreta-1");
  });

  it("el ojo no envía el formulario y se puede usar con teclado", async () => {
    const submit = vi.fn();
    render(<Demo onSubmit={submit} />);
    const eye = screen.getByRole("button", { name: "Mostrar contraseña" });
    expect(eye).toHaveAttribute("type", "button");
    await userEvent.click(eye);
    expect(submit).not.toHaveBeenCalled();
    eye.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByLabelText("Contraseña")).toHaveAttribute("type", "password");   // Enter lo vuelve a ocultar
    expect(submit).not.toHaveBeenCalled();
  });

  it("cada campo tiene su propio ojo (el cambio de contraseña tiene tres)", async () => {
    render(<ChangePassword />);
    const eyes = screen.getAllByRole("button", { name: "Mostrar contraseña" });
    expect(eyes).toHaveLength(3);
    await userEvent.click(eyes[1]);
    expect(screen.getByLabelText("Contraseña actual")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText(/Nueva contraseña/)).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Repite la nueva contraseña")).toHaveAttribute("type", "password");
  });

  it("mantiene los atributos del campo (autocompletado, longitud mínima, requerido)", () => {
    render(<Field label="Contraseña"><PasswordInput required minLength={12} autoComplete="new-password" /></Field>);
    const f = screen.getByLabelText("Contraseña");
    expect(f).toBeRequired();
    expect(f).toHaveAttribute("minlength", "12");
    expect(f).toHaveAttribute("autocomplete", "new-password");
  });
});
