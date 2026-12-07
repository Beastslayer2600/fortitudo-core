// Checks the lead snapshot list against in-memory Postgres (PGlite). No network.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { checkPush, isFailure, list, replaceAll } from "../src/review/snapshots";

function check(label: string, ok: boolean) {
  if (!ok) throw new Error(`FAILED: ${label}`);
  console.log(`ok    ${label}`);
}
const lead = (domain: string, segment = "fintech", extra: object = {}) => ({ name: domain.split(".")[0], domain, segment, track: "store", total: 80, need: "High need", reason: "Talks about fraud on its site", suggested: "", ...extra });

async function main() {
  const db = drizzle(new PGlite());
  await migrate(db, { migrationsFolder: "./drizzle" });
  const a = checkPush({ leads: [lead("payco.co.za"), lead("shop.co.za", "ecommerce"), lead("PAYCO.co.za")] });
  check("a good push is accepted and duplicates collapse", !isFailure(a) && a.length === 2);
  check("a non-list is refused", isFailure(checkPush({})));
  check("an unknown segment is refused", isFailure(checkPush({ leads: [lead("x.co.za", "banks")] })));
  check("an email address is refused", isFailure(checkPush({ leads: [lead("x.co.za", "fintech", { reason: "write to a@b.co.za" })] })));
  check("too many are refused", isFailure(checkPush({ leads: Array.from({ length: 201 }, (_, i) => lead(`c${i}.co.za`)) })));
  await replaceAll(db, a as never);
  check("the list is stored in order", (await list(db, {})).map((l) => l.domain).join() === "payco.co.za,shop.co.za");
  check("filtered by segment", (await list(db, { segment: "fintech" })).length === 1);
  await replaceAll(db, [lead("other.co.za")] as never);
  check("a new push replaces the old list, so an opted-out company disappears", (await list(db, {})).map((l) => l.domain).join() === "other.co.za");
  await replaceAll(db, [lead("other.co.za", "ecommerce", { total: 55 }), lead("new.co.za")] as never);
  const again = await list(db, {});
  check("pushing the same domain again updates it in place and keeps the new order", again.map((l) => l.domain).join() === "other.co.za,new.co.za" && again[0].total === 55);
  await replaceAll(db, [] as never);
  check("an empty push clears the list", (await list(db, {})).length === 0);
  await replaceAll(db, [lead("other.co.za")] as never);
  check("limit is bounded", (await list(db, { limit: 999 })).length === 1);
  console.log("lead snapshot checks passed");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
