import { requireOwner } from "@/auth";
import { Shell } from "@/components/shell";
import { db } from "@/db";
import { listPending, type OutreachPayload } from "@/review/queue";
import { decideAction } from "./actions";

export const dynamic = "force-dynamic";
const when = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

export default async function ReviewPage() {
  await requireOwner();
  const items = await listPending(db());
  return (
    <Shell active="review">
      <main className="flex flex-col gap-8 px-gutter py-10">
        <div className="flex flex-col gap-2">
          <p className="label">Review</p>
          <h1 className="text-xl text-headline">Waiting for your decision</h1>
          <p className="max-w-prose text-sm text-muted">Approving records your decision. Nothing is sent from here: copy the email and send it yourself.</p>
        </div>
        {items.length === 0 ? (
          <p className="max-w-prose text-muted">Nothing to review.</p>
        ) : (
          <ul className="flex max-w-3xl flex-col gap-8">
            {items.map((it) => {
              const p = it.payload as OutreachPayload;
              return (
                <li key={it.id} className="flex flex-col gap-3 border-b border-line pb-8">
                  <span className="font-serif text-lg">{p.company}</span>
                  <span className="text-sm text-muted">
                    To {p.to} · address from {p.addressSource} · {when.format(it.createdAt)}
                  </span>
                  {p.reason ? <p className="text-sm text-muted">Why: {p.reason}</p> : null}
                  <p className="text-text">{p.subject}</p>
                  <pre className="whitespace-pre-wrap font-sans text-sm text-text">{p.body}</pre>
                  <form action={decideAction} className="flex gap-6 text-sm">
                    <input type="hidden" name="id" value={it.id} />
                    <button name="decision" value="approved" className="text-headline underline">Approve</button>
                    <button name="decision" value="rejected" className="text-muted underline">Reject</button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </Shell>
  );
}
