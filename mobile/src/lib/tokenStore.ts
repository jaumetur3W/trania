import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "trania.token";
const REFRESH_TOKEN_KEY = "trania.refresh_token";

/** El JWT de acceso vive en el almacén seguro del sistema (Keychain / Keystore), nunca en AsyncStorage. */
export const tokenStore = {
  get: async (): Promise<string | null> => { try { return await SecureStore.getItemAsync(TOKEN_KEY); } catch { return null; } },
  set: async (t: string): Promise<void> => { await SecureStore.setItemAsync(TOKEN_KEY, t); },
  clear: async (): Promise<void> => { try { await SecureStore.deleteItemAsync(TOKEN_KEY); } catch { /* nada que borrar */ } },
};

/** El Refresh Token para sesiones persistentes de hasta 365 días en SecureStore. */
export const refreshTokenStore = {
  get: async (): Promise<string | null> => { try { return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY); } catch { return null; } },
  set: async (t: string): Promise<void> => { await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, t); },
  clear: async (): Promise<void> => { try { await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY); } catch { /* nada que borrar */ } },
};
