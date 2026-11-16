/** Notificación local de fin de descanso. Si el permiso se deniega, el temporizador sigue funcionando sin aviso del sistema. */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

const CHANNEL = "rest-timer";
let configured = false;

async function configure(): Promise<boolean> {
  try {
    if (!configured) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false }),
      });
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: "Descanso entre series", importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 250, 250, 250],
        });
      }
      configured = true;
    }
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Programa el aviso; devuelve su id o null si no se pudo (sin permiso, simulador, etc.). */
export async function scheduleRestNotification(seconds: number): Promise<string | null> {
  if (seconds < 1 || !(await configure())) return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: { title: "Descanso terminado", body: "Toca la siguiente serie 💪", sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CHANNEL },
    });
  } catch {
    return null;
  }
}

export async function cancelRestNotification(id: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    /* ya disparada o inexistente */
  }
}
