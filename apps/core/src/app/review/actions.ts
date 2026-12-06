"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/auth";
import { db } from "@/db";
import { decide } from "@/review/queue";

export async function decideAction(f: FormData) {
  await requireOwner();
  const id = f.get("id");
  const decision = f.get("decision") === "approved" ? "approved" : "rejected";
  if (typeof id === "string") await decide(db(), id, decision);
  revalidatePath("/review");
}
