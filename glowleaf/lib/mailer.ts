// Email delivery over Gmail SMTP.
// MAIL_MODE=sandbox (default): every email really goes out, but to our own sandbox inbox, with the
// intended recipient printed at the top. Reply-To is <inbox>+gl-<campaign>-<invite>@…, so replying
// from the sandbox inbox lands back in the right thread (read by lib/inbox.ts).
// MAIL_MODE=live: sends to the real recipients. MAIL_MODE=log: records only, no delivery.
import nodemailer from "nodemailer";

let transport: nodemailer.Transporter | null = null;
function smtp() {
  const user = process.env.GMAIL_ADDRESS;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return null;
  if (!transport) transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  return transport;
}

export const mailMode = () => (process.env.MAIL_MODE || "sandbox") as "sandbox" | "live" | "log";

export function replyAddress(campaignId: string, inviteId: string) {
  const inbox = process.env.GMAIL_ADDRESS;
  if (!inbox) return undefined;
  const [local, domain] = inbox.split("@");
  return `${local}+gl-${campaignId.slice(0, 8)}-${inviteId.toLowerCase()}@${domain}`;
}

export async function deliver(opts: { to: string; subject: string; body: string; replyTo?: string }): Promise<{ delivered: boolean; note: string }> {
  const mode = mailMode();
  if (mode === "log") return { delivered: false, note: "logged only (MAIL_MODE=log)" };
  const t = smtp();
  if (!t) return { delivered: false, note: "SMTP not configured — logged only" };
  const sandbox = mode === "sandbox";
  const to = sandbox ? process.env.SANDBOX_INBOX || process.env.GMAIL_ADDRESS! : opts.to;
  const text = (sandbox ? `[Sandbox delivery · intended for ${opts.to}]\n\n` : "") + opts.body;
  for (let i = 0; i < 3; i++) {
    try {
      await t.sendMail({ from: `"Glowleaf Creator Team" <${process.env.GMAIL_ADDRESS}>`, to, subject: opts.subject, text, ...(opts.replyTo ? { replyTo: opts.replyTo } : {}) });
      return { delivered: true, note: sandbox ? "sent to sandbox inbox" : "sent" };
    } catch (e: any) {
      if (i === 2 || ["EACCES", "ECONNREFUSED", "EAUTH"].includes(e.code)) return { delivered: false, note: `send failed: ${String(e.message).slice(0, 120)}` };
      await new Promise((r) => setTimeout(r, 700 * 2 ** i));
    }
  }
  return { delivered: false, note: "send failed" };
}
