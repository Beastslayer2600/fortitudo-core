import { NextResponse } from "next/server";
import { db } from "@/db";
import { callerOf } from "@/jobs/service-auth";
import { isFailure, listPending, pendingSummary, submit } from "@/review/queue";

export const dynamic = "force-dynamic";

// POST /api/approvals  { action: "outreach_email", payload }  ->  { id }
// Worker token only (an engine such as the lead tool). Puts an item in the
// owner's review queue as pending. It cannot decide, send, or read anything.
export async function POST(req: Request) {
  if ((await callerOf(req)) !== "worker") return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let body: { action?: unknown; payload?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON with an action and a payload." }, { status: 400 });
  }
  const made = await submit(db(), body.action, body.payload);
  if (isFailure(made)) return NextResponse.json({ error: made.error }, { status: made.status });
  return NextResponse.json(made, { status: 201 });
}

// GET /api/approvals?status=pending  ->  { items: { id, company, subject, createdAt }[] }
// The front desk and the owner. Read only, and only a short summary: no
// address and no email body leave the review page.
export async function GET(req: Request) {
  const caller = await callerOf(req);
  if (caller !== "frontdesk" && caller !== "owner") return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if ((new URL(req.url).searchParams.get("status") ?? "pending") !== "pending") return NextResponse.json({ error: "status must be pending." }, { status: 400 });
  return NextResponse.json({ items: pendingSummary(await listPending(db())) });
}
