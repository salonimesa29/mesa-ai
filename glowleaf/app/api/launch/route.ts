import { NextResponse } from "next/server";
import { parseRoster } from "@/lib/roster";
import { launch } from "@/lib/engine";

export const maxDuration = 120;

// Upload = launch. A valid roster starts outreach; an invalid one is recorded as rejected, the
// manager is emailed the list of problems, and nothing goes out to creators.
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "no file" }, { status: 400 });
  const roster = parseRoster(Buffer.from(await file.arrayBuffer()));
  try {
    const { campaign, rejected } = await launch(roster, file.name);
    return NextResponse.json({ id: campaign.id, rejected, issues: roster.issues, managerEmails: roster.managerEmails });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
