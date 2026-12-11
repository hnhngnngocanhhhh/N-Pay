import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { cluster } from "./cluster.js";
import { createApp } from "../src/http.js";
import { localTestChain } from "./receipt-proof/local-chain.mjs";
import { DEVNET, receiptChain } from "../src/receipt-chain.js";

test("Receipt RPCs must identify as Devnet before a production bill can be signed", async (t) => {
  const mainnet = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
  const chain = receiptChain({ seed: null, url: "https://rpc.example.invalid" });
  assert.equal(chain.genesis, DEVNET);
  assert.throws(() => receiptChain({ genesis: mainnet }), /disabled on Mainnet/);
  let reportedNetwork = mainnet;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    assert.equal(JSON.parse(options.body).method, "getGenesisHash");
    return Response.json({ result: reportedNetwork });
  });
  await assert.rejects(chain.checkNetwork(), /Unexpected Solana network/);
  reportedNetwork = DEVNET;
  await chain.checkNetwork();
});

test("Posted receipts are queued atomically, membership gated and checked against the original photo", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const user = randomUUID(),
    guest = randomUUID(),
    deferred = [];
  let mode = "funds";
  const local = localTestChain();
  const chain = local ?? {
    identity: async () => "test signer",
    checkNetwork: async () => {},
    prepare: async () => {
      if (mode === "offline") throw Error("offline");
      return { state: "funds" };
    },
  };
  const app = createApp(
    pool,
    async (id) => ({ id, email: id + "@example.invalid", name: "Member" }),
    { chain, defer: (promise) => deferred.push(promise) },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port + "/api";
  const call = async (path, body, actor = user) => {
    const res = await fetch(origin + path, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + actor,
        "Idempotency-Key": randomUUID(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return { code: res.status, ...(await res.json()) };
  };
  assert.equal((await fetch(origin + "/internal/receipt-proofs")).status, 401);
  const { group } = await call("/groups", { mode: "trip", name: "Proof test" });
  const prefix = "/groups/" + group;
  const cmd = (kind, body) => call(prefix + "/commands/trip." + kind, body);
  const photo = Buffer.concat([
    Buffer.from([255, 216, 255]),
    randomBytes(256),
    Buffer.from([255, 217]),
  ]);
  const { bill } = await cmd("bill", {
    payer: user,
    people: [user],
    title: "Receipt",
    total: 32000,
    items: [{ name: "Coffee", amount: 32000 }],
    photo: photo.toString("base64"),
  });
  const verify = (who) => call(prefix + "/bills/" + bill + "/proof", {}, who);
  assert.equal((await verify()).code, 409);
  const view = (
    await pool.query("select state from npay.groups where id=$1", [group])
  ).rows[0].state;
  const posted = await cmd("choose", {
    bill,
    items: [view.trip.bills[0].items[0].id],
  });
  assert.equal(posted.status, "posted");
  await Promise.all(deferred);
  const row = async () =>
    (
      await pool.query("select * from npay.receipt_proofs where bill_id=$1", [
        bill,
      ])
    ).rows[0];
  assert.equal((await verify(guest)).code, 404);
  if (local) {
    const initial = await row();
    assert.ok(initial.signature, "background commit signed a real memo");
    assert.ok(["verified", "pending"].includes(initial.state));
    let result;
    for (let i = 0; i < 30; i++) {
      result = await verify();
      if (result.state === "verified") break;
      assert.equal(result.state, "pending");
      await sleep(2000);
    }
    assert.equal(result.state, "verified");
    assert.equal(result.signature, initial.signature);
    assert.equal(result.issuer, await chain.identity());
    assert.equal((await row()).verified_slot, String(result.slot));
    const concurrent = await Promise.all([verify(), verify(), verify()]);
    assert.ok(concurrent.some((r) => r.state === "verified"));
    assert.equal(
      (await pool.query("select count(*)::int n from npay.receipt_signatures"))
        .rows[0].n,
      1,
    );
    console.log(
      "Verified local Solana transaction at finalized slot",
      result.slot,
    );
  } else {
    assert.equal((await row()).state, "funds");
    assert.equal((await verify()).state, "funds");
    mode = "offline";
    assert.equal((await verify()).state, "unavailable");
  }
  await pool.query("update npay.trip_photos set image=$1 where bill_id=$2", [
    Buffer.from("different photo"),
    bill,
  ]);
  assert.equal((await verify()).state, "mismatch");
  await pool.query("update npay.trip_photos set image=$1 where bill_id=$2", [
    photo,
    bill,
  ]);
  await pool.query(
    "update npay.groups set state=jsonb_set(state,'{trip,bills,0,total}','32001') where id=$1",
    [group],
  );
  assert.equal((await verify()).state, "mismatch");
});
