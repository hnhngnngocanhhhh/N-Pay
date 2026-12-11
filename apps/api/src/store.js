import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { check, uuid } from "./db.js";
import { verifyGroup } from "./fund.js";
export async function locked(db, gid) {
  check(uuid(gid), "Nhóm không hợp lệ.", 404);
  const row = (
    await db.query("select state from npay.groups where id=$1 for update", [
      gid,
    ])
  ).rows[0];
  check(row?.state.currency === "VND", "Không tìm thấy nhóm.", 404);
  return row.state;
}
export function member(g, id) {
  const m = g.members[id];
  check(m && m.status !== "left", "Bạn chưa tham gia nhóm này.", 403);
  return m;
}
export async function record(db, g, before, actor, kind, details) {
  verifyGroup(g);
  const changes = {};
  for (const section of ["members", "activities", "loans"]) {
    changes[section] = {};
    for (const [id, v] of Object.entries(g[section]))
      if (!isDeepStrictEqual(v, before[section]?.[id]))
        changes[section][id] = {
          before: before[section]?.[id] ?? null,
          after: v,
        };
  }
  if (g.trip) {
    const changedBills = {};
    const previousBills = new Map(before.trip?.bills.map((b) => [b.id, b]));
    for (const bill of g.trip.bills) {
      const previous = previousBills.get(bill.id) ?? null;
      if (!isDeepStrictEqual(bill, previous))
        changedBills[bill.id] = { before: previous, after: bill };
    }
    if (Object.keys(changedBills).length) changes.bills = changedBills;
    if (g.name !== before.name)
      changes.name = { before: before.name, after: g.name };
  }
  const event = randomUUID();
  await db.query(
    "update npay.groups set state=$2, revision=revision+1 where id=$1",
    [g.id, g],
  );
  await db.query(
    "insert into npay.events(id,group_id,actor,kind,details,changes) values($1,$2,$3,$4,$5,$6)",
    [event, g.id, actor, kind, details, changes],
  );
  return { ...details, event };
}
