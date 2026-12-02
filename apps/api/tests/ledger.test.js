import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, generateKeyPairSync, sign } from "node:crypto";
import bs58 from "bs58";
import { cluster } from "./cluster.js";
import { createApp } from "../src/http.js";
import { transaction } from "../src/db.js";
import { reconcile } from "../src/orders.js";
import { heldTotal } from "./support.js";
import { setBankAccess } from "../src/bank.js";

test("HTTP, quyền sở hữu, sổ ngân hàng và giao dịch đồng thời trên PostgreSQL", async (t) => {
  const { pool, close, restart } = await cluster();
  t.after(close);
  const users = Array.from({ length: 6 }, () => {
    const id = randomUUID();
    return { id, email: id + "@example.invalid" };
  });
  const sessions = new Map(users.map((u) => [u.id, u]));
  let lastCode;
  await pool.query(
    "create schema auth; create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb)",
  );
  for (const u of users.slice(1))
    await pool.query("insert into auth.users(id,email) values($1,$2)", [
      u.id,
      u.email,
    ]);
  const app = createApp(pool, async (token) => sessions.get(token), {
    registration: {
      secret: randomUUID(),
      mail: async (msg) => {
        lastCode = msg.text.match(/\b\d{6}\b/)?.[0];
      },
      createUser: async (email, pw, id) => {
        await pool.query("insert into auth.users values($1,$2,$3)", [
          users.find((u) => u.email === email).id,
          email,
          { npay_registration: id },
        ]);
      },
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  t.after(() => new Promise((done) => server.close(done)));
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  async function request(u, path, body, id = randomUUID()) {
    const r = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + u.id,
        "Content-Type": "application/json",
        "Idempotency-Key": id,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw Error(r.status + " " + data.error);
    return data;
  }
  const [a, b, c, d, e, out] = users;
  const reg = (step, body) =>
    request(a, "/registration/" + step, { email: a.email, ...body });
  await t.test(
    "OTP gửi lại, năm lần sai, hết hạn và cấp quyền đặt mật khẩu",
    async () => {
      await reg("send", {});
      assert.match(lastCode, /^\d{6}$/);
      await assert.rejects(reg("send", {}), /429/);
      for (let i = 0; i < 5; i++)
        await assert.rejects(reg("verify", { token: "bad" }), /422/);
      await assert.rejects(reg("verify", { token: lastCode }), /429/);
      await pool.query(
        "update npay.registrations set sent_at=now()-interval '61 seconds'",
      );
      await reg("send", {});
      await pool.query(
        "update npay.registrations set expires=now()-interval '1 second'",
      );
      await assert.rejects(reg("verify", { token: lastCode }), /410/);
      await pool.query(
        "update npay.registrations set sent_at=now()-interval '61 seconds'",
      );
      await reg("send", {});
      const { proof } = await reg("verify", { token: lastCode });
      await assert.rejects(reg("finish", { proof, password: "short" }), /422/);
      await reg("finish", { proof, password: randomUUID() });
      await assert.rejects(
        reg("finish", { proof, password: randomUUID() }),
        /410/,
      );
    },
  );
  const initial = await request(a, "/me");
  assert.deepEqual(initial.groups, []);
  const { group } = await request(a, "/groups", {
    name: randomUUID(),
    currency: "VND",
    bank: "Test",
    account: "123",
    holder: a.id,
  });
  const path = "/groups/" + group,
    cmd = (u, k, p, id) => request(u, path + "/commands/" + k, p, id),
    view = () => request(a, path);
  await t.test(
    "Mã quỹ riêng, quyền điều phối, gia nhập đồng thời và cách ly số dư",
    async () => {
      const { group: second } = await request(b, "/groups", {
        name: "Câu lạc bộ",
        currency: "VND",
        bank: "VCB",
        account: "006789",
        holder: "Bình",
      });
      const p = "/groups/" + second;
      const first = (await view()).fundCode,
        code = (await request(b, p)).fundCode;
      assert.match(code, /^\d{9}$/);
      assert.notEqual(first, code);
      const peek = (actor, value) =>
        request(actor, "/fund-codes/preview", { code: value });
      const join = (actor, value, groupId = second) =>
        request(actor, "/fund-codes/join", { code: value, group: groupId });
      assert.deepEqual(await peek(c, code), {
        group: second,
        name: "Câu lạc bộ",
        currency: "VND",
        joined: false,
      });
      await assert.rejects(request(c, p), /403/);
      await assert.rejects(join(c, first), /404/);
      await Promise.all([join(c, code), join(c, code)]);
      assert.equal((await request(c, "/me")).groups.length, 1);
      assert.equal((await request(c, p)).fundCode, undefined);
      assert.equal(
        (await request(c, p + "/history?kind=group.join-code")).rows.length,
        1,
      );
      const plan = await request(c, p + "/preview", { amount: 1234 });
      const { order } = await request(c, p + "/commands/deposit.request", {
        amount: 1234,
        plan,
      });
      await transaction(pool, (db) =>
        reconcile(db, {
          order,
          amount: 1234,
          outcome: "confirmed",
          channel: "VND",
          reference: randomUUID(),
          actor: "test",
        }),
      );
      await join(c, code);
      assert.equal((await request(c, "/me")).groups[0].me.balance, 1234);
      assert.equal((await request(b, "/me")).groups[0].me.balance, 0);
      await assert.rejects(
        request(c, p + "/commands/group.rotate-code", { code }),
        /403/,
      );
      await request(b, p + "/commands/group.rotate-code", { code });
      const current = (await request(b, p)).fundCode;
      await assert.rejects(join(d, code), /404/);
      await assert.rejects(peek(d, code), /404/);
      await assert.rejects(
        request(b, p + "/commands/group.rotate-code", { code }),
        /409/,
      );
      assert.equal((await request(c, p)).members[c.id].balance, 1234);
      await join(d, current);
      await request(d, p + "/commands/group.leave", { ack: true });
      await pool.query(
        "update npay.groups set state=jsonb_set(state, array['members',$2,'restrictedUntil'],to_jsonb($3::text)) where id=$1",
        [second, d.id, new Date(Date.now() + 3600000).toISOString()],
      );
      await assert.rejects(join(d, current), /409/);
      const limited = { id: randomUUID(), email: "another@example.invalid" };
      sessions.set(limited.id, limited);
      for (let i = 0; i < 20; i++)
        await assert.rejects(peek(limited, "bad"), /422/);
      await assert.rejects(peek(limited, current), /429/);
      assert.equal((await peek(e, current)).joined, false);
    },
  );
  await assert.rejects(request(out, path), /403/);
  for (const u of [b, c, d, e]) {
    const { invite } = await cmd(a, "invite.create", { email: u.email });
    await assert.rejects(request(out, "/invites/accept", { invite }), /403/);
    await request(u, "/invites/accept", { invite });
  }
  await t.test(
    "Lời mời đúng người, có thể thu hồi hoặc từ chối và chỉ chốt một kết quả",
    async () => {
      const issue = () => cmd(a, "invite.create", { email: out.email });
      await assert.rejects(cmd(a, "invite.create", { email: b.email }), /409/);
      const first = await issue();
      assert.equal((await issue()).invite, first.invite);
      assert.deepEqual(
        (await view()).pendingInvites.map((i) => i.email),
        [out.email],
      );
      assert.deepEqual((await request(b, path)).pendingInvites, []);
      await assert.rejects(cmd(b, "invite.revoke", first), /403/);
      await assert.rejects(request(b, "/invites/decline", first), /403/);
      await request(out, "/invites/decline", first);
      await assert.rejects(request(out, "/invites/accept", first), /403/);
      const second = await issue();
      assert.notEqual(second.invite, first.invite);
      await cmd(a, "invite.revoke", second);
      assert.deepEqual((await request(out, "/me")).invites, []);
      await assert.rejects(request(out, "/invites/accept", second), /403/);
      const third = await issue();
      const [accepted, revoked] = await Promise.allSettled([
        request(out, "/invites/accept", third),
        cmd(a, "invite.revoke", third),
      ]);
      assert.equal(
        [accepted, revoked].filter((r) => r.status === "fulfilled").length,
        1,
      );
      assert.deepEqual((await view()).pendingInvites, []);
      if (accepted.status === "fulfilled") {
        assert.equal(
          (await request(out, path)).members[out.id].status,
          "active",
        );
        await cmd(out, "group.leave", { ack: true });
      } else {
        await assert.rejects(request(out, path), /403/);
      }
      const solo = await request(out, "/groups", {
        name: "Quỹ một người",
        currency: "VND",
        bank: "VCB",
        account: "00123456",
        holder: "Thủ quỹ",
      });
      const soloCmd = "/groups/" + solo.group + "/commands/";
      const last = await request(out, soloCmd + "invite.create", {
        email: a.email,
      });
      await request(out, soloCmd + "group.leave", { ack: true });
      assert.ok(
        !(await request(a, "/me")).invites.some((i) => i.id === last.invite),
      );
      await assert.rejects(request(a, "/invites/accept", last), /403/);
    },
  );
  async function settle(order, n, outcome = "confirmed", ref = randomUUID()) {
    return transaction(pool, (db) =>
      reconcile(db, {
        order,
        amount: n,
        outcome,
        reference: ref,
        channel: "VND",
        actor: "bank:test",
      }),
    );
  }
  await t.test(
    "Đối soát trong nhóm dùng đúng sao kê, trả kết quả nhất quán và thu hồi quyền",
    async () => {
      const { group: gid } = await request(a, "/groups", {
        name: "Sổ riêng",
        currency: "VND",
        bank: "VCB",
        account: "00123456",
        holder: "Thủ quỹ",
      });
      const scoped = "/groups/" + gid;
      const { invite } = await request(a, scoped + "/commands/invite.create", {
        email: b.email,
      });
      await request(b, "/invites/accept", { invite });
      const plan = await request(a, scoped + "/preview", { amount: 1000 });
      const orderPath = scoped + "/commands/deposit.request";
      const opens = await Promise.all(
        [1, 2].map(() => request(a, orderPath, { amount: 1000, plan })),
      );
      const { order } = opens[0];
      assert.equal(opens[1].order, order);
      await assert.rejects(
        request(a, orderPath, {
          amount: 2000,
          plan: await request(a, scoped + "/preview", { amount: 2000 }),
        }),
        /409/,
      );
      assert.equal(
        (await request(a, scoped + "/history?kind=deposit.request")).rows
          .length,
        1,
      );
      const url = scoped + "/orders/" + order + "/confirm-statement";
      const memo = (await request(a, scoped)).orders[0].terms.bankMemo;
      const evidence = {
        amount: 1000,
        memo,
        account: "00123456",
        direction: "in",
        checkedParties: true,
        reference: randomUUID(),
      };
      assert.match(memo, /^NP[A-F0-9]{20}$/);
      await assert.rejects(request(a, url, evidence), /403/);
      await transaction(pool, (db) =>
        setBankAccess(db, gid, b.id, "grant", "ops"),
      );
      assert.equal((await request(b, scoped)).canReconcile, true);
      assert.equal((await request(b, path)).canReconcile, false);
      await assert.rejects(
        request(b, path + "/orders/" + order + "/confirm-statement", evidence),
        /403/,
      );
      for (const [key, value] of [
        ["amount", 1],
        ["memo", "wrong"],
        ["direction", "out"],
        ["account", "123456"],
        ["checkedParties", false],
      ]) {
        await assert.rejects(
          request(b, url, { ...evidence, [key]: value }),
          /409|422/,
        );
      }
      assert.equal((await request(a, scoped)).members[a.id].balance, 0);
      await Promise.all([request(b, url, evidence), request(b, url, evidence)]);
      const done = await request(a, scoped);
      assert.equal(done.members[a.id].balance, 1000);
      assert.equal(done.orders[0].bank_reference, evidence.reference);
      const journal = await request(
        a,
        scoped + "/history?kind=deposit.confirmed",
      );
      assert.equal(journal.rows.length, 1);
      assert.equal(journal.rows[0].actor, b.id);
      const legacy = await request(a, scoped + "/commands/deposit.request", {
        amount: 1000,
        plan,
      });
      await pool.query(
        "update npay.orders set terms=terms-'bankMemo' where id=$1",
        [legacy.order],
      );
      const legacyUrl =
        scoped + "/orders/" + legacy.order + "/confirm-statement";
      await assert.rejects(
        request(b, legacyUrl, { ...evidence, memo: legacy.order }),
        /409/,
      );
      await request(b, legacyUrl, {
        ...evidence,
        memo: legacy.order,
        reference: randomUUID(),
      });
      await transaction(pool, (db) =>
        setBankAccess(db, gid, b.id, "revoke", "ops"),
      );
      await assert.rejects(request(b, url, evidence), /403/);
    },
  );
  async function topup(u, n) {
    const plan = await request(u, path + "/preview", { amount: n }),
      key = randomUUID();
    const input = { plan, amount: n },
      r = await cmd(u, "deposit.request", input, key);
    assert.deepEqual(await cmd(u, "deposit.request", input, key), r);
    await assert.rejects(
      cmd(u, "deposit.request", { ...input, amount: n + 1 }, key),
      /409/,
    );
    const ref = randomUUID();
    await settle(r.order, n, "confirmed", ref);
    await settle(r.order, n, "confirmed", ref);
    return r;
  }
  async function activity(people, n) {
    const r = await cmd(c, "activity.create", {
      title: randomUUID(),
      purpose: "Ăn chung",
      recipient: "Người nhận thử",
      total: n,
      participants: people.map((u) => u.id),
    });
    for (const u of people)
      await cmd(u, "activity.consent", {
        activity: r.activity,
        version: 1,
        agree: true,
      });
    return { activity: r.activity, version: 1 };
  }
  async function expense(people, n) {
    const p = await activity(people, n);
    await cmd(c, "activity.close", p);
    const r = await cmd(c, "payment.request", p);
    await settle(r.order, n);
  }
  await t.test(
    "Kích hoạt từng phần, số nguyên và từ chối vượt trần",
    async () => {
      await topup(a, 120000);
      assert.equal((await view()).members[a.id].activated, null);
      await topup(a, 180000);
      for (const u of [b, c, d, e]) await topup(u, 300000);
      for (const n of [0, 0.5, 1])
        await assert.rejects(request(a, path + "/preview", { amount: n }));
    },
  );
  // Reach the five opening balances exclusively through real, consented expenses.
  await expense([a, b], 240000);
  await expense([b, d], 320000);
  await expense([c, e], 250000);
  await expense([c, e], 50000);
  // d: 140k, target 90k. Pair with b by first funding b and using it again.
  await topup(b, 50000);
  await expense([b, d], 100000);
  const p = await activity([a, b, c, d], 200000);
  const get = async () => {
    const g = await view();
    return [
      g,
      Object.values(g.members).reduce((s, m) => s + m.balance, 0),
      heldTotal(g),
    ];
  };
  await t.test(
    "Phần thiếu, giải ngân chính chủ, giữ và chi đúng bốn người",
    async () => {
      const [before, total] = await get();
      assert.equal(total, 590000);
      assert.equal(before.members[e.id].balance, 150000);
      assert.equal((await cmd(c, "activity.close", p)).status, "short");
      assert.equal((await get())[2], 0);
      const loan = await cmd(b, "loan.request", {
        ...p,
        lender: a.id,
        amount: 30000,
      });
      await assert.rejects(
        cmd(b, "loan.approve", { ...p, loan: loan.loan }),
        /403/,
      );
      const key = randomUUID();
      await cmd(a, "loan.approve", { ...p, loan: loan.loan }, key);
      await cmd(a, "loan.approve", { ...p, loan: loan.loan }, key);
      assert.deepEqual((await get()).slice(1), [590000, 30000]);
      await cmd(c, "activity.close", p);
      assert.deepEqual((await get()).slice(1), [590000, 200000]);
      const payment = await cmd(c, "payment.request", p);
      await assert.rejects(cmd(c, "activity.cancel", { ...p, reason: "chờ" }));
      assert.deepEqual((await get()).slice(1), [590000, 200000]);
      await settle(payment.order, 200000);
      assert.deepEqual((await get()).slice(1), [390000, 0]);
      await topup(b, 45000);
      const [g, totalAfter, heldAfter] = await get();
      assert.deepEqual([totalAfter, heldAfter], [435000, 0]);
      assert.equal(g.members[a.id].balance, 130000);
      assert.equal(g.members[b.id].balance, 15000);
      assert.equal(g.members[e.id].balance, 150000);
      assert.equal(g.loans[loan.loan].outstanding, 0);
    },
  );
  await t.test("Hai lệnh chốt đồng thời, rời và hủy đồng thuận", async () => {
    const left = await activity([a, e], 160000),
      right = await activity([a, e], 160000);
    const rr = await Promise.all([
      cmd(c, "activity.close", left),
      cmd(c, "activity.close", right),
    ]);
    assert.deepEqual(rr.map((x) => x.status).sort(), ["held", "short"]);
    const won = rr[0].status === "held" ? left : right;
    const r = await cmd(c, "payment.request", won);
    await settle(r.order, 160000, "failed");
    await cmd(a, "activity.leave", { ...won, ack: true });
    const expiry = (await view()).members[a.id].restrictedUntil;
    await cmd(a, "activity.leave", { ...won, ack: true });
    assert.equal((await view()).members[a.id].restrictedUntil, expiry);
    await cmd(c, "activity.cancel", { ...won, reason: "Đổi lịch" });
    await cmd(a, "activity.cancel", won);
    await cmd(e, "activity.cancel", won);
    assert.equal((await get())[2], 0);
    assert.equal((await view()).activities[won.activity].status, "cancelled");
  });
  await t.test(
    "Ví ký bằng Ed25519, nonce dùng một lần, chống nhận ví của người khác",
    async () => {
      const keys = generateKeyPairSync("ed25519"),
        addr = bs58.encode(
          keys.publicKey.export({ format: "der", type: "spki" }).subarray(-32),
        );
      const ch = await request(b, "/wallet/challenge", { address: addr }),
        signature = sign(
          null,
          Buffer.from(ch.message),
          keys.privateKey,
        ).toString("base64");
      await assert.rejects(request(d, "/wallet/verify", { signature }));
      await request(b, "/wallet/verify", { signature });
      await assert.rejects(request(b, "/wallet/verify", { signature }));
      assert.equal((await request(b, "/me")).wallet.address, addr);
    },
  );
  await t.test("Biên nhận lưu lâu dài và quyền đọc theo nhóm", async () => {
    const state = await view();
    const linked = (await request(b, "/me")).wallet;
    await restart();
    assert.deepEqual(await view(), state);
    assert.deepEqual((await request(b, "/me")).wallet, linked);
    const h = await request(c, path + "/history");
    assert.ok(h.rows.length > 0);
    const receipt = await request(c, path + "/history?event=" + h.rows[0].id);
    assert.equal(receipt.group_id, group);
    await assert.rejects(
      request(out, path + "/history?event=" + receipt.id),
      /403/,
    );
  });
  await t.test(
    "Tiền đến sau khi phân bổ đổi, hoàn về nguồn và rời nhóm sau tất toán",
    async () => {
      const n = 280000,
        originalPlan = await request(b, path + "/preview", { amount: n });
      const pending = await cmd(b, "deposit.request", {
        amount: n,
        plan: originalPlan,
      });
      const act = await activity([b, e], 100000);
      await cmd(c, "activity.close", act);
      const l = await cmd(b, "loan.request", {
        ...act,
        lender: e.id,
        amount: 30000,
      });
      await cmd(e, "loan.approve", { ...act, loan: l.loan });
      const ref = randomUUID();
      assert.equal(
        (await settle(pending.order, n, "confirmed", ref)).status,
        "review",
      );
      assert.equal((await view()).members[b.id].balance, 45000);
      const returned = await cmd(b, "return.request", { order: pending.order });
      await assert.rejects(
        cmd(b, "deposit.reallocate", {
          order: pending.order,
          plan: await request(b, path + "/preview", { amount: n }),
        }),
      );
      await settle(returned.order, n);
      assert.equal(
        (await view()).orders.find((o) => o.id === pending.order).status,
        "returned",
      );
      assert.equal(
        (await cmd(b, "group.leave", { ack: true })).status,
        "leaving",
      );
      await assert.rejects(
        cmd(b, "refund.request", { recipient: "Original account" }),
      );
      await cmd(c, "activity.cancel", {
        ...act,
        reason: "Cancel before close",
      });
      await topup(b, 30000);
      assert.equal((await view()).loans[l.loan].outstanding, 0);
      const refund = await cmd(b, "refund.request", {
        recipient: "Original account",
      });
      await settle(refund.order, 45000);
      assert.equal((await cmd(b, "group.leave", { ack: true })).status, "left");
      await assert.rejects(request(b, path), /403/);
      assert.equal((await view()).members[b.id].balance, 0);
    },
  );
});
