// Everything the dashboards show, loaded server-side in one go.
import * as alpaca from "./alpaca";
import { read, getState } from "./db";
import { currentRules } from "./rules";
import { et, PILOT_START } from "./time";
import { START_CAPITAL } from "./families";

export async function loadAll() {
  const safe = async <T,>(p: Promise<T>, d: T): Promise<T> => p.catch(() => d);
  const has = alpaca.hasAlpaca();
  const [acct, pos, trades, snaps, sources, rulesRows, emails, costs, news, reports, srcStatus, events, spy] = await Promise.all([
    has ? safe(alpaca.account(), null as any) : null,
    has ? safe(alpaca.positions(), [] as alpaca.Position[]) : ([] as alpaca.Position[]),
    safe(read("al_trades", {}, "opened_at desc", 1000), []),
    safe(read("al_snapshots", {}, "at asc", 5000), []),
    safe(read("al_sources", {}, "trust desc"), []),
    safe(read("al_rules", {}, "version desc", 50), []),
    safe(read("al_emails", {}, "at desc", 200), []),
    safe(read("al_costs", {}, "at desc", 5000), []),
    safe(read("al_news", {}, "seen_at desc", 400), []),
    safe(read("al_reports", {}, "day desc", 30), []),
    safe(getState("source_status"), null),
    safe(read("al_events", {}, "at desc", 60), []),
    has ? safe(alpaca.spyChangeSince(PILOT_START()), null) : null,
  ]);
  const equity = acct ? Number(acct.equity) : START_CAPITAL;
  const cash = acct ? Number(acct.cash) : START_CAPITAL;
  const live = trades.filter((t: any) => t.status !== "cancelled");
  const closed = live.filter((t: any) => t.status === "closed");
  const open = live.filter((t: any) => ["open", "pending", "closing"].includes(t.status));
  const wins = closed.filter((t: any) => Number(t.pnl) > 0);
  const realized = closed.reduce((s: number, t: any) => s + Number(t.pnl || 0), 0);
  const costByDay: Record<string, { usd: number; calls: number; tin: number; tout: number }> = {};
  for (const c of costs) {
    const d = (costByDay[c.day] ||= { usd: 0, calls: 0, tin: 0, tout: 0 });
    d.usd += Number(c.usd); d.calls++; d.tin += c.tokens_in; d.tout += c.tokens_out;
  }
  const curve = [{ at: `${PILOT_START()}T14:30:00Z`, equity: START_CAPITAL }, ...snaps.map((s: any) => ({ at: s.at, equity: Number(s.equity) }))];
  if (acct) curve.push({ at: new Date().toISOString(), equity });
  return {
    hasAlpaca: has, acct, pos, trades, live, closed, open, wins, realized, snaps, curve, sources, rules: rulesRows[0], rulesHistory: rulesRows,
    emails, costs, costByDay, news, reports, srcStatus, events, spy, equity, cash,
    totalReturn: equity / START_CAPITAL - 1, dayChange: acct && Number(acct.last_equity) ? equity / Number(acct.last_equity) - 1 : 0,
    nowEt: et(),
  };
}
export type All = Awaited<ReturnType<typeof loadAll>>;
void currentRules;
