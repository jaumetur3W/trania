import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, createClient, type ApiClient, type Me } from "./api";
import { refreshTokenStore, tokenStore } from "./lib/tokenStore";

export const NOT_MEMBER_MSG = "Esta aplicación es solo para socios. Usa el panel web si eres personal del gimnasio.";

type State = { status: "loading" } | { status: "out"; notice?: string } | { status: "in"; user: Me };

interface Session {
  state: State;
  api: ApiClient;
  login: (email: string, password: string) => Promise<void>;
  /** Crea una cuenta independiente (sin gimnasio) y entra. */
  register: (b: { email: string; password: string; first_name: string; last_name: string }) => Promise<void>;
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
    const rf = await refreshTokenStore.get();
    if (rf && api.logout) {
      await api.logout(rf);
    }
    api.setToken(null);
    await tokenStore.clear();
    await refreshTokenStore.clear();
    setState({ status: "out", notice });
  }, [api]);

  expired.current = () => { void dropSession("Tu sesión ha caducado. Inicia sesión de nuevo."); };

  useEffect(() => {
    let alive = true;
    (async () => {
      const t = await tokenStore.get();
      const rf = await refreshTokenStore.get();

      if (!t && !rf) {
        if (alive) setState({ status: "out" });
        return;
      }

      if (t) {
        api.setToken(t);
        try {
          const user = await api.me();
          if (!alive) return;
          if (user.role !== "MEMBER") {
            await dropSession(NOT_MEMBER_MSG);
          } else {
            setState({ status: "in", user });
          }
          return;
        } catch (e) {
          if (!alive) return;
          if (e instanceof ApiError && e.status === 0) {
            setState({ status: "out", notice: e.message });
            return;
          }
        }
      }

      // Si el access token falló o no existía pero hay refresh token (sesión persistente hasta 365 días)
      if (rf && api.refreshSession) {
        const renewed = await api.refreshSession(rf);
        if (renewed) {
          await tokenStore.set(renewed.access_token);
          await refreshTokenStore.set(renewed.refresh_token);
          api.setToken(renewed.access_token);
          try {
            const user = await api.me();
            if (!alive) return;
            if (user.role !== "MEMBER") {
              await dropSession(NOT_MEMBER_MSG);
            } else {
              setState({ status: "in", user });
            }
            return;
          } catch {
            // fallo definitivo
          }
        }
      }

      await dropSession();
    })();
    return () => { alive = false; };
  }, [api, dropSession]);

  const login = useCallback(async (email: string, password: string) => {
    const token = await api.login(email.trim(), password);
    api.setToken(token);
    let user: Me;
    try {
      user = await api.me();
    } catch (e) {
      api.setToken(null);
      throw e;
    }
    if (user.role !== "MEMBER") {
      api.setToken(null);
      throw new ApiError(403, NOT_MEMBER_MSG);
    }
    await tokenStore.set(token);
    const rf = api.getLastRefreshToken ? api.getLastRefreshToken() : null;
    if (rf) {
      await refreshTokenStore.set(rf);
    }
    setState({ status: "in", user });
  }, [api]);

  const logout = useCallback(() => dropSession(), [dropSession]);
  const refreshUser = useCallback(async () => {
    const user = await api.me();
    setState({ status: "in", user });
  }, [api]);

  const register = useCallback(async (b: { email: string; password: string; first_name: string; last_name: string }) => {
    await api.register({ ...b, email: b.email.trim(), first_name: b.first_name.trim(), last_name: b.last_name.trim() });
    await login(b.email, b.password);
  }, [api, login]);

  const value = useMemo(() => ({ state, api, login, register, logout, refreshUser }), [state, api, login, register, logout, refreshUser]);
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
