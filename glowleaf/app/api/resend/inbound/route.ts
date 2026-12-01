import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { receiveReply } from "@/lib/engine";
import { logEvent } from "@/lib/db";
import { isAutoReply, routeReply, stripQuoted } from "@/lib/routing";

export const maxDuration = 60;

// Resend inbound webhook (event "email.received"). Resend signs every call with Svix headers; we
// verify the signature against RESEND_WEBHOOK_SECRET, then fetch the full email (the webhook only
// carries metadata) and hand the reply to the engine.
function verify(raw: string, h: Headers) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return false;
  const id = h.get("svix-id"), ts = h.get("svix-timestamp"), sig = h.get("svix-signature");
  if (!id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 5 * 60) return false; // replay window
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest();
  return sig.split(" ").some((part) => {
    const [, b64] = part.split(",");
    if (!b64) return false;
    const got = Buffer.from(b64, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verify(raw, req.headers)) return NextResponse.json({ error: "bad signature" }, { status: 401 });
  const ev = JSON.parse(raw);
  if (ev.type !== "email.received") return NextResponse.json({ ignored: ev.type });
  const d = ev.data || {};

  const r = await fetch(`https://api.resend.com/emails/receiving/${d.email_id}`, {
    headers: { Authorization: `Bearer ${process.env.RESEND_FULL_API_KEY || process.env.RESEND_API_KEY}` },
    cache: "no-store",
  });
  if (!r.ok) {
    await logEvent(null, null, "system", "inbound_fetch_failed", { email_id: d.email_id, status: r.status });
    return NextResponse.json({ error: `fetch ${r.status}` }, { status: 502 }); // non-2xx → Resend retries
  }
  const mail = await r.json();
  const to: string[] = [...(mail.to || d.to || []), ...(mail.received_for || d.received_for || []), ...(mail.cc || [])];
  const from = String(mail.from || d.from || "");
  const subject = String(mail.subject || d.subject || "");
  const own = (process.env.RESEND_FROM || "").toLowerCase();
  const inv = await routeReply({ to, subject, from }, own ? [own] : []);
  if (!inv) {
    await logEvent(null, null, "system", "inbound_unmatched", { from, subject, to });
    return NextResponse.json({ unmatched: true });
  }
  if (isAutoReply(subject, mail.headers || {})) {
    await logEvent(inv.campaign_id, inv.id, "system", "auto_reply_ignored", { subject });
    return NextResponse.json({ ignored: "auto-reply" });
  }
  const html = String(mail.html || "");
  const text = stripQuoted(mail.text || html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " "));
  if (!text) return NextResponse.json({ empty: true });
  const out = await receiveReply(inv.id, text, "email", mail.message_id || d.message_id || d.email_id);
  return NextResponse.json({ invite: inv.invite_id, result: (out as any)?.status ?? (out as any)?.skipped ?? "ok" });
}
