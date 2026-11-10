import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, gymStore, refreshTokenStore, tokenStore, type Me } from "./api";

interface AuthState {
  me: Me | null; loading: boolean; gymId: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  setGymId: (id: string | null) => void;
  refreshMe: () => Promise<void>;
  can: (permission: string) => boolean;
}
const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get() || refreshTokenStore.get()));
  const [gymId, setGym] = useState<string | null>(gymStore.get());

  useEffect(() => {
    if (!tokenStore.get() && !refreshTokenStore.get()) {
      setLoading(false);
      return;
    }
    api.me()
      .then(setMe)
      .catch(async () => {
        // Intento de renovación automática de sesión persistente (hasta 365 días)
        const refreshed = await api.refreshSession();
        if (refreshed) {
          try {
            const user = await api.me();
            setMe(user);
            return;
          } catch { /* fallo definitivo */ }
        }
        tokenStore.clear();
        refreshTokenStore.clear();
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    await api.login(email, password);
    setMe(await api.me());
  }, []);
  const logout = useCallback(() => {
    void api.logout();
    setGym(null);
    setMe(null);
  }, []);
  const setGymId = useCallback((id: string | null) => { if (id) gymStore.set(id); else gymStore.clear(); setGym(id); }, []);
  const refreshMe = useCallback(async () => { setMe(await api.me()); }, []);
  const can = useCallback((p: string) => Boolean(me?.permissions.includes(p)), [me]);

  return <Ctx.Provider value={{ me, loading, gymId, login, logout, setGymId, refreshMe, can }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth fuera de AuthProvider");
  return v;
}
