// Checks the review queue against in-memory Postgres (PGlite). No network.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { decide, isFailure, listPending, pendingSummary, submit } from "../src/review/queue";

function check(label: string, ok: boolean) {
  if (!ok) throw new Error(`FAILED: ${label}`);
  console.log(`ok    ${label}`);
}
const good = { company: "Payco", to: "hello@payco.co.za", subject: "Quick question", body: "Hi, may we send you a short note about your data?", addressSource: "https://payco.co.za/contact", reason: "Talks about fraud on its site" };

async function main() {
  const db = drizzle(new PGlite());
  await migrate(db, { migrationsFolder: "./drizzle" });

  const made = await submit(db, "outreach_email", good);
  check("a good draft is queued as pending", !isFailure(made) && (await listPending(db)).length === 1);
  check("unknown action refused", isFailure(await submit(db, "send_email", good)));
  check("missing address source refused", isFailure(await submit(db, "outreach_email", { ...good, addressSource: "" })));
  check("bad address refused", isFailure(await submit(db, "outreach_email", { ...good, to: "a@b.co.za, c@d.co.za" })));
  check("client detail refused", isFailure(await submit(db, "outreach_email", { ...good, body: "See C:\\Werk\\Clients\\x.pdf" })));
  check("oversize body refused", isFailure(await submit(db, "outreach_email", { ...good, body: "x".repeat(6001) })));
  check("nothing extra was queued", (await listPending(db)).length === 1);

  const sum = pendingSummary(await listPending(db));
  check("the summary shows company and subject only", sum.length === 1 && sum[0]!.company === "Payco" && !JSON.stringify(sum).includes("payco.co.za") && !JSON.stringify(sum).includes("short note"));
  const id = (made as { id: string }).id;
  check("bad id is unknown", isFailure(await decide(db, "nope", "approved")));
  check("owner can approve", !isFailure(await decide(db, id, "approved")) && (await listPending(db)).length === 0);
  const again = await decide(db, id, "rejected");
  check("a decided item never changes", isFailure(again) && again.status === 409);
  console.log("review queue checks passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
