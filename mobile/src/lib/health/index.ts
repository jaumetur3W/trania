import { Platform } from "react-native";
import type { HealthProvider } from "./types";

export * from "./types";
export { syncHealth, lastSyncStore, type SyncResult, type HealthApi } from "./sync";

/** Proveedor de la plataforma. Las librerías nativas se cargan al usarlas: en Expo Go y en jest no existen. */
export function getHealthProvider(): HealthProvider | null {
  if (Platform.OS === "ios") return require("./healthkit").healthKitProvider as HealthProvider;
  if (Platform.OS === "android") return require("./healthconnect").healthConnectProvider as HealthProvider;
  return null;
}
