// Reads creator replies from the sandbox inbox over Gmail IMAP. Every outbound creator email has
// Reply-To <inbox>+gl-<campaign8>-<inv-xxx>@…, so the thread is known from the address alone.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { read } from "./db";
import { receiveReply } from "./engine";
import type { Invitation } from "./types";

export function stripQuoted(text: string) {
  const out: string[] = [];
  for (const l of (text || "").replace(/\r/g, "").split("\n")) {
    if (/^On .+wrote:\s*$/i.test(l.trim()) || /^-{2,}\s*Original Message/i.test(l) || /^From: .+/.test(l) || /^\[Sandbox delivery/.test(l)) break;
    if (l.trim().startsWith(">")) continue;
    out.push(l);
  }
  return out.join("\n").trim();
}

export async function pollInbox() {
  const user = process.env.GMAIL_ADDRESS;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return { error: "inbox not configured", handled: [] as any[] };
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false });
  const handled: any[] = [];
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    const since = new Date(Date.now() - 2 * 86400000);
    const uids = (await client.search({ seen: false, to: "+gl-", since }, { uid: true })) || [];
    for (const uid of uids) {
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const mail = await simpleParser(msg.source as Buffer);
      const toText = [mail.to, mail.cc].flat().filter(Boolean).map((a: any) => a.text).join(" ") + " " + (mail.headers.get("delivered-to") || "");
      const m = toText.match(/\+gl-([0-9a-f]{8})-(inv-[a-z0-9-]+)@/i);
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      if (!m) continue;
      const [, prefix, invId] = m;
      const invs = await read<Invitation>("gl_invitations", { invite_id: invId.toUpperCase() });
      const inv = invs.find((i) => i.campaign_id.startsWith(prefix.toLowerCase()));
      if (!inv) continue;
      const text = stripQuoted(mail.text || "");
      if (!text) continue;
      const r = await receiveReply(inv.id, text, "email", mail.messageId || `uid-${uid}`);
      handled.push({ invite: inv.invite_id, result: (r as any)?.status ?? r });
    }
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return { handled };
}
