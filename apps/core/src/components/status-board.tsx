"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { StatusBoard as Board } from "@/lib/frontdesk";

// The status board reads straight from the core, never from the front desk, so
// it stays readable when the laptop is closed or unreachable. Jobs come from the
// worker queue (the one the laptop and PC claim from).
async function load(): Promise<Board> {
  const [jobs, drafts] = await Promise.all([
    fetch("/api/local-ai/jobs", { cache: "no-store" }),
    fetch("/api/drafts?status=pending", { cache: "no-store" }),
  ]);
  if (!jobs.ok || !drafts.ok) throw new Error("status unavailable");
  // The API lists oldest first; show newest first so recent work is not buried by old failures.
  const list: Board["jobs"] = (await jobs.json()).jobs;
  return { jobs: [...list].reverse(), drafts: (await drafts.json()).drafts };
}

// Open work first, then finished work (done or failed) newest first. The sort is stable.
const ORDER = { running: 0, queued: 1, failed: 2, done: 2 } as const;

export function StatusBoard({ refreshKey }: { refreshKey: number }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const next = await load();
        if (!stop) {
          setBoard(next);
          setFailed(false);
        }
      } catch {
        if (!stop) setFailed(true);
      }
    };
    void tick();
    const t = setInterval(tick, 10_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [refreshKey]);

  if (failed && !board) return <p className="label">Status unavailable · the core is not answering</p>;
  if (!board)
    return (
      <div className="board board-loading" aria-busy="true">
        <i />
        <i />
        <i />
      </div>
    );

  const jobs = [...board.jobs].sort((a, b) => ORDER[a.status] - ORDER[b.status]).slice(0, 8);
  const open = board.jobs.filter((j) => j.status === "queued" || j.status === "running").length;
  const done = board.jobs.filter((j) => j.status === "done").length;
  const failedN = board.jobs.filter((j) => j.status === "failed").length;
  return (
    <details className="board" open={open > 0 || board.drafts.length > 0}>
      <summary>
        <span className="board-t">Status</span>
        <span className="board-stats">
          <b data-k="open">{open}</b> open
          <b data-k="done">{done}</b> done
          {failedN ? (
            <>
              <b data-k="failed">{failedN}</b> failed
            </>
          ) : null}
          {failed ? <em>out of date</em> : null}
        </span>
        <svg className="board-chev" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <ul className="board-list">
        {jobs.length === 0 ? <li className="board-empty">No jobs yet. Ask the front desk for something and it lands here.</li> : null}
        {jobs.map((j, i) => (
          <li key={j.id} style={{ ["--i" as string]: i }}>
            <Link href={`/jobs/${j.id}`} className="job" data-status={j.status}>
              <span className="job-dot" aria-hidden="true" />
              <span className="job-s">{j.status}</span>
              <span className="job-a">{j.agent}</span>
              <span className="job-t">{j.task}</span>
            </Link>
          </li>
        ))}
      </ul>
      {board.drafts.length > 0 ? (
        <Link href="/drafts" className="board-drafts">
          <span>
            <b>{board.drafts.length}</b> draft{board.drafts.length === 1 ? "" : "s"} waiting for you
          </span>
          <span aria-hidden="true">→</span>
        </Link>
      ) : null}
    </details>
  );
}
