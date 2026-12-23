import { notFound } from "next/navigation";
import { requireOwner } from "@/auth";
import { Shell } from "@/components/shell";
import { db } from "@/db";
import { listProjects } from "@/tasks/service";
import { jobView } from "@/worker/service";
import { saveJobAsDraftAction } from "../../drafts/actions";
import { buttonClass, ErrorLine, inputClass, SubNav } from "../parts";
import { LiveJob } from "./live";

export const dynamic = "force-dynamic";

export default async function JobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  await requireOwner();
  const { id } = await params;
  const first = await jobView(db(), id, 0);
  if (!first) notFound();
  const { error } = await searchParams;
  const projects = await listProjects(db());
  return (
    <Shell active="jobs">
      <main className="flex flex-col gap-8 px-gutter py-10">
        <SubNav active="jobs" />
        <LiveJob id={id} first={first}>
          <form action={saveJobAsDraftAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="job" value={id} />
            <label className="flex flex-col gap-1 text-sm">
              Keep it under
              <select name="project" className={inputClass} defaultValue="mzxit">
                {projects.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonClass}>
              Save to drafts
            </button>
          </form>
        </LiveJob>
        <ErrorLine error={error} />
      </main>
    </Shell>
  );
}
