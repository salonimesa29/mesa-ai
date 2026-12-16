import { NextRequest, NextResponse } from "next/server";
import { tick } from "@/lib/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called every minute by Supabase pg_cron with the shared secret. `?force=report|scan|entries|inbox`
// runs that step now (same secret required).
export async function POST(req: NextRequest) {
  if (req.headers.get("x-cron-secret") !== process.env.AL_SECRET) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const force = req.nextUrl.searchParams.get("force") || undefined;
  const r = await tick({ force });
  return NextResponse.json(r);
}
export async function GET() {
  return NextResponse.json({ ok: true, info: "POST with x-cron-secret runs one tick of the autonomous loop." });
}
