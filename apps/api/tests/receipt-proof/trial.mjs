// node --env-file=apps/api/.env apps/api/tests/receipt-proof/trial.mjs "Trip name" [bill UUID]
// Reads one bill and its original image. All trial choices run in memory.
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { connect } from "../../src/db.js";
import { applyTripCommand } from "../../src/trips.js";

async function readReceipt(tripName, billId) {
  const pool = connect();
  try {
    const db = await pool.connect();
    try {
      await db.query("begin read only");
      const { rows } = await db.query(
        `select g.id, b as bill, p.image
           from npay.groups g
           cross join lateral jsonb_array_elements(g.state->'trip'->'bills') b
           left join npay.trip_photos p on p.group_id=g.id and p.bill_id::text=b->>'id'
          where g.state->>'name'=$1 and g.state->>'currency'='VND'
            and ($2::text is null or b->>'id'=$2)
          limit 2`,
        [tripName, billId ?? null],
      );
      if (rows.length !== 1)
        throw new Error(
          "Select exactly one receipt with the trip name and bill UUID.",
        );
      const { id, bill, image } = rows[0];
      if (Boolean(bill.photo) !== Boolean(image))
        throw new Error("Missing or inconsistent original image");
      return {
        groupId: id,
        bill,
        currency: "VND",
        photoSha256: image
          ? createHash("sha256").update(image).digest("hex")
          : null,
      };
    } finally {
      try {
        await db.query("rollback");
      } finally {
        db.release();
      }
    }
  } finally {
    await pool.end();
  }
}

function finalizeTestCopy(snapshot) {
  const original = snapshot.bill;
  const people = [randomUUID(), randomUUID()];
  const group = {
    id: randomUUID(),
    owner: people[0],
    members: Object.fromEntries(people.map((id) => [id, { status: "active" }])),
    trip: { bills: [], payments: [], budgets: {} },
  };
  const command = (actor, kind, data) =>
    applyTripCommand(group, actor, kind, data, new Date().toISOString());
  command(people[0], "trip.bill", {
    payer: people[0],
    people,
    title: original.title,
    items: original.items,
    adjustment: original.adjustment,
    total: original.total,
    photo: original.photo,
  });
  const [bill] = group.trip.bills;
  for (const [index, person] of people.entries()) {
    const counts = {};
    const items = [];
    for (const item of bill.items) {
      if (item.units) {
        const units =
          index === 0 ? Math.ceil(item.units / 2) : Math.floor(item.units / 2);
        if (!units) continue;
        counts[item.id] = units;
      }
      items.push(item.id);
    }
    command(person, "trip.choose", { bill: bill.id, items, counts });
  }
  if (bill.status !== "posted") throw new Error("Test copy did not finalize");
  return { ...snapshot, groupId: group.id, bill };
}

async function main() {
  const [tripName, billId] = process.argv.slice(2);
  if (!tripName)
    throw new Error("Pass a trip name and, if needed, its bill UUID.");
  const source = await readReceipt(tripName, billId);
  if (!["posted", "choosing"].includes(source.bill.status))
    throw new Error("A cancelled bill cannot be sealed");
  const copy = source.bill.status === "choosing";
  const snapshot = copy ? finalizeTestCopy(source) : source;
  console.log(
    JSON.stringify({
      sourceStatus: source.bill.status,
      locallyAssignedTestShares: copy,
      totalVnd: snapshot.bill.total,
      itemCount: snapshot.bill.items.length,
      originalImageIncludedInDigest: Boolean(snapshot.photoSha256),
    }),
  );
  const script = fileURLToPath(new URL("./solana_trial.py", import.meta.url));
  const result = spawnSync("python", [script], {
    input: JSON.stringify(snapshot),
    stdio: ["pipe", "inherit", "inherit"],
    windowsHide: true,
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

main().catch((error) => {
  console.error("Receipt trial failed:", error.code || error.message);
  process.exitCode = 1;
});
