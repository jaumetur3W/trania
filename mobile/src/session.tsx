import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, createClient, type ApiClient, type Me } from "./api";
import { tokenStore } from "./lib/tokenStore";

export const NOT_MEMBER_MSG = "Esta aplicación es solo para socios. Usa el panel web si eres personal del gimnasio.";

type State = { status: "loading" } | { status: "out"; notice?: string } | { status: "in"; user: Me };

interface Session {
  state: State;
  api: ApiClient;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children, client }: { children: ReactNode; client?: ApiClient }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const expired = useRef<() => void>(() => {});
  // El cliente se crea una vez; su callback de 401 apunta a la función vigente.
  const api = useMemo(() => client ?? createClient({ onUnauthorized: () => expired.current() }), [client]);

  const dropSession = useCallback(async (notice?: string) => {
    api.setToken(null);
    await tokenStore.clear();
    setState({ status: "out", notice });
  }, [api]);

  expired.current = () => { void dropSession("Tu sesión ha caducado. Inicia sesión de nuevo."); };

  useEffect(() => {
    let alive = true;
    (async () => {
      const t = await tokenStore.get();
      if (!t) { if (alive) setState({ status: "out" }); return; }
      api.setToken(t);
      try {
        const user = await api.me();
        if (!alive) return;
        if (user.role !== "MEMBER") await dropSession(NOT_MEMBER_MSG); else setState({ status: "in", user });
      } catch (e) {
        if (!alive) return;
        // Sin red no cerramos la sesión guardada: se pide reintentar.
        if (e instanceof ApiError && e.status === 0) setState({ status: "out", notice: e.message });
        else await dropSession();
      }
    })();
    return () => { alive = false; };
  }, [api, dropSession]);

  const login = useCallback(async (email: string, password: string) => {
    const token = await api.login(email.trim(), password);
    api.setToken(token);
    let user: Me;
    try { user = await api.me(); } catch (e) { api.setToken(null); throw e; }
    if (user.role !== "MEMBER") { api.setToken(null); throw new ApiError(403, NOT_MEMBER_MSG); }
    await tokenStore.set(token);
    setState({ status: "in", user });
  }, [api]);

  const logout = useCallback(() => dropSession(), [dropSession]);
  const refreshUser = useCallback(async () => { const user = await api.me(); setState({ status: "in", user }); }, [api]);

  const value = useMemo(() => ({ state, api, login, logout, refreshUser }), [state, api, login, logout, refreshUser]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession fuera de SessionProvider");
  return v;
}

export function useUser(): Me {
  const { state } = useSession();
  if (state.status !== "in") throw new Error("Sin sesión");
  return state.user;
}
