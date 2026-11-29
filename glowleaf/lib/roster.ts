// Parse and validate the roster workbook. If anything is wrong the whole file is rejected:
// nothing goes out to creators, and the manager gets one clear list of what to fix.
import * as XLSX from "xlsx";
import type { Creator, InviteRow } from "./types";

export type Issue = { level: "error" | "warning"; where: string; message: string };
export type ParsedRoster = { ok: boolean; creators: Creator[]; invitations: InviteRow[]; issues: Issue[]; managerEmails: string[]; campaignName: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CREATOR_COLS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const INVITE_COLS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

const norm = (s: any) => String(s ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
const str = (v: any) => (v === null || v === undefined ? "" : String(v).trim());

function toNumber(v: any): number | null {
  if (typeof v === "number" && isFinite(v)) return v;
  const s = str(v).replace(/[₹,\s]|rs\.?|inr/gi, "");
  if (!s) return null;
  const n = Number(s);
  return isFinite(n) ? n : null;
}

function toDate(v: any): string {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  return str(v);
}

function findSheet(wb: XLSX.WorkBook, name: string) {
  const hit = wb.SheetNames.find((s) => norm(s) === name || norm(s).startsWith(name.slice(0, -1)));
  return hit ? wb.Sheets[hit] : null;
}

function rowsOf(sheet: XLSX.WorkSheet) {
  const raw = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, raw: true, defval: null });
  const header = (raw[0] || []).map(norm);
  const body = raw.slice(1).filter((r) => r.some((c) => str(c) !== ""));
  return { header, rows: body.map((r, i) => ({ line: i + 2, get: (col: string) => r[header.indexOf(col)] })) };
}

export function parseRoster(buf: ArrayBuffer | Buffer): ParsedRoster {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ level: "error", where, message });
  const warn = (where: string, message: string) => issues.push({ level: "warning", where, message });
  const empty: ParsedRoster = { ok: false, creators: [], invitations: [], issues, managerEmails: [], campaignName: "" };

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  } catch {
    err("File", "This doesn't look like an Excel workbook. Please upload the .xlsx roster template.");
    return empty;
  }

  const cs = findSheet(wb, "creators");
  const is = findSheet(wb, "invitations");
  if (!cs) err("Workbook", `The "Creators" sheet is missing. Found: ${wb.SheetNames.join(", ") || "no sheets"}.`);
  if (!is) err("Workbook", `The "Invitations" sheet is missing. Found: ${wb.SheetNames.join(", ") || "no sheets"}.`);
  if (!cs || !is) return empty;

  const C = rowsOf(cs);
  const I = rowsOf(is);
  const missC = CREATOR_COLS.filter((c) => !C.header.includes(c));
  const missI = INVITE_COLS.filter((c) => !I.header.includes(c));
  if (missC.length) err("Creators sheet", `Missing column(s): ${missC.join(", ")}.`);
  if (missI.length) err("Invitations sheet", `Missing column(s): ${missI.join(", ")}.`);
  if (missC.length || missI.length) return empty;

  // ---- creators
  const creators: Creator[] = [];
  const seenC = new Map<string, number>();
  for (const r of C.rows) {
    const where = `Creators row ${r.line}`;
    const id = str(r.get("creator_id"));
    const name = str(r.get("name"));
    const email = str(r.get("email"));
    const std = toNumber(r.get("standard_fee"));
    const max = toNumber(r.get("max_fee"));
    if (!id) { err(where, "Creator ID is empty."); continue; }
    const tag = `${where} (${id}${name ? " · " + name : ""})`;
    if (seenC.has(id.toUpperCase())) err(tag, `Duplicate creator ID — also on row ${seenC.get(id.toUpperCase())}.`);
    seenC.set(id.toUpperCase(), r.line);
    if (!email) err(tag, "Creator has no email address — they can only be reached by email.");
    else if (!EMAIL.test(email)) err(tag, `Email "${email}" isn't a valid address.`);
    if (std === null || std <= 0) err(tag, "Standard fee is missing or not a number.");
    if (max === null || max <= 0) err(tag, "Maximum approved fee is missing or not a number.");
    if (std !== null && max !== null && max < std) err(tag, `Maximum fee (${max}) is below the standard fee (${std}).`);
    if (!name) warn(tag, "Creator has no name; emails will use a generic greeting.");
    creators.push({ creator_id: id, name, email, niche: str(r.get("niche")), standard_fee: std ?? 0, max_fee: max ?? 0 });
  }
  if (!creators.length) err("Creators sheet", "No creators listed.");

  // ---- invitations
  const invitations: InviteRow[] = [];
  const byId = new Map(creators.map((c) => [c.creator_id.toUpperCase(), c]));
  const seenI = new Map<string, number>();
  const invitedCreators = new Map<string, string>();
  for (const r of I.rows) {
    const where = `Invitations row ${r.line}`;
    const inv = str(r.get("invite_id"));
    const cid = str(r.get("creator_id"));
    const mgr = str(r.get("manager_email"));
    const tag = `${where}${inv ? ` (${inv})` : ""}`;
    if (!inv) err(where, "Invite ID is empty.");
    else if (seenI.has(inv.toUpperCase())) err(tag, `Duplicate invite ID — also on row ${seenI.get(inv.toUpperCase())}.`);
    if (inv) seenI.set(inv.toUpperCase(), r.line);
    if (!cid) err(tag, "No creator ID given.");
    else if (!byId.has(cid.toUpperCase())) err(tag, `Creator "${cid}" isn't on the Creators sheet.`);
    else if (invitedCreators.has(cid.toUpperCase())) warn(tag, `${cid} is also invited in ${invitedCreators.get(cid.toUpperCase())}; they'll get two separate threads.`);
    if (cid) invitedCreators.set(cid.toUpperCase(), inv || where);
    if (!mgr) err(tag, "No manager email — we wouldn't know who to report to.");
    else if (!EMAIL.test(mgr)) err(tag, `Manager email "${mgr}" isn't a valid address.`);
    if (!str(r.get("campaign"))) err(tag, "Campaign / product is empty.");
    if (!str(r.get("deliverables"))) err(tag, "Deliverables are empty — creators need to know what to post.");
    if (!toDate(r.get("post_deadline"))) err(tag, "Posting deadline is empty.");
    invitations.push({
      invite_id: inv,
      creator_id: byId.get(cid.toUpperCase())?.creator_id || cid,
      campaign: str(r.get("campaign")),
      deliverables: str(r.get("deliverables")),
      post_deadline: toDate(r.get("post_deadline")),
      manager_email: mgr,
    });
  }
  if (!invitations.length) err("Invitations sheet", "No invitations listed.");

  const managerEmails = [...new Set(invitations.map((i) => i.manager_email.toLowerCase()).filter((e) => EMAIL.test(e)))];
  const campaignName = [...new Set(invitations.map((i) => i.campaign).filter(Boolean))].join(" + ") || "Untitled campaign";
  return { ok: !issues.some((i) => i.level === "error"), creators, invitations, issues, managerEmails, campaignName };
}
