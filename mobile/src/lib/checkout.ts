import type { Checkout } from "../api";

export type CheckoutKind = "simulator" | "external" | "none";

/** Decide cómo continuar tras crear el checkout. El simulador de desarrollo tiene pantalla propia. */
export function checkoutKind(c: Pick<Checkout, "simulated" | "checkout_url">): CheckoutKind {
  if (c.simulated) return "simulator";
  if (c.checkout_url) {
    try { if (new URL(c.checkout_url).protocol === "https:") return "external"; } catch { /* URL inválida */ }
  }
  return "none";
}

export interface PollOptions { tries?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> }

/** Consulta el checkout hasta que deje de estar «open» (con Stripe el webhook puede tardar unos segundos). */
export async function pollCheckout(get: () => Promise<Checkout>, { tries = 10, delayMs = 1500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: PollOptions = {}): Promise<Checkout> {
  let last = await get();
  for (let i = 1; i < tries && last.status === "open"; i++) {
    await sleep(delayMs);
    last = await get();
  }
  return last;
}
