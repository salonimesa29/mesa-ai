import { NextResponse } from "next/server";
import { tickAll } from "@/lib/engine";
import { pollInbox } from "@/lib/inbox";

export const maxDuration = 120;

// Called every minute by Supabase pg_cron (pg_net) with the server secret: read new creator
// replies from the inbox, then run the clock on every live campaign.
export async function POST(req: Request) {
  if (req.headers.get("x-cron-secret") !== process.env.GL_SECRET) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  let inbox: any = null;
  try {
    inbox = await pollInbox();
  } catch (e: any) {
    inbox = { error: e.responseText || e.message };
  }
  const ticks = await tickAll();
  return NextResponse.json({ inbox, ticks });
}
