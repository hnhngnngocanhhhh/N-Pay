import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { applyTripCommand, tripLedger } from "../src/trips.js";
import { parseReceipt } from "../../web/src/trips/receipt.js";

test("Item claims, exact dong, reciprocal advances and confirmed repayments", () => {
  const [an, binh, chi] = Array.from({ length: 3 }, () => randomUUID());
  const g = {
    owner: an,
    members: Object.fromEntries(
      [an, binh, chi].map((id) => [id, { status: "active" }]),
    ),
    trip: { bills: [], payments: [], budgets: {} },
  };
  const command = (id, kind, p) =>
    applyTripCommand(g, id, "trip." + kind, p, new Date().toISOString());
  function bill(payer, other, total, delta = 0) {
    const { bill } = command(other, "bill", {
      payer,
      title: "Café",
      items: [{ name: "Cà phê", amount: total - delta }],
      total,
      adjustment: delta,
      people: [payer, other],
    });
    const b = g.trip.bills.at(-1);
    command(payer, "choose", { bill, items: [] });
    assert.throws(() =>
      command(chi, "choose", { bill, items: [b.items[0].id] }),
    );
    command(other, "choose", { bill, items: [b.items[0].id] });
    assert.equal(b.status, "posted");
    return b;
  }
  bill(an, binh, 60000);
  bill(an, binh, 80000);
  bill(binh, an, 20000, 1000);
  let ledger = tripLedger(g.trip);
  assert.deepEqual(ledger.spent, { [binh]: 140000, [an]: 20000 });
  assert.deepEqual(ledger.debts, [{ from: binh, to: an, amount: 120000 }]);
  assert.throws(() => command(binh, "payment", { to: an, amount: 120001 }));
  assert.throws(
    () => command(binh, "payment", { to: an, amount: 20000, channel: "other" }),
    /Hình thức/,
  );
  const { payment } = command(binh, "payment", { to: an, amount: 20000 });
  assert.equal(g.trip.payments[0].channel, undefined);
  assert.equal(tripLedger(g.trip).debts[0].amount, 120000);
  assert.throws(() => command(binh, "received", { payment }));
  assert.throws(() => command(binh, "payment", { to: an, amount: 120000 }));
  command(an, "received", { payment });
  assert.equal(tripLedger(g.trip).debts[0].amount, 100000);
  assert.throws(() => command(an, "received", { payment }));
  command(an, "close", {});
  assert.throws(() => bill(an, binh, 50000));
  const debts = tripLedger(g.trip).debts;
  assert.throws(() =>
    command(binh, "settle-all", { debts: [{ to: an, amount: 50000 }] }),
  );
  const result = command(binh, "settle-all", { debts });
  command(an, "received", { payment: result.payments[0] });
  assert.deepEqual(tripLedger(g.trip).debts, []);
});

test("Shared dishes, fees and discounts conserve the receipt total; incomplete bills accrue no debt", () => {
  const people = Array.from({ length: 3 }, () => randomUUID()),
    [a, b, c] = people;
  const g = {
    owner: a,
    members: Object.fromEntries(people.map((id) => [id, { status: "active" }])),
    trip: { bills: [], payments: [], budgets: {} },
  };
  const cmd = (actor, k, p) =>
    applyTripCommand(g, actor, "trip." + k, p, "now");
  const payload = {
    title: "Bữa trưa",
    payer: b,
    people,
    total: 100003,
    adjustment: -5000,
    items: [
      { name: "Lẩu", amount: 90002 },
      { name: "Trà", amount: 15001 },
    ],
  };
  assert.throws(() => cmd(a, "bill", { ...payload, total: 100 }));
  const { bill } = cmd(a, "bill", payload),
    receipt = g.trip.bills[0];
  const [shared, tea] = receipt.items.map((i) => i.id);
  for (const id of people) cmd(id, "choose", { bill, items: [shared] });
  assert.equal(receipt.status, "choosing");
  assert.deepEqual(tripLedger(g.trip).spent, {});
  assert.throws(() => cmd(a, "close", {}));
  cmd(c, "choose", { bill, items: [shared, tea] });
  assert.equal(receipt.status, "posted");
  assert.ok(receipt.shares[c] > receipt.shares[a]);
  assert.equal(
    Object.values(receipt.shares).reduce((s, n) => s + n, 0),
    100003,
  );
  assert.throws(() => cmd(b, "choose", { bill, items: [] }));
});

