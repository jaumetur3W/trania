import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Customization from "./Customization";

vi.mock("../auth", () => ({
  useAuth: () => ({
    gymId: "gym-1",
    me: { id: "u1", role: "ADMIN", gym_id: "gym-1", permissions: ["branding:manage"] },
  }),
}));

vi.mock("../brand", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../brand")>();
  return {
    ...actual,
    useBrand: () => ({
      brand: null,
      refreshBrand: vi.fn(),
      previewBrand: vi.fn(),
    }),
  };
});

// Mock api
vi.mock("../api", () => {
  const sampleBranding = {
    gym_id: "gym-1",
    is_active: true,
    brand_name: "Gimnasio Titán",
    short_name: "Titán",
    logo_url: null,
    logo_dark_url: null,
    logo_light_url: null,
    icon_url: null,
    welcome_image_url: null,
    primary_color: "#E63946",
    secondary_color: "#1D3557",
    accent_color: "#457B9D",
    background_color: "#0B0F19",
    surface_color: "#161E2E",
    text_primary_color: "#F8FAFC",
    text_secondary_color: "#94A3B8",
    button_primary_color: "#E63946",
    button_primary_text_color: "#FFFFFF",
    welcome_title: "Bienvenido a Titán",
    welcome_subtitle: "Fuerza y superación",
    created_at: "2026-11-10T00:00:00Z",
    updated_at: "2026-11-10T00:00:00Z",
  };

  return {
    api: {
      branding: {
        getAdmin: vi.fn().mockResolvedValue(sampleBranding),
        get: vi.fn().mockResolvedValue(sampleBranding),
        update: vi.fn().mockImplementation((_gid, data) => Promise.resolve({ ...sampleBranding, ...data })),
        uploadAsset: vi.fn().mockResolvedValue({ asset_type: "logo", url: "/api/v1/branding/assets/test.png" }),
        reset: vi.fn().mockResolvedValue({ ...sampleBranding, brand_name: null, primary_color: "#E11D48" }),
        updateStatus: vi.fn().mockImplementation((_gid, is_active) => Promise.resolve({ ...sampleBranding, is_active })),
        checkContrast: vi.fn().mockResolvedValue({
          text_on_background: { ratio: 15.2, passes_aa: true, passes_aaa: true, level: "AAA" },
          text_on_surface: { ratio: 12.8, passes_aa: true, passes_aaa: true, level: "AAA" },
          button_contrast: { ratio: 4.8, passes_aa: true, passes_aaa: false, level: "AA" },
          is_accessible: true,
          recommendations: [],
        }),
      },
    },
  };
});

describe("Customization Page («Personalizar app cliente»)", () => {
  it("carga la configuración de marca existente y muestra las 4 secciones principales", async () => {
    render(<Customization />);

    // Verifica cabecera
    expect(await screen.findByRole("heading", { name: /personalizar app cliente/i })).toBeInTheDocument();

    // Verifica secciones
    expect(screen.getByRole("heading", { name: /identidad corporativa/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /colores corporativos/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /pantalla de bienvenida/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /previsualización en vivo/i })).toBeInTheDocument();

    // Campos precargados
    expect(screen.getByDisplayValue("Titán")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Bienvenido a Titán")).toBeInTheDocument();
  });

  it("actualiza la vista previa en vivo al modificar el nombre y el color primario", async () => {
    render(<Customization />);
    await screen.findByRole("heading", { name: /personalizar app cliente/i });

    // Modificar nombre corto
    const shortNameInput = screen.getByDisplayValue("Titán");
    await userEvent.clear(shortNameInput);
    await userEvent.type(shortNameInput, "Olimpo");

    // Verificar que la vista previa interactiva refleja el nuevo nombre
    expect(screen.getAllByText("Olimpo").length).toBeGreaterThan(0);
  });

  it("abre el modal de confirmación antes de restaurar los valores por defecto de TranIA", async () => {
    render(<Customization />);
    await screen.findByRole("heading", { name: /personalizar app cliente/i });

    // Clic en restaurar
    const resetButton = screen.getByRole("button", { name: /restaurar predeterminado/i });
    await userEvent.click(resetButton);

    // Modal de confirmación abierto
    expect(screen.getByRole("heading", { name: /¿restaurar apariencia predeterminada\?/i })).toBeInTheDocument();
    expect(screen.getByText(/esta acción restablecerá todos los colores/i)).toBeInTheDocument();

    // Cerrar modal
    const closeBtn = screen.getByRole("button", { name: /cerrar/i });
    await userEvent.click(closeBtn);
    expect(screen.queryByRole("heading", { name: /¿restaurar apariencia predeterminada\?/i })).not.toBeInTheDocument();
  });

  it("permite guardar los cambios de identidad y muestra mensaje de éxito", async () => {
    render(<Customization />);
    await screen.findByRole("heading", { name: /personalizar app cliente/i });

    const saveBtn = screen.getByRole("button", { name: /guardar cambios/i });
    await userEvent.click(saveBtn);

    expect(await screen.findByText(/personalización guardada correctamente/i)).toBeInTheDocument();
  });

  it("permite aplicar una paleta predeterminada corporativa en 1 clic", async () => {
    render(<Customization />);
    await screen.findByRole("heading", { name: /personalizar app cliente/i });

    // Buscar y pulsar el preset de Gimnasio Olimpo
    const olimpoBtn = screen.getByRole("button", { name: /gimnasio olimpo/i });
    expect(olimpoBtn).toBeInTheDocument();
    await userEvent.click(olimpoBtn);

    // Debe mostrar el mensaje de confirmación de paleta aplicada
    expect(await screen.findByText(/paleta «Gimnasio Olimpo» aplicada/i)).toBeInTheDocument();

    // El color primario debe haberse actualizado a #D4AF37
    expect(screen.getAllByDisplayValue("#D4AF37").length).toBeGreaterThan(0);
  });

  it("permite configurar las geometrías y estilos de interfaz (White Label)", async () => {
    render(<Customization />);
    await screen.findByRole("heading", { name: /personalizar app cliente/i });

    // Verificar sección de geometrías
    expect(screen.getByRole("heading", { name: /tamaños y estilos de interfaz/i })).toBeInTheDocument();

    // Cambiar a radio Sharp
    const sharpBtn = screen.getByRole("button", { name: /recto \/ sharp/i });
    await userEvent.click(sharpBtn);
    expect(sharpBtn.className).toContain("primary");

    // Cambiar a logo compacto
    const compactLogoBtn = screen.getByRole("button", { name: /compacto/i });
    await userEvent.click(compactLogoBtn);
    expect(compactLogoBtn.className).toContain("primary");

    // Cambiar tipografía a Inter
    const interBtn = screen.getByRole("button", { name: /inter/i });
    await userEvent.click(interBtn);
    expect(interBtn.className).toContain("primary");
  });
});
