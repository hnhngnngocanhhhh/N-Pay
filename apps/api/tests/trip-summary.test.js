import assert from "node:assert/strict";
import test from "node:test";
import {
  summarizeTrip,
  csvText,
  memberStatement,
} from "../../web/src/trips/summary.js";
import { tripLedger } from "../src/trips.js";

test("Trip summary keeps spending, advances and remaining bilateral debts separate", () => {
  const members = {
    a: { name: "An" },
    b: { name: "Bình" },
    c: { name: "Chi" },
  };
  const trip = {
    bills: [
      {
        status: "posted",
        payer: "a",
        total: 60000,
        shares: { a: 20000, b: 40000 },
      },
      { status: "posted", payer: "c", total: 15000, shares: { a: 15000 } },
      { status: "choosing", payer: "b", total: 90000 },
      { status: "cancelled", payer: "b", total: 93000 },
    ],
    payments: [
      { from: "b", to: "a", status: "confirmed", amount: 10000 },
      { from: "b", to: "a", status: "pending", amount: 8000 },
    ],
  };
  assert.deepEqual(summarizeTrip({ members, trip, ledger: tripLedger(trip) }), {
    total: 75000,
    posted: 2,
    choosing: 1,
    members: [
      {
        id: "a",
        name: "An",
        spent: 35000,
        advanced: 60000,
        owes: 15000,
        receives: 30000,
      },
      {
        id: "b",
        name: "Bình",
        spent: 40000,
        advanced: 0,
        owes: 30000,
        receives: 0,
      },
      {
        id: "c",
        name: "Chi",
        spent: 0,
        advanced: 15000,
        owes: 0,
        receives: 15000,
      },
    ],
  });
});

test("Member statement reconciles to the ledger after partial repayments without counting transfer requests", () => {
  const posted = {
    status: "posted",
    posted: "2026-09-09",
    payer: "a",
    shares: { b: 51, c: 50 },
    total: 101,
    id: "lunch",
    title: "Lunch",
  };
  const receipt = {
    status: "confirmed",
    from: "b",
    to: "a",
    resolved: "2026-09-10",
    amount: 17,
    method: "sepay",
    id: "transfer",
  };
  const trip = {
    bills: [
      posted,
      { ...posted, id: "dinner", payer: "b", total: 64, shares: { a: 64 } },
      { ...posted, status: "choosing" },
      { ...posted, status: "cancelled" },
    ],
    payments: [
      receipt,
      ...["pending", "funded", "rejected", "bank_review"].map((status) => ({
        ...receipt,
        status,
      })),
    ],
  };
  const ledger = tripLedger(trip);
  for (const member of ["a", "b", "c", "d"]) {
    const entries = memberStatement(trip, member);
    const sum = (key) => entries.reduce((n, entry) => n + (entry[key] ?? 0), 0);
    const net = ledger.debts.reduce(
      (n, d) =>
        n + (d.to === member ? d.amount : d.from === member ? -d.amount : 0),
      0,
    );
    assert.equal(sum("spent"), ledger.spent[member] ?? 0);
    assert.equal(
      sum("advanced") - sum("spent") + sum("repaid") - sum("received"),
      net,
    );
    if (member === "b") {
      assert.deepEqual(
        entries.map((r) => r.id),
        ["transfer", "dinner", "lunch"],
      );
      assert.equal(sum("repaid"), 17);
    }
    if (member === "d") assert.deepEqual(entries, []);
  }
});

test("CSV preserves names, Unicode and numeric amounts as separate spreadsheet cells", () => {
  assert.equal(
    csvText([
      ['Bình, "An"', 40000, 0],
      [" =test", "@name", "line\nbreak"],
    ]),
    '\uFEFF"Bình, ""An""",40000,0\r\n"\' =test","\'@name","line\nbreak"\r\n',
  );
});
