import { NextResponse } from "next/server";
import { parseRoster } from "@/lib/roster";
import { isPlaceholder, mailMode } from "@/lib/mailer";

// Dry run: parse + validate the roster, return what we found. Nothing is stored or sent.
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "no file" }, { status: 400 });
  const r = parseRoster(Buffer.from(await file.arrayBuffer()));
  const placeholders = r.creators.filter((c) => c.email && isPlaceholder(c.email)).map((c) => c.email);
  return NextResponse.json({ ...r, fileName: file.name, mail: mailMode(), placeholders });
}
