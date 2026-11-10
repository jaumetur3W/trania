import { currentMembership, daysLeft, elapsedDays, membershipState, totalDays } from "../lib/membership";
import type { Membership } from "../api";

const m = (over: Partial<Membership> = {}): Membership => ({ id: "1", plan_id: "p", category: "access", start_date: "2026-11-09", end_date: "2026-12-08", status: "active", ...over });
const now = new Date("2026-11-20T10:00:00");

describe("membresía", () => {
  it("daysLeft cuenta hasta el final del día de fin (inclusive)", () => {
    expect(daysLeft("2026-11-20", now)).toBe(1);
    expect(daysLeft("2026-11-21", now)).toBe(2);
    expect(daysLeft("2026-12-08", now)).toBe(19);
  });
  it("daysLeft nunca es negativo", () => {
    expect(daysLeft("2026-01-01", now)).toBe(0);
  });
  it("estado: vigente, próxima, caducada y cancelada", () => {
    expect(membershipState(m(), now)).toBe("active");
    expect(membershipState(m({ start_date: "2026-12-09", end_date: "2027-01-08" }), now)).toBe("upcoming");
    expect(membershipState(m({ end_date: "2026-11-19" }), now)).toBe("expired");
    expect(membershipState(m({ status: "cancelled" }), now)).toBe("cancelled");
    expect(membershipState(m({ end_date: "2026-11-20" }), now)).toBe("active");
  });
  it("totalDays/elapsedDays acotan el progreso", () => {
    expect(totalDays(m())).toBe(30);
    expect(elapsedDays(m(), now)).toBe(11);
    expect(elapsedDays(m({ end_date: "2026-11-01", start_date: "2026-10-01" }), now)).toBe(totalDays(m({ end_date: "2026-11-01", start_date: "2026-10-01" })));
    expect(elapsedDays(m({ start_date: "2026-12-01", end_date: "2026-12-31" }), now)).toBe(0);
  });
  it("currentMembership prioriza acceso y la que termina más tarde", () => {
    const list = [m({ id: "a", category: "classes", end_date: "2027-01-01" }), m({ id: "b" }), m({ id: "c", end_date: "2026-12-31" }), m({ id: "d", end_date: "2026-10-01", start_date: "2026-09-01" })];
    expect(currentMembership(list, now)?.id).toBe("c");
    expect(currentMembership([m({ id: "x", end_date: "2026-01-01", start_date: "2025-12-01" })], now)).toBeNull();
    expect(currentMembership([m({ id: "a", category: "classes" })], now)?.id).toBe("a");
  });
});
