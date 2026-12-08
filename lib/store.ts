import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AppState, AuditEntry, BlacklistEntry, EmailCode, Incident, LegalCase, Org, OrgAccount, Setting, Vault } from "./schemas";
import { buildSeed } from "./seed";

/**
 * All app data. Two backends behind one interface:
 * - Supabase (Postgres) when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set: required on Vercel.
 * - A JSON file (data/db.json) for local development without Supabase.
 * Every collection is a table with readable columns plus the full record in `data` (jsonb). See supabase/schema.sql.
 */
export type DB = {
  orgs: Org[];
  incidents: Incident[];
  accounts: OrgAccount[];
  blacklist: BlacklistEntry[];
  legalCases: LegalCase[];
  audit: AuditEntry[];
  emailCodes: EmailCode[];
  settings: Setting[];
};
type Key = keyof DB;
type Row = { id: string };

const AUDIT_KEEP = 500;

// Columns written next to `data` so the tables are readable in the Supabase table editor.
const TABLES: { [K in Key]: { table: string; cols: (x: DB[K][number]) => Record<string, unknown> } } = {
  orgs: { table: "orgs", cols: (o) => ({ name: o.name, status: o.status ?? "active", owner_email: o.ownerEmail ?? null, area: o.area, is_demo: !!o.isDemo }) },
  incidents: { table: "incidents", cols: (i) => ({ code: i.code, status: i.status, created_at: i.createdAt, assigned_org_id: i.assignedOrgId ?? null, reporter_email: i.report.reporterEmail ?? null }) },
  accounts: { table: "org_accounts", cols: (a) => ({ email: a.email, org_id: a.orgId, code_version: a.codeVersion, code_issued_at: a.codeIssuedAt, has_sealed_code: !!a.codeSealed }) },
  blacklist: { table: "blacklist", cols: (b) => ({ name: b.name, email: b.email ?? null, reason: b.reason, added_at: b.addedAt }) },
  legalCases: { table: "legal_cases", cols: (l) => ({ ref: l.ref, org_id: l.orgId, title: l.title, status: l.status, updated_at: l.updatedAt }) },
  audit: { table: "audit_log", cols: (a) => ({ at: a.at, actor: a.actor, action: a.action, target: a.target ?? null }) },
  emailCodes: { table: "email_codes", cols: (e) => ({ email: e.email, expires_at: e.expiresAt }) },
  settings: { table: "settings", cols: () => ({}) },
};
const KEYS = Object.keys(TABLES) as Key[];

const empty = (): DB => ({ orgs: [], incidents: [], accounts: [], blacklist: [], legalCases: [], audit: [], emailCodes: [], settings: [] });
const seeded = (): DB => ({ ...empty(), ...buildSeed() });

/** Old expired codes and very old audit rows are dropped on every write. */
function prune(db: DB) {
  const now = Date.now();
  db.emailCodes = db.emailCodes.filter((c) => Date.parse(c.expiresAt) > now - 3_600_000);
  if (db.audit.length > AUDIT_KEEP) db.audit = db.audit.sort((a, b) => b.at.localeCompare(a.at)).slice(0, AUDIT_KEEP);
}

export const vaultOf = (db: DB) => db.settings.find((s): s is Vault => s.id === "vault");
export function stateOf<K extends AppState["id"]>(db: DB, id: K) {
  return db.settings.find((s): s is Extract<AppState, { id: K }> => s.id === id);
}
export function putState(db: DB, state: AppState) {
  db.settings = [...db.settings.filter((s) => s.id !== state.id), state];
}

export function audit(db: DB, actor: string, action: string, target?: string, note?: string) {
  db.audit.push({ id: crypto.randomUUID(), at: new Date().toISOString(), actor, action, target, note });
}

// ---------------- Supabase backend
export const supabaseConfigured = () => !!(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
let sb: SupabaseClient | null = null;
function admin() {
  return (sb ??= createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } }));
}

// What each record looked like when read, so a write only touches rows that changed.
const snapshots = new WeakMap<DB, Map<string, string>>();

async function sbRead(): Promise<DB> {
  const db = empty();
  const snap = new Map<string, string>();
  await Promise.all(
    KEYS.map(async (k) => {
      const all: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await admin().from(TABLES[k].table).select("data").range(from, from + 999);
        if (error) throw new Error(`Supabase read ${TABLES[k].table}: ${error.message}. Did you run supabase/schema.sql?`);
        all.push(...data.map((r) => r.data));
        if (data.length < 1000) break;
      }
      (db[k] as unknown[]) = all;
      for (const x of all as Row[]) snap.set(`${k}:${x.id}`, JSON.stringify(x));
    }),
  );
  snapshots.set(db, snap);
  if (!db.orgs.length && !db.incidents.length) {
    const s = seeded();
    await sbWrite(s);
    return sbRead();
  }
  return db;
}

