// The autonomous loop. Supabase pg_cron calls /api/tick every minute; each tick does whatever is due:
//   inbox → rules · daily report · fill sync · exits · news scan · entries · snapshots.
// Nothing here needs a person: every decision is written down with its reason and its news link.
import * as alpaca from "./alpaca";
import { insert, logEvent, read, update, upsert, getState, setState } from "./db";
import { askJSON } from "./llm";
import { collect, secFilingText, checkNewsLink, type NewsItem } from "./news";
import { screen, type Rubric } from "./rubric";
import { currentRules, type Rules } from "./rules";
import { et, isTradingDay, sellByDate, PILOT_END, PILOT_START } from "./time";
import { handleInbox } from "./inbox";
import { maybeSendReport } from "./report";

const MIN = 60e3;

async function due(key: string, everyMs: number) {
  const last = await getState<number>(`last:${key}`).catch(() => null);
  if (last && Date.now() - last < everyMs) return false;
  await setState(`last:${key}`, Date.now());
  return true;
}

export async function tick(opts: { force?: string } = {}) {
  const log: string[] = [];
  const lock = await getState<number>("lock").catch(() => null);
  if (lock && Date.now() - lock < 55e3 && !opts.force) return { skipped: "another tick is running" };
  await setState("lock", Date.now());
  const now = et();
  try {
    const rules = await currentRules();
    const p = rules.params;
    const tradingToday = await isTradingDay(now.date);
    const step = async (name: string, fn: () => Promise<any>) => {
      try {
        const r = await fn();
        if (r) log.push(`${name}: ${typeof r === "string" ? r : JSON.stringify(r).slice(0, 300)}`);
      } catch (e: any) {
        log.push(`${name} ERROR: ${e?.message}`);
        await logEvent("error", { step: name, message: String(e?.message).slice(0, 500) });
      }
    };

    if (opts.force === "inbox" || (await due("inbox", 1.5 * MIN))) await step("inbox", handleInbox);
    if (!alpaca.hasAlpaca()) return { log: [...log, "Alpaca keys not configured: trading steps skipped"] };

    const clock = await alpaca.clock();
    await step("report", () => maybeSendReport(opts.force === "report"));
    await step("sync", syncOrders);
    if (clock.is_open) {
      await step("exits", () => runExits(p, now));
      if (await due("snapshot", 10 * MIN)) await step("snapshot", snapshot);
    }
    const scanWindow = tradingToday && now.minutes >= 6 * 60 && now.minutes <= 16 * 60;
    if (opts.force === "scan" || (scanWindow && (await due("scan", 4 * MIN)))) await step("scan", () => scanNews(p));
    const closeMin = clock.is_open ? minutesUntil(clock.next_close) : 0;
    const entryWindow = clock.is_open && now.minutes >= 9 * 60 + 35 && closeMin > p.no_entries_last_minutes && now.date <= PILOT_END() && now.date >= PILOT_START();
    if (entryWindow && (opts.force === "entries" || (await due("entries", 3 * MIN)))) await step("entries", () => runEntries(p, rules.version, now));
    return { at: new Date().toISOString(), et: `${now.date} ${now.hm}`, market_open: clock.is_open, log };
  } finally {
    await setState("lock", 0).catch(() => null);
  }
}

const minutesUntil = (iso: string) => (Date.parse(iso) - Date.now()) / MIN;

// ---------- news scan: collect, store, analyse new items ----------
export async function scanNews(p: Rules) {
  const since = new Date(Date.now() - 18 * 3600e3).toISOString();
  const { items, status } = await collect(since);
  const ids = items.map((i) => i.id);
  const known = new Set<string>();
  if (ids.length) {
    const recent = await read("al_news", {}, "seen_at desc", 3000);
    for (const r of recent) known.add(r.id);
  }
  const fresh = items.filter((i) => !known.has(i.id));
  if (fresh.length) await insert("al_news", fresh.map((n) => ({ ...n, decision: "new" })));
  await setState("source_status", { at: new Date().toISOString(), ...status });
  return `${items.length} items (${fresh.length} new) · ${Object.entries(status).map(([k, v]) => `${k}: ${v}`).join(", ")}`;
}

type Call = {
  id: string; symbol: string; event_type: string; direction: "up" | "down" | "none"; materiality: number; confidence: number;
  already_priced: boolean; sector: string; thesis: string; risk: string; conflicts_with_instructions: string | null;
};

