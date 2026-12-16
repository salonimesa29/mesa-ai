// The pilot's rules, versioned. Version 1 is the brief. Each change Karthik emails becomes a new
// version (al_rules), with the email it came from, and applies from that moment on.
import { insert, read } from "./db";

export type Rules = {
  max_position_pct: number;      // hard cap per stock, % of equity (brief: 10)
  target_position_pct: number;   // normal size of a new position
  min_cash_pct: number;          // cash never drops below this % of equity (brief: never run out of cash)
  max_hold_days: number;         // trading days, entry day counted (brief: sold within 3)
  max_new_per_day: number;
  stop_pct: number;              // exit if down this %
  target_pct: number;            // take profit at this %
  min_confidence: number;        // analyst-model confidence needed (0–1)
  min_rubric_score: number;      // % of applicable rubric checks passed
  min_market_cap_usd: number;
  blocked_symbols: string[];
  blocked_sectors: string[];     // matched against SEC industry description and the model's sector call
  allowed_sources?: string[];    // if set, only these sources may open trades
  allow_short: boolean;          // always false in this build (long only)
  trading_enabled: boolean;      // false = no new entries (exits still run)
  liquidate_now?: boolean;       // one-shot: sell everything at the next market tick
  no_entries_last_minutes: number;
  report_time_et: string;        // daily report time, US Eastern (before the 09:30 open)
  extra_report_recipients?: string[];
  custom_instructions?: string[]; // anything else Karthik asked for, given to the analyst model verbatim
};

export async function currentRules(): Promise<{ version: number; params: Rules; summary: string; created_at: string }> {
  const rows = await read("al_rules", {}, "version desc", 1);
  return rows[0];
}

// Hard limits no email can lift: these protect the paper account itself.
export function clamp(p: Rules): Rules {
  const n = (v: any, lo: number, hi: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return {
    ...p,
    max_position_pct: n(p.max_position_pct, 0.5, 100, 10),
    target_position_pct: Math.min(n(p.target_position_pct, 0.5, 100, 8), n(p.max_position_pct, 0.5, 100, 10)),
    min_cash_pct: n(p.min_cash_pct, 0, 100, 10),
    max_hold_days: n(p.max_hold_days, 1, 10, 3),
    max_new_per_day: n(p.max_new_per_day, 0, 30, 8),
    stop_pct: n(p.stop_pct, 0.5, 50, 4),
    target_pct: n(p.target_pct, 0.5, 100, 8),
    min_confidence: n(p.min_confidence, 0, 1, 0.6),
    min_rubric_score: n(p.min_rubric_score, 0, 100, 35),
    min_market_cap_usd: n(p.min_market_cap_usd, 0, 5e12, 2e9),
    blocked_symbols: (p.blocked_symbols || []).map((s) => String(s).toUpperCase()),
    blocked_sectors: (p.blocked_sectors || []).map(String),
    allow_short: false,
    trading_enabled: p.trading_enabled !== false,
    no_entries_last_minutes: n(p.no_entries_last_minutes, 0, 390, 20),
    report_time_et: /^\d{2}:\d{2}$/.test(p.report_time_et || "") && p.report_time_et < "09:30" ? p.report_time_et : "09:00",
    extra_report_recipients: (p.extra_report_recipients || []).filter((e) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)).slice(0, 5),
    custom_instructions: (p.custom_instructions || []).slice(-10),
  };
}

export async function saveRules(params: Rules, summary: string, source_email_id: string | null) {
  const [row] = await insert("al_rules", { params: clamp(params), summary, source_email_id });
  return row;
}

export function describeRules(p: Rules): string[] {
  const lines = [
    `Max ${p.max_position_pct}% of the portfolio in any one stock (new positions sized at about ${p.target_position_pct}%).`,
    `At least ${p.min_cash_pct}% kept in cash at all times; no margin.`,
    `Every position sold within ${p.max_hold_days} trading day${p.max_hold_days > 1 ? "s" : ""} (entry day counted); stop-loss ${p.stop_pct}%, take-profit ${p.target_pct}%.`,
    `Up to ${p.max_new_per_day} new trades a day, only on a specific news event, analyst confidence ≥ ${p.min_confidence}, rubric score ≥ ${p.min_rubric_score}%.`,
    `Long only. ${p.trading_enabled ? "New trades allowed." : "New trades PAUSED (exits still run)."}`,
  ];
  if (p.blocked_symbols.length) lines.push(`Blocked stocks: ${p.blocked_symbols.join(", ")}.`);
  if (p.blocked_sectors.length) lines.push(`Blocked sectors: ${p.blocked_sectors.join(", ")}.`);
  if (p.allowed_sources?.length) lines.push(`Only these sources may open trades: ${p.allowed_sources.join(", ")}.`);
  for (const c of p.custom_instructions || []) lines.push(`Instruction: ${c}`);
  return lines;
}
