import { NextResponse } from "next/server";
import { db } from "@/db";
import { callerOf } from "@/jobs/service-auth";
import { checkPush, isFailure, list, replaceAll } from "@/review/snapshots";

export const dynamic = "force-dynamic";

// POST { leads: [...] }  worker token: the lead engine replaces its ranked list.
export async function POST(req: Request) {
  if ((await callerOf(req)) !== "worker") return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  const ok = checkPush(body);
  if (isFailure(ok)) return NextResponse.json({ error: ok.error }, { status: ok.status });
  return NextResponse.json({ stored: await replaceAll(db(), ok) });
}

// GET ?segment=&track=&limit=  front desk or owner: read only.
export async function GET(req: Request) {
  const caller = await callerOf(req);
  if (caller !== "frontdesk" && caller !== "owner") return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const segment = q.get("segment") ?? "";
  const track = q.get("track") ?? "";
  if ((segment && !["ecommerce", "fintech"].includes(segment)) || (track && !["store", "key_account"].includes(track))) return NextResponse.json({ error: "segment is ecommerce or fintech; track is store or key_account." }, { status: 400 });
  return NextResponse.json({ leads: await list(db(), { segment, track, limit: Number(q.get("limit") ?? 5) }) });
}
