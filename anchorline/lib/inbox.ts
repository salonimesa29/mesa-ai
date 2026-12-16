// Reads the system's inbox and acts on it.
// Only Karthik's address (KARTHIK_EMAIL) can change the pilot's rules. A change becomes a new rules
// version immediately and Karthik gets a reply restating exactly what the system understood.
// Questions get an answer from live portfolio data; anything else is logged. Mail from other senders
// never changes anything (it could be anyone, including someone pretending to be the owner).
import * as alpaca from "./alpaca";
import { insert, read, logEvent } from "./db";
import { askJSON } from "./llm";
import { KARTHIK, SYSTEM_EMAIL, inboundBody, listInbound, send } from "./mail";
import { clamp, currentRules, describeRules, saveRules, type Rules } from "./rules";
import { appUrl, sendReport } from "./report";
import { esc } from "./html";

type Reading = {
  kind: "rule_change" | "question" | "report_request" | "pause" | "resume" | "liquidate" | "other" | "spam";
  patch?: Partial<Rules>;
  add_instructions?: string[];
  remove_instructions?: string[];
  understood: string;
  answer?: string;
};

export async function handleInbox() {
  const mails = await listInbound(30);
  if (!mails.length) return "";
  const known = new Set((await read("al_emails", { direction: "in" }, "at desc", 500)).map((e: any) => e.id));
  const fresh = mails.filter((m) => !known.has(m.id) && m.from !== SYSTEM_EMAIL().toLowerCase()).reverse(); // oldest first
  const out: string[] = [];
  for (const m of fresh.slice(0, 3)) {
    const text = await inboundBody(m.id);
    const authorized = m.from === KARTHIK();
    const sameOrg = /@(pg27\.)?mesaschool\.co$/i.test(m.from);
    const rules = await currentRules();
    const reading = await read_(m.from, m.subject, text, rules.params, authorized);
    if (!reading) { out.push(`could not read ${m.id} yet (model busy), will retry`); continue; }
    let action = "logged";

    if (["rule_change", "pause", "resume", "liquidate"].includes(reading.kind) && !authorized) {
      action = "refused: sender may not change rules";
      if (sameOrg) await reply(m, `Thank you. Changes to the pilot's conditions are only accepted from the investment head's address (${KARTHIK()}), so nothing has been changed. Your message has been recorded.`);
    } else if (["rule_change", "pause", "resume", "liquidate"].includes(reading.kind)) {
      const next: Rules = { ...rules.params, ...(reading.patch || {}) };
      if (reading.kind === "pause") next.trading_enabled = false;
      if (reading.kind === "resume") next.trading_enabled = true;
      if (reading.kind === "liquidate") next.liquidate_now = true;
      const rm = new Set((reading.remove_instructions || []).map((s) => s.toLowerCase()));
      next.custom_instructions = [...(rules.params.custom_instructions || []).filter((c) => !rm.has(c.toLowerCase())), ...(reading.add_instructions || [])];
      const saved = await saveRules(clamp(next), reading.understood, m.id);
      action = `rules v${saved.version}: ${reading.understood}`;
      const lines = describeRules(saved.params);
      await reply(m, `Received and applied from ${new Date().toUTCString()} (rules version ${saved.version}).

What I understood: ${reading.understood}

The rules now in force:
${lines.map((l) => "• " + l).join("\n")}

Open positions are managed under the new rules from the next check (every minute while the market is open). If I have misread you, reply to this email and I will correct it.`);
      await logEvent("rules_changed", { version: saved.version, email: m.id, understood: reading.understood });
    } else if (reading.kind === "report_request" && (authorized || sameOrg)) {
      await sendReport({ to: [m.from], subjectPrefix: "On request: " });
      action = "sent report on request";
    } else if (reading.kind === "question" && (authorized || sameOrg)) {
      await reply(m, reading.answer || "Thanks: noted. The full record is on the dashboard.");
      action = "answered question";
    } else if (authorized) {
      await reply(m, `Thank you, noted. ${reading.understood ? `I read this as: ${reading.understood}. ` : ""}No change to the pilot's rules was needed. Dashboard: ${appUrl()}/karthik`);
      action = "acknowledged";
    }
    await insert("al_emails", { id: m.id, direction: "in", from_addr: m.from, to_addr: SYSTEM_EMAIL(), subject: m.subject, body: text, at: m.at, kind: reading.kind, action, handled: true });
    out.push(`${m.from}: ${reading.kind} → ${action}`);
  }
  return out.join("; ");
}

