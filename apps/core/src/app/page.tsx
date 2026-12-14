import { and, asc, desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import type { ReactNode } from "react";
import { requireOwner } from "@/auth";
import { Shell } from "@/components/shell";
import { db } from "@/db";
import { contentItems, leadSnapshots, projects, tasks } from "@/db/schema";
import { listPending, pendingSummary } from "@/review/queue";
import { getSignalOverview, signalConfigured } from "@/signal/client";
import { activeJobCount, workerStatus } from "@/worker/service";

export const dynamic = "force-dynamic";

const TZ = "Africa/Johannesburg";
const day = new Intl.DateTimeFormat("en-ZA", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const short = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", timeZone: TZ });
const usd = (n: number) => (n > 0 && n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);

/** One section failing (a table, Signal, the network) never takes the whole screen down. */
async function safe<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat("en-ZA", { hour: "numeric", hour12: false, timeZone: TZ }).format(now));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default async function TodayPage() {
  const user = await requireOwner();
  const d = db();
  const now = new Date();

  const [approvals, drafts, leads, openTasks, machines, activeJobs, signal] = await Promise.all([
    safe(listPending(d).then((rows) => pendingSummary(rows))),
    safe(
      d
        .select({ id: contentItems.id, title: contentItems.title, project: projects.name, updatedAt: contentItems.updatedAt })
        .from(contentItems)
        .innerJoin(projects, eq(projects.id, contentItems.projectId))
        .where(eq(contentItems.status, "draft"))
        .orderBy(desc(contentItems.updatedAt))
        .limit(3),
    ),
    safe(d.select().from(leadSnapshots).orderBy(asc(leadSnapshots.rank)).limit(5)),
    safe(
      d
        .select({ id: tasks.id, title: tasks.title, kind: tasks.kind, due: tasks.due, project: projects.name })
        .from(tasks)
        .innerJoin(projects, eq(projects.id, tasks.projectId))
        .where(and(eq(tasks.status, "open")))
        .orderBy(sql`${tasks.due} asc nulls last`, desc(tasks.createdAt))
        .limit(5),
    ),
    safe(workerStatus(d)),
    safe(activeJobCount(d)),
    signalConfigured() ? safe(getSignalOverview()) : Promise.resolve(null),
  ]);

  const money = signal && signal.ok ? signal.data : null;
  const ideasWaiting = money?.ideas.filter((i) => i.status === "proposed").length ?? 0;
  const workers = machines?.workers.filter((w) => !w.revokedAt) ?? [];
  const online = workers.filter((w) => w.online).length;
  const needs = (approvals?.length ?? 0) + (drafts?.length ?? 0) + ideasWaiting;
  const name = user.email.split("@")[0]?.split(/[._]/)[0] ?? "";

  return (
    <Shell active="today">
      <main className="flex flex-col gap-8 px-gutter py-10">
        <div className="flex flex-col gap-2">
          <p className="label">{day.format(now)}</p>
          <h1 className="font-serif text-2xl text-headline">
            {greeting(now)}
            {name ? `, ${name[0]!.toUpperCase()}${name.slice(1)}` : ""}.
          </h1>
          <p className="text-sm text-muted">{needs ? `${needs} thing${needs === 1 ? "" : "s"} need you today.` : "Nothing is waiting on you."}</p>
        </div>

        <form action="/chat" method="get" className="flex max-w-3xl gap-2">
          <label className="sr-only" htmlFor="q">Ask Fortitudo</label>
          <input id="q" name="q" placeholder="Ask Fortitudo…" autoComplete="off" className="w-full border border-line bg-transparent px-4 py-3 text-text" />
          <button type="submit" className="border border-gold/60 px-4 py-3 text-sm text-headline hover:bg-line">Ask</button>
        </form>

        <div className="grid max-w-5xl gap-6 md:grid-cols-2">
          <Card title="Needs you" href={needs ? undefined : undefined}>
            {approvals === null && drafts === null ? <Muted>Could not load.</Muted> : null}
            {approvals && approvals.length > 0 ? (
              <Row href="/review" label={`${approvals.length} outreach email${approvals.length === 1 ? "" : "s"} to approve`}>
                {approvals.slice(0, 3).map((a) => a.company || a.subject).filter(Boolean).join(" · ")}
              </Row>
            ) : null}
            {drafts && drafts.length > 0 ? (
              <Row href="/drafts" label="Drafts to finish">
                {drafts.map((x) => x.title).join(" · ")}
              </Row>
            ) : null}
            {ideasWaiting ? <Row href="/signal" label={`${ideasWaiting} Signal idea${ideasWaiting === 1 ? "" : "s"} to approve`}>Approve or reject on the Signal page</Row> : null}
            {needs === 0 && (approvals !== null || drafts !== null) ? <Muted>All clear.</Muted> : null}
          </Card>

          <Card title="Mzxit leads" href="/review">
            {leads === null ? <Muted>Could not load.</Muted> : leads.length === 0 ? <Muted>No leads yet. mzxit-leads pushes its ranked list here.</Muted> : (
              <ul className="flex flex-col">
                {leads.map((l) => (
                  <li key={l.domain} className="flex flex-col border-b border-line py-2 last:border-0">
                    <span>
                      {l.name} <span className="text-sm text-muted">· {l.segment} · {l.track === "key_account" ? "key account" : "store"}</span>
                    </span>
                    {l.need ? <span className="text-sm text-muted">{l.need}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Open tasks">
            {openTasks === null ? <Muted>Could not load.</Muted> : openTasks.length === 0 ? <Muted>No open tasks.</Muted> : (
              <ul className="flex flex-col">
                {openTasks.map((t) => (
                  <li key={t.id} className="flex items-baseline justify-between gap-3 border-b border-line py-2 last:border-0">
                    <span>
                      {t.title} <span className="text-sm text-muted">· {t.project}</span>
                    </span>
                    <span className={`whitespace-nowrap text-sm ${t.due && t.due < now ? "text-gold" : "text-muted"}`}>{t.due ? short.format(t.due) : t.kind.replace("_", " ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Money & machines" href="/signal">
            {money ? (
              <>
                <p>
                  <span className="font-serif text-2xl text-headline">{usd(money.revenue.dayUsd)}</span> <span className="text-sm text-muted">today · {usd(money.revenue.weekUsd)} this week</span>
                </p>
                {money.factory ? (
                  <p className="text-sm">
                    Signal factory:{" "}
                    <span className={money.factory.state === "ok" ? "text-text" : "text-gold"}>{money.factory.state === "ok" ? "running" : money.factory.state === "never" ? "not checked in yet" : money.factory.state}</span>
                  </p>
                ) : null}
              </>
            ) : (
              <Muted>{signalConfigured() ? "Signal did not answer." : "Signal is not connected yet."}</Muted>
            )}
            {machines ? (
              <p className="text-sm">
                <Link href="/workers" className="hover:underline">
                  {online} of {workers.length} machines online
                </Link>
                {machines.paused ? " · paused" : ""}
                {activeJobs ? ` · ${activeJobs} job${activeJobs === 1 ? "" : "s"} running or queued` : ""}
              </p>
            ) : null}
          </Card>
        </div>
      </main>
    </Shell>
  );
}

function Card({ title, href, children }: { title: string; href?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border border-line p-5">
      <h2 className="label">{href ? <Link href={href} className="hover:text-text">{title} →</Link> : title}</h2>
      {children}
    </section>
  );
}

function Row({ href, label, children }: { href: string; label: string; children?: ReactNode }) {
  return (
    <Link href={href} className="flex flex-col border-b border-line pb-2 last:border-0 hover:text-headline">
      <span className="text-headline">{label}</span>
      {children ? <span className="text-sm text-muted">{children}</span> : null}
    </Link>
  );
}

const Muted = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted">{children}</p>;
