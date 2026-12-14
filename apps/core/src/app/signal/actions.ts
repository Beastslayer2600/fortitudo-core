"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/auth";
import { decideIdea } from "@/signal/client";

export async function decideSignalAction(f: FormData) {
  await requireOwner();
  const id = f.get("id");
  const action = f.get("action") === "approve" ? "approve" : "reject";
  if (typeof id !== "string") return;
  const r = await decideIdea(id, action);
  revalidatePath("/signal");
  if (!r.ok) redirect(`/signal?error=${encodeURIComponent(r.error)}`);
}
