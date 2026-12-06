import { and, desc, eq } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { approvals } from "@/db/schema";
import { clientDetail } from "@/jobs/guard";

// The review queue: things an engine wants done that only the owner may allow.
// Today one kind exists: an outreach email draft from the lead engine.
// Approving records the owner's decision and nothing else. There is no send
// path here: the owner sends the email by hand from their own mailbox.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

export const ACTIONS = ["outreach_email"] as const;
export type Action = (typeof ACTIONS)[number];
export type Failure = { error: string; status: 400 | 404 | 409 };
export const isFailure = (v: unknown): v is Failure => typeof v === "object" && v !== null && "error" in v && "status" in v;

export const MAX = { subject: 200, body: 6000, short: 300 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type OutreachPayload = {
  company: string;
  to: string;
  subject: string;
  body: string;
  /** Where the address was published, so the owner can check it. */
  addressSource: string;
  /** Why this company, in the lead engine's words. */
  reason: string;
};

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

/** Checks a submitted item. Returns the clean payload or a plain reason. */
export function checkSubmission(action: unknown, payload: unknown): { action: Action; payload: OutreachPayload } | Failure {
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) return { error: "action must be outreach_email.", status: 400 };
  if (typeof payload !== "object" || payload === null) return { error: "payload must be an object.", status: 400 };
  const p = payload as Record<string, unknown>;
  const company = str(p.company, MAX.short);
  const to = str(p.to, MAX.short);
  const subject = str(p.subject, MAX.subject);
  const body = str(p.body, MAX.body);
  const addressSource = str(p.addressSource, MAX.short);
  const reason = str(p.reason, 1000);
  if (!company || !to || !subject || !body) return { error: "company, to, subject and body are required (subject up to 200, body up to 6000 characters).", status: 400 };
  if (!EMAIL.test(to)) return { error: "to must be one email address.", status: 400 };
  if (!addressSource) return { error: "addressSource is required: where the address was published.", status: 400 };
  const found = clientDetail(`${subject}\n${body}`);
  if (found) return { error: `The draft looks like it contains ${found}. Client detail never goes into the queue.`, status: 400 };
  return { action: "outreach_email", payload: { company, to, subject, body, addressSource, reason: reason ?? "" } };
}

export async function submit(db: Db, action: unknown, payload: unknown): Promise<{ id: string } | Failure> {
  const ok = checkSubmission(action, payload);
  if (isFailure(ok)) return ok;
  const [row] = await db.insert(approvals).values({ action: ok.action, payload: ok.payload }).returning({ id: approvals.id });
  return { id: row!.id };
}

export const listPending = (db: Db) => db.select().from(approvals).where(eq(approvals.status, "pending")).orderBy(desc(approvals.createdAt));
/** What the front desk may see: who and what, never the address or the body. */
export function pendingSummary(rows: { id: string; payload: unknown; createdAt: Date }[]) {
  return rows.map((r) => {
    const p = r.payload as Partial<OutreachPayload>;
    return { id: r.id, company: String(p.company ?? ""), subject: String(p.subject ?? ""), createdAt: r.createdAt.toISOString() };
  });
}

/** Decide a pending item once. A decided item never changes. */
export async function decide(db: Db, id: string, decision: "approved" | "rejected"): Promise<{ ok: true } | Failure> {
  if (!UUID.test(id)) return { error: "Unknown item.", status: 404 };
  const [row] = await db
    .update(approvals)
    .set({ status: decision, decidedAt: new Date() })
    .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
    .returning({ id: approvals.id });
  if (row) return { ok: true };
  const [exists] = await db.select({ id: approvals.id }).from(approvals).where(eq(approvals.id, id));
  return exists ? { error: "Already decided.", status: 409 } : { error: "Unknown item.", status: 404 };
}
