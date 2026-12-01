// Works out which invitation an incoming reply belongs to. Shared by the Resend inbound webhook
// and the (optional) Gmail IMAP reader.
//   1. Reply-To address  gl-<campaign8>-<inv-xxx>@<reply domain>  (or <gmail>+gl-…@gmail.com)
//   2. Subject "[INV-xxx]" + the sender is that invitation's creator (for clients that ignore Reply-To)
import { read } from "./db";
import type { Campaign, Invitation } from "./types";

export async function routeReply(m: { to: string[]; subject: string; from: string }, ownAddresses: string[] = []): Promise<Invitation | null> {
  const tag = m.to.join(" ").match(/gl-([0-9a-f]{8})-(inv-[a-z0-9-]+)@/i);
  if (tag) {
    const invs = await read<Invitation>("gl_invitations", { invite_id: tag[2].toUpperCase() });
    const hit = invs.find((i) => i.campaign_id.startsWith(tag[1].toLowerCase()));
    if (hit) return hit;
  }
  const inv = (m.subject || "").match(/\[(INV-[A-Za-z0-9-]+)\]/);
  const from = (m.from.match(/<([^>]+)>/)?.[1] || m.from).trim().toLowerCase();
  if (!inv || !from || ownAddresses.includes(from)) return null;
  const cands = (await read<Invitation>("gl_invitations", { invite_id: inv[1].toUpperCase() })).filter((i) => i.creator_email.toLowerCase() === from);
  if (!cands.length) return null;
  if (cands.length === 1) return cands[0];
  const running = await read<Campaign>("gl_campaigns", { status: "running" });
  return cands.find((c) => running.some((k) => k.id === c.campaign_id)) || cands.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
}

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

export function isAutoReply(subject: string, headers: Record<string, string>) {
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  if (h["auto-submitted"] && h["auto-submitted"] !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"]) return true;
  return /^(automatic reply|auto(-|\s)?reply|out of (the )?office|ooo\b)/i.test(subject || "");
}