export async function analyse(batch: (NewsItem & { trust: number; body?: string })[], p: Rules): Promise<Call[]> {
  const prompt = `You are the overnight analyst for Anchorline Capital's news-driven US stock pilot (paper money). For each news item decide whether it is a SPECIFIC, NEW, company-level event likely to move THAT stock UP over the next 1–3 trading days. Long only: we never short.

Be strict. A trade without a good reason is worse than no trade. Say direction "none" for: routine filings (shareholder votes, bylaw changes, exhibits only, debt indentures), market commentary or "stocks to watch" lists, analyst chatter without a new fact, events already reflected in price, tiny companies, vague promotional releases. Say "down" for clearly negative events (we will simply avoid those).
Good "up" examples: earnings/guidance clearly above expectations, a large contract or partnership material to revenue, FDA approval, an agreed takeover AT A PREMIUM for the target, a big buyback, an index inclusion.

Committee instructions in force (follow them; if an item breaks one, fill conflicts_with_instructions):
${(p.custom_instructions || []).map((c) => "- " + c).join("\n") || "- none"}
Blocked sectors: ${p.blocked_sectors.join(", ") || "none"}.

Items (trust = how reliable this source has been for us, 0–1):
${batch.map((n) => `### id=${n.id} | source=${n.source} (trust ${n.trust.toFixed(2)}) | symbols=${n.symbols.join(",")} | published=${n.published_at}
${n.headline}
${(n.body || n.summary || "").slice(0, 1400)}`).join("\n\n")}

Return JSON: {"calls":[{"id":"<id>","symbol":"<the one ticker the event is about>","event_type":"earnings_beat|guidance_raise|contract|fda|m_and_a_target|buyback|index_inclusion|product|legal|negative|routine|commentary|other","direction":"up|down|none","materiality":0-1,"confidence":0-1,"already_priced":true|false,"sector":"<short>","thesis":"<2 sentences: the specific fact from the item and why it should lift the stock in 1-3 days>","risk":"<1 sentence: what could make this wrong>","conflicts_with_instructions":null|"<which instruction>"}]} — one entry per item.`;
  const j: any = await askJSON(prompt, `analyse ${batch.length} news items`);
  const calls: Call[] = Array.isArray(j) ? j : j?.calls || j?.items || [];
  return calls.filter((c) => c && c.id);
}

async function sourceTrust(): Promise<Record<string, number>> {
  const rows = await read("al_sources");
  return Object.fromEntries(rows.map((r: any) => [r.source, Number(r.trust)]));
}

