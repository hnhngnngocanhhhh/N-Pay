import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cluster } from "./cluster.js";
import { authenticate } from "../src/session.js";
import { createApp } from "../src/http.js";
test("Phiên đăng nhập, lỗi thư báo và thu hồi quyền truy cập", async (t) => {
  const { pool, close } = await cluster();
  t.after(close);
  await pool.query(
    "create schema auth;create table auth.sessions(id uuid primary key,user_id uuid not null)",
  );
  const uid = randomUUID(),
    sid = randomUUID(),
    token = [
      "header",
      Buffer.from(JSON.stringify({ session_id: sid })).toString("base64url"),
      "test",
    ].join(".");
  await pool.query("insert into auth.sessions values($1,$2)", [sid, uid]);
  const provider = async (url, options) => {
    assert.equal(url.pathname, "/auth/v1/user");
    return Response.json(
      {
        id: uid,
        email: "owner@example.invalid",
        email_confirmed_at: new Date().toISOString(),
      },
      {
        status: options.headers.Authorization === "Bearer " + token ? 200 : 401,
      },
    );
  };
  let calls = 0;
  const app = createApp(
    pool,
    (jwt) => authenticate(pool, jwt, "http://localhost", "local", provider),
    {
      registration: {
        mail: async () => {
          calls++;
          throw Error("Mail unavailable");
        },
      },
    },
  );
  const s = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => s.once("listening", resolve));
  t.after(() => new Promise((resolve) => s.close(resolve)));
  const root = "http://127.0.0.1:" + s.address().port + "/api";
  const headers = { Authorization: "Bearer " + token };
  assert.equal((await fetch(root + "/me", { headers })).status, 200);
  assert.equal((await fetch(root + "/me", { headers })).status, 200);
  assert.equal(calls, 1);
  await pool.query("delete from auth.sessions where id=$1", [sid]);
  const revoked = await fetch(root + "/groups", {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify({ name: "Rejected" }),
  });
  assert.equal(revoked.status, 401);
  assert.equal((await pool.query("select 1 from npay.groups")).rowCount, 0);
});
