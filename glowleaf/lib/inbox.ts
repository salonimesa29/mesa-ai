// Optional Gmail IMAP reader (only used when GMAIL_ADDRESS + GMAIL_APP_PASSWORD are set).
// The default reply path is Resend inbound → /api/resend/inbound.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { receiveReply } from "./engine";
import { isAutoReply, routeReply, stripQuoted } from "./routing";

export { stripQuoted };

export async function pollInbox() {
  const user = process.env.GMAIL_ADDRESS;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return { skipped: "Gmail inbox not configured (replies arrive via Resend webhook)", handled: [] as any[] };
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false });
  const handled: any[] = [];
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    const since = new Date(Date.now() - 3 * 86400000);
    const uids = (await client.search({ seen: false, since, or: [{ to: "gl-" }, { subject: "[INV-" }] }, { uid: true })) || [];
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const mail = await simpleParser(msg.source as Buffer);
      const to = [mail.to, mail.cc].flat().filter(Boolean).map((a: any) => a.text).concat(String(mail.headers.get("delivered-to") || ""));
      const inv = await routeReply({ to, subject: mail.subject || "", from: mail.from?.text || "" }, [user.toLowerCase()]);
      if (!inv) continue; // not ours: leave it unread
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      const headers: Record<string, string> = {};
      for (const [k, v] of mail.headers) headers[k] = String(v);
      if (isAutoReply(mail.subject || "", headers)) continue;
      const text = stripQuoted(mail.text || "");
      if (!text) continue;
      const r = await receiveReply(inv.id, text, "email", mail.messageId || `uid-${uid}`);
      handled.push({ invite: inv.invite_id, result: (r as any)?.status ?? (r as any)?.skipped ?? "ok" });
    }
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return { handled };
}
