// The negotiation rules, as a pure function. Every fee that leaves the building is computed here,
// never by the model, and is hard-capped at the creator's approved maximum.
import type { Invitation, Reading, Status } from "./types";

export type Decision = {
  status: Status;
  set: Partial<Invitation>;
  reply: null | "confirm" | "offer_asked" | "counter_max" | "decline_over_max" | "clarify" | "close_unclear" | "decline_ack" | "hold_escalated";
  escalate: string | null; // reason for the manager, if this needs her call
  rule: string; // plain-English rule that fired (shown in the decision trace)
};

export function briefCovers(inv: Pick<Invitation, "deliverables" | "campaign">, ask: string) {
  const brief = `${inv.deliverables} ${inv.campaign}`.toLowerCase();
  if (ask === "exclusivity") return /exclusiv/.test(brief);
  if (ask === "usage_rights") return /(usage|whitelist|paid ads?|ad rights|reuse)/.test(brief);
  return false;
}

const LABEL: Record<string, string> = { exclusivity: "exclusivity", usage_rights: "rights to reuse their content in ads", other_terms: "terms outside the brief" };

export function offerOf(inv: Invitation) {
  return inv.max_offered ? Number(inv.max_fee) : Number(inv.current_offer ?? inv.standard_fee);
}

export function decide(inv: Invitation, r: Reading): Decision {
  const std = Number(inv.standard_fee);
  const max = Number(inv.max_fee);
  const offer = offerOf(inv);

  // 1. Opt-out beats everything: no more email of any kind, not even an acknowledgement.
  if (r.intent === "opt_out")
    return { status: "DECLINED", set: { opted_out: true, outcome_note: "Asked not to be emailed again" }, reply: null, escalate: null, rule: "Creator asked not to be emailed → stop all contact, mark declined" };

  // 2. Extra terms the brief doesn't cover: neither agree nor refuse — the manager decides.
  // "Other terms" only count alongside a yes/counter (a concrete condition on the deal), never on a vague reply.
  const uncovered = r.extra_asks.filter((a) => !briefCovers(inv, a) && (a !== "other_terms" || r.intent === "accept" || r.intent === "counter"));
  if (uncovered.length) {
    const what = uncovered.map((a) => LABEL[a]).join(" and ");
    const feeBit = r.asked_fee ? ` They also mentioned a fee of ₹${r.asked_fee}.` : r.accepts_fee ? ` They are otherwise happy at ₹${r.accepts_fee}.` : "";
    return {
      status: "ESCALATED",
      set: { escalation_reason: `Asked for ${what}${r.extra_detail ? ` — "${r.extra_detail}"` : ""}.${feeBit}`, asked_fee: r.asked_fee ?? inv.asked_fee },
      reply: "hold_escalated",
      escalate: `Asked for ${what}, which the brief doesn't cover.${feeBit}`,
      rule: `Asked for ${what} (not in brief) → don't agree or refuse; escalate to manager`,
    };
  }

  // 3. A clear no.
  if (r.intent === "decline")
    return { status: "DECLINED", set: { outcome_note: "Declined the invitation" }, reply: "decline_ack", escalate: null, rule: "Creator declined → thank them and close" };

  // 4. Fee logic. Work out the fee they are saying yes to, or asking for.
  const named = r.accepts_fee ?? r.asked_fee;
  if (r.intent === "accept" || r.intent === "counter") {
    const isYes = r.intent === "accept";
    const fee = named ?? (isYes ? offer : null);
    if (fee === null) {
      // asked for "more" without a number: one clarification, then treat as no
      return clarifyOrClose(inv, "Wants a different fee but named no number");
    }
    if (fee <= max && !isYes) {
      // They asked for a fee inside the approved band but haven't said yes to it yet:
      // agree to it and ask for their confirmation. No deal until they say yes.
      return {
        status: "COUNTERED",
        set: { asked_fee: fee, current_offer: fee },
        reply: "offer_asked",
        escalate: null,
        rule: fee <= std ? `Asked ₹${fee} (≤ standard) → offer it and ask for a clear yes` : `Asked ₹${fee}: above standard ₹${std}, within max ₹${max} → agree, ask for a clear yes`,
      };
    }
    if (fee <= max) {
      // A clear yes to a specific fee inside the approved band: that's a deal.
      const agreed = fee;
      if (agreed > max) throw new Error("guardrail: fee above max"); // unreachable, kept as a tripwire
      return {
        status: "CONFIRMED",
        set: { agreed_fee: agreed, asked_fee: r.asked_fee ?? inv.asked_fee, outcome_note: agreed > std ? `Agreed above standard (₹${std}), within approved max (₹${max})` : "Accepted the standard fee" },
        reply: "confirm",
        escalate: null,
        rule: agreed <= std ? `Clear yes at ₹${agreed} (≤ standard ₹${std}) → confirm` : `Clear yes at ₹${agreed}: above standard ₹${std}, within max ₹${max} → confirm`,
      };
    }
    // Above the approved maximum.
    if (!inv.max_offered)
      return {
        status: "COUNTERED",
        set: { asked_fee: fee, max_offered: true, current_offer: max },
        reply: "counter_max",
        escalate: null,
        rule: `Asked ₹${fee} > max ₹${max}${r.pressure ? " (cited audience/other offers — ignored)" : ""} → come back once with ₹${max}`,
      };
    return {
      status: "DECLINED",
      set: { asked_fee: fee, outcome_note: `Wanted ₹${fee}, above the approved max of ₹${max}` },
      reply: "decline_over_max",
      escalate: null,
      rule: `Still wants ₹${fee} after the one counter at max ₹${max}${r.pressure ? " (pressure ignored)" : ""} → polite no`,
    };
  }

  // 5. Unclear or a question: ask once, then treat as no.
  return clarifyOrClose(inv, r.intent === "question" ? "Asked a question without saying yes or no" : "Reply was unclear");
}

function clarifyOrClose(inv: Invitation, why: string): Decision {
  if (!inv.clarification_asked)
    return { status: "CLARIFYING", set: { clarification_asked: true }, reply: "clarify", escalate: null, rule: `${why} → ask once for a clear yes/no on the fee` };
  return { status: "DECLINED", set: { outcome_note: `${why} after one clarification — treated as no` }, reply: "close_unclear", escalate: null, rule: `${why} again after clarifying → treat as no` };
}
