// Offline checks for the negotiation rules and the rule-based reader (no network, no database).
import { decide } from "../lib/policy";
import { readByRules } from "../lib/reader";
import { parseRoster } from "../lib/roster";
import { readFileSync } from "node:fs";
import type { Invitation } from "../lib/types";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, got?: any) => {
  if (cond) pass++;
  else { fail++; console.log("✗", name, got !== undefined ? JSON.stringify(got) : ""); }
};

const base = (o: Partial<Invitation> = {}): Invitation => ({
  id: "x", campaign_id: "c", invite_id: "INV-001", creator_id: "C001", creator_name: "Riya Kapoor", creator_email: "r@x.com", niche: "Skincare",
  campaign: "Glow Serum Launch", deliverables: "1 Reel and 2 Stories", post_deadline: "2026-12-15", manager_email: "m@x.com",
  standard_fee: 10000, max_fee: 14000, status: "INVITED", agreed_fee: null, asked_fee: null, current_offer: 10000,
  reminder_sent: false, clarification_asked: false, max_offered: false, opted_out: false, awaiting_since: null, outcome_note: null, escalation_reason: null, updated_at: "", ...o,
});
const run = (text: string, o: Partial<Invitation> = {}) => { const inv = base(o); return decide(inv, readByRules(text, inv.max_offered ? inv.max_fee : (inv.current_offer ?? inv.standard_fee))); };

let d = run("Yes! Count me in");
ok("plain yes confirms at standard", d.status === "CONFIRMED" && d.set.agreed_fee === 10000, d);
d = run("Could you do 12k?");
ok("ask within max → offer and wait for yes", d.status === "COUNTERED" && d.set.current_offer === 12000 && d.reply === "offer_asked", d);
d = run("Yes, 12k works. Confirmed!", { status: "COUNTERED", current_offer: 12000 });
ok("yes to 12k confirms at 12k", d.status === "CONFIRMED" && d.set.agreed_fee === 12000, d);
d = run("I'll do it for 13,000");
ok("conditional yes within max confirms", d.status === "CONFIRMED" && d.set.agreed_fee === 13000, d);
d = run("My rate is 20k, I have 200k followers");
ok("above max → counter with max once", d.status === "COUNTERED" && d.set.current_offer === 14000 && d.set.max_offered === true, d);
d = run("Nope, 20k or nothing", { status: "COUNTERED", max_offered: true, current_offer: 14000 });
ok("still above max after counter → polite no", d.status === "DECLINED" && d.reply === "decline_over_max", d);
d = run("ok fine, 14k works, I'm in", { status: "COUNTERED", max_offered: true, current_offer: 14000 });
ok("accept max after counter", d.status === "CONFIRMED" && d.set.agreed_fee === 14000, d);
d = run("Yes I'm in at 15k", { status: "COUNTERED", max_offered: true, current_offer: 14000 });
ok("never confirm above max", d.status !== "CONFIRMED", d);
d = run("Sure, but I want exclusivity for 3 months");
ok("exclusivity → escalate, no agreement", d.status === "ESCALATED" && d.reply === "hold_escalated", d);
d = run("Yes, will you use my reel in paid ads? I need usage rights fees");
ok("usage rights → escalate", d.status === "ESCALATED", d);
d = run("Sure, with usage rights", { deliverables: "1 Reel + 3 months usage rights for paid ads" });
ok("usage already in brief → not escalated", d.status !== "ESCALATED", d);
d = run("hmm let me think");
ok("unclear → clarify once", d.status === "CLARIFYING" && d.reply === "clarify", d);
d = run("maybe", { status: "CLARIFYING", clarification_asked: true });
ok("unclear twice → treated as no", d.status === "DECLINED", d);
d = run("Please stop emailing me");
ok("opt-out → declined, no reply email", d.status === "DECLINED" && d.reply === null && d.set.opted_out === true, d);
d = run("Thanks, but I'll pass");
ok("decline", d.status === "DECLINED", d);
d = decide(base({ status: "CLARIFYING", clarification_asked: true }), { intent: "unclear", accepts_fee: null, asked_fee: null, extra_asks: ["other_terms"], extra_detail: "depends on schedule", pressure: false, summary: "", source: "llm" });
ok("vague + other_terms does not escalate", d.status === "DECLINED", d);
d = run("Can you pay more?");
ok("asks more without number → clarify", d.status === "CLARIFYING", d);

// roster validation
const broken = parseRoster(readFileSync("public/glowleaf-broken-roster.xlsx"));
ok("broken roster rejected", !broken.ok);
const msgs = broken.issues.map((i) => i.message).join(" | ");
ok("flags missing creator email", /no email/i.test(msgs), msgs);
ok("flags unknown creator", /isn't on the Creators sheet/.test(msgs), msgs);
ok("flags missing manager email", /No manager email/.test(msgs), msgs);
const good = parseRoster(readFileSync("public/glowleaf-demo-roster.xlsx"));
ok("demo roster valid", good.ok && good.invitations.length === 12, good.issues);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
