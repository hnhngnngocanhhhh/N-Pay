import pg from "pg";
import { createHash } from "node:crypto";
export function connect(url = process.env.DATABASE_URL) {
  if (!url) throw Error("Thiếu DATABASE_URL");
  const uri = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname);
  if (!local)
    for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"])
      uri.searchParams.delete(key);
  const pool = new pg.Pool({
    connectionString: uri.toString(),
    max: 6,
    connectionTimeoutMillis: 10000,
    ssl: local
      ? undefined
      : {
          rejectUnauthorized: true,
          ca: process.env.DATABASE_CA?.replaceAll("\\n", "\n"),
        },
  });
  pool.on("error", (e) =>
    console.warn("PostgreSQL connection closed", e.code || e.name),
  );
  return pool;
}
export class Problem extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}
export function check(condition, message, status) {
  if (!condition) throw new Problem(message, status);
}
export const uuid = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export function label(value, name, max = 160) {
  check(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.trim().length <= max,
    "Kiểm tra " + name,
    422,
  );
  return value.trim();
}
export function amount(n) {
  check(
    Number.isSafeInteger(n) && n > 0 && n <= 2147483647,
    "Số tiền phải là số nguyên dương hợp lệ.",
    422,
  );
  return n;
}
export async function transaction(pool, fn) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    const result = await fn(db);
    await db.query("commit");
    return result;
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
}
export function canonical(v) {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonical(v[k])]),
    );
  return v;
}
export async function once(pool, actor, id, body, fn) {
  check(uuid(id), "Thiếu mã yêu cầu hợp lệ.", 400);
  const digest = createHash("sha256")
    .update(JSON.stringify(canonical(body)))
    .digest("hex");
  return transaction(pool, async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      actor + id,
    ]);
    const prior = (
      await db.query("select * from npay.commands where actor=$1 and id=$2", [
        actor,
        id,
      ])
    ).rows[0];
    if (prior) {
      check(prior.digest === digest, "Mã yêu cầu đã dùng cho nội dung khác.");
      return prior.result;
    }
    const result = await fn(db);
    await db.query("insert into npay.commands values($1,$2,$3,$4)", [
      actor,
      id,
      digest,
      result,
    ]);
    return result;
  });
}
