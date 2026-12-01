// Email delivery.
// MAIL_MODE=live: every email goes to its real recipient (creators and managers from the roster).
//   Transport: Gmail SMTP (GMAIL_ADDRESS + GMAIL_APP_PASSWORD), or Resend when RESEND_FROM is set
//   to an address on a domain verified in Resend.
// MAIL_MODE=sandbox: every email goes to our own inbox instead, with the intended recipient on top.
// MAIL_MODE=log: records only, no delivery.
// Reply-To is <gmail>+gl-<campaign>-<invite>@…, so replies land in the Gmail inbox that lib/inbox.ts reads.
import nodemailer from "nodemailer";

export type MailMode = "sandbox" | "live" | "log";
export const mailMode = () => (process.env.MAIL_MODE || "sandbox") as MailMode;

let transport: nodemailer.Transporter | null = null;
function smtp() {
  const user = process.env.GMAIL_ADDRESS;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return null;
  if (!transport) transport = nodemailer.createTransport({ service: "gmail", pool: true, maxConnections: 2, auth: { user, pass } });
  return transport;
}

export function replyAddress(campaignId: string, inviteId: string) {
  const inbox = process.env.GMAIL_ADDRESS;
  if (!inbox) return undefined;
  const [local, domain] = inbox.split("@");
  return `${local}+gl-${campaignId.slice(0, 8)}-${inviteId.toLowerCase()}@${domain}`;
}

// Placeholder domains (RFC 2606) can never receive mail: don't try, and say so in the log.
const PLACEHOLDER = /@([^@]+\.)?(example\.(com|org|net)|test|invalid|example|localhost)$/i;
export const isPlaceholder = (addr: string) => PLACEHOLDER.test(addr.trim());

const FROM_NAME = "Glowleaf Creator Team";

async function viaResend(from: string, to: string, subject: string, text: string, replyTo: string | undefined, label: string) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    }).catch(() => null);
    if (r?.ok) return { delivered: true, note: label };
    const status = r?.status ?? 0;
    if (status && status !== 429 && status < 500) return { delivered: false, note: `Resend ${status}: ${(await r!.text()).slice(0, 120)}` };
    await new Promise((res) => setTimeout(res, 700 * 2 ** i));
  }
  return { delivered: false, note: "Resend retries exhausted" };
}

async function viaGmail(to: string, subject: string, text: string, replyTo: string | undefined, label: string) {
  const t = smtp();
  if (!t) return { delivered: false, note: "Gmail not configured (GMAIL_ADDRESS / GMAIL_APP_PASSWORD) — logged only" };
  for (let i = 0; i < 3; i++) {
    try {
      await t.sendMail({ from: `"${FROM_NAME}" <${process.env.GMAIL_ADDRESS}>`, to, subject, text, ...(replyTo ? { replyTo } : {}) });
      return { delivered: true, note: label };
    } catch (e: any) {
      const permanent = ["EACCES", "ECONNREFUSED", "EAUTH", "EENVELOPE"].includes(e.code) || (e.responseCode >= 500 && e.responseCode < 600 && e.responseCode !== 554);
      if (i === 2 || permanent) return { delivered: false, note: `send failed: ${String(e.message).slice(0, 140)}` };
      await new Promise((r) => setTimeout(r, 700 * 2 ** i));
    }
  }
  return { delivered: false, note: "send failed" };
}

export async function deliver(opts: { to: string; subject: string; body: string; replyTo?: string }): Promise<{ delivered: boolean; note: string }> {
  const mode = mailMode();
  if (mode === "log") return { delivered: false, note: "logged only (MAIL_MODE=log)" };

  if (mode === "sandbox") {
    const text = `[Sandbox delivery · intended for ${opts.to}]\n\n${opts.body}`;
    if (process.env.RESEND_API_KEY) return viaResend(`${FROM_NAME} <onboarding@resend.dev>`, process.env.SANDBOX_INBOX || process.env.RESEND_TO!, opts.subject, text, opts.replyTo, "sent to sandbox inbox (Resend)");
    return viaGmail(process.env.SANDBOX_INBOX || process.env.GMAIL_ADDRESS!, opts.subject, text, opts.replyTo, "sent to sandbox inbox");
  }

  // live: the real recipient
  if (isPlaceholder(opts.to)) return { delivered: false, note: `not sent: ${opts.to} is a placeholder address` };
  if (process.env.RESEND_FROM && process.env.RESEND_API_KEY) return viaResend(`${FROM_NAME} <${process.env.RESEND_FROM}>`, opts.to, opts.subject, opts.body, opts.replyTo, `sent to ${opts.to}`);
  return viaGmail(opts.to, opts.subject, opts.body, opts.replyTo, `sent to ${opts.to}`);
}