test("Receipt text retains line totals and distinguishes printed total from fees", () => {
  assert.deepEqual(
    parseReceipt(
      "Trà sen 25.000\nSub Total 25.000\nTổng cộng 25.000\nThanh toán bằng thẻ 20.000\nTiền mặt 5.000\nSố tài khoản 123456",
    ),
    {
      title: "",
      items: [{ name: "Trà sen", amount: 25000 }],
      adjustment: 0,
      total: 25000,
    },
  );
  assert.equal(parseReceipt("Trà sen 25.000\nChuyển khoản 25.000").total, null);
  assert.deepEqual(
    parseReceipt("Lẩu gà 2 150.000 300.000\nTổng cộng 300.000,00").items,
    [{ name: "Lẩu gà", amount: 300000, units: 2 }],
  );
  assert.equal(parseReceipt("Tổng cộng 300.000,00").total, 300000);
  assert.deepEqual(
    parseReceipt(
      "Bếp Mộc\nTrà đào 2 30.000 60.000\nBánh mì 20.000\nGiảm giá 5.000\nTổng cộng 75.000 ₫",
    ),
    {
      title: "Bếp Mộc",
      items: [
        { name: "Trà đào", amount: 60000, units: 2 },
        { name: "Bánh mì", amount: 20000 },
      ],
      adjustment: -5000,
      total: 75000,
    },
  );
});

test("Mobile receipt pairs named lines with prices and excludes the status bar and tender", () => {
  const text = [
    "16:48 „!i ®* Œ%9",
    "‹ Chỉ tiết hoá đơn về.",
    "1. Trà sữa Pangcha chuẩn Thái - Ly",
    "200.000 x1 200.000",
    "2. Sữa bịch 711 - Chocolate - Bịch",
    "15.000 x1 15.000",
    "3. Sữa bịch 711 - Chuối - Bịch",
    "15.000 x1 15.000",
    "4. Bánh Sandwich nướng - Cái",
    "15.000 x2 30.000",
    "Tổng 5SP 260.000 đ",
    "Khách đã trả 260.000 đ",
    "Thanh toán tiền mặt hoặc chuyển",
    "khoản",
  ].join("\n");
  assert.deepEqual(parseReceipt(text), {
    title: "",
    total: 260000,
    adjustment: 0,
    items: [
      { name: "Trà sữa Pangcha chuẩn Thái - Ly", amount: 200000, units: 1 },
      { name: "Sữa bịch 711 - Chocolate - Bịch", amount: 15000, units: 1 },
      { name: "Sữa bịch 711 - Chuối - Bịch", amount: 15000, units: 1 },
      { name: "Bánh Sandwich nướng - Cái", amount: 30000, units: 2 },
    ],
  });
});

test("Two-line labels keep product numbers; missing labels and unverified quantities are not guessed", () => {
  assert.deepEqual(parseReceipt("Tổng tiền: 20.000 đ\nTrà sen 20.000").items, [
    { name: "Trà sen", amount: 20000 },
  ]);
  const receipt = parseReceipt(
    [
      "15.000 x1 15.000",
      "1. Sữa 711",
      "15.000 × 2 30.000",
      "Trà sen 20.000 x3 40.000",
      "Khách đã trả 70.000",
    ].join("\n"),
  );
  assert.deepEqual(receipt, {
    title: "",
    total: null,
    adjustment: 0,
    items: [
      { name: "Sữa 711", amount: 30000, units: 2 },
      { name: "Trà sen", amount: 40000 },
    ],
  });
});

test("Counted items reserve portions, allow revisions and preserve whole-dong totals", () => {
  const [an, binh] = [randomUUID(), randomUUID()];
  const people = [an, binh];
  const g = {
    owner: an,
    members: Object.fromEntries(people.map((id) => [id, { status: "active" }])),
    trip: { bills: [], payments: [], budgets: {} },
  };
  const cmd = (who, kind, body) =>
    applyTripCommand(g, who, "trip." + kind, body, "now");
  const payload = {
    payer: an,
    title: "Cà phê",
    people,
    total: 90001,
    items: [{ name: "Cà phê", amount: 90001, units: 3 }],
  };
  assert.throws(() =>
    cmd(an, "bill", {
      ...payload,
      items: [{ ...payload.items[0], units: 1.5 }],
    }),
  );
  const { bill } = cmd(an, "bill", payload);
  const receipt = g.trip.bills[0],
    item = receipt.items[0].id;
  const claim = (who, n) =>
    cmd(who, "choose", { bill, items: [item], counts: { [item]: n } });
  claim(an, 2);
  assert.throws(() => claim(binh, 2), /còn lại/);
  assert.throws(() => claim(binh, 0.5), /không hợp lệ/);
  cmd(binh, "choose", { bill, items: [] });
  assert.equal(receipt.status, "choosing");
  claim(an, 1);
  claim(binh, 2);
  assert.equal(receipt.status, "posted");
  assert.deepEqual(receipt.shares, { [an]: 30000, [binh]: 60001 });
  assert.throws(() =>
    cmd(an, "payout", { bin: "123456", account: "000009", holder: "An" }),
  );
  cmd(binh, "payout", {
    bin: "970436",
    account: "000009",
    holder: "Binh",
    actor: an,
  });
  assert.deepEqual(Object.keys(g.trip.payouts), [binh]);
  cmd(binh, "payout", { remove: true });
  assert.deepEqual(g.trip.payouts, {});
});
