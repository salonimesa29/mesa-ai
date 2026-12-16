// One address both sends and reads: SYSTEM_EMAIL (anchorline@untiabfla.resend.app).
//  - Sending: Brevo transactional API, with SYSTEM_EMAIL as a verified Brevo sender.
//  - Reading: the address sits on the account's Resend receiving domain; the system polls Resend's
//    received-emails API every couple of minutes (no webhook needed, so nothing is lost if a call fails).
import { insert } from "./db";

export const SYSTEM_EMAIL = () => process.env.SYSTEM_EMAIL || "anchorline@untiabfla.resend.app";
export const KARTHIK = () => (process.env.KARTHIK_EMAIL || "squad_1@pg27.mesaschool.co").toLowerCase();
const FROM_NAME = "Anchorline Pilot";

export async function send(opts: { to: string[]; subject: string; html: string; text: string; inReplyTo?: string; kind: string }) {
  const body: any = {
    sender: { name: FROM_NAME, email: SYSTEM_EMAIL() },
    to: opts.to.map((email) => ({ email })),
    replyTo: { email: SYSTEM_EMAIL(), name: FROM_NAME },
    subject: opts.subject,
    htmlContent: opts.html,
    textContent: opts.text,
  };
  if (opts.inReplyTo) body.headers = { "In-Reply-To": opts.inReplyTo, References: opts.inReplyTo };
  let id = "", error = "";
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY || "", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }) as any);
    if (r.ok) { id = (await r.json()).messageId; error = ""; break; }
    error = `Brevo ${r.status}: ${(await r.text()).slice(0, 160)}`;
    if (r.status && r.status < 500 && r.status !== 429) break;
    await new Promise((res) => setTimeout(res, 1000 * 2 ** i));
  }
  await insert("al_emails", {
    id: id || `out-failed-${Date.now()}`, direction: "out", from_addr: SYSTEM_EMAIL(), to_addr: opts.to.join(", "),
    subject: opts.subject, body: opts.text.slice(0, 20000), kind: opts.kind, action: error || "sent", handled: true,
  }).catch(() => null);
  return { ok: !!id, id, error };
}

export type Inbound = { id: string; from: string; fromName: string; to: string[]; subject: string; text: string; messageId: string; at: string };

const addr = (s: string) => ((s.match(/<([^>]+)>/) || [])[1] || s).trim().toLowerCase();

export async function listInbound(limit = 30): Promise<Inbound[]> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return [];
  const r = await fetch(`https://api.resend.com/emails/receiving?limit=${limit}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`Resend list ${r.status}`);
  const d = await r.json();
  const mine = (d.data || []).filter((e: any) => (e.to || []).some((t: string) => addr(t) === SYSTEM_EMAIL().toLowerCase()) || (e.cc || []).some((t: string) => addr(t) === SYSTEM_EMAIL().toLowerCase()));
  return mine.map((e: any) => ({ id: e.id, from: addr(e.from), fromName: e.from, to: e.to, subject: e.subject || "", text: "", messageId: e.message_id, at: e.created_at }));
}

export async function inboundBody(id: string): Promise<string> {
  const r = await fetch(`https://api.resend.com/emails/receiving/${id}`, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, cache: "no-store" });
  if (!r.ok) return "";
  const d = await r.json();
  let t: string = d.text || (d.html || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ");
  // drop the quoted earlier message so only the new instruction is read
  t = t.split(/\n(?:On .{5,120}wrote:|-{2,} ?Original Message|From: Anchorline)/)[0];
  return t.replace(/&nbsp;/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 6000);
}
