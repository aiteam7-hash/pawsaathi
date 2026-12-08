import fs from "node:fs";
import path from "node:path";
import type { Incident, Org } from "./schemas";
import { buildSeed } from "./seed";

// shortcut: one JSON file on local disk, single Node process. Swap for Postgres/Supabase before a serverless or multi-user deploy.
export type DB = { orgs: Org[]; incidents: Incident[] };
const FILE = path.join(process.cwd(), "data", "db.json");

export function writeDb(db: DB) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, FILE); // atomic replace: a crash mid-write never leaves a half-written file
}

export function readDb(): DB {
  if (!fs.existsSync(FILE)) writeDb(buildSeed());
  return JSON.parse(fs.readFileSync(FILE, "utf8")) as DB;
}

/** Read-modify-write with no await inside, so it can't interleave with another request in this process. */
export function updateDb<T>(fn: (db: DB) => T): T {
  const db = readDb();
  const result = fn(db);
  writeDb(db);
  return result;
}

export function resetDb() {
  writeDb(buildSeed());
}
