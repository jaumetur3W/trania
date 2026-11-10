import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BarChart, Badge, Modal, ProgressBar, Table, money } from ".";

describe("Design System", () => {
  it("ProgressBar limita el valor y expone ARIA", () => {
    render(<ProgressBar label="Carga" value={150} max={100} />);
    const bar = screen.getByRole("progressbar", { name: "Carga" });
    expect(bar.firstElementChild).toHaveStyle({ width: "100%" });
  });

  it("Table muestra estado vacío y filas", () => {
    const { rerender } = render(<Table rows={[]} rowKey={(r: { id: string }) => r.id} columns={[{ header: "Id", cell: (r) => r.id }]} empty="Nada" />);
    expect(screen.getByText("Nada")).toBeInTheDocument();
    rerender(<Table rows={[{ id: "a1" }]} rowKey={(r) => r.id} columns={[{ header: "Id", cell: (r) => r.id }]} />);
    expect(screen.getByRole("columnheader", { name: "Id" })).toBeInTheDocument();
    expect(screen.getByText("a1")).toBeInTheDocument();
  });

  it("Modal es un diálogo accesible y se cierra con Escape", async () => {
    const onClose = vi.fn();
    render(<Modal title="Editar" onClose={onClose}><input aria-label="campo" /></Modal>);
    expect(screen.getByRole("dialog", { name: "Editar" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("BarChart es una imagen accesible con etiqueta", () => {
    render(<BarChart label="Ingresos" data={[{ label: "ene", value: 5 }, { label: "feb", value: 10 }]} />);
    expect(screen.getByRole("img", { name: "Ingresos" })).toBeInTheDocument();
  });

  it("Badge y money", () => {
    render(<Badge tone="success">OK</Badge>);
    expect(screen.getByText("OK")).toHaveClass("badge", "success");
    expect(money(12345)).toMatch(/123,45/);
  });
});
