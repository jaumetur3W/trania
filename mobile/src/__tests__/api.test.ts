import { ApiError, createClient, errorDetail } from "../api";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function setup(res: Response | (() => Promise<Response>)) {
  const fetchImpl = jest.fn(async () => (typeof res === "function" ? res() : res.clone())) as unknown as jest.MockedFunction<typeof fetch>;
  const onUnauthorized = jest.fn();
  const api = createClient({ baseUrl: "http://api.test/", fetchImpl, onUnauthorized });
  return { api, fetchImpl, onUnauthorized };
}
const headersOf = (f: jest.Mock, i = 0) => new Headers((f.mock.calls[i][1] as RequestInit).headers);

describe("cliente API", () => {
  it("envía Authorization: Bearer cuando hay token", async () => {
    const { api, fetchImpl } = setup(json(200, { id: "1" }));
    api.setToken("abc");
    await api.me();
    expect(fetchImpl.mock.calls[0][0]).toBe("http://api.test/auth/me");
    expect(headersOf(fetchImpl as unknown as jest.Mock).get("Authorization")).toBe("Bearer abc");
  });

  it("no envía Authorization sin token", async () => {
    const { api, fetchImpl } = setup(json(200, []));
    await api.plans();
    expect(headersOf(fetchImpl as unknown as jest.Mock).has("Authorization")).toBe(false);
  });

  it("login usa form-urlencoded con username/password y no dispara onUnauthorized", async () => {
    const { api, fetchImpl, onUnauthorized } = setup(json(401, { detail: "Credenciales incorrectas" }));
    api.setToken("viejo");
    await expect(api.login("a@b.c", "x y")).rejects.toMatchObject({ status: 401, message: "Credenciales incorrectas" });
    const init = (fetchImpl as unknown as jest.Mock).mock.calls[0][1] as RequestInit;
    expect(init.body).toBe("username=a%40b.c&password=x+y");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/x-www-form-urlencoded");
    expect(new Headers(init.headers).has("Authorization")).toBe(false);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("devuelve el token de login", async () => {
    const { api } = setup(json(200, { access_token: "tok" }));
    await expect(api.login("a@b.c", "p")).resolves.toBe("tok");
  });

  it("401 autenticado dispara onUnauthorized y lanza ApiError", async () => {
    const { api, onUnauthorized } = setup(json(401, { detail: "Token inválido" }));
    api.setToken("abc");
    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("extrae detail de tipo lista ([{msg}])", async () => {
    const { api } = setup(json(422, { detail: [{ msg: "campo requerido" }, { msg: "valor inválido" }] }));
    await expect(api.saveSportProfile({} as never)).rejects.toMatchObject({ status: 422, message: "campo requerido; valor inválido" });
  });

  it("errorDetail usa el texto de reserva si no hay detail", () => {
    expect(errorDetail(null, "Error 500")).toBe("Error 500");
    expect(errorDetail({ detail: "x" }, "f")).toBe("x");
  });

  it("error de red -> ApiError status 0", async () => {
    const { api } = setup(() => Promise.reject(new TypeError("Network request failed")));
    await expect(api.plans()).rejects.toMatchObject({ status: 0 });
  });

  it("sportProfile devuelve null en 404", async () => {
    const { api } = setup(json(404, { detail: "Perfil no encontrado" }));
    api.setToken("t");
    await expect(api.sportProfile()).resolves.toBeNull();
  });

  it("photo devuelve null en 404 y 405 sin fallar", async () => {
    for (const code of [404, 405]) {
      const { api } = setup(json(code, { detail: "x" }));
      api.setToken("t");
      await expect(api.photo()).resolves.toBeNull();
    }
  });

  it("DELETE 204 resuelve undefined; reservar envía {} como JSON", async () => {
    const { api, fetchImpl } = setup(new Response(null, { status: 204 }));
    api.setToken("t");
    await expect(api.cancelBooking("b1")).resolves.toBeUndefined();
    expect((fetchImpl as unknown as jest.Mock).mock.calls[0][1]).toMatchObject({ method: "DELETE" });
    const s2 = setup(json(201, { id: "b", schedule_id: "s", status: "booked" }));
    await s2.api.book("s1");
    const init = (s2.fetchImpl as unknown as jest.Mock).mock.calls[0][1] as RequestInit;
    expect(init.body).toBe("{}");
    expect(s2.fetchImpl.mock.calls[0][0]).toBe("http://api.test/schedules/s1/bookings");
  });

  it("simulateCheckout construye la query approve", async () => {
    const { api, fetchImpl } = setup(json(200, { id: "c", status: "completed" }));
    await api.simulateCheckout("c1", false);
    expect(fetchImpl.mock.calls[0][0]).toBe("http://api.test/me/checkout/c1/simulate?approve=false");
  });
});
