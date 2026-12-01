// The outreach engine: launch a campaign from a validated roster, handle each creator reply,
// run the clock (reminder → no response → 2-hour wrap-up), and send the manager her emails.
import { insert, logEvent, read, update, upsert } from "./db";
import { deliver, mailMode, replyAddress } from "./mailer";
import { decide, offerOf } from "./policy";
import { readReply } from "./reader";
import type { ParsedRoster } from "./roster";
import * as T from "./templates";
import { OPEN, TERMINAL, type Campaign, type Invitation, type Status } from "./types";

export const TIMERS = {
  reminderMin: Number(process.env.REMINDER_AFTER_MIN || 30), // silence before the one reminder
  closeMin: Number(process.env.NO_RESPONSE_AFTER_MIN || 30), // silence after the reminder before NO_RESPONSE
  slaMin: Number(process.env.SLA_CLOSE_MIN || 110), // hard stop so the summary lands inside 2 hours
};

export const vnow = (c: Pick<Campaign, "time_shift_min">) => new Date(Date.now() + (c.time_shift_min || 0) * 60000);
const minutesSince = (iso: string | null, now: Date) => (iso ? (now.getTime() - new Date(iso).getTime()) / 60000 : 0);

async function getCampaign(id: string) {
  const [c] = await read<Campaign>("gl_campaigns", { id });
  if (!c) throw new Error("campaign not found");
  return c;
}

// ---- outbound -----------------------------------------------------------------------------------
async function sendToCreator(c: Campaign, inv: Invitation, kind: string, mail: T.Mail) {
  if (inv.opted_out) throw new Error("guardrail: creator opted out"); // never email an opted-out creator
  if (!mail.subject.startsWith(`[${inv.invite_id}]`)) throw new Error("guardrail: subject must start with invite ID");
  const res = await deliver({ to: inv.creator_email, subject: mail.subject, body: mail.body, replyTo: replyAddress(c.id, inv.invite_id) });
  await insert("gl_messages", { campaign_id: c.id, invitation_id: inv.id, direction: "out", kind, to_addr: inv.creator_email, from_addr: "glowleaf", subject: mail.subject, body: mail.body, delivered: res.delivered, delivery_note: res.note, created_at: vnow(c).toISOString() });
  await logEvent(c.id, inv.id, "system", "email_sent", { kind, subject: mail.subject, delivered: res.delivered, note: res.note });
}

async function sendToManager(c: Campaign, to: string, kind: string, mail: T.Mail, invitationId: string | null = null) {
  const res = await deliver({ to, subject: mail.subject, body: mail.body });
  await insert("gl_messages", { campaign_id: c.id, invitation_id: invitationId, direction: "out", kind, to_addr: to, from_addr: "glowleaf", subject: mail.subject, body: mail.body, delivered: res.delivered, delivery_note: res.note, created_at: vnow(c).toISOString() });
  await logEvent(c.id, invitationId, "system", "manager_email", { kind, subject: mail.subject, to, delivered: res.delivered });
}

// Optimistic claim: only proceed if nobody changed the row since we read it (stops double sends
// when the cron tick and a reply land at the same moment).
async function claim(inv: Invitation, set: Partial<Invitation>, now: Date): Promise<Invitation | null> {
  const rows = await update("gl_invitations", { ...set, updated_at: now.toISOString() }, { id: inv.id, updated_at: inv.updated_at });
  return rows[0] ?? null;
}

async function suppress(inv: Invitation) {
  await upsert("gl_suppressions", { email: inv.creator_email.trim().toLowerCase(), creator_id: inv.creator_id, source_invitation: inv.id, at: new Date().toISOString() });
}

