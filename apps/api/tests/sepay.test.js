import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cluster } from "./cluster.js";
import { testReceiver, sendReceipt } from "./sepay-fixture.mjs";
import { createApp } from "../src/http.js";
import { transaction } from "../src/db.js";
import { createGroup, joinByCode, groupView, command } from "../src/groups.js";

test("SePay authenticates bank credits, matches each repayment and books instalments exactly once", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const [an, binh, chi] = ["An", "Binh", "Chi"].map((name) => ({
    id: randomUUID(),
    email: name + "@example.invalid",
    name,
  }));
  const c = testReceiver(an.id),
    connections = [c];
  const app = createApp(
    pool,
    async (token) => [an, binh, chi].find((p) => p.id === token),
    { sepay: connections },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => new Promise((r) => server.close(r)));
  const origin = "http://127.0.0.1:" + server.address().port;
  const { group } = await transaction(pool, (db) =>
    createGroup(
      db,
      an,
      { mode: "trip", name: "SePay" },
      new Date().toISOString(),
    ),
  );
  const view = (who = an) => groupView(pool, who, group, connections);
  const groupCode = (await view()).fundCode;
  for (const who of [binh, chi])
    await transaction(pool, (db) =>
      joinByCode(db, who, { group, code: groupCode }),
    );
  const cmd = (who, k, p) =>
    transaction(pool, (db) =>
      command(db, who, group, "trip." + k, p, undefined, connections),
    );
  await cmd(an, "payout", { bin: c.bin, account: c.account, holder: "AN" });
  await cmd(chi, "payout", { bin: c.bin, account: c.account, holder: "CHI" });
  assert.equal((await view(chi)).trip.payouts[chi.id].sepay, false);
  const { bill } = await cmd(an, "bill", {
    payer: an.id,
    people: [an.id, binh.id],
    title: "Bữa tối",
    total: 120000,
    items: [{ name: "Bữa tối", amount: 120000 }],
  });
  const item = (await view()).trip.bills[0].items[0].id;
  await cmd(an, "choose", { bill, items: [] });
  await cmd(binh, "choose", { bill, items: [item] });
  const debt = async () => (await view()).ledger.debts[0]?.amount ?? 0;
  const make = async (amount) => {
    const { payment } = await cmd(binh, "sepay-request", { to: an.id, amount });
    return (await view(binh)).trip.payments.find((p) => p.id === payment);
  };
  const cash = await cmd(binh, "payment", {
    to: an.id,
    amount: 50000,
    channel: "cash",
  });
  assert.equal(
    (await view()).trip.payments.find((p) => p.id === cash.payment).channel,
    "cash",
  );
  await cmd(an, "reject", { payment: cash.payment });
  const first = await make(50000),
    code = first.code;
  assert.match(code, /^NPAY[0-9A-F]{16}$/);
  assert.equal(
    (await view(chi)).trip.payments.find((p) => p.id === first.id).code,
    undefined,
  );
  assert.equal(JSON.stringify(await view(binh)).includes(c.secret), false);
  await assert.rejects(make(20000));
  await assert.rejects(
    cmd(binh, "payment", { to: an.id, amount: 50000, channel: "cash" }),
  );
  const send = (id, n, overrides, opts) =>
    sendReceipt(origin, c, code, id, n, overrides, opts);
  assert.equal((await send(1, 30000, {}, { secret: "other" })).status, 401);
  assert.equal(
    (
      await send(
        1,
        30000,
        {},
        { timestamp: Math.floor(Date.now() / 1000) - 1000 },
      )
    ).status,
    401,
  );
  assert.equal((await send(1, 30000, {}, { body: "{}" })).status, 401);
  for (const invalid of [
    { accountNumber: "0123" },
    { gateway: "Other" },
    { transferType: "out" },
    { content: "no code" },
    { content: code + " NPAY1234567890ABCDEF" },
  ]) {
    assert.deepEqual(await (await send(1, 30000, invalid)).json(), {
      success: true,
    });
  }
  assert.equal(await debt(), 120000);
  const twice = await Promise.all([send(12, 30000), send(12, 30000)]);
  for (const r of twice) assert.deepEqual(await r.json(), { success: true });
  assert.equal(await debt(), 90000);
  assert.deepEqual(await (await send(11, 20000)).json(), { success: true });
  assert.equal(await debt(), 70000);
  assert.equal(
    (await view()).trip.payments.find((p) => p.id === first.id).status,
    "funded",
  );
  // A later transfer to a fully paid code needs review, even when there is other debt.
  await send(13, 15000);
  assert.equal(await debt(), 70000);
  const review = (await view()).trip.payments.find(
    (p) => p.providerId === "13",
  );
  assert.equal(review.status, "bank_review");
  await assert.rejects(
    cmd(binh, "sepay-review", { payment: review.id, decision: "apply" }),
  );
  await cmd(an, "sepay-review", { payment: review.id, decision: "dismiss" });
  await cmd(an, "close", {});
  const second = await make(70000);
  await sendReceipt(origin, c, second.code, 14, 75000);
  assert.equal(await debt(), 70000);
  await cmd(binh, "sepay-cancel", { payment: second.id });
  await sendReceipt(origin, c, second.code, 15, 10000);
  const late = (await view()).trip.payments.find((p) => p.providerId === "15");
  await cmd(an, "sepay-review", { payment: late.id, decision: "apply" });
  await sendReceipt(origin, c, second.code, 15, 10000);
  assert.equal(await debt(), 60000);
  await assert.rejects(
    cmd(an, "sepay-review", { payment: late.id, decision: "apply" }),
  );
  const over = (await view()).trip.payments.find((p) => p.providerId === "14");
  await cmd(an, "sepay-review", { payment: over.id, decision: "dismiss" });
  const final = await make(60000);
  await Promise.all([
    sendReceipt(origin, c, final.code, 17, 40000),
    sendReceipt(origin, c, final.code, 16, 20000),
  ]);
  assert.equal(await debt(), 0);
  assert.equal(
    (await pool.query("select count(*)::int n from npay.sepay_receipts"))
      .rows[0].n,
    7,
  );
});
