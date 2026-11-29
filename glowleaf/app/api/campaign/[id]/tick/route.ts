import { NextResponse } from "next/server";
import { tick } from "@/lib/engine";

export const maxDuration = 60;
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return NextResponse.json(await tick(id));
}
