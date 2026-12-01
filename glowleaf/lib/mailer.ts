// Email delivery through Resend.
// MAIL_MODE=live: every email goes to its real recipient (creators and managers from the roster),
//   from RESEND_FROM — an address on a domain verified in Resend (Resend refuses other recipients
//   without one).
// MAIL_MODE=sandbox: every email goes to RESEND_TO (our own inbox), intended recipient printed on top.
// MAIL_MODE=log: records only, no delivery.
// Replies: Reply-To is gl-<campaign8>-<inv-xxx>@RESEND_REPLY_DOMAIN (the account's <id>.resend.app
// receiving domain, or a custom receiving domain). Resend posts each reply to /api/resend/inbound.
// Gmail SMTP is kept only as a fallback when no Resend key is configured.
import nodemailer from "nodemailer";

export type MailMode = "sandbox" | "live" | "log";
export const mailMode = () => (process.env.MAIL_MODE || "sandbox") as MailMode;

const FROM_NAME = "Glowleaf Creator Team";

export function replyAddress(campaignId: string, inviteId: string) {
  const tag = `gl-${campaignId.slice(0, 8)}-${inviteId.toLowerCase()}`;
  const domain = process.env.MAIL_PROVIDER === "gmail" ? "" : process.env.RESEND_REPLY_DOMAIN;
  if (domain) return `${tag}@${domain}`;
  const inbox = process.env.GMAIL_ADDRESS;
  if (!inbox) return undefined;
  const [local, d] = inbox.split("@");
  return `${local}+${tag}@${d}`;
}

// Placeholder domains (RFC 2606) can never receive mail: don't try, and say so in the log.
const PLACEHOLDER = /@([^@]+\.)?(example\.(com|org|net)|test|invalid|example|localhost)$/i;
export const isPlaceholder = (addr: string) => PLACEHOLDER.test(addr.trim());

async function viaResend(from: string, to: string, subject: string, text: string, replyTo: string | undefined, label: string) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    }).catch(() => null);
    if (r?.ok) return { delivered: true, note: label };
    const status = r?.status ?? 0;
    if (status && status !== 429 && status < 500) return { delivered: false, note: `Resend ${status}: ${(await r!.text()).slice(0, 140)}` };
    await new Promise((res) => setTimeout(res, 700 * 2 ** i)); // 429 / 5xx / network: back off and retry
  }
  return { delivered: false, note: "Resend retries exhausted" };
}

let transport: nodemailer.Transporter | null = null;
async function viaGmail(to: string, subject: string, text: string, replyTo: string | undefined, label: string) {
  const user = process.env.GMAIL_ADDRESS;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return { delivered: false, note: "no email provider configured — logged only" };
  if (!transport) transport = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } }); // works for Gmail and Google Workspace
  try {
    await transport.sendMail({ from: `"${FROM_NAME}" <${user}>`, to, subject, text, ...(replyTo ? { replyTo } : {}) });
    return { delivered: true, note: label };
  } catch (e: any) {
    return { delivered: false, note: `send failed: ${String(e.message).slice(0, 140)}` };
  }
}

// Brevo transactional API. Needs no domain: the sender (BREVO_SENDER, e.g. the manager's own email)
// only has to be verified once in Brevo with a code sent to that inbox. Free plan: 300 emails/day.
async function viaBrevo(to: string, subject: string, text: string, replyTo: string | undefined) {
  const key = process.env.BREVO_API_KEY;
  const sender = process.env.BREVO_SENDER;
  if (!key || !sender) return { delivered: false, note: "not sent: BREVO_API_KEY / BREVO_SENDER not set" };
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { name: FROM_NAME, email: sender }, to: [{ email: to }], subject, textContent: text, ...(replyTo ? { replyTo: { email: replyTo } } : {}) }),
    }).catch(() => null);
    if (r?.ok) return { delivered: true, note: `sent to ${to}` };
    const status = r?.status ?? 0;
    if (status && status !== 429 && status < 500) return { delivered: false, note: `Brevo ${status}: ${(await r!.text()).slice(0, 140)}` };
    await new Promise((res) => setTimeout(res, 700 * 2 ** i));
  }
  return { delivered: false, note: "Brevo retries exhausted" };
}

export async function deliver(opts: { to: string; subject: string; body: string; replyTo?: string }): Promise<{ delivered: boolean; note: string }> {
  const mode = mailMode();
  if (mode === "log") return { delivered: false, note: "logged only (MAIL_MODE=log)" };
  // MAIL_PROVIDER=gmail sends through a Google account (Gmail or Google Workspace) even if a Resend key exists.
  const resend = process.env.MAIL_PROVIDER !== "gmail" && !!process.env.RESEND_API_KEY;

  if (mode === "sandbox") {
    const text = `[Sandbox delivery · intended for ${opts.to}]\n\n${opts.body}`;
    const inbox = process.env.SANDBOX_INBOX || process.env.RESEND_TO || process.env.GMAIL_ADDRESS || "";
    const from = process.env.RESEND_FROM ? `${FROM_NAME} <${process.env.RESEND_FROM}>` : `${FROM_NAME} <onboarding@resend.dev>`;
    return resend ? viaResend(from, inbox, opts.subject, text, opts.replyTo, "sent to sandbox inbox") : viaGmail(inbox, opts.subject, text, opts.replyTo, "sent to sandbox inbox");
  }

  // live: the real recipient
  if (isPlaceholder(opts.to)) return { delivered: false, note: `not sent: ${opts.to} is a placeholder address` };
  if (process.env.MAIL_PROVIDER === "brevo") return viaBrevo(opts.to, opts.subject, opts.body, opts.replyTo);
  if (resend) {
    if (!process.env.RESEND_FROM) return { delivered: false, note: "not sent: RESEND_FROM (an address on a Resend-verified domain) is not set" };
    return viaResend(`${FROM_NAME} <${process.env.RESEND_FROM}>`, opts.to, opts.subject, opts.body, opts.replyTo, `sent to ${opts.to}`);
  }
  return viaGmail(opts.to, opts.subject, opts.body, opts.replyTo, `sent to ${opts.to}`);
}
