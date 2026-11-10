import { checkoutKind, pollCheckout } from "../lib/checkout";
import type { Checkout } from "../api";

const c = (status: string): Checkout => ({ id: "c", status, checkout_url: null, simulated: false, amount_cents: 100, currency: "EUR" });

describe("checkout", () => {
  it("clasifica simulador, pasarela https y sin URL", () => {
    expect(checkoutKind({ simulated: true, checkout_url: "/checkout/dev/1" })).toBe("simulator");
    expect(checkoutKind({ simulated: false, checkout_url: "https://pay.example.com/x" })).toBe("external");
    expect(checkoutKind({ simulated: false, checkout_url: "http://pay.example.com/x" })).toBe("none");
    expect(checkoutKind({ simulated: false, checkout_url: null })).toBe("none");
  });
  it("pollCheckout reintenta mientras esté open y se detiene al confirmar", async () => {
    const seq = [c("open"), c("open"), c("completed")];
    const get = jest.fn(async () => seq.shift() as Checkout);
    const sleep = jest.fn(async () => {});
    await expect(pollCheckout(get, { sleep })).resolves.toMatchObject({ status: "completed" });
    expect(get).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
  it("pollCheckout respeta el máximo de intentos", async () => {
    const get = jest.fn(async () => c("open"));
    await expect(pollCheckout(get, { tries: 4, sleep: async () => {} })).resolves.toMatchObject({ status: "open" });
    expect(get).toHaveBeenCalledTimes(4);
  });
});
