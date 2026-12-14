import Link from "next/link";
import { requireOwner } from "@/auth";
import { Shell } from "@/components/shell";
import { db } from "@/db";
import { getSignalOverview, signalConfigured } from "@/signal/client";
import { workerStatus } from "@/worker/service";
import { buttonClass, ErrorLine } from "../jobs/parts";
import { decideSignalAction } from "./actions";

export const dynamic = "force-dynamic";

const usd = (n: number) => (n > 0 && n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);
const ago = (m: number | null) => (m === null ? "never" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`);

export default async function SignalPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireOwner();
  const { error } = await searchParams;
  const [overview, machines] = await Promise.all([
    signalConfigured() ? getSignalOverview() : Promise.resolve(null),
    workerStatus(db()),
  ]);
  const data = overview?.ok ? overview.data : null;
  const waiting = data?.ideas.filter((i) => i.status === "proposed") ?? [];
  const online = machines.workers.filter((w) => !w.revokedAt && w.online).length;
  const active = machines.workers.filter((w) => !w.revokedAt).length;

  return (
    <Shell active="signal">
      <main className="flex flex-col gap-8 px-gutter py-10">
        <div className="flex flex-col gap-2">
          <p className="label">Signal</p>
          <h1 className="text-xl text-headline">Your machines and your money</h1>
        </div>
        <ErrorLine error={error} />

        <section className="flex max-w-3xl flex-col gap-3 border-b border-line pb-6">
          <h2 className="label">Machines</h2>
          <p>
            <Link href="/workers" className="text-headline underline-offset-4 hover:underline">
              {online} of {active} workers online
            </Link>
            <span className="text-muted">{machines.paused ? " · all paused" : ""} · pause, resume or revoke on the Workers page</span>
          </p>
          {data?.factory ? (
            <p>
              Signal factory on the PC:{" "}
              <span className={data.factory.state === "ok" ? "text-text" : "text-gold"}>
                {data.factory.state === "ok" ? "running" : data.factory.state === "late" ? "late" : data.factory.state === "down" ? "offline" : "not checked in yet"}
              </span>
              <span className="text-muted"> · last seen {ago(data.factory.minutesAgo)}</span>
            </p>
          ) : null}
        </section>

        {!signalConfigured() ? (
          <p className="max-w-prose text-muted">
            Signal is not connected yet. In Vercel, add <code>SIGNAL_URL</code> (your Signal app address) and{" "}
            <code>SIGNAL_ADMIN_TOKEN</code> to this project, then redeploy.
          </p>
        ) : !data ? (
          <ErrorLine error={overview && !overview.ok ? overview.error : "Could not load Signal."} />
        ) : (
          <>
            <section className="flex max-w-3xl flex-col gap-2 border-b border-line pb-6">
              <h2 className="label">Earned</h2>
              <p className="font-serif text-3xl text-headline">{usd(data.revenue.dayUsd)} <span className="text-base text-muted">today</span></p>
              <p className="text-sm text-muted">
                {usd(data.revenue.weekUsd)} this week · {data.mode === "mainnet" ? "real USDC" : "testnet"} · paid to {data.payTo.slice(0, 6)}…{data.payTo.slice(-4)}
              </p>
            </section>

            <section className="flex max-w-3xl flex-col gap-2">
              <h2 className="label">Products for sale</h2>
              <ul className="flex flex-col">
                {data.products.map((p) => (
                  <li key={p.slug} className="flex items-center justify-between gap-4 border-b border-line py-3">
                    <span className="flex flex-col">
                      <span>{p.title}</span>
                      <span className="text-sm text-muted">
                        today {p.day.paid} paid of {p.day.calls}
                        {p.day.errors ? ` · ${p.day.errors} errors` : ""} · week {usd(p.week.revenueUsd)}
                      </span>
                    </span>
                    <span className="text-gold">${p.priceUsd}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex max-w-3xl flex-col gap-2">
              <h2 className="label">Ideas{waiting.length ? ` · ${waiting.length} waiting` : ""}</h2>
              <p className="max-w-prose text-sm text-muted">Approve one and the factory on your PC builds and tests it, then opens a PR. Merge it in the GitHub app to put it on sale.</p>
              <ul className="flex flex-col">
                {data.ideas.map((i) => (
                  <li key={i.id} className={`flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 ${["rejected", "retired"].includes(i.status) ? "opacity-50" : ""}`}>
                    <span className="flex flex-col">
                      <span>
                        {i.id} <span className="text-sm text-muted">· {i.status}{i.decidedBy ? ` (${i.decidedBy})` : ""}</span>
                      </span>
                      <span className="text-sm text-muted">
                        est. {usd(i.estUsdPerDay)}/day · {i.competitors} competitors · {i.source}
                      </span>
                    </span>
                    {["proposed", "approved", "rejected"].includes(i.status) ? (
                      <span className="flex gap-2">
                        {i.status !== "approved" ? (
                          <form action={decideSignalAction}>
                            <input type="hidden" name="id" value={i.id} />
                            <input type="hidden" name="action" value="approve" />
                            <button type="submit" className={buttonClass}>Approve</button>
                          </form>
                        ) : null}
                        {i.status !== "rejected" ? (
                          <form action={decideSignalAction}>
                            <input type="hidden" name="id" value={i.id} />
                            <input type="hidden" name="action" value="reject" />
                            <button type="submit" className={buttonClass}>Reject</button>
                          </form>
                        ) : null}
                      </span>
                    ) : null}
                  </li>
                ))}
                {data.ideas.length === 0 ? <li className="text-muted">No ideas yet. They appear after the factory's next hourly run.</li> : null}
              </ul>
            </section>

            {data.report ? (
              <details className="max-w-3xl">
                <summary className="label cursor-pointer">Daily report · {data.report.day}</summary>
                <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-text">{data.report.text}</pre>
              </details>
            ) : null}
          </>
        )}
      </main>
    </Shell>
  );
}
