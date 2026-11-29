// Every outbound email, as fixed templates. Fees are filled in by the policy engine only.
// Every subject sent about an invitation starts with its invite ID, e.g. "[INV-001] …".
import type { Invitation } from "./types";

export const inr = (n: number | null | undefined) => (n === null || n === undefined ? "-" : "₹" + Number(n).toLocaleString("en-IN"));
const first = (inv: Invitation) => (inv.creator_name || "there").split(" ")[0];
const sign = `Warmly,\nThe Glowleaf Creator Team\nGlowleaf Skincare · Mumbai`;
const brief = (inv: Invitation) => `  • Campaign: ${inv.campaign}\n  • What we'd love from you: ${inv.deliverables}\n  • Post by: ${inv.post_deadline}`;
const thread = (inv: Invitation) => `[${inv.invite_id}] Glowleaf × ${inv.creator_name || inv.creator_id} — ${inv.campaign}`;

export type Mail = { subject: string; body: string };

export function invite(inv: Invitation): Mail {
  return {
    subject: thread(inv),
    body: `Hi ${first(inv)},

We've loved your ${inv.niche ? inv.niche.toLowerCase() + " " : ""}content and would be thrilled to have you on our next Glowleaf campaign.

${brief(inv)}
  • Fee: ${inr(inv.standard_fee)}

Could you reply to let us know if you're in? A simple "yes" locks it in.

${sign}`,
  };
}

export function reminder(inv: Invitation, lastKind: string): Mail {
  const offer = inv.max_offered ? inv.max_fee : inv.current_offer ?? inv.standard_fee;
  const what = lastKind === "clarify" ? "our last note" : lastKind === "counter_max" || lastKind === "offer_asked" ? `our offer of ${inr(offer)}` : "our invitation";
  return {
    subject: `[${inv.invite_id}] Reminder: ${inv.campaign} with Glowleaf`,
    body: `Hi ${first(inv)},

Just floating ${what} back to the top of your inbox — we're locking the creator line-up for ${inv.campaign} today.

${brief(inv)}
  • Fee: ${inr(offer)}

A quick yes or no is all we need.

${sign}`,
  };
}

export function reply(kind: string, inv: Invitation): Mail {
  const re = `[${inv.invite_id}] Re: ${inv.campaign} with Glowleaf`;
  switch (kind) {
    case "confirm":
      return {
        subject: `[${inv.invite_id}] Confirmed: ${inv.campaign} × ${inv.creator_name || inv.creator_id}`,
        body: `Hi ${first(inv)},

Wonderful — you're confirmed! 🌿

${brief(inv)}
  • Agreed fee: ${inr(inv.agreed_fee)}

Our brand manager will share the product kit and posting guidelines shortly.

${sign}`,
      };
    case "offer_asked":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Thanks for coming back to us. We can do ${inr(inv.current_offer)} for this.

${brief(inv)}
  • Fee: ${inr(inv.current_offer)}

Could you reply "yes" to confirm at ${inr(inv.current_offer)}? We'll lock you in as soon as we hear back.

${sign}`,
      };
    case "counter_max":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Thank you for the note — we really value your work. The best we're able to offer for this campaign is ${inr(inv.max_fee)}, and that's our final number.

${brief(inv)}
  • Fee: ${inr(inv.max_fee)}

If that works for you, just reply "yes" and you're in.

${sign}`,
      };
    case "decline_over_max":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Thank you for being so open with us. Unfortunately we can't go beyond ${inr(inv.max_fee)} for this campaign, so we'll have to sit this one out together.

We'd genuinely love to work with you on a future launch.

${sign}`,
      };
    case "clarify":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Thanks for getting back to us! We just want to make sure we've understood you correctly.

${brief(inv)}
  • Fee: ${inr(inv.max_offered ? inv.max_fee : inv.current_offer ?? inv.standard_fee)}

Could you reply with a clear yes or no? If you'd like a different fee, please tell us the exact amount.

${sign}`,
      };
    case "close_unclear":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Thanks again for your time. As we couldn't confirm the details, we'll close this invitation for now — we'd love to collaborate on a future campaign.

${sign}`,
      };
    case "decline_ack":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Totally understood — thank you for letting us know. We hope to work together on something soon.

${sign}`,
      };
    case "hold_escalated":
      return {
        subject: re,
        body: `Hi ${first(inv)},

Thanks for your reply. I've passed your request on to our brand manager, who will get back to you directly on it.

${sign}`,
      };
  }
  throw new Error(`unknown reply kind ${kind}`);
}

// ---- manager emails -----------------------------------------------------------------------------
export function escalation(inv: Invitation, reason: string, creatorText: string): Mail {
  return {
    subject: `ESCALATION [${inv.invite_id}]`,
    body: `${inv.invite_id} needs your decision.

Creator: ${inv.creator_name} <${inv.creator_email}> (${inv.creator_id}${inv.niche ? ", " + inv.niche : ""})
Campaign: ${inv.campaign} — ${inv.deliverables}, post by ${inv.post_deadline}
Standard fee: ${inr(inv.standard_fee)} · Approved max: ${inr(inv.max_fee)}

Why: ${reason}

What they wrote:
"${creatorText.trim().slice(0, 1200)}"

We have neither agreed nor refused. We told the creator you'll get back to them directly, and we won't contact them again on this thread.
Reply on the thread with subject [${inv.invite_id}] to pick it up.`,
  };
}

export function summaryLine(inv: Invitation) {
  return `${inv.invite_id} | ${inv.status} | ${inv.status === "CONFIRMED" ? Math.round(Number(inv.agreed_fee)) : "-"}`;
}

export function summary(invs: Invitation[]): Mail {
  const sorted = [...invs].sort((a, b) => a.invite_id.localeCompare(b.invite_id, undefined, { numeric: true }));
  return { subject: "Creator outreach summary", body: sorted.map(summaryLine).join("\n") };
}

export function rejected(fileName: string, issues: { level: string; where: string; message: string }[]): Mail {
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level !== "error");
  return {
    subject: `Roster rejected: ${fileName} — nothing was sent to creators`,
    body: `We couldn't start outreach from "${fileName}" because the file has ${errors.length} problem${errors.length === 1 ? "" : "s"}. No emails have gone out to any creator.

What to fix:
${errors.map((e, i) => `${i + 1}. ${e.where}: ${e.message}`).join("\n")}
${warnings.length ? `\nAlso worth a look:\n${warnings.map((w) => `- ${w.where}: ${w.message}`).join("\n")}\n` : ""}
Fix these in the sheet and upload it again.`,
  };
}
