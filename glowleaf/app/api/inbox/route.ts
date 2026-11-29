import { NextResponse } from "next/server";
import { pollInbox } from "@/lib/inbox";

export const maxDuration = 60;
// "Check inbox" button: pull real email replies now instead of waiting for the next cron minute.
export async function POST() {
  try {
    return NextResponse.json(await pollInbox());
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
