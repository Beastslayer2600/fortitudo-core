"use server";

import { redirect } from "next/navigation";
import { requireOwner } from "@/auth";
import { db } from "@/db";
import { approveDraft, discardDraft, draftFromJob } from "@/jobs/drafts";
import { isFailure } from "@/jobs/queue";

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

export async function approveDraftAction(f: FormData) {
  await requireOwner();
  await approveDraft(db(), text(f, "id"));
  redirect("/drafts");
}

export async function discardDraftAction(f: FormData) {
  await requireOwner();
  await discardDraft(db(), text(f, "id"));
  redirect("/drafts");
}

export async function saveJobAsDraftAction(f: FormData) {
  await requireOwner();
  const job = text(f, "job");
  const made = await draftFromJob(db(), job, text(f, "project"));
  if (isFailure(made)) redirect(`/jobs/${encodeURIComponent(job)}?error=${encodeURIComponent(made.error)}`);
  redirect(`/drafts/${made.id}`);
}
