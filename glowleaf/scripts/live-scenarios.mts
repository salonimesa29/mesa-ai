// Live end-to-end test against production with REAL email, the way a tester would use the app.
// Creators are +aliases of OWNER (so every email lands in the owner's own inbox). Replies are sent
// as real emails (via Brevo) to each invitation's Reply-To address, i.e. through Resend inbound.
//   OWNER=you@school BREVO_API_KEY=… RESEND_REPLY_DOMAIN=… npx tsx scripts/live-scenarios.mts
import * as XLSX from "xlsx";

const BASE = process.env.BASE || "https://glowleaf-creator-desk-ten.vercel.app";
const OWNER = process.env.OWNER!;
const alias = (tag: string) => OWNER.replace("@", `+${tag}@`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: any[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

const creators = [
  ["C101", "Accepts Straight", alias("c1"), "Skincare", 10000, 14000],
  ["C102", "Asks Above Max", alias("c2"), "Beauty", 9000, 12000],
  ["C103", "Wants Exclusivity", alias("c3"), "Wellness", 8000, 11000],
  ["C104", "Opts Out", alias("c4"), "Makeup", 7000, 9500],
  ["C105", "Stays Silent", alias("c5"), "Lifestyle", 6000, 8000],
];
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id", "name", "email", "niche", "standard_fee", "max_fee"], ...creators]), "Creators");
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.aoa_to_sheet([["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"], ...creators.map((c, i) => [`INV-00${i + 1}`, c[0], "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-20", OWNER])]),
  "Invitations",
);
const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

const fd = new FormData();
fd.append("file", new Blob([buf]), "live-scenarios.xlsx");
const launch = await fetch(`${BASE}/api/launch`, { method: "POST", body: fd }).then((r) => r.json());
if (!launch.id || launch.rejected) throw new Error("launch failed: " + JSON.stringify(launch));
const id: string = launch.id;
log("launched campaign", id);

const snap = () => fetch(`${BASE}/api/campaign/${id}`, { cache: "no-store" }).then((r) => r.json());
const statusOf = async (inv: string) => (await snap()).invitations.find((i: any) => i.invite_id === inv);
const replyTo = (inv: string) => `gl-${id.slice(0, 8)}-${inv.toLowerCase()}@${process.env.RESEND_REPLY_DOMAIN}`;

async function reply(inv: string, fromTag: string, text: string) {
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: fromTag, email: OWNER }, to: [{ email: replyTo(inv) }], subject: `Re: [${inv}] Glowleaf — Glow Serum Launch`, textContent: text }),
  });
  log(`reply ${inv}: "${text}" →`, r.status);
}
async function waitFor(inv: string, pred: (i: any) => boolean, label: string, secs = 150) {
  for (let t = 0; t < secs; t += 5) {
    const i = await statusOf(inv);
    if (pred(i)) return log(`✓ ${inv} ${label}: ${i.status}${i.agreed_fee ? " @ " + i.agreed_fee : ""}`), i;
    await sleep(5000);
  }
  const i = await statusOf(inv);
  throw new Error(`✗ ${inv} expected ${label}, got ${i.status}`);
}

await sleep(3000);
await reply("INV-001", "Accepts Straight", "Yes! Count me in, love Glowleaf.");
await reply("INV-002", "Asks Above Max", "I have 150k followers and another brand offered me 20k. My rate is 20,000.");
await reply("INV-003", "Wants Exclusivity", "Happy to do it, but I need exclusivity: no other skincare creators for 3 months.");
await reply("INV-004", "Opts Out", "Please stop emailing me.");

await waitFor("INV-001", (i) => i.status === "CONFIRMED", "confirmed at standard");
await waitFor("INV-002", (i) => i.status === "COUNTERED" && i.max_offered, "countered once at max");
await waitFor("INV-003", (i) => i.status === "ESCALATED", "escalated to manager");
await waitFor("INV-004", (i) => i.status === "DECLINED" && i.opted_out, "opted out");

await reply("INV-002", "Asks Above Max", "Okay fine, 12k works for me. I'm in.");
await waitFor("INV-002", (i) => i.status === "CONFIRMED" && Number(i.agreed_fee) === 12000, "confirmed at max");

log("skip 31 min → INV-005 should get its one reminder");
await fetch(`${BASE}/api/campaign/${id}/fastforward`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minutes: 31 }) });
await waitFor("INV-005", (i) => i.reminder_sent, "reminder sent", 30);
log("skip 31 min → INV-005 no response, summary goes out");
await fetch(`${BASE}/api/campaign/${id}/fastforward`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minutes: 31 }) });
await waitFor("INV-005", (i) => i.status === "NO_RESPONSE", "no response", 30);

for (let t = 0; t < 30; t++) {
  const s = await snap();
  if (s.campaign.status === "complete") {
    log("campaign complete. Summary:\n" + s.campaign.summary_text);
    const out = s.messages.filter((m: any) => m.direction === "out");
    for (const m of out) log(`  ${m.delivered ? "✓" : "✗"} ${m.kind.padEnd(16)} → ${m.to_addr.padEnd(36)} ${m.subject}${m.delivered ? "" : "  (" + m.delivery_note + ")"}`);
    const bad = out.filter((m: any) => !m.delivered);
    const toOptOut = out.filter((m: any) => m.to_addr === alias("c4") && m.kind !== "invite");
    log(bad.length ? `✗ ${bad.length} email(s) not delivered` : "✓ every email delivered", "|", toOptOut.length ? "✗ opted-out creator was emailed again" : "✓ opted-out creator not emailed again");
    log("campaign id", id);
    process.exit(bad.length || toOptOut.length ? 1 : 0);
  }
  await sleep(3000);
}
throw new Error("campaign did not complete");
