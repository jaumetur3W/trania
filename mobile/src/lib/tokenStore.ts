import * as SecureStore from "expo-secure-store";

const KEY = "trania.token";

/** El JWT vive en el almacén seguro del sistema (Keychain / Keystore), nunca en AsyncStorage. */
export const tokenStore = {
  get: async (): Promise<string | null> => { try { return await SecureStore.getItemAsync(KEY); } catch { return null; } },
  set: async (t: string): Promise<void> => { await SecureStore.setItemAsync(KEY, t); },
  clear: async (): Promise<void> => { try { await SecureStore.deleteItemAsync(KEY); } catch { /* nada que borrar */ } },
};
