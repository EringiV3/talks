import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "migrations");

export async function migrate() {
  const url = process.env.DATABASE_URL?.trim() ?? "";
  const files = (await readdir(migrationsDir).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  if (url === "" || files.length === 0) {
    console.log("migrate: nothing to do");
    return;
  }

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url,
  });
  await client.connect();
  try {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((row) => row.name));
    for (const file of files.filter((name) => !done.has(name))) {
      await client.query("begin");
      try {
        await client.query(await readFile(path.join(migrationsDir, file), "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
        console.log(`migrate: applied ${file}`);
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  migrate().catch((error) => {
    const message = error instanceof Error ? error.message : "unknown";
    console.error(`migrate: failed: ${message}`);
    process.exit(1);
  });
}
