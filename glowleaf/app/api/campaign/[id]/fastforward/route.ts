import { NextResponse } from "next/server";
import { fastForward } from "@/lib/engine";

export const maxDuration = 60;
// Demo control: move this campaign's clock forward so reminders and timeouts can be shown live.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { minutes } = await req.json().catch(() => ({ minutes: 30 }));
  const m = Math.max(1, Math.min(120, Number(minutes) || 30));
  return NextResponse.json(await fastForward(id, m));
}
