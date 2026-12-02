import { readFile, readdir } from "node:fs/promises";
import { connect, transaction } from "./db.js";
const dir = new URL("../../../supabase/migrations/", import.meta.url);
export async function migrate(pool) {
  await transaction(pool, async (db) => {
    await db.query("select pg_advisory_xact_lock(7284139)");
    await db.query(
      "create schema if not exists npay; create table if not exists npay.migrations(name text primary key)",
    );
    for (const name of (await readdir(dir))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      if (
        (await db.query("select 1 from npay.migrations where name=$1", [name]))
          .rowCount
      )
        continue;
      await db.query(await readFile(new URL(name, dir), "utf8"));
      await db.query("insert into npay.migrations values($1)", [name]);
    }
  });
}
if (
  process.argv[1] &&
  (await import("node:url")).pathToFileURL(process.argv[1]).href ===
    import.meta.url
) {
  const pool = connect();
  try {
    await migrate(pool);
    console.log("Schema N-Pay đã cập nhật.");
  } finally {
    await pool.end();
  }
}
