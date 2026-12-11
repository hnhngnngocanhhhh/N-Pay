import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cluster } from "./cluster.js";
import { createApp } from "../src/http.js";
import { check } from "../src/db.js";
import { returnPath } from "../../../shared/return-path.mjs";

test("Authentication destinations stay on this website and preserve shared trip links", () => {
  for (const path of [
    "https://evil.invalid",
    "//evil.invalid",
    "/\\evil.invalid",
    "/login?next=/",
    "/password",
    "/reset-password",
    "/a\nb",
    "relative",
    "/a/../login",
    "/a/..//evil.invalid",
  ])
    assert.equal(returnPath(path), "/", path);
  assert.equal(returnPath("/join?code=123456789"), "/join?code=123456789");
  assert.equal(
    returnPath("/g/123/bills/456?status=posted"),
    "/g/123/bills/456?status=posted",
  );
});

test("Bill edits preserve identity and photos, revoke claims, reject stale writes and keep an audit trail", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const users = Array.from({ length: 4 }, (_, i) => ({
    id: randomUUID(),
    email: `edit${i}@example.invalid`,
    name: `Member ${i}`,
  }));
  const app = createApp(pool, async (token) => {
    const user = users.find((u) => u.id === token);
    check(user, "No session", 401);
    return user;
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}/api`;
  async function request(who, path, body, key = randomUUID()) {
    const r = await fetch(origin + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + users[who].id,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await r.json();
    if (!r.ok) throw Error(r.status + " " + result.error);
    return result;
  }
  const { group } = await request(0, "/groups", {
    mode: "trip",
    name: "Đà Lạt",
  });
  const path = "/groups/" + group;
  const original = await request(0, path);
  for (const member of [1, 2])
    await request(member, "/fund-codes/join", {
      group,
      code: original.fundCode,
    });
  const photo = Buffer.concat([
    Buffer.from([255, 216, 255]),
    Buffer.alloc(40000),
    Buffer.from([255, 217]),
  ]).toString("base64");
  const payload = {
    title: "Bữa sáng",
    payer: users[0].id,
    people: users.slice(0, 2).map((u) => u.id),
    total: 80000,
    items: [{ name: "Cà phê", amount: 80000, units: 2 }],
    photo,
  };
  const cmd = (who, kind, body, key) =>
    request(who, path + "/commands/trip." + kind, body, key);
  const { bill } = await request(0, path + "/commands/trip.bill/", payload);
  await assert.rejects(cmd(1, "bill", payload), /409.*Ảnh này đã có/);
  assert.equal((await request(0, path)).trip.bills.length, 1);
  const secondPhoto = Buffer.from([255, 216, 255, 1, 255, 217]).toString(
    "base64",
  );
  const concurrent = await Promise.allSettled([
    cmd(0, "bill", { ...payload, photo: secondPhoto }),
    cmd(0, "bill", { ...payload, photo: secondPhoto }),
  ]);
  const accepted = concurrent.filter((r) => r.status === "fulfilled");
  assert.equal(accepted.length, 1);
  assert.match(
    concurrent.find((r) => r.status === "rejected").reason.message,
    /409.*Ảnh này đã có/,
  );
  const secondBill = accepted[0].value.bill;
  await assert.rejects(
    cmd(0, "edit-bill", { ...payload, bill: secondBill, revision: 1 }),
    /409.*Ảnh này đã có/,
  );
  await cmd(0, "cancel", { bill: secondBill });
  const replacement = await cmd(0, "bill", { ...payload, photo: secondPhoto });
  await cmd(0, "cancel", { bill: replacement.bill });
  const getBill = async () =>
    (await request(0, path)).trip.bills.find((b) => b.id === bill);
  const initial = await getBill();
  await cmd(1, "choose", {
    bill,
    items: [initial.items[0].id],
    counts: { [initial.items[0].id]: 1 },
    revision: 1,
  });
  await assert.rejects(
    cmd(2, "edit-bill", { ...payload, bill, revision: 1 }),
    /403/,
  );
  await assert.rejects(
    cmd(0, "edit-bill", { ...payload, bill, revision: 1, total: 90000 }),
    /422/,
  );
  const edit = {
    ...payload,
    bill,
    revision: 1,
    title: "Bữa sáng sửa",
    photo: null,
  };
  const key = randomUUID();
  const saved = await cmd(0, "edit-bill", edit, key);
  assert.deepEqual(await cmd(0, "edit-bill", edit, key), saved);
  let revised = await getBill();
  assert.equal(revised.revision, 2);
  assert.equal(revised.created, initial.created);
  assert.equal(revised.photo, true);
  assert.deepEqual(revised.choices, {});
  assert.deepEqual(revised.counts, {});
  assert.deepEqual((await request(0, path)).ledger.debts, []);
  assert.notEqual(revised.items[0].id, initial.items[0].id);
  const photoResponse = await fetch(
    origin + path + "/bills/" + bill + "/photo",
    { headers: { Authorization: "Bearer " + users[0].id } },
  );
  assert.equal(
    Buffer.from(await photoResponse.arrayBuffer()).toString("base64"),
    photo,
  );
  const history = await request(0, path + "/history?event=" + saved.event);
  assert.equal(history.changes.bills[bill].before.title, "Bữa sáng");
  assert.equal(history.changes.bills[bill].after.title, "Bữa sáng sửa");
  await assert.rejects(cmd(0, "edit-bill", edit), /409/);
  await assert.rejects(
    cmd(1, "choose", { bill, revision: 1, items: [] }),
    /409/,
  );
  await assert.rejects(cmd(1, "choose", { bill, items: [] }), /409/);
  await assert.rejects(cmd(0, "cancel", { bill, revision: 1 }), /409/);
  const race = await Promise.allSettled([
    cmd(0, "edit-bill", { ...edit, revision: 2, photo, title: "Lần thứ ba" }),
    cmd(0, "edit-bill", {
      ...edit,
      revision: 2,
      photo,
      title: "Sửa đồng thời",
    }),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  revised = await getBill();
  assert.equal(revised.revision, 3);
  // A failed replacement rolls back both the bill and its image.
  await assert.rejects(
    cmd(0, "edit-bill", { ...edit, revision: 3, photo: "invalid" }),
    /422/,
  );
  assert.equal((await getBill()).revision, 3);
  for (const who of [0, 1])
    await cmd(who, "choose", {
      bill,
      revision: 3,
      items: [revised.items[0].id],
      counts: { [revised.items[0].id]: 1 },
    });
  assert.equal((await getBill()).status, "posted");
  await assert.rejects(cmd(0, "edit-bill", { ...edit, revision: 3 }), /409/);
  assert.equal((await request(0, path)).ledger.debts[0].amount, 40000);
  await assert.rejects(
    cmd(1, "rename", { previous: original.name, name: "Other" }),
    /403/,
  );
  await cmd(0, "rename", { previous: original.name, name: "Đà Lạt cuối tuần" });
  await assert.rejects(
    cmd(0, "rename", { previous: original.name, name: "Stale" }),
    /409/,
  );
  await cmd(0, "close", {});
  await assert.rejects(cmd(0, "bill", payload), /409/);
  await assert.rejects(
    request(3, "/fund-codes/preview", { code: original.fundCode }),
    /Chuyến đi đã kết thúc/,
  );
  assert.equal(
    (await request(1, "/fund-codes/preview", { code: original.fundCode }))
      .joined,
    true,
  );
});
