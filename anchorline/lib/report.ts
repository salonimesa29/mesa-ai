// The evening report (sent at 09:00 US Eastern = 19:30 IST, before the 09:30 ET open) on every
// trading day of the pilot, plus one final wrap-up after the pilot ends. It says what was bought and
// sold since the last report and why (with the news link), what happened to earlier trades, what is
// still open and when it must be sold, the rules in force, and the running cost. On a quiet day it
// says nothing was done and why.
import * as alpaca from "./alpaca";
import { insert, read, upsert, getState, setState } from "./db";
import { KARTHIK, send } from "./mail";
import { currentRules, describeRules } from "./rules";
import { et, isTradingDay, PILOT_END, PILOT_START } from "./time";
import { esc, money, pctf } from "./html";
import { START_CAPITAL } from "./families";

export const appUrl = () => (process.env.APP_URL || "https://anchorline-pilot-delta.vercel.app").replace(/\/$/, "");

export async function maybeSendReport(force = false) {
  const now = et();
  const rules = (await currentRules()).params;
  if (force) return (await sendReport({})).summary;
  if (now.date > PILOT_END()) {
    if (now.minutes < 9 * 60) return "";
    if (await getState("final_report_sent")) return "";
    const r = await sendReport({ final: true });
    if (r.ok) await setState("final_report_sent", new Date().toISOString());
    return r.summary;
  }
  if (now.date < PILOT_START() || !(await isTradingDay(now.date))) return "";
  if (now.hm < rules.report_time_et || now.minutes > 12 * 60) return "";
  const done = await read("al_reports", { day: now.date });
  if (done.length) return "";
  const r = await sendReport({});
  return r.summary;
}

