import EmbeddedPostgres from "embedded-postgres";
import { mkdtemp, rm, access } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect } from "../src/db.js";
import { migrate } from "../src/migrate.js";
export async function freePort() {
  const s = createServer();
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  const p = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  return p;
}
export async function cluster() {
  const dir = await mkdtemp(join(tmpdir(), "npay-check-")),
    password = randomBytes(20).toString("hex"),
    port = await freePort();
  const postgres = new EmbeddedPostgres({
    databaseDir: join(dir, "pg"),
    user: "postgres",
    password,
    port,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
  });
  const pool = connect(
    "postgres://postgres:" + password + "@127.0.0.1:" + port + "/postgres",
  );
  const ctl =
    process.platform === "win32"
      ? (await import("@embedded-postgres/windows-x64")).pg_ctl
      : null;
  let running = false;
  async function control(args) {
    const child = spawn(ctl, ["-D", join(dir, "pg"), ...args], {
      stdio: "ignore",
      windowsHide: true,
    });
    const [code] = await once(child, "exit");
    if (code !== 0) throw Error("Test PostgreSQL control exited with " + code);
  }
  async function start() {
    if (ctl)
      await control([
        "-l",
        join(dir, "postgres.log"),
        "-o",
        "-p " + port,
        "-w",
        "start",
      ]);
    else await postgres.start();
    running = true;
  }
  async function stop() {
    if (!running) return;
    if (ctl) await control(["-m", "fast", "-w", "stop"]);
    else await postgres.stop();
    running = false;
  }
  async function close() {
    await pool.end();
    await stop();
    if (dirname(resolve(dir)) !== resolve(tmpdir()))
      throw Error("Unexpected test directory.");
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 200,
    });
    try {
      await access(dir);
      throw Error("Test database still exists");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  try {
    await postgres.initialise();
    await start();
    await migrate(pool);
    await migrate(pool);
    return {
      pool,
      close,
      restart: async () => {
        await stop();
        await start();
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
