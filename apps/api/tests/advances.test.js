import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cluster } from "./cluster.js";
import { testReceiver, sendReceipt } from "./sepay-fixture.mjs";
import { createApp } from "../src/http.js";
import { advanceBalances } from "../../../shared/advance-balances.mjs";

test("Trip advances reconcile QR transfers, real shares and refunds separately for each member", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const [owner, first, second] = Array.from({ length: 3 }, () => randomUUID());
  const c = testReceiver(owner);
  const app = createApp(
    pool,
    async (id) => ({ id, email: id + "@example.invalid", name: id }),
    { sepay: [c] },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => new Promise((r) => server.close(r)));
  const origin = "http://127.0.0.1:" + server.address().port;
  async function api(actor, path, body) {
    const res = await fetch(origin + "/api" + path, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + actor,
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    return data;
  }
  const { group } = await api(owner, "/groups", {
      mode: "trip",
      name: "Advances",
    }),
    path = "/groups/" + group;
  const view = (id = owner) => api(id, path);
  const cmd = (id, k, p) => api(id, path + "/commands/trip." + k, p);
  const code = (await view()).fundCode;
  for (const id of [first, second])
    await api(id, "/fund-codes/join", { group, code });
  const plan = { collector: owner, target: 100000 };
  await assert.rejects(cmd(first, "advance-plan", plan));
  await cmd(owner, "advance-plan", plan);
  await assert.rejects(cmd(first, "advance-request", { amount: 100000 }));
  await cmd(owner, "payout", {
    bin: c.bin,
    account: c.account,
    holder: "Test",
  });
  await assert.rejects(
    cmd(second, "advance-request", { from: first, amount: 100000 }),
  );
  const { payment } = await cmd(owner, "advance-request", {
    from: first,
    amount: 100000,
  });
  const find = async (id, actor) =>
    (await view(actor)).trip.payments.find((p) => p.id === id);
  const intent = await find(payment, first);
  assert.equal(intent.transferTo.account, c.account);
  assert.equal((await find(payment, second)).code, undefined);
  await assert.rejects(cmd(first, "received", { payment }));
  await assert.rejects(cmd(owner, "received", { payment }));
  await Promise.all([
    sendReceipt(origin, c, intent.code, 100, 40000),
    sendReceipt(origin, c, intent.code, 100, 40000),
  ]);
  const balances = async () => {
    const g = await view();
    return advanceBalances(g.members, g.trip, g.ledger);
  };
  assert.deepEqual((await balances())[first], {
    contributed: 40000,
    due: 0,
    receivable: 40000,
  });
  await sendReceipt(origin, c, intent.code, 101, 70000);
  assert.equal((await balances())[first].contributed, 110000);
  const { bill } = await cmd(owner, "bill", {
    payer: owner,
    people: [owner, first, second],
    title: "Meal",
    total: 140000,
    items: [
      { name: "A", amount: 80000 },
      { name: "B", amount: 60000 },
    ],
  });
  const items = (await view()).trip.bills[0].items;
  await cmd(owner, "choose", { bill, items: [] });
  await cmd(first, "choose", { bill, items: [items[0].id] });
  await cmd(second, "choose", { bill, items: [items[1].id] });
  assert.deepEqual((await balances())[first], {
    contributed: 110000,
    due: 0,
    receivable: 30000,
  });
  assert.equal((await balances())[second].due, 60000);
  const refund = await cmd(owner, "payment", {
    to: first,
    amount: 30000,
    channel: "transfer",
  });
  await cmd(first, "received", refund);
  assert.equal((await balances())[first].receivable, 0);
  // Same trip, a bank account without a SePay connection.
  await cmd(owner, "payout", {
    bin: c.bin,
    account: "123456789",
    holder: "Test",
  });
  const manual = await cmd(second, "advance-request", { amount: 65000 });
  assert.equal((await find(manual.payment, second)).method, "advance_manual");
  await assert.rejects(cmd(owner, "advance-report", manual));
  await cmd(second, "advance-report", manual);
  assert.equal((await balances())[second].due, 60000);
  await cmd(owner, "received", manual);
  assert.deepEqual((await balances())[second], {
    contributed: 65000,
    due: 0,
    receivable: 5000,
  });
  await assert.rejects(cmd(owner, "received", manual));
  await cmd(owner, "close", {});
  await assert.rejects(cmd(first, "advance-request", { amount: 1000 }));
});
