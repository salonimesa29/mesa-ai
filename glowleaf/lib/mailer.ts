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

// Resend transport (used in sandbox mode when RESEND_API_KEY is set). Without a verified domain Resend
// only delivers to the account owner's inbox, which is exactly the sandbox behaviour we want.
async function viaResend(to: string, subject: string, text: string, replyTo?: string) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Glowleaf Creator Team <onboarding@resend.dev>", to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    }).catch(() => null);
    if (r?.ok) return { delivered: true, note: "sent to sandbox inbox (Resend)" };
    const status = r?.status ?? 0;
    if (status && status !== 429 && status < 500) return { delivered: false, note: `Resend ${status}: ${(await r!.text()).slice(0, 120)}` };
    await new Promise((res) => setTimeout(res, 700 * 2 ** i));
  }
  return { delivered: false, note: "Resend retries exhausted" };
}

export async function deliver(opts: { to: string; subject: string; body: string; replyTo?: string }): Promise<{ delivered: boolean; note: string }> {
  const mode = mailMode();
  if (mode === "log") return { delivered: false, note: "logged only (MAIL_MODE=log)" };
  const sandbox = mode === "sandbox";
  const text = (sandbox ? `[Sandbox delivery · intended for ${opts.to}]\n\n` : "") + opts.body;
  if (process.env.RESEND_API_KEY && sandbox) return viaResend(process.env.SANDBOX_INBOX || process.env.RESEND_TO!, opts.subject, text, opts.replyTo);
  const t = smtp();
  if (!t) return { delivered: false, note: "SMTP not configured — logged only" };
  const to = sandbox ? process.env.SANDBOX_INBOX || process.env.GMAIL_ADDRESS! : opts.to;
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
