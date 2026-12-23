import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { projects, tasks } from "@/db/schema";

// The owner's task list on the Today screen. The pages call requireOwner() first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;
export type Failure = { error: string };
export const isFailure = (v: unknown): v is Failure => typeof v === "object" && v !== null && "error" in v;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_TITLE = 200;

/** A due date means the end of that day in South Africa (UTC+2 all year). Null when it is not a real date. */
export function dueAt(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const noon = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== date) return null;
  return new Date(`${date}T23:59:59+02:00`);
}

export async function addTask(db: Db, input: { title: unknown; project: unknown; due?: unknown }): Promise<{ id: string } | Failure> {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title) return { error: "Write the task first." };
  if (title.length > MAX_TITLE) return { error: `Keep a task under ${MAX_TITLE} characters.` };
  let due: Date | null = null;
  if (typeof input.due === "string" && input.due) {
    due = dueAt(input.due);
    if (!due) return { error: "That due date is not a real date." };
  }
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.slug, String(input.project ?? ""))).limit(1);
  if (!project) return { error: "Pick a project." };
  const [row] = await db.insert(tasks).values({ projectId: project.id, title, kind: "side_quest", due }).returning({ id: tasks.id });
  return { id: row!.id };
}

/** Marks an open task done. Doing it twice changes nothing. */
export async function completeTask(db: Db, id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await db.update(tasks).set({ status: "done" }).where(and(eq(tasks.id, id), eq(tasks.status, "open")));
}

/** Open tasks, soonest due first, undated ones last. */
export function openTasks(db: Db, limit = 12) {
  return db
    .select({ id: tasks.id, title: tasks.title, due: tasks.due, project: projects.name })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(eq(tasks.status, "open"))
    .orderBy(sql`${tasks.due} asc nulls last`, desc(tasks.createdAt))
    .limit(limit);
}

export const listProjects = (db: Db) => db.select({ slug: projects.slug, name: projects.name }).from(projects).orderBy(asc(projects.name));
