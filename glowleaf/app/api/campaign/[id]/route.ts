import { NextResponse } from "next/server";
import { snapshot } from "@/lib/engine";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await snapshot(id));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 404 });
  }
}
