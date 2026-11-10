import { act, render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { ApiError, type ApiClient } from "../api";
import { NOT_MEMBER_MSG, SessionProvider, useSession } from "../session";
import { tokenStore } from "../lib/tokenStore";

function fakeClient(role: string): ApiClient {
  let tok: string | null = null;
  return {
    setToken: (t: string | null) => { tok = t; }, getToken: () => tok,
    login: jest.fn(async () => "jwt"),
    me: jest.fn(async () => ({ id: "1", email: "a@b.c", first_name: "Ana", last_name: "P", role, permissions: [] })),
  } as unknown as ApiClient;
}

let ctx: ReturnType<typeof useSession>;
const Probe = () => { ctx = useSession(); return <Text>{ctx.state.status}</Text>; };

describe("sesión", () => {
  beforeEach(async () => { await tokenStore.clear(); });

  it("login de MEMBER guarda el token y entra", async () => {
    render(<SessionProvider client={fakeClient("MEMBER")}><Probe /></SessionProvider>);
    await waitFor(() => expect(ctx.state.status).toBe("out"));
    await act(async () => { await ctx.login("a@b.c", "x"); });
    expect(ctx.state.status).toBe("in");
    await expect(tokenStore.get()).resolves.toBe("jwt");
  });

  it("rechaza roles que no son MEMBER y no guarda token", async () => {
    render(<SessionProvider client={fakeClient("ADMIN")}><Probe /></SessionProvider>);
    await waitFor(() => expect(ctx.state.status).toBe("out"));
    let err: unknown;
    await act(async () => { try { await ctx.login("a@b.c", "x"); } catch (e) { err = e; } });
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe(NOT_MEMBER_MSG);
    expect(ctx.state.status).toBe("out");
    await expect(tokenStore.get()).resolves.toBeNull();
  });

  it("logout borra el token", async () => {
    render(<SessionProvider client={fakeClient("MEMBER")}><Probe /></SessionProvider>);
    await waitFor(() => expect(ctx.state.status).toBe("out"));
    await act(async () => { await ctx.login("a@b.c", "x"); });
    await act(async () => { await ctx.logout(); });
    expect(ctx.state.status).toBe("out");
    await expect(tokenStore.get()).resolves.toBeNull();
  });
});