// ---------- entries ----------
export async function runEntries(p: Rules, rulesVersion: number, now = et()) {
  if (!p.trading_enabled) return "trading paused by committee instruction";
  const openTrades = await read("al_trades", {}, "opened_at desc", 300);
  const todays = openTrades.filter((t: any) => et(new Date(t.opened_at)).date === now.date && t.status !== "cancelled");
  if (todays.length >= p.max_new_per_day) return `daily limit of ${p.max_new_per_day} new trades reached`;
  const held = new Set(openTrades.filter((t: any) => ["pending", "open", "closing"].includes(t.status)).map((t: any) => t.symbol));
  const tradedToday = new Set(todays.map((t: any) => t.symbol));

  const pending = (await read("al_news", { decision: "new" }, "published_at desc", 200)) as any[];
  if (!pending.length) return "no new news to analyse";
  const trust = await sourceTrust();
  const fresh: any[] = [];
  const skip = async (n: any, reason: string) => update("al_news", { decision: "skipped", decision_reason: reason }, { id: n.id });
  const seenSym = new Set<string>();
  for (const n of pending) {
    const sym = n.symbols?.[0];
    const age = (Date.now() - Date.parse(n.published_at)) / 3600e3;
    if (age > 20) { await skip(n, "Too old to act on (over 20 hours)."); continue; }
    if (p.allowed_sources?.length && !p.allowed_sources.includes(n.source)) { await skip(n, `Source ${n.source} not allowed by current rules.`); continue; }
    if (p.blocked_symbols.includes(sym)) { await skip(n, `${sym} is blocked by committee instruction.`); continue; }
    if (held.has(sym) || tradedToday.has(sym)) { await skip(n, `Already hold or traded ${sym} today.`); continue; }
    if ((trust[n.source] ?? 0.5) < 0.3) { await skip(n, `Source ${n.source} has lost our trust (${trust[n.source]?.toFixed(2)}).`); continue; }
    if (seenSym.has(sym)) { await skip(n, `Duplicate story for ${sym} in this batch.`); continue; }
    seenSym.add(sym);
    fresh.push({ ...n, trust: trust[n.source] ?? 0.5 });
    if (fresh.length >= 12) break;
  }
  if (!fresh.length) return "nothing new worth analysing";
  // give the model the filing text for 8-Ks (item numbers alone say little)
  for (const n of fresh.filter((x) => x.source === "sec_8k").slice(0, 5)) n.body = await secFilingText(n.url);

  const calls = await analyse(fresh, p);
  if (!calls.length) return "analyst model unavailable; will retry";
  const acct = await alpaca.account();
  const equity = Number(acct.equity);
  let cash = Number(acct.cash);
  const done: string[] = [];
  const byId = Object.fromEntries(fresh.map((n) => [n.id, n]));
  const ranked = calls.filter((c) => byId[c.id]).sort((a, b) => b.confidence * byId[b.id].trust - a.confidence * byId[a.id].trust);
  let slots = p.max_new_per_day - todays.length;

  for (const c of ranked) {
    const n = byId[c.id];
    const sym = (c.symbol || n.symbols[0] || "").toUpperCase();
    const analysis = { ...c, trust: n.trust };
    const reject = (reason: string) => update("al_news", { decision: "skipped", decision_reason: reason, analysis }, { id: n.id });
    if (c.direction !== "up") { await reject(c.direction === "down" ? `Negative event for ${sym}; long-only system stays out.` : `Not a tradable event (${c.event_type}).`); continue; }
    if (c.conflicts_with_instructions) { await reject(`Conflicts with committee instruction: ${c.conflicts_with_instructions}`); continue; }
    if (p.blocked_sectors.some((s) => (c.sector || "").toLowerCase().includes(s.toLowerCase()))) { await reject(`Sector ${c.sector} is blocked.`); continue; }
    if (c.already_priced) { await reject("Move already priced in."); continue; }
    if (c.materiality < 0.5) { await reject(`Event too small (materiality ${c.materiality}).`); continue; }
    if (c.confidence < p.min_confidence) { await reject(`Confidence ${c.confidence} below the ${p.min_confidence} bar.`); continue; }
    if (slots <= 0) { await update("al_news", { decision: "new", analysis }, { id: n.id }); continue; } // keep for later
    if (!n.symbols.includes(sym) || held.has(sym)) { await reject(`Ticker ${sym} not confirmed by the item or already held.`); continue; }

    const a = await alpaca.asset(sym);
    if (!a?.tradable) { await reject(`${sym} is not tradable on Alpaca.`); continue; }
    const linkProblem = await checkNewsLink(n.url, n.headline, n.summary || "", sym, a.name || "");
    if (linkProblem) { await reject(linkProblem); continue; }
    const snap = await alpaca.snapshot(sym);
    if (!snap?.price) { await reject(`No live price for ${sym}.`); continue; }
    if (snap.price < 5) { await reject(`Price $${snap.price} under $5 (penny-stock risk).`); continue; }
    const gap = snap.price / snap.prevClose - 1;
    if (gap > 0.12) { await reject(`Already up ${(gap * 100).toFixed(1)}% today; too late to chase.`); continue; }

    const rub: Rubric = await screen(sym, snap.price, p.min_market_cap_usd);
    if (rub.hardFail) { await reject(`Rubric: ${rub.hardFail}`); continue; }
    const blockedBy = p.blocked_sectors.find((s) => `${rub.sector || ""} ${rub.company || ""}`.toLowerCase().includes(s.toLowerCase().replace(/s$/, "").slice(0, 7)));
    if (blockedBy) { await reject(`Sector "${rub.sector}" falls under blocked sector "${blockedBy}".`); continue; }
    if (rub.score < p.min_rubric_score) { await reject(`Rubric score ${rub.score}% (${rub.passed}/${rub.applicable}) below ${p.min_rubric_score}%.`); continue; }

    // size: target % × source-trust factor × rubric factor, capped by the per-stock limit and the cash floor
    const trustF = Math.min(1.15, Math.max(0.5, n.trust / 0.65));
    const rubF = 0.6 + 0.4 * (rub.score / 100);
    let notional = equity * (p.target_position_pct / 100) * Math.min(1, trustF * rubF * (0.6 + 0.4 * c.confidence) / 0.85);
    notional = Math.min(notional, equity * (p.max_position_pct / 100) * 0.97, cash - equity * (p.min_cash_pct / 100));
    const qty = Math.floor(notional / snap.price);
    if (qty < 1) { await reject("Not enough free cash above the cash floor."); continue; }

    const sellBy = await sellByDate(now.date, p.max_hold_days);
    const [trade] = await insert("al_trades", {
      symbol: sym, status: "pending", qty, notional: qty * snap.price, entry_price: snap.price, news_id: n.id, source: n.source,
      headline: n.headline, news_url: n.url, event_type: c.event_type, confidence: c.confidence, rubric: rub, rubric_score: rub.score,
      thesis: `${c.thesis} Risk: ${c.risk}`, sell_by: sellBy, rules_version: rulesVersion, stop_pct: p.stop_pct, target_pct: p.target_pct,
    });
    try {
      const o = await alpaca.buy(sym, qty, `al-${trade.id}`);
      await update("al_trades", { buy_order_id: o.id }, { id: trade.id });
      await update("al_news", { decision: "traded", decision_reason: `Bought ${qty} ${sym}`, analysis }, { id: n.id });
      cash -= qty * snap.price;
      held.add(sym);
      slots--;
      done.push(`BUY ${qty} ${sym} @~$${snap.price.toFixed(2)} (${c.event_type}, conf ${c.confidence}, rubric ${rub.score}%)`);
      await logEvent("buy", { symbol: sym, qty, trade: trade.id, news: n.id });
    } catch (e: any) {
      await update("al_trades", { status: "cancelled", exit_reason: `Order rejected: ${String(e.message).slice(0, 200)}` }, { id: trade.id });
      await reject(`Order rejected by broker: ${String(e.message).slice(0, 120)}`);
    }
  }
  return done.length ? done.join("; ") : `analysed ${calls.length} items, no trade met every rule`;
}

