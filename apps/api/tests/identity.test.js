import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cluster } from "./cluster.js";
import { createApp } from "../src/http.js";
import { drainIdentity } from "../src/identity.js";

test("Only a bound provider decision for a live Vietnamese identity card earns the public badge", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  const workflow = randomUUID(),
    sessions = new Map();
  let failErase = false;
  const provider = {
    workflow,
    create: async (ref) => {
      const id = randomUUID();
      sessions.set(id, {
        session_id: id,
        vendor_data: ref,
        workflow_id: workflow,
        status: "In Progress",
      });
      return { session_id: id, url: "https://verify.didit.me/session/" + id };
    },
    decision: async (id) => sessions.get(id),
    erase: async (id) => {
      if (failErase) throw Error("offline");
      sessions.delete(id);
    },
  };
  const server = createApp(
    pool,
    async (id) => ({ id, email: id + "@example.invalid", name: "Member" }),
    { identity: provider },
  ).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => new Promise((r) => server.close(r)));
  const root = "http://127.0.0.1:" + server.address().port + "/api";
  async function req(actor, path, body) {
    const r = await fetch(root + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
        ...(actor && { authorization: "Bearer " + actor }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { code: r.status, ...(await r.json()) };
  }
  const approved = {
    status: "Approved",
    environment: "live",
    session_kind: "user",
    id_verifications: [
      {
        status: "Approved",
        issuing_state: "VNM",
        document_type: "Identity Card",
        document_number: "012345678901",
        front_image: "never-store-this",
      },
    ],
    liveness_checks: [{ status: "Approved" }],
    face_matches: [{ status: "Approved" }],
  };
  assert.equal((await req(null, "/identity/check", {})).code, 401);
  for (const [overrides, expected] of [
    [{ environment: "sandbox" }, "unsuccessful"],
    [{ sandbox_scenario: "demo" }, "unsuccessful"],
    [{ face_matches: [] }, "unsuccessful"],
    [
      {
        id_verifications: [
          { ...approved.id_verifications[0], issuing_state: "USA" },
        ],
      },
      "unsuccessful",
    ],
    [{}, "verified"],
  ]) {
    const actor = randomUUID(),
      stranger = randomUUID();
    assert.equal((await req(actor, "/identity/start", {})).code, 422);
    const start = await req(actor, "/identity/start", { consent: true });
    const id = start.url.split("/").pop();
    assert.equal(
      (await req(actor, "/identity/start", { consent: true })).url,
      start.url,
    );
    Object.assign(sessions.get(id), approved, overrides);
    assert.equal(
      (
        await req(stranger, "/identity/check", {
          session_id: id,
          status: "Approved",
        })
      ).status,
      "new",
    );
    failErase = expected === "verified";
    const result = await req(actor, "/identity/check", {});
    assert.deepEqual(result, { code: 200, status: expected, available: true });
    if (failErase) {
      const { group } = await req(actor, "/groups", {
        mode: "trip",
        name: "Private",
      });
      const view = await req(actor, "/groups/" + group);
      assert.deepEqual(view.verifiedMembers, [actor]);
      assert.ok(!JSON.stringify(view).includes("never-store-this"));
      assert.ok(sessions.has(id));
      failErase = false;
      await pool.query(
        "update npay.identity_checks set next_check=now() where owner=$1",
        [actor],
      );
      await drainIdentity(pool, provider);
    }
    assert.equal(sessions.has(id), false);
    const saved = (
      await pool.query("select * from npay.identity_checks where owner=$1", [
        actor,
      ])
    ).rows[0];
    assert.equal(saved.session_id, null);
    assert.equal(saved.resume_url, null);
    assert.ok(!JSON.stringify(saved).includes("012345678901"));
  }
});
