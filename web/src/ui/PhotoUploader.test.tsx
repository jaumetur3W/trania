import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as resize from "./imageResize";
import { PhotoUploader, validatePhoto } from "./PhotoUploader";

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe("Foto de perfil", () => {
  it("valida tipo y tamaño en cliente", () => {
    expect(validatePhoto({ type: "image/png", size: 1000 })).toBeNull();
    expect(validatePhoto({ type: "image/gif", size: 1000 })).toMatch(/JPEG, PNG o WebP/);
    expect(validatePhoto({ type: "application/pdf", size: 1000 })).not.toBeNull();
    expect(validatePhoto({ type: "image/jpeg", size: 3 * 1024 * 1024 })).toMatch(/2 MB/);
  });

  it("muestra vista previa, sube el archivo con PUT multipart y avisa del cambio", async () => {
    const calls: { url: string; method?: string; body?: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => { calls.push({ url: String(url), method: init?.method, body: init?.body }); return Promise.resolve(new Response(null, { status: 204 })); });
    const changed = vi.fn();
    render(<PhotoUploader path="/me/photo" name="Ana López" hasPhoto={false} onChanged={changed} />);
    const file = new File([new Uint8Array(10)], "yo.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("Elegir foto"), file);
    expect(await screen.findByAltText(/vista previa/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /guardar foto/i }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.url).toContain("/me/photo");
    expect((put.body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("acepta una foto de galería de varios MB: se reduce en el navegador antes de subirla", async () => {
    const small = new File([new Uint8Array(150 * 1024)], "reducida.jpg", { type: "image/jpeg" });
    vi.spyOn(resize, "downscaleImage").mockResolvedValue(small);
    const calls: { method?: string; body?: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => { calls.push({ method: init?.method, body: init?.body }); return Promise.resolve(new Response(null, { status: 204 })); });
    const changed = vi.fn();
    render(<PhotoUploader path="/me/photo" name="Ana" hasPhoto={false} onChanged={changed} />);
    const big = new File([new Uint8Array(6 * 1024 * 1024)], "IMG_2041.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText("Elegir foto"), big);
    expect(await screen.findByAltText(/vista previa/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /guardar foto/i }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(((calls.find((c) => c.method === "PUT")!.body as FormData).get("file") as File).size).toBe(150 * 1024);
  });

  it("si no se puede reducir y sigue pesando más de 2 MB, avisa sin llamar a la API", async () => {
    vi.spyOn(resize, "downscaleImage").mockImplementation(async (f) => f);
    const f = vi.spyOn(globalThis, "fetch");
    render(<PhotoUploader path="/me/photo" name="Ana" hasPhoto={false} onChanged={() => {}} />);
    await userEvent.upload(screen.getByLabelText("Elegir foto"), new File([new Uint8Array(3 * 1024 * 1024)], "a.jpg", { type: "image/jpeg" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/2 MB/);
    expect(f).not.toHaveBeenCalled();
  });

  it("rechaza un archivo no permitido sin llamar a la API", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    render(<PhotoUploader path="/me/photo" name="Ana" hasPhoto={false} onChanged={() => {}} />);
    await userEvent.upload(screen.getByLabelText("Elegir foto"), new File(["x"], "a.pdf", { type: "application/pdf" }), { applyAccept: false });
    expect(await screen.findByRole("alert")).toHaveTextContent(/JPEG, PNG o WebP/);
    expect(f).not.toHaveBeenCalled();
  });

  it("permite quitar la foto existente", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => Promise.resolve(new Response(init?.method === "DELETE" ? null : new Blob(["x"]), { status: init?.method === "DELETE" ? 204 : 200 })));
    const changed = vi.fn();
    render(<PhotoUploader path="/members/1/photo" name="Ana" hasPhoto onChanged={changed} />);
    await userEvent.click(screen.getByRole("button", { name: /quitar foto/i }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(f.mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(true);
  });
});
