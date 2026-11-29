// Generates docs/components-map/components-map.html (rendered to PDF/PNG with headless Edge/Chrome).
// Run: node docs/components-map/build.mjs  (same generator as the OTT Release Radar map)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// Borrow lucide icons from the sibling Next.js project.
const iconsDir = join(here, "../../../ott-release-radar/node_modules/lucide-react/dist/esm/icons");

async function icon(name, size = 22, color = "#1f2937") {
  const { __iconData } = await import(pathToFileURL(join(iconsDir, `${name}.mjs`)).href);
  const inner = __iconData.node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

const COLS = ["Trigger", "Input", "Context", "Processing", "Output"];
const C = {
  blue: ["#3b82f6", "#eff6ff"],
  sky: ["#0ea5e9", "#f0f9ff"],
  orange: ["#f97316", "#fff7ed"],
  teal: ["#14b8a6", "#f0fdfa"],
  green: ["#22c55e", "#f0fdf4"],
  purple: ["#8b5cf6", "#f5f3ff"],
  yellow: ["#eab308", "#fefce8"],
  pink: ["#ec4899", "#fdf2f8"],
};
// Lane background by actor kind.
const LANE = { person: "#eef1f6", app: "#fbf1e4", store: "#eaf5ec", external: "#f1edfb", scheduler: "#e9f3fb" };

const steps = [
  {
    actor: "Brand Manager", sub: "Starts a campaign", kind: "person", icon: "user", col: 0, color: "blue",
    title: "Uploads the roster",
    body: "Drops the Excel file (Creators + Invitations) into the Creator Desk",
    detail: {
      Trigger: "Brand manager uploads a campaign roster on glowleaf-creator-desk-ten.vercel.app (or picks the demo roster).",
      Input: "Excel workbook: Creators (ID, name, email, niche, standard fee, max fee) and Invitations (invite ID, creator, campaign, deliverables, deadline, manager email).",
      Context: "About 4 campaigns a month, 12–15 micro-creators each; the owner wants every creator settled inside 2 hours.",
      Processing: "File goes to /api/validate (dry-run preview), then /api/launch.",
      Output: "A preview of every invitation with its standard fee and approved max, and a Launch button.",
    },
  },
  {
    actor: "Creator Desk", sub: "Roster check (code)", kind: "app", icon: "shield-check", col: 3, color: "orange",
    title: "Validates the file",
    body: "Missing sheet, unknown creator, no email, no manager email → reject, send nothing",
    detail: {
      Trigger: "Every upload, before anything is sent.",
      Input: "Both sheets and their columns.",
      Context: "Brief: if the file is incomplete or doesn't make sense, tell the manager clearly and contact no creators.",
      Processing: "Checks sheets and columns, duplicate IDs, unknown creator IDs, missing or invalid emails, missing manager email, non-numeric fees, max below standard.",
      Output: "Valid: campaign starts. Invalid: saved as rejected, manager emailed the numbered list of problems, zero creator emails.",
    },
  },
  {
    actor: "Resend / Gmail", sub: "Email delivery (sandbox)", kind: "external", icon: "send", col: 4, color: "yellow",
    title: "Invites every creator",
    body: "Subject “[INV-001] Glowleaf × Riya …” offering the standard fee on file",
    detail: {
      Trigger: "Valid roster launched.",
      Input: "One fixed template per invitation; the fee comes from the roster, never from the model.",
      Context: "Creators are reachable by email only. Sandbox mode delivers to our own inbox with the intended recipient on top; Reply-To carries the invite ID.",
      Processing: "Sent in small batches with retries; a guard refuses any subject not starting with [INV-xxx] and any email to an opted-out creator.",
      Output: "Invitation emails and a message log per thread.",
    },
  },
  {
    actor: "Creator", sub: "Replies in their own words", kind: "person", icon: "inbox", col: 1, color: "sky",
    title: "Replies by email",
    body: "“Yes!”, “Can you do 12k?”, “I'd want exclusivity”, “stop emailing me”…",
    detail: {
      Trigger: "A creator replies (real email via IMAP, or the in-app creator simulator).",
      Input: "Free-text reply on the [INV-xxx] thread.",
      Context: "Replies may ask for more money, cite follower counts, ask for exclusivity or ad usage, be vague, or opt out.",
      Processing: "Inbox poll matches the reply to its invitation by the +gl-<campaign>-<inv> Reply-To address; duplicates are ignored.",
      Output: "Inbound message stored on the thread.",
    },
  },
  {
    actor: "Gemini Flash", sub: "Reply reader", kind: "external", icon: "sparkles", col: 3, color: "purple",
    title: "Reads the reply (facts only)",
    body: "Intent, fee they said yes to, fee they asked for, extra asks, pressure",
    detail: {
      Trigger: "Each inbound reply.",
      Input: "The reply, the fee on the table, the deliverables in the brief and what we last asked.",
      Context: "The model never decides and never writes an email. A rule-based reader takes over if Gemini is down or rate-limited.",
      Processing: "JSON extraction at temperature 0. Guardrail: a fee only counts if that number appears in the reply; a regex-certain opt-out always wins.",
      Output: "A Reading: accept / counter / decline / unclear / question / opt_out, plus fees and extra asks.",
    },
  },
  {
    actor: "Creator Desk", sub: "Policy engine (code decides)", kind: "app", icon: "scale", col: 3, color: "green",
    title: "Applies the fee rules",
    body: "≤ max: agree, wait for a clear yes · > max: one counter at max, then a polite no",
    detail: {
      Trigger: "Every Reading.",
      Input: "Reading + the invitation's standard fee, approved max, and history (counter used? clarification used?).",
      Context: "Brief: offer standard; agree up to max; above max come back once with max and never beyond; a deal needs a clear yes to a specific fee.",
      Processing: "Pure function: opt-out → stop; uncovered exclusivity/usage → escalate; decline → close; fee logic hard-capped at max; unclear → ask once, then treat as no.",
      Output: "New status, the reply template to send, and a plain-English rule shown in the “Why it did that” trace.",
    },
  },
  {
    actor: "Brand Manager", sub: "Only for her call", kind: "person", icon: "flag", col: 4, color: "pink",
    title: "Gets ESCALATION [INV-004]",
    body: "Exclusivity or ad-usage asks the brief doesn't cover — neither agreed nor refused",
    detail: {
      Trigger: "Policy engine returns ESCALATED.",
      Input: "Creator, fees, the exact reason and the creator's own words.",
      Context: "Brief: neither agree nor turn it down; that's the manager's call and she should hear about it.",
      Processing: "One separate email per escalated invitation; the creator gets a holding note saying the manager will reply.",
      Output: "Email with subject ESCALATION [INV-xxx]; invitation marked ESCALATED.",
    },
  },
  {
    actor: "Supabase pg_cron", sub: "Every minute", kind: "scheduler", icon: "timer", col: 0, color: "teal",
    title: "Runs the clock",
    body: "30′ silence → one reminder · 30′ more → NO_RESPONSE · hard stop at 110′",
    detail: {
      Trigger: "pg_cron + pg_net POST /api/cron every minute with the server secret.",
      Input: "Every running campaign and its open invitations.",
      Context: "Brief: one reminder, then no response and no more contact; everything settled within two hours of the upload.",
      Processing: "Reads new replies from the inbox, then per invitation: one reminder, then NO_RESPONSE; anything open at 110 minutes is closed. Optimistic row claims stop double sends.",
      Output: "Reminder emails, status changes, decision events.",
    },
  },
  {
    actor: "Supabase", sub: "Campaign record", kind: "store", icon: "database", col: 2, color: "green",
    title: "Keeps every thread",
    body: "Campaigns, invitations, every email in and out, every decision, do-not-contact list",
    detail: {
      Trigger: "Every step writes here.",
      Input: "gl_campaigns, gl_invitations, gl_messages, gl_events, gl_creators.",
      Context: "No public policies: every read and write goes through gated gl_read / gl_write functions that check a server-only secret.",
      Processing: "Opt-outs set do_not_contact on the creator, so they are skipped in every future campaign too.",
      Output: "Full audit trail behind the live dashboard.",
    },
  },
  {
    actor: "Brand Manager", sub: "Hears back once", kind: "person", icon: "mail-check", col: 4, color: "yellow",
    title: "Gets the Creator outreach summary",
    body: "INV-001 | CONFIRMED | 12000 · INV-002 | DECLINED | - · …",
    detail: {
      Trigger: "The moment every invitation is CONFIRMED, DECLINED, NO_RESPONSE or ESCALATED.",
      Input: "All invitations of the campaign.",
      Context: "Brief: one email, subject “Creator outreach summary”, one line per invitation in a fixed format.",
      Processing: "Sent exactly once (the campaign row is claimed running → complete before sending), grouped per manager email.",
      Output: "The summary email; the campaign shows as complete.",
    },
  },
  {
    actor: "Vercel Dashboard", sub: "glowleaf-creator-desk-ten.vercel.app", kind: "app", icon: "layout-dashboard", col: 4, color: "purple",
    title: "Shows the campaign room",
    body: "Live board, fee meters, 2-hour ring, threads, decision trace, manager inbox",
    detail: {
      Trigger: "Manager opens the campaign (refreshes every 3.5 s).",
      Input: "Snapshot from /api/campaign/[id] (server-side, gated).",
      Context: "Next.js 16 on Vercel. Demo controls: Play the creators, skip 30 min, run the clock, check inbox.",
      Processing: "Groups invitations into In play / Confirmed / Your call / Declined / No response; per-thread creator simulator.",
      Output: "Who is confirmed and at what fee, who needs the manager, and that nobody is left to chase.",
    },
  },
];

// ---------- Layout ----------
const W = 1600, PAD = 56, HEAD_Y = 190, HEAD_H = 56, ROW_H = 176, ACTOR_W = 330, GAP = 8;
const COL_W = (W - 2 * PAD - ACTOR_W) / 5;
const CARD_W = COL_W - 22, CARD_H = 150;
const gridTop = HEAD_Y + HEAD_H;
const gridH = steps.length * ROW_H + 10;
const pageH = gridTop + gridH + 190;

const colX = (c) => PAD + ACTOR_W + c * COL_W;
const cardBox = (i) => {
  const s = steps[i];
  return { x: colX(s.col) + 11, y: gridTop + i * ROW_H + 13, w: CARD_W, h: CARD_H };
};

// Elbow connector: down from card i, across, down into card i+1.
function connector(i) {
  const a = cardBox(i), b = cardBox(i + 1);
  const ax = a.x + a.w / 2, ay = a.y + a.h, bx = b.x + b.w / 2, by = b.y;
  const midY = ay + (by - ay) / 2;
  const d = ax === bx ? `M${ax},${ay} L${bx},${by - 9}` : `M${ax},${ay} L${ax},${midY} L${bx},${midY} L${bx},${by - 9}`;
  return `<path d="${d}" fill="none" stroke="#475569" stroke-width="2"/><path d="M${bx - 6},${by - 11} L${bx + 6},${by - 11} L${bx},${by - 1} Z" fill="#475569"/>`;
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const lanes = await Promise.all(
  steps.map(async (s, i) => {
    const y = gridTop + i * ROW_H + 6;
    return `<div class="lane" style="top:${y}px;height:${ROW_H - 12}px;background:${LANE[s.kind]}">
      <div class="lane-icon">${await icon(s.icon, 26)}</div>
      <div><div class="actor">${esc(s.actor)}</div><div class="sub">${esc(s.sub)}</div></div></div>`;
  }),
);

const cards = steps
  .map((s, i) => {
    const b = cardBox(i);
    const [stroke, fill] = C[s.color];
    return `<div class="card" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;border-color:${stroke};background:${fill}">
      <div class="num" style="background:${stroke}">${i + 1}</div>
      <div class="ct">${esc(s.title)}</div><div class="cb">${esc(s.body)}</div></div>`;
  })
  .join("");

const rowsBg = steps.map((_, i) => `<div class="rowline" style="top:${gridTop + (i + 1) * ROW_H}px"></div>`).join("");
const colLines = COLS.map((_, c) => `<div class="colline" style="left:${colX(c)}px"></div>`).join("");
const header = `<div class="thead">
  <div style="width:${ACTOR_W}px">Actor / Step</div>${COLS.map((c) => `<div style="width:${COL_W}px">${c}</div>`).join("")}</div>`;

const dbIcon = await icon("database", 30, "#15803d");
const page1 = `<section class="page" style="height:${pageH}px">
  <h1>Glowleaf Creator Desk – Components Map</h1>
  <p class="subtitle">How one roster upload becomes confirmed creator deals — and one summary — step by step</p>
  ${header}
  <div class="grid" style="top:${gridTop}px;height:${gridH}px"></div>
  ${colLines}${rowsBg}${lanes.join("")}
  <svg class="arrows" width="${W}" height="${pageH}">${steps.slice(0, -1).map((_, i) => connector(i)).join("")}</svg>
  ${cards}
  <div class="note" style="top:${gridTop + gridH + 40}px">
    ${dbIcon}
    <div><div class="nt">Supabase keeps every campaign, invitation, email, decision &amp; opt-out</div>
    <div class="nb">(step 9 · written at every step) · no public access: gated gl_read / gl_write functions · pg_cron runs the clock every minute</div></div>
  </div>
  <p class="foot" style="top:${gridTop + gridH + 150}px">Glowleaf Creator Desk · Next.js on Vercel + Supabase · Gemini reads, code decides · no fee ever above the approved max</p>
</section>`;

const detailRows = steps
  .map((s, i) => {
    const [stroke] = C[s.color];
    return `<tr><td class="dn"><span style="background:${stroke}">${i + 1}</span></td>
      <td class="da"><b>${esc(s.actor)}</b><br><i>${esc(s.sub)}</i><div class="dt">${esc(s.title)}</div></td>
      ${COLS.map((c) => `<td>${esc(s.detail[c])}</td>`).join("")}</tr>`;
  })
  .join("");

const page2 = `<section class="page detail">
  <h1>Step details</h1>
  <p class="subtitle">Every process in the map, under the same headers</p>
  <table><thead><tr><th>#</th><th>Actor / Step</th>${COLS.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${detailRows}</tbody></table>
  <div class="legend">
    <span><i style="background:${LANE.person}"></i>Person</span>
        <span><i style="background:${LANE.app}"></i>Creator Desk (Next.js on Vercel)</span>
    <span><i style="background:${LANE.scheduler}"></i>Scheduler (Supabase pg_cron)</span>
    <span><i style="background:${LANE.store}"></i>Supabase (Postgres)</span>
    <span><i style="background:${LANE.external}"></i>External service (Gemini · Resend / Gmail SMTP + IMAP)</span>
  </div>
  <p class="foot2">Live app: glowleaf-creator-desk-ten.vercel.app · Demo run: 12 invitations → 5 confirmed, 2 escalated, 4 declined, 1 no response; summary inside the two-hour window; 0 deals above the approved max · Known limits: replies are read from a sandbox inbox; the reminder/timeout clock can be fast-forwarded for demos.</p>
</section>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Glowleaf Creator Desk – Components Map</title>
<style>
@page { size: ${W}px ${pageH}px; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Segoe UI", Inter, system-ui, sans-serif; color: #1f2937; background: #fff; }
.page { position: relative; width: ${W}px; page-break-after: always; overflow: hidden; }
h1 { position: absolute; left: ${PAD}px; top: 40px; margin: 0; font-size: 46px; font-weight: 700; color: #111827; letter-spacing: -0.5px; }
.subtitle { position: absolute; left: ${PAD}px; top: 112px; margin: 0; font-size: 22px; font-style: italic; color: #6b7280; }
.thead { position: absolute; left: ${PAD}px; top: ${HEAD_Y}px; height: ${HEAD_H}px; width: ${W - 2 * PAD}px; background: #1e293b; border-radius: 14px 14px 0 0; display: flex; color: #fff; font-weight: 700; font-size: 20px; }
.thead > div { display: flex; align-items: center; justify-content: center; border-right: 1px solid #334155; }
.thead > div:last-child { border-right: 0; }
.grid { position: absolute; left: ${PAD}px; width: ${W - 2 * PAD}px; background: #f8fafc; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 14px 14px; }
.colline { position: absolute; top: ${gridTop}px; height: ${gridH}px; border-left: 1px solid #e5e7eb; }
.rowline { position: absolute; left: ${PAD + ACTOR_W}px; width: ${W - 2 * PAD - ACTOR_W}px; border-top: 1px solid #eef0f3; }
.lane { position: absolute; left: ${PAD + GAP}px; width: ${ACTOR_W - 2 * GAP}px; border-radius: 12px; display: flex; align-items: center; gap: 22px; padding-left: 30px; }
.lane-icon { display: flex; }
.actor { font-size: 21px; font-weight: 700; color: #111827; }
.sub { font-size: 17px; font-style: italic; color: #6b7280; margin-top: 4px; }
.arrows { position: absolute; left: 0; top: 0; }
.card { position: absolute; border: 2.5px solid; border-radius: 12px; padding: 16px 18px; }
.num { position: absolute; left: -15px; top: -15px; width: 30px; height: 30px; border-radius: 50%; color: #fff; font-weight: 700; font-size: 15px; display: flex; align-items: center; justify-content: center; border: 3px solid #fff; }
.ct { font-size: 17px; font-weight: 700; color: #111827; line-height: 1.25; }
.cb { font-size: 14px; color: #4b5563; line-height: 1.38; margin-top: 6px; }
.note { position: absolute; left: ${PAD + ACTOR_W + COL_W * 1.85}px; width: ${COL_W * 3.1}px; border: 2.5px solid #22c55e; background: #f0fdf4; border-radius: 12px; padding: 18px 24px; display: flex; gap: 20px; align-items: center; }
.nt { font-size: 18px; font-weight: 700; color: #14532d; }
.nb { font-size: 15px; color: #4b5563; margin-top: 4px; }
.foot { position: absolute; left: ${PAD}px; margin: 0; font-size: 16px; font-style: italic; color: #6b7280; }
.detail { padding: 0 ${PAD}px 60px; }
.detail h1, .detail .subtitle { position: static; }
.detail h1 { padding-top: 40px; }
.detail .subtitle { margin: 8px 0 28px; }
table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 16.5px; line-height: 1.55; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden; }
th { background: #1e293b; color: #fff; font-size: 17px; padding: 14px 12px; text-align: left; }
td { padding: 18px 14px; vertical-align: top; border-top: 1px solid #eef0f3; color: #374151; }
tr:nth-child(even) td { background: #f8fafc; }
td.dn { width: 46px; } td.dn span { display: inline-flex; width: 28px; height: 28px; border-radius: 50%; color: #fff; font-weight: 700; align-items: center; justify-content: center; }
td.da { width: 230px; } td.da i { color: #6b7280; } .dt { margin-top: 6px; font-weight: 600; color: #111827; }
.legend { display: flex; flex-wrap: wrap; gap: 22px; margin-top: 24px; font-size: 15px; color: #374151; }
.legend i { display: inline-block; width: 18px; height: 18px; border-radius: 4px; vertical-align: -3px; margin-right: 8px; border: 1px solid #d1d5db; }
.foot2 { margin-top: 18px; font-size: 14px; font-style: italic; color: #6b7280; }
</style></head><body>${page1}${page2}</body></html>`;

writeFileSync(join(here, "components-map.html"), html);
console.log("written", join(here, "components-map.html"), "page1 height", pageH);