// ---------- fills ----------
export async function syncOrders() {
  const live = (await read("al_trades", {}, "opened_at desc", 300)).filter((t: any) => t.status === "pending" || t.status === "closing");
  const out: string[] = [];
  for (const t of live) {
    if (t.status === "pending" && t.buy_order_id) {
      const o = await alpaca.order(t.buy_order_id);
      if (o.status === "filled") {
        await update("al_trades", { status: "open", entry_price: Number(o.filled_avg_price), qty: Number(o.filled_qty), notional: Number(o.filled_avg_price) * Number(o.filled_qty), opened_at: o.filled_at }, { id: t.id });
        out.push(`${t.symbol} filled @ ${o.filled_avg_price}`);
      } else if (["canceled", "expired", "rejected"].includes(o.status)) {
        const filled = Number(o.filled_qty || 0);
        if (filled > 0) await update("al_trades", { status: "open", qty: filled, entry_price: Number(o.filled_avg_price) }, { id: t.id });
        else await update("al_trades", { status: "cancelled", exit_reason: `Buy order ${o.status}` }, { id: t.id });
      }
    }
    if (t.status === "closing" && t.sell_order_id) {
      const o = await alpaca.order(t.sell_order_id);
      if (o.status === "filled") {
        const exit = Number(o.filled_avg_price);
        const pnl = (exit - Number(t.entry_price)) * Number(t.qty);
        const pnlPct = exit / Number(t.entry_price) - 1;
        await update("al_trades", { status: "closed", exit_price: exit, pnl, pnl_pct: pnlPct, closed_at: o.filled_at }, { id: t.id });
        const lesson = await learn({ ...t, pnl, pnl_pct: pnlPct });
        await update("al_trades", { lesson }, { id: t.id });
        out.push(`${t.symbol} sold @ ${exit} (${(pnlPct * 100).toFixed(2)}%)`);
      } else if (["canceled", "expired", "rejected"].includes(o.status)) {
        await update("al_trades", { status: "open", sell_order_id: null }, { id: t.id }); // exits will retry
      }
    }
  }
  return out.join("; ");
}

