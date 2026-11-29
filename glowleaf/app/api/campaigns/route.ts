import { NextResponse } from "next/server";
import { read } from "@/lib/db";

export async function GET() {
  const [campaigns, invs] = await Promise.all([read("gl_campaigns", {}, "created_at desc", 30), read<any>("gl_invitations", {}, undefined, 5000)]);
  const stats = campaigns.map((c: any) => {
    const mine = invs.filter((i) => i.campaign_id === c.id);
    const n = (s: string) => mine.filter((i) => i.status === s).length;
    return { ...c, total: mine.length, confirmed: n("CONFIRMED"), declined: n("DECLINED"), escalated: n("ESCALATED"), no_response: n("NO_RESPONSE"), spend: mine.reduce((a, i) => a + (Number(i.agreed_fee) || 0), 0) };
  });
  return NextResponse.json(stats);
}