// ---- launch -------------------------------------------------------------------------------------
export async function launch(roster: ParsedRoster, fileName: string) {
  if (!roster.ok) {
    const [c] = await insert("gl_campaigns", { name: roster.campaignName || fileName, file_name: fileName, manager_emails: roster.managerEmails, status: "rejected", errors: roster.issues });
    const mail = T.rejected(fileName, roster.issues);
    for (const m of roster.managerEmails) await sendToManager(c, m, "validation", mail);
    await logEvent(c.id, null, "system", "roster_rejected", { errors: roster.issues.filter((i) => i.level === "error").length, notified: roster.managerEmails });
    return { campaign: c as Campaign, rejected: true };
  }

  // keep the roster on file; never overwrite a creator's do-not-contact flag
  await upsert("gl_creators", roster.creators.map((c) => ({ ...c, updated_at: new Date().toISOString() })));
  // opt-outs are remembered by email address (creator IDs get reused across rosters)
  const dnc = new Set((await read<any>("gl_suppressions", {}, undefined, 5000)).map((s) => String(s.email).toLowerCase()));
  const [c]: Campaign[] = await insert("gl_campaigns", { name: roster.campaignName, file_name: fileName, manager_emails: roster.managerEmails, status: "running", errors: roster.issues });
  const byId = new Map(roster.creators.map((x) => [x.creator_id, x]));
  const now = vnow(c).toISOString();
  const rows = roster.invitations.map((i) => {
    const cr = byId.get(i.creator_id)!;
    const blocked = dnc.has(cr.email.trim().toLowerCase());
    return {
      campaign_id: c.id,
      ...i,
      creator_name: cr.name,
      creator_email: cr.email,
      niche: cr.niche,
      standard_fee: cr.standard_fee,
      max_fee: cr.max_fee,
      current_offer: cr.standard_fee,
      status: blocked ? "DECLINED" : "INVITED",
      opted_out: blocked,
      outcome_note: blocked ? "On the do-not-contact list from an earlier campaign — not emailed" : null,
      awaiting_since: blocked ? null : now,
      updated_at: now,
    };
  });
  const invs: Invitation[] = await insert("gl_invitations", rows);
  await logEvent(c.id, null, "system", "campaign_launched", { invitations: invs.length, file: fileName, skipped_dnc: invs.filter((i) => i.opted_out).map((i) => i.invite_id) });
  // send in small parallel batches so a 15-creator roster goes out in seconds
  for (let k = 0; k < invs.length; k += 2) {
    await Promise.all(
      invs.slice(k, k + 2).map((inv) =>
        inv.opted_out
          ? logEvent(c.id, inv.id, "policy", "skipped_dnc", { rule: "Creator previously asked not to be emailed → not contacted" })
          : sendToCreator(c, inv, "invite", T.invite(inv)),
      ),
    );
  }
  await maybeFinish(c.id);
  return { campaign: c, rejected: false };
}

// ---- inbound ------------------------------------------------------------------------------------
export async function receiveReply(invitationId: string, text: string, via: "email" | "simulator", externalId?: string) {
  const [inv] = await read<Invitation>("gl_invitations", { id: invitationId });
  if (!inv) throw new Error("invitation not found");
  const c = await getCampaign(inv.campaign_id);
  const now = vnow(c);
  const subject = `[${inv.invite_id}] Re: ${inv.campaign} with Glowleaf`;
  try {
    await insert("gl_messages", { campaign_id: c.id, invitation_id: inv.id, direction: "in", kind: "reply", from_addr: inv.creator_email, to_addr: "glowleaf", subject, body: text, delivered: true, delivery_note: via, external_id: externalId ?? null, created_at: now.toISOString() });
  } catch (e: any) {
    if (externalId && /duplicate|unique/i.test(e.message)) return { skipped: "duplicate" }; // idempotent inbox
    throw e;
  }

  return handle(c, inv, text, now);
}

async function handle(c: Campaign, inv: Invitation, text: string, now: Date, retried = false): Promise<any> {
  const lastAsk = inv.status === "CLARIFYING" ? "asked for a clear yes/no" : inv.status === "COUNTERED" ? `offered ₹${offerOf(inv)} and asked for a yes` : `invited them at ₹${inv.standard_fee}`;
  const reading = await readReply(text, { currentOffer: offerOf(inv), deliverables: inv.deliverables, campaign: inv.campaign, lastAsk });
  await logEvent(c.id, inv.id, reading.source === "llm" ? "llm" : "rules", "reply_read", reading);

  // Replies after the thread is closed: honour an opt-out, otherwise just record it.
  if (TERMINAL.includes(inv.status)) {
    if (reading.intent === "opt_out" && !inv.opted_out) {
      await update("gl_invitations", { opted_out: true }, { id: inv.id });
      await suppress(inv);
    }
    await logEvent(c.id, inv.id, "policy", "late_reply", { rule: `Thread already ${inv.status} → recorded, no automatic reply`, intent: reading.intent });
    return { status: inv.status, late: true };
  }

  const d = decide(inv, reading);
  const after = await claim(inv, { status: d.status, ...d.set, awaiting_since: TERMINAL.includes(d.status) ? null : now.toISOString() } as any, now);
  if (!after) {
    // the row changed underneath us (e.g. a cron tick): re-read and decide again, once
    const [fresh] = await read<Invitation>("gl_invitations", { id: inv.id });
    if (retried || !fresh) throw new Error("invitation busy, try again");
    return handle(c, fresh, text, now, true);
  }
  await logEvent(c.id, inv.id, "policy", "decision", { from: inv.status, to: d.status, rule: d.rule, reply: d.reply, fee: after.agreed_fee ?? after.current_offer });

  if (after.opted_out) await suppress(inv);
  if (d.reply) await sendToCreator(c, after, d.reply, T.reply(d.reply, after));
  if (d.escalate) await sendToManager(c, after.manager_email, "escalation", T.escalation(after, d.escalate, text), after.id);
  await maybeFinish(c.id);
  return { status: d.status, rule: d.rule, reading };
}

