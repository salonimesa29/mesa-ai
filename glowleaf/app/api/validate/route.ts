import { NextResponse } from "next/server";
import { parseRoster } from "@/lib/roster";

// Dry run: parse + validate the roster, return what we found. Nothing is stored or sent.
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "no file" }, { status: 400 });
  const r = parseRoster(Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ ...r, fileName: file.name });
}