async function reply(m: { from: string; subject: string; messageId: string }, body: string) {
  const subject = /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject || "your message"}`;
  const text = `${body}\n\n— Anchorline Pilot (automated trading system, paper account)\nDashboard: ${appUrl()}/karthik`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1d2a24;white-space:pre-wrap">${esc(body)}</div>
<p style="font-family:Arial,sans-serif;font-size:12px;color:#6b7280">— Anchorline Pilot (automated trading system, paper account) · <a href="${appUrl()}/karthik">Dashboard</a></p>`;
  return send({ to: [m.from], subject, text, html, inReplyTo: m.messageId, kind: "reply" });
}

async function read_(from: string, subject: string, text: string, rules: Rules, authorized: boolean): Promise<Reading | null> {
  let context = "";
  try {
    const [a, pos, trades] = await Promise.all([alpaca.account(), alpaca.positions(), read("al_trades", {}, "opened_at desc", 40)]);
    context = `Account: equity $${Number(a.equity).toFixed(2)}, cash $${Number(a.cash).toFixed(2)} (start $100,000).
Open positions: ${pos.map((p) => `${p.symbol} ${p.qty} sh, ${(Number(p.unrealized_plpc) * 100).toFixed(2)}%`).join("; ") || "none"}.
Recent trades: ${trades.slice(0, 25).map((t: any) => `${t.symbol} ${t.status}${t.pnl_pct != null ? ` ${(t.pnl_pct * 100).toFixed(2)}%` : ""} (${t.event_type}; ${t.exit_reason || ""})`).join("; ") || "none yet"}.`;
  } catch {}
  const prompt = `You run the inbox of Anchorline Capital's autonomous news-driven paper-trading pilot (US stocks, $100k paper account at Alpaca). Read this email and decide what it asks.

From: ${from} ${authorized ? "(Karthik, the investment head: may change the pilot's conditions)" : "(NOT authorised to change the pilot's conditions)"}
Subject: ${subject}
Body:
"""${text.slice(0, 4000)}"""

Current rules (JSON): ${JSON.stringify(rules)}
Live data: ${context}

Kinds: "rule_change" (any change to how the pilot must trade or report from now on), "pause" (stop opening new trades), "resume", "liquidate" (sell everything now), "report_request" (wants the report now), "question" (asks something; write the answer from the live data, plainly, max 150 words, no invented numbers), "other" (FYI / thanks), "spam".
For rule_change: map what you can onto these keys in "patch": max_position_pct, target_position_pct (keep ≤ max), min_cash_pct, max_hold_days, max_new_per_day, stop_pct, target_pct, min_confidence, min_rubric_score, min_market_cap_usd, blocked_symbols (array; include existing ones you keep), blocked_sectors (array), allowed_sources (subset of sec_8k, benzinga, prnewswire), trading_enabled, report_time_et ("HH:MM" Eastern, before 09:30), extra_report_recipients (array of emails). Anything that does not fit a key goes in add_instructions as one short imperative sentence the trading analyst must obey (e.g. "Only trade companies with market cap above $50B"). If the email cancels an earlier instruction, list that instruction's exact text in remove_instructions.
"understood": one or two sentences restating precisely what will change and from when.

Return JSON: {"kind":"...","patch":{...},"add_instructions":[...],"remove_instructions":[...],"understood":"...","answer":"..."}`;
  return askJSON<Reading>(prompt, "read inbound email");
}
