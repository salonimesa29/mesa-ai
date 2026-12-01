// Reads creator replies from the Gmail inbox over IMAP and routes each one to its invitation.
// Matching, in order:
//   1. Reply-To plus-address  <gmail>+gl-<campaign8>-<inv-xxx>@…  (exact thread)
//   2. Subject "[INV-xxx]" + the sender is that invitation's creator (for clients that ignore Reply-To)
// Only messages we can route are marked read, so the rest of the inbox is left alone.
import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import { read } from "./db";
import { receiveReply } from "./engine";
import type { Campaign, Invitation } from "./types";

export function stripQuoted(text: string) {
  const lines = (text || "").replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k].trim();
    // "On Mon, 1 Dec 2026 … wrote:" (Gmail sometimes wraps it over two lines)
    if (/^On .+/i.test(l) && `${l} ${lines[k + 1] || ""}`.includes("wrote:")) break;
    if (/^-{2,}\s*(Original|Forwarded) Message/i.test(l) || /^From: .+/.test(l) || /^\[Sandbox delivery/.test(l) || /^_{5,}$/.test(l)) break;
    if (l.startsWith(">")) continue;
    out.push(lines[k]);
  }
  return out.join("\n").trim();
}

function isAutoReply(mail: ParsedMail) {
  const auto = String(mail.headers.get("auto-submitted") || "").toLowerCase();
  if (auto && auto !== "no") return true;
  if (mail.headers.get("x-autoreply") || mail.headers.get("x-autorespond")) return true;
  return /^(automatic reply|auto(-|\s)?reply|out of (the )?office|ooo\b)/i.test(mail.subject || "");
}

async function route(mail: ParsedMail, own: string): Promise<Invitation | null> {
  const toText = [mail.to, mail.cc].flat().filter(Boolean).map((a: any) => a.text).join(" ") + " " + (mail.headers.get("delivered-to") || "");
  const plus = toText.match(/\+gl-([0-9a-f]{8})-(inv-[a-z0-9-]+)@/i);
  if (plus) {
    const invs = await read<Invitation>("gl_invitations", { invite_id: plus[2].toUpperCase() });
    return invs.find((i) => i.campaign_id.startsWith(plus[1].toLowerCase())) || null;
  }
  const inv = (mail.subject || "").match(/\[(INV-[A-Za-z0-9-]+)\]/);
  const from = (mail.from?.value?.[0]?.address || "").toLowerCase();
  if (!inv || !from || from === own) return null;
  const cands = (await read<Invitation>("gl_invitations", { invite_id: inv[1].toUpperCase() })).filter((i) => i.creator_email.toLowerCase() === from);
  if (!cands.length) return null;
  if (cands.length === 1) return cands[0];
  // same creator + invite ID in several campaigns: prefer a running one, then the newest
  const camps = await read<Campaign>("gl_campaigns", { status: "running" });
  const running = cands.find((c) => camps.some((k) => k.id === c.campaign_id));
  return running || cands.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
}

export async function pollInbox() {
  const user = process.env.GMAIL_ADDRESS;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return { error: "inbox not configured", handled: [] as any[] };
  const own = user.toLowerCase();
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false });
  const handled: any[] = [];
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    const since = new Date(Date.now() - 3 * 86400000);
    const uids = (await client.search({ seen: false, since, or: [{ to: "+gl-" }, { subject: "[INV-" }] }, { uid: true })) || [];
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const mail = await simpleParser(msg.source as Buffer);
      const inv = await route(mail, own);
      if (!inv) continue; // not ours: leave it unread
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      if (isAutoReply(mail)) {
        handled.push({ invite: inv.invite_id, result: "auto-reply ignored" });
        continue;
      }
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
