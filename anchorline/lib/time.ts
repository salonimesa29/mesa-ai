// US Eastern time helpers (the market's clock) and the trading-day calendar.
import * as alpaca from "./alpaca";
import { getState, setState } from "./db";

export function et(d = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(d).map((p) => [p.type, p.value]),
  );
  const hh = parts.hour === "24" ? "00" : parts.hour;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hm: `${hh}:${parts.minute}`, minutes: Number(hh) * 60 + Number(parts.minute) };
}

export const PILOT_START = () => process.env.PILOT_START || "2026-12-14";
export const PILOT_END = () => process.env.PILOT_END || "2026-12-18";

// NYSE trading days around the pilot. Alpaca's calendar when keys exist; a fixed fallback otherwise.
export async function tradingDays(): Promise<string[]> {
  const cached = await getState<string[]>("calendar").catch(() => null);
  if (cached?.length) return cached;
  let days: string[] = [];
  if (alpaca.hasAlpaca()) {
    try {
      days = (await alpaca.calendar("2026-12-01", "2027-01-15")).map((d) => d.date);
    } catch {}
  }
  if (!days.length) {
    days = [];
    for (let t = Date.parse("2026-12-01T12:00:00Z"); t < Date.parse("2027-01-15T12:00:00Z"); t += 864e5) {
      const d = new Date(t);
      const s = d.toISOString().slice(0, 10);
      if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !["2026-12-25", "2027-01-01"].includes(s)) days.push(s);
    }
  } else await setState("calendar", days).catch(() => null);
  return days;
}

export async function isTradingDay(date: string) {
  return (await tradingDays()).includes(date);
}

// The last trading day a position opened on `entry` may be held: entry day counts as day 1.
export async function sellByDate(entry: string, holdDays: number) {
  const days = await tradingDays();
  const i = days.findIndex((d) => d >= entry);
  const sb = days[Math.min(days.length - 1, Math.max(0, i) + holdDays - 1)];
  return sb > PILOT_END() && entry <= PILOT_END() ? PILOT_END() : sb;
}

export async function previousTradingDay(date: string) {
  const days = await tradingDays();
  return [...days].reverse().find((d) => d < date) || date;
}
