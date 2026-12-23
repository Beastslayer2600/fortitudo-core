// The owner's own actions: tasks, drafts, saving a job's answer, and the job text
// guard. In-memory Postgres (PGlite), never Neon.
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { contentItems, contentRevisions, jobs } from "../src/db/schema";
import { seed } from "../src/db/seed-data";
import { workerJobs } from "../src/db/worker-schema";
import { approveDraft, createAgentDraft, discardDraft, draftFromJob } from "../src/jobs/drafts";
import { clientDetail, jobDetail } from "../src/jobs/guard";
import { addTask, completeTask, dueAt, isFailure, openTasks } from "../src/tasks/service";
import { createFrontdeskJob } from "../src/worker/frontdesk";
import { importSkills } from "../src/worker/import-skills";
import { recentlyFinished } from "../src/worker/service";

function check(label: string, ok: boolean) {
  if (!ok) throw new Error(`FAILED: ${label}`);
  console.log(`ok    ${label}`);
}

async function main() {
  const db = drizzle(new PGlite());
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seed(db);
  await importSkills(db);

  // Tasks
  check("empty task refused", isFailure(await addTask(db, { title: "  ", project: "mzxit" })));
  check("unknown project refused", isFailure(await addTask(db, { title: "x", project: "nope" })));
  check("impossible date refused", isFailure(await addTask(db, { title: "x", project: "mzxit", due: "2026-02-30" })));
  await addTask(db, { title: "No date", project: "mzxit" });
  await addTask(db, { title: "Later", project: "web-design", due: "2027-01-20" });
  await addTask(db, { title: "Soon", project: "mzxit", due: "2027-01-05" });
  const list = await openTasks(db);
  check("soonest first, undated last", list.map((t) => t.title).join() === "Soon,Later,No date");
  check("due is the end of the day in South Africa", dueAt("2027-01-05")!.toISOString() === "2027-01-05T21:59:59.000Z");
  await completeTask(db, list[0]!.id);
  await completeTask(db, "nope");
  check("a done task leaves the list", (await openTasks(db)).length === 2);

  // Drafts
  const make = async (title: string) => {
    const d = await createAgentDraft(db, { project: "mzxit", title, body: "text" });
    if ("error" in d) throw new Error(d.error);
    return d.id;
  };
  const a = await make("Keep me");
  const b = await make("Bin me");
  const [job] = await db.insert(jobs).values({ agent: "content", task: "t", draftId: b }).returning();
  check("approve once", (await approveDraft(db, a)) && !(await approveDraft(db, a)));
  await discardDraft(db, a);
  check("an approved item cannot be discarded", (await db.$count(contentItems, eq(contentItems.id, a))) === 1);
  await discardDraft(db, b);
  check("a discarded draft and its revisions are gone", (await db.$count(contentItems)) === 1 && (await db.$count(contentRevisions, eq(contentRevisions.contentItemId, b))) === 0);
  check("its old job stays, unlinked", (await db.select().from(jobs).where(eq(jobs.id, job!.id)))[0]?.draftId === null);

  // A finished job's answer becomes a draft
  const q = await createFrontdeskJob(db, "helper", "Write an agenda.");
  if ("error" in q) throw new Error(q.error);
  check("an unfinished job cannot be saved", "error" in (await draftFromJob(db, q.id, "mzxit")));
  await db.update(workerJobs).set({ status: "done", result: "\n## **First meeting**\n\n1. Hello" }).where(eq(workerJobs.id, q.id));
  const saved = await draftFromJob(db, q.id, "mzxit");
  const [row] = "error" in saved ? [] : await db.select().from(contentItems).where(eq(contentItems.id, saved.id));
  check("saved as a draft titled by its first line", row?.title === "First meeting" && row.status === "draft");
  check("finished work shows for a week", (await recentlyFinished(db)).length === 1 && (await recentlyFinished(db, new Date(Date.now() + 8 * 86_400_000))).length === 0);

  // The guard matches the front desk and the workers
  for (const bad of ["Mail jan@example.co.za", "Call 082 555 0123", "ID 900101 5009 087", "Look at policy no AB12345", "Open C:\\Werk\\x"]) check(`refused in a job: ${bad.split(" ")[0]} …`, jobDetail(bad) !== null);
  for (const fine of ["Draft 3 posts for January 2027", "Budget of R1 000 000 over 12 months", "Check job 3f2b8c1e-1234-4123-8123-123456789012"]) check(`allowed: ${fine.slice(0, 24)}`, jobDetail(fine) === null);
  check("outreach emails may still carry a business address", clientDetail("Reply to hello@mzxit.com or 012 555 0123") === null);
  console.log("owner checks passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