// After every closed trade the source that led to it is re-scored: trust = (prior·k + wins) / (k + trades).
// k = 4, so one trade moves trust a little and a run of losers moves it a lot; below 0.30 the source
// can no longer open trades.
export async function learn(t: any) {
  const [s] = await read("al_sources", { source: t.source });
  if (!s) return "";
  const win = t.pnl_pct > 0.001;
  const wins = s.wins + (win ? 1 : 0), losses = s.losses + (win ? 0 : 1), trades = s.trades + 1;
  const k = 4;
  const trust = Math.round(((Number(s.prior) * k + wins) / (k + trades)) * 1000) / 1000;
  await update("al_sources", { wins, losses, trades, trust, updated_at: new Date().toISOString() }, { source: t.source });
  return `${win ? "Win" : "Loss"} (${(t.pnl_pct * 100).toFixed(2)}%, exit: ${t.exit_reason}). ${s.label} trust ${Number(s.trust).toFixed(2)} → ${trust.toFixed(2)} (${wins}W/${losses}L).`;
}

// ---------- exits ----------
export async function runExits(p: Rules, now = et()) {
  const [pos, all] = await Promise.all([alpaca.positions(), read("al_trades", {}, "opened_at desc", 400)]);
  const trades = all.filter((t: any) => ["open", "pending", "closing"].includes(t.status));
  const out: string[] = [];
  const tradeBySym: Record<string, any> = Object.fromEntries(trades.map((t: any) => [t.symbol, t]));
  const acct = await alpaca.account();
  const equity = Number(acct.equity);
  const lateDay = now.minutes >= 15 * 60 + 45;
  for (const ps of pos) {
    const t = tradeBySym[ps.symbol];
    if (t && t.status !== "open") continue; // buy not filled yet, or a sell already working
    const ch = Number(ps.unrealized_plpc);
    let reason = "";
    if (p.liquidate_now) reason = "Committee instruction: sell everything";
    else if (!t) reason = lateDay || now.date >= PILOT_END() ? "Position without a trade record: closed for safety" : "";
    else if (ch <= -Number(t.stop_pct ?? p.stop_pct) / 100) reason = `Stop-loss: down ${(ch * 100).toFixed(2)}%`;
    else if (ch >= Number(t.target_pct ?? p.target_pct) / 100) reason = `Take-profit: up ${(ch * 100).toFixed(2)}%`;
    else if (t.sell_by < now.date) reason = `Holding limit passed (sell-by ${t.sell_by})`;
    else if (t.sell_by === now.date && lateDay) reason = `Holding limit: last allowed day (${t.sell_by})`;
    else if (now.date >= PILOT_END() && lateDay) reason = "Pilot ends today: closing all positions";
    if (!reason) {
      // per-stock cap: trim if a winner has grown past the limit
      const val = Number(ps.market_value);
      if (val > equity * (p.max_position_pct / 100) * 1.0) {
        const excess = Math.ceil((val - equity * (p.max_position_pct / 100) * 0.95) / Number(ps.current_price));
        if (excess > 0 && excess < Number(ps.qty)) {
          await alpaca.sell(ps.symbol, excess, `al-trim-${ps.symbol}-${Date.now()}`);
          out.push(`TRIM ${excess} ${ps.symbol} (over ${p.max_position_pct}% cap)`);
          if (t) await update("al_trades", { qty: Number(t.qty) - excess }, { id: t.id });
          await logEvent("trim", { symbol: ps.symbol, qty: excess });
        }
      }
      continue;
    }
    await alpaca.cancelOpenOrders(ps.symbol);
    const o = await alpaca.sell(ps.symbol, Number(ps.qty), `al-exit-${t?.id || ps.symbol}-${Date.now()}`.slice(0, 48));
    if (t) await update("al_trades", { status: "closing", sell_order_id: o.id, exit_reason: reason }, { id: t.id });
    out.push(`SELL ${ps.qty} ${ps.symbol}: ${reason}`);
    await logEvent("sell", { symbol: ps.symbol, reason });
  }
  if (p.liquidate_now && !pos.length) {
    const { saveRules, currentRules: cr } = await import("./rules");
    const r = await cr();
    await saveRules({ ...r.params, liquidate_now: false }, "Liquidation done; one-shot instruction cleared.", null);
  }
  return out.join("; ");
}

export async function snapshot() {
  const a = await alpaca.account();
  await insert("al_snapshots", { equity: Number(a.equity), cash: Number(a.cash), long_value: Number(a.long_market_value), positions: (await alpaca.positions()).length });
  return `equity $${Number(a.equity).toFixed(2)}`;
}
