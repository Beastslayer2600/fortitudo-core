"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/auth";
import { db } from "@/db";
import { addTask, completeTask, isFailure } from "./service";

export async function addTaskAction(f: FormData) {
  await requireOwner();
  const made = await addTask(db(), { title: f.get("title"), project: f.get("project"), due: f.get("due") });
  if (isFailure(made)) redirect(`/?error=${encodeURIComponent(made.error)}`);
  redirect("/");
}

export async function completeTaskAction(f: FormData) {
  await requireOwner();
  const id = f.get("id");
  if (typeof id === "string") await completeTask(db(), id);
  revalidatePath("/");
}
