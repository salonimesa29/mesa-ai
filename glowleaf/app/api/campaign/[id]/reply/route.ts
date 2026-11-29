import { NextResponse } from "next/server";
import { receiveReply } from "@/lib/engine";

export const maxDuration = 60;

// The creator simulator: a reply typed in the app goes through exactly the same path as an email.
export async function POST(req: Request) {
  const { invitationId, text } = await req.json();
  if (!invitationId || !String(text || "").trim()) return NextResponse.json({ error: "invitationId and text required" }, { status: 400 });
  try {
    return NextResponse.json(await receiveReply(invitationId, String(text).slice(0, 4000), "simulator"));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
