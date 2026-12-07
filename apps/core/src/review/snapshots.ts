import { asc } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { leadSnapshots } from "@/db/schema";
import { clientDetail } from "@/jobs/guard";

// The lead engine (on the PC or the laptop) pushes its ranked list here, so
// every face reads the same list from the core. Outbound from the engine only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;
export type Failure = { error: string; status: 400 };
export const isFailure = (v: unknown): v is Failure => typeof v === "object" && v !== null && "error" in v;

export const MAX_PUSH = 200;
const SEGMENTS = ["ecommerce", "fintech"];
const TRACKS = ["store", "key_account"];
export type Lead = { name: string; domain: string; segment: string; track: string; total: number | null; need: string; reason: string; suggested: string };

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

/** Checks a pushed list. Returns clean leads, ranked in the order given, or a plain reason. */
export function checkPush(body: unknown): Lead[] | Failure {
  const list = (body as { leads?: unknown } | null)?.leads;
  if (!Array.isArray(list)) return { error: "Send { leads: [...] }.", status: 400 };
  if (list.length > MAX_PUSH) return { error: `At most ${MAX_PUSH} leads per push.`, status: 400 };
  const seen = new Set<string>();
  const out: Lead[] = [];
  for (const raw of list) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const domain = text(r.domain, 200)?.toLowerCase();
    const name = text(r.name, 200);
    const reason = typeof r.reason === "string" ? r.reason.slice(0, 400) : "";
    if (!domain || !name || !SEGMENTS.includes(String(r.segment)) || !TRACKS.includes(String(r.track))) return { error: "Each lead needs domain, name, a known segment and a known track.", status: 400 };
    if (/@/.test(domain) || /@/.test(name) || /@/.test(reason)) return { error: "No email addresses in a lead.", status: 400 };
    if (seen.has(domain)) continue;
    seen.add(domain);
    const found = clientDetail(`${name}\n${reason}`);
    if (found) return { error: `A lead looks like it contains ${found}.`, status: 400 };
    out.push({
      name,
      domain,
      segment: String(r.segment),
      track: String(r.track),
      total: typeof r.total === "number" && Number.isFinite(r.total) ? Math.round(r.total) : null,
      need: typeof r.need === "string" ? r.need.slice(0, 80) : "",
      reason,
      suggested: typeof r.suggested === "string" ? r.suggested.slice(0, 120) : "",
    });
  }
  return out;
}

/** Replace the whole list. Anything not pushed again is gone. */
export async function replaceAll(db: Db, leads: Lead[]): Promise<number> {
  await db.transaction(async (tx) => {
    await tx.delete(leadSnapshots);
    if (leads.length) await tx.insert(leadSnapshots).values(leads.map((l, i) => ({ ...l, rank: i + 1 })));
  });
  return leads.length;
}

export async function list(db: Db, opts: { segment?: string; track?: string; limit?: number }) {
  const limit = Math.min(20, Math.max(1, Math.floor(opts.limit ?? 5) || 5));
  const rows = await db.select().from(leadSnapshots).orderBy(asc(leadSnapshots.rank));
  return rows
    .filter((r) => (!opts.segment || r.segment === opts.segment) && (!opts.track || r.track === opts.track))
    .slice(0, limit)
    .map((r, i) => ({ rank: i + 1, name: r.name, domain: r.domain, segment: r.segment, track: r.track, total: r.total, need: r.need, reason: r.reason, suggested: r.suggested }));
}
