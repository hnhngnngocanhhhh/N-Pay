import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  activityCommand,
  loanCommand,
  allocation,
  deposit,
  newMember,
  eligible,
} from "../src/fund.js";
const now = "2026-01-01T00:00:00.000Z";
function setup(n = 3) {
  const ids = Array.from({ length: n }, () => randomUUID()).sort();
  const g = { members: {}, activities: {}, loans: {} };
  for (const id of ids)
    g.members[id] = { ...newMember(id, id), balance: 100000, activated: now };
  return { ids, g };
}
const payload = (ids, total) => ({
  title: "Shared expense",
  purpose: "Group meal",
  recipient: "Restaurant",
  total,
  participants: ids,
});
test("Phần lẻ, danh sách hợp lệ, đổi phiên bản và từ chối thay người", () => {
  const { g, ids } = setup();
  const [a, b, c] = ids;
  const cmd = (u, k, p) => activityCommand(g, u, k, p, now);
  for (const ids of [[a], [a, a]])
    assert.throws(() => cmd(a, "activity.create", payload(ids, 100001)));
  const ref = cmd(a, "activity.create", payload([...ids].reverse(), 100001));
  const act = g.activities[ref.activity];
  assert.deepEqual(
    ids.map((id) => act.parts[id].share),
    [33334, 33334, 33333],
  );
  cmd(b, "activity.consent", { ...ref, agree: false });
  assert.throws(() => cmd(a, "activity.close", ref));
  cmd(a, "activity.consent", { ...ref, agree: true });
  const edited = cmd(a, "activity.edit", { ...ref, ...payload([b, c], 60000) });
  assert.equal(edited.version, 2);
  assert.equal(act.parts[b].consent, null);
  assert.equal(act.parts[a], undefined);
  assert.throws(() => cmd(b, "activity.consent", { ...ref, agree: true }));
  assert.throws(() => cmd(a, "activity.consent", { ...edited, agree: true }));
});
test("Hai chủ nợ, trả theo thứ tự giải ngân, hủy giải tỏa và chặn vượt trần chủ nợ", () => {
  const { g, ids } = setup(4),
    [b, l1, l2, creator] = ids;
  g.members[b].balance = 0;
  const cmd = (u, k, p) => activityCommand(g, u, k, p, now);
  const ref = cmd(creator, "activity.create", payload([b, creator], 60000));
  for (const u of [b, creator])
    cmd(u, "activity.consent", { ...ref, agree: true });
  cmd(creator, "activity.close", ref);
  const loans = [];
  for (const [i, l, n] of [
    [0, l1, 12000],
    [1, l2, 18000],
  ]) {
    const { loan } = loanCommand(
      g,
      b,
      "loan.request",
      { ...ref, lender: l, amount: n },
      now,
    );
    loans.push(loan);
    loanCommand(
      g,
      l,
      "loan.approve",
      { ...ref, loan },
      new Date(Date.parse(now) + i).toISOString(),
    );
  }
  cmd(creator, "activity.close", ref);
  cmd(creator, "activity.cancel", { ...ref, reason: "Cancelled" });
  cmd(b, "activity.cancel", ref);
  assert.equal(g.activities[ref.activity].parts[b].held, 0);
  assert.equal(g.loans[loans[1]].outstanding, 18000);
  const plan = deposit(g, b, 20000, randomUUID(), now);
  assert.deepEqual(
    plan.payments.map((p) => p.amount),
    [12000, 8000],
  );
  assert.equal(g.loans[loans[1]].outstanding, 10000);
  g.members[l2].balance = 295000;
  assert.throws(() => allocation(g, b, 10000));
  assert.equal(g.loans[loans[1]].outstanding, 10000);
  deposit(g, b, 5000, randomUUID(), now);
  assert.equal(g.members[l2].balance, 300000);
});
test("Hạn chế mở lại đúng 168 giờ, danh tính cũ giữ cam kết", () => {
  const { g, ids } = setup(),
    [a, b] = ids;
  const cmd = (u, k, p) => activityCommand(g, u, k, p, now);
  const ref = cmd(a, "activity.create", payload([a, b], 20));
  for (const u of [a, b]) cmd(u, "activity.consent", { ...ref, agree: true });
  cmd(a, "activity.close", ref);
  cmd(b, "activity.leave", { ...ref, ack: true });
  const m = g.members[b];
  assert.equal(
    eligible(m, new Date(Date.parse(now) + 168 * 3600000 - 1).toISOString()),
    false,
  );
  assert.ok(
    eligible(m, new Date(Date.parse(now) + 168 * 3600000).toISOString()),
  );
  assert.equal(g.activities[ref.activity].parts[b].held, 10);
});