/** Big data-URL photos go to Supabase Storage; the record keeps the public URL. */
async function offloadPhotos(db: DB) {
  const upload = async (key: string, dataUrl: string) => {
    const m = dataUrl.match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
    if (!m) return dataUrl;
    const file = `${key}.${m[2] === "jpeg" ? "jpg" : m[2]}`;
    const { error } = await admin().storage.from("photos").upload(file, Buffer.from(m[3], "base64"), { contentType: m[1], upsert: true });
    if (error) {
      console.error("[store] photo upload failed, keeping it inline:", error.message);
      return dataUrl;
    }
    return admin().storage.from("photos").getPublicUrl(file).data.publicUrl;
  };
  await Promise.all([
    ...db.incidents.filter((i) => i.report.photo?.startsWith("data:")).map(async (i) => { i.report.photo = await upload(`incidents/${i.id}`, i.report.photo!); }),
    ...db.orgs.filter((o) => o.photo?.startsWith("data:")).map(async (o) => { o.photo = await upload(`orgs/${o.id}`, o.photo!); }),
    ...db.orgs.filter((o) => o.certificate?.startsWith("data:")).map(async (o) => { o.certificate = await upload(`orgs/${o.id}-certificate`, o.certificate!); }),
    ...db.legalCases.flatMap((l) => l.evidence.filter((e) => e.image?.startsWith("data:")).map(async (e) => { e.image = await upload(`evidence/${l.id}-${e.id}`, e.image!); })),
  ]);
}

async function sbWrite(db: DB) {
  await offloadPhotos(db);
  const snap = snapshots.get(db) ?? new Map<string, string>();
  await Promise.all(
    KEYS.map(async (k) => {
      const { table, cols } = TABLES[k];
      const items = db[k] as Row[];
      const changed = items.filter((x) => snap.get(`${k}:${x.id}`) !== JSON.stringify(x));
      const ids = new Set(items.map((x) => x.id));
      const removed = [...snap.keys()].filter((s) => s.startsWith(`${k}:`)).map((s) => s.slice(k.length + 1)).filter((id) => !ids.has(id));
      if (changed.length) {
        const rows = changed.map((x) => ({ id: x.id, ...(cols as (x: Row) => Record<string, unknown>)(x), data: x, updated_at: new Date().toISOString() }));
        // legal_cases has its own updated_at column from cols; the spread order keeps the record's value
        const { error } = await admin().from(table).upsert(rows);
        if (error) throw new Error(`Supabase write ${table}: ${error.message}`);
      }
      if (removed.length) {
        const { error } = await admin().from(table).delete().in("id", removed);
        if (error) throw new Error(`Supabase delete ${table}: ${error.message}`);
      }
    }),
  );
}

// ---------------- File backend (local development)
const FILE = path.join(process.cwd(), "data", "db.json");
function fileWrite(db: DB) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, FILE); // atomic replace: a crash mid-write never leaves a half-written file
  } catch (e) {
    throw new Error(`Could not save data (${e instanceof Error ? e.message : e}). On Vercel, connect Supabase: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.`);
  }
}
function fileRead(): DB {
  if (!fs.existsSync(FILE)) fileWrite(seeded());
  return { ...empty(), ...(JSON.parse(fs.readFileSync(FILE, "utf8")) as Partial<DB>) };
}

// ---------------- Public API
export async function readDb(): Promise<DB> {
  return supabaseConfigured() ? sbRead() : fileRead();
}

/**
 * Read-modify-write. `fn` is synchronous so, in the file backend, it can't interleave with another request.
 * In Supabase only the rows `fn` changed are written back.
 */
export async function updateDb<T>(fn: (db: DB) => T): Promise<T> {
  const db = await readDb();
  const result = fn(db);
  prune(db);
  if (supabaseConfigured()) await sbWrite(db);
  else fileWrite(db);
  return result;
}

/** Puts the demo orgs and incidents back. Accounts, blacklist, legal cases, audit and the admin vault are kept. */
export async function resetDb() {
  await updateDb((db) => {
    const s = buildSeed();
    db.incidents = s.incidents;
    db.orgs = [...s.orgs, ...db.orgs.filter((o) => !!o.ownerEmail)]; // registered orgs survive a demo reset
  });
}