// ---- clock --------------------------------------------------------------------------------------
export async function tick(campaignId: string) {
  const c = await getCampaign(campaignId);
  if (c.status !== "running") return { campaign: c.id, actions: [] as string[] };
  const now = vnow(c);
  const age = minutesSince(c.created_at, now);
  const invs = await read<Invitation>("gl_invitations", { campaign_id: c.id });
  const actions: string[] = [];
  for (const inv of invs.filter((i) => OPEN.includes(i.status))) {
    const quiet = minutesSince(inv.awaiting_since, now);
    if (age >= TIMERS.slaMin) {
      // hard stop: the manager hears back inside two hours, whatever is still open
      if (await claim(inv, { status: "NO_RESPONSE", awaiting_since: null, outcome_note: `Still waiting at the ${TIMERS.slaMin}-minute cut-off` } as any, now)) {
        await logEvent(c.id, inv.id, "clock", "decision", { from: inv.status, to: "NO_RESPONSE", rule: `Two-hour window closing (${Math.round(age)} min) → close as no response` });
        actions.push(`${inv.invite_id}: sla close`);
      }
      continue;
    }
    if (quiet < (inv.reminder_sent ? TIMERS.closeMin : TIMERS.reminderMin)) continue;
    if (!inv.reminder_sent) {
      const after = await claim(inv, { reminder_sent: true, awaiting_since: now.toISOString() }, now);
      if (!after) continue;
      const lastKind = inv.status === "CLARIFYING" ? "clarify" : inv.status === "COUNTERED" ? (inv.max_offered ? "counter_max" : "offer_asked") : "invite";
      await logEvent(c.id, inv.id, "clock", "decision", { from: inv.status, to: inv.status, rule: `No reply for ${Math.round(quiet)} min → send the one reminder` });
      await sendToCreator(c, after, "reminder", T.reminder(after, lastKind));
      actions.push(`${inv.invite_id}: reminder`);
    } else if (await claim(inv, { status: "NO_RESPONSE", awaiting_since: null, outcome_note: "No reply after one reminder" } as any, now)) {
      await logEvent(c.id, inv.id, "clock", "decision", { from: inv.status, to: "NO_RESPONSE", rule: `Still silent ${Math.round(quiet)} min after the reminder → no response, stop contacting` });
      actions.push(`${inv.invite_id}: no response`);
    }
  }
  await maybeFinish(c.id);
  return { campaign: c.id, actions };
}

export async function fastForward(campaignId: string, minutes: number) {
  const c = await getCampaign(campaignId);
  await update("gl_campaigns", { time_shift_min: (c.time_shift_min || 0) + minutes }, { id: c.id });
  await logEvent(c.id, null, "demo", "time_skip", { minutes, note: "Demo clock moved forward" });
  return tick(c.id);
}

// When every invitation is accounted for, send the one summary email (exactly once).
export async function maybeFinish(campaignId: string) {
  const c = await getCampaign(campaignId);
  if (c.status !== "running") return false;
  const invs = await read<Invitation>("gl_invitations", { campaign_id: c.id });
  if (!invs.length || invs.some((i) => !TERMINAL.includes(i.status as Status))) return false;
  const mail = T.summary(invs);
  const won = await update("gl_campaigns", { status: "complete", summary_sent_at: vnow(c).toISOString(), summary_text: mail.body }, { id: c.id, status: "running" });
  if (!won.length) return false;
  const byMgr = new Map<string, Invitation[]>();
  for (const i of invs) byMgr.set(i.manager_email.toLowerCase(), [...(byMgr.get(i.manager_email.toLowerCase()) || []), i]);
  for (const [mgr, list] of byMgr) await sendToManager(c, mgr, "summary", T.summary(list));
  await logEvent(c.id, null, "system", "summary_sent", { minutes: Math.round(minutesSince(c.created_at, vnow(c))), lines: invs.length });
  return true;
}

export async function tickAll() {
  const running = await read<Campaign>("gl_campaigns", { status: "running" });
  const out = [];
  for (const c of running) out.push(await tick(c.id));
  return out;
}

export async function snapshot(campaignId: string) {
  const [c, invs, msgs, evs] = await Promise.all([
    getCampaign(campaignId),
    read<Invitation>("gl_invitations", { campaign_id: campaignId }, "invite_id"),
    read("gl_messages", { campaign_id: campaignId }, "created_at"),
    read("gl_events", { campaign_id: campaignId }, "id desc", 400),
  ]);
  return { campaign: c, invitations: invs, messages: msgs, events: evs, now: vnow(c).toISOString(), timers: TIMERS, mail: mailMode() };
}