export async function sendReport(opts: { final?: boolean; to?: string[]; subjectPrefix?: string }) {
  const now = et();
  const rulesRow = await currentRules();
  const rules = rulesRow.params;
  const prev = (await read("al_reports", {}, "day desc", 5)).filter((r: any) => r.day !== now.date)[0];
  const since = prev?.sent_at ? Date.parse(prev.sent_at) : Date.parse(`${PILOT_START()}T00:00:00Z`);
  const [acct, pos, trades, newsRows, costs, emails, ruleRows, spy] = await Promise.all([
    alpaca.account(), alpaca.positions(), read("al_trades", {}, "opened_at desc", 500),
    read("al_news", {}, "seen_at desc", 3000), read("al_costs", {}, "at desc", 5000),
    read("al_emails", { direction: "in" }, "at desc", 50), read("al_rules", {}, "version desc", 20), alpaca.spyChangeSince(PILOT_START()),
  ]);
  const equity = Number(acct.equity), cash = Number(acct.cash);
  const total = equity / START_CAPITAL - 1;
  const dayCh = Number(acct.last_equity) ? equity / Number(acct.last_equity) - 1 : 0;
  const live = trades.filter((t: any) => t.status !== "cancelled");
  const bought = live.filter((t: any) => Date.parse(t.opened_at) >= since);
  const sold = live.filter((t: any) => t.status === "closed" && Date.parse(t.closed_at) >= since);
  const closedAll = live.filter((t: any) => t.status === "closed");
  const wins = closedAll.filter((t: any) => t.pnl > 0).length;
  const realized = closedAll.reduce((s: number, t: any) => s + Number(t.pnl || 0), 0);
  const posBySym: Record<string, any> = Object.fromEntries(pos.map((p) => [p.symbol, p]));
  const openT = live.filter((t: any) => ["open", "pending", "closing"].includes(t.status));
  const screened = newsRows.filter((n: any) => Date.parse(n.seen_at) >= since);
  const skipped = screened.filter((n: any) => n.decision === "skipped");
  const reasons: Record<string, number> = {};
  for (const n of skipped) {
    const k = String(n.decision_reason || "other").replace(/\b[A-Z]{1,5}\b/g, "…").replace(/[\d.]+%?/g, "#").slice(0, 70);
    reasons[k] = (reasons[k] || 0) + 1;
  }
  const topReasons = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const costSince = costs.filter((c: any) => Date.parse(c.at) >= since).reduce((s: number, c: any) => s + Number(c.usd), 0);
  const costAll = costs.reduce((s: number, c: any) => s + Number(c.usd), 0);
  const newRules = ruleRows.filter((r: any) => Date.parse(r.created_at) >= since && r.version > 1);
  const url = appUrl();
  const quiet = !bought.length && !sold.length;
  const title = opts.final ? "Final pilot report" : `Evening report, ${now.date}`;
  const subject = `${opts.subjectPrefix || ""}Anchorline pilot · ${title} · ${money(equity)} (${pctf(total)})`;

  const tradeLine = (t: any) =>
    `${t.symbol}: ${t.qty} sh @ ${money(Number(t.entry_price))} · ${t.event_type} · source ${t.source}\n   Why: ${t.thesis}\n   News: ${t.news_url}\n   Record: ${url}/trade/${t.id}`;
  const soldLine = (t: any) => `${t.symbol}: ${pctf(Number(t.pnl_pct))} (${money(Number(t.pnl))}) · ${t.exit_reason}${t.lesson ? `\n   Learned: ${t.lesson}` : ""}\n   Record: ${url}/trade/${t.id}`;

  const text = [
    `${title} — Anchorline Capital news-driven pilot (paper account)`,
    ``,
    `Portfolio: ${money(equity)} (${pctf(total)} since start; S&P 500 ${pctf(spy)} over the same days). Last session ${pctf(dayCh)}. Cash ${money(cash)} (${((cash / equity) * 100).toFixed(1)}%).`,
    `Completed trades so far: ${closedAll.length} (${wins} winners), realised P&L ${money(realized)}. Open: ${openT.length}.`,
    ``,
    quiet
      ? `NOTHING BOUGHT OR SOLD since the last report. Why: ${screened.length} news items screened; none met every rule.${topReasons.length ? " Main reasons: " + topReasons.map(([r, n]) => `${r} (${n})`).join("; ") + "." : ""} A trade without a good reason is worse than no trade.`
      : "",
    bought.length ? `BOUGHT (${bought.length}):\n${bought.map(tradeLine).join("\n")}` : "",
    sold.length ? `\nSOLD (${sold.length}):\n${sold.map(soldLine).join("\n")}` : "",
    openT.length ? `\nSTILL OPEN:\n${openT.map((t: any) => `${t.symbol}: ${pctf(Number(posBySym[t.symbol]?.unrealized_plpc ?? 0))} · must be sold by ${t.sell_by}`).join("\n")}` : "",
    newRules.length ? `\nRULE CHANGES APPLIED: ${newRules.map((r: any) => `v${r.version}: ${r.summary}`).join(" | ")}` : "",
    emails.filter((e: any) => Date.parse(e.at) >= since).length ? `\nEMAILS HANDLED: ${emails.filter((e: any) => Date.parse(e.at) >= since).map((e: any) => `"${e.subject}" from ${e.from_addr} → ${e.action}`).join("; ")}` : "",
    ``,
    `Rules in force (v${rulesRow.version}):\n${describeRules(rules).map((l) => "• " + l).join("\n")}`,
    ``,
    `Running cost since last report: ${money(costSince, 4)} in AI calls (list price); ${money(costAll, 4)} for the whole pilot. Hosting, database, email and broker are on free tiers ($0).`,
    ``,
    `Full dashboard: ${url}/karthik · Owner summary: ${url}/owner · Family view: ${url}/family`,
    `This is a paper-trading learning exercise; nothing here is investment advice.`,
  ].filter((l) => l !== "").join("\n");

  const td = "padding:6px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-size:13px";
  const card = (label: string, value: string, sub = "") =>
    `<td style="padding:10px 12px;background:#f4f7f5;border-radius:8px"><div style="font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em">${label}</div><div style="font-size:18px;font-weight:700;color:#14352c">${value}</div><div style="font-size:11px;color:#6b7280">${sub}</div></td>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2a24;max-width:760px">
<h2 style="margin:0 0 4px;color:#14352c">${esc(title)}</h2>
<div style="color:#6b7280;font-size:12px;margin-bottom:14px">Anchorline Capital · autonomous news-driven pilot · Alpaca paper account · sent ${esc(new Date().toUTCString())}</div>
<table cellspacing="6" style="width:100%"><tr>
${card("Portfolio", money(equity), `${pctf(total)} since $100k start`)}
${card("vs S&P 500", pctf(spy), "same period")}
${card("Last session", pctf(dayCh), "")}
${card("Cash", money(cash), `${((cash / equity) * 100).toFixed(1)}% of portfolio`)}
${card("Completed trades", String(closedAll.length), `${wins} winners · ${money(realized)}`)}
</tr></table>
${quiet ? `<div style="margin:14px 0;padding:12px;border-left:4px solid #e2b65b;background:#fbf6e9;font-size:14px"><b>Nothing was bought or sold since the last report.</b> ${screened.length} news items were screened and none met every rule.${topReasons.length ? `<br><span style="font-size:13px;color:#555">Main reasons: ${topReasons.map(([r, n]) => `${esc(r)} (${n})`).join("; ")}.</span>` : ""}<br><span style="font-size:13px;color:#555">The committee's rule: a trade without a good reason is worse than no trade.</span></div>` : ""}
${bought.length ? `<h3 style="color:#14352c;margin:18px 0 6px">Bought (${bought.length})</h3><table style="border-collapse:collapse;width:100%"><tr style="background:#14352c;color:#fff;font-size:12px"><th style="${td};text-align:left">Stock</th><th style="${td};text-align:left">Why (the news)</th><th style="${td};text-align:left">Rubric</th></tr>
${bought.map((t: any) => `<tr><td style="${td}"><b>${esc(t.symbol)}</b><br>${t.qty} sh @ ${money(Number(t.entry_price))}<br><span style="color:#6b7280">${esc(t.status)}</span></td><td style="${td}">${esc(t.thesis)}<br><a href="${esc(t.news_url)}">${esc(t.headline)}</a> <span style="color:#6b7280">(${esc(t.source)})</span><br><a href="${url}/trade/${t.id}">Full trade record →</a></td><td style="${td}">${t.rubric_score}%<br><span style="color:#6b7280">${t.rubric?.passed}/${t.rubric?.applicable} checks</span></td></tr>`).join("")}</table>` : ""}
${sold.length ? `<h3 style="color:#14352c;margin:18px 0 6px">Sold (${sold.length})</h3><table style="border-collapse:collapse;width:100%">${sold.map((t: any) => `<tr><td style="${td}"><b>${esc(t.symbol)}</b></td><td style="${td};color:${Number(t.pnl) >= 0 ? "#15803d" : "#b91c1c"}"><b>${pctf(Number(t.pnl_pct))}</b><br>${money(Number(t.pnl))}</td><td style="${td}">${esc(t.exit_reason)}${t.lesson ? `<br><span style="color:#6b7280">Learned: ${esc(t.lesson)}</span>` : ""}<br><a href="${url}/trade/${t.id}">Trade record →</a></td></tr>`).join("")}</table>` : ""}
${openT.length ? `<h3 style="color:#14352c;margin:18px 0 6px">Still open</h3><table style="border-collapse:collapse;width:100%">${openT.map((t: any) => `<tr><td style="${td}"><b>${esc(t.symbol)}</b></td><td style="${td}">${pctf(Number(posBySym[t.symbol]?.unrealized_plpc ?? 0))}</td><td style="${td}">must be sold by ${esc(t.sell_by)}</td><td style="${td}"><a href="${url}/trade/${t.id}">record</a></td></tr>`).join("")}</table>` : ""}
${newRules.length ? `<h3 style="color:#14352c;margin:18px 0 6px">Rule changes applied</h3><ul style="font-size:13px">${newRules.map((r: any) => `<li>v${r.version} (${esc(new Date(r.created_at).toUTCString())}): ${esc(r.summary)}</li>`).join("")}</ul>` : ""}
<h3 style="color:#14352c;margin:18px 0 6px">Rules in force (v${rulesRow.version})</h3>
<ul style="font-size:13px;margin-top:0">${describeRules(rules).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
<p style="font-size:13px">Running cost since the last report: <b>${money(costSince, 4)}</b> in AI calls at list price (${money(costAll, 4)} for the pilot so far). Hosting, database, email and broker run on free tiers ($0).</p>
<p style="font-size:14px"><a href="${url}/karthik" style="background:#14352c;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none">Open the full dashboard</a> &nbsp; <a href="${url}/owner">Owner summary</a> · <a href="${url}/family">Family view</a></p>
<p style="font-size:11px;color:#9ca3af">Paper-trading learning exercise; nothing here is investment advice. Reply to this email to change the pilot's conditions.</p></div>`;

  const to = opts.to || [KARTHIK(), ...(rules.extra_report_recipients || [])];
  const r = await send({ to, subject, html, text, kind: opts.final ? "final_report" : "daily_report" });
  if (r.ok && !opts.to) await upsert("al_reports", { day: now.date, sent_at: new Date().toISOString(), subject, body: text, message_id: r.id });
  return { ok: r.ok, summary: r.ok ? `sent "${subject}" to ${to.join(", ")}` : `report send FAILED: ${r.error}` };
}
void insert;
