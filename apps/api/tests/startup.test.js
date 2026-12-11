import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { cluster, freePort } from "./cluster.js";
import { startDevelopment } from "../../../scripts/dev.mjs";

test("Full development command starts the real API and frontend and stops both", async (t) => {
  const { pool, close } = await cluster();
  const apiPort = await freePort(),
    webPort = await freePort();
  const original = { ...process.env };
  const webOrigin = `http://127.0.0.1:${webPort}`;
  Object.assign(process.env, {
    DATABASE_URL: pool.options.connectionString,
    SUPABASE_URL: "https://project.example.invalid",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_startup_test",
    SUPABASE_SECRET_KEY: "sb_secret_startup_test",
    MAIL_PROVIDER: "resend",
    RESEND_API_KEY: "startup_test_not_a_credential",
    MAIL_FROM: "test@example.invalid",
    OTP_SECRET: randomBytes(32).toString("hex"),
    PORT: String(apiPort),
    WEB_ORIGIN: webOrigin,
    VITE_API_URL: `http://127.0.0.1:${apiPort}`,
    VITE_SUPABASE_URL: "https://project.example.invalid",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_startup_test",
  });
  let running;
  t.after(async () => {
    const exits =
      running?.children
        .filter((c) => c.exitCode === null && c.signalCode === null)
        .map((c) => once(c, "exit")) || [];
    running?.stop();
    await Promise.all(exits);
    for (const key of Object.keys(process.env))
      if (!(key in original)) delete process.env[key];
    Object.assign(process.env, original);
    await close();
  });
  running = await startDevelopment({ webPort });
  assert.ok(running);
  async function ready(url) {
    for (let i = 0; i < 100; i++) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(1000),
        });
        if (response.ok) return response;
      } catch {}
      await pause(100);
    }
    assert.fail("Local service did not become ready.");
  }
  const [api, web] = await Promise.all([
    ready(`http://127.0.0.1:${apiPort}/healthz`),
    ready(webOrigin + "/welcome"),
  ]);
  assert.deepEqual(await api.json(), { status: "ok" });
  assert.match(await web.text(), /id="root"/);
  const exits = running.children.map((child) => once(child, "exit"));
  running.stop();
  await Promise.all(exits);
  await assert.rejects(fetch(`http://127.0.0.1:${apiPort}/healthz`));
  await assert.rejects(fetch(webOrigin));
});
