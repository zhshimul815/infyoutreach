/**
 * Database layer. Production: Cloudflare D1 via the OpenNext context.
 * Local dev / tests / Playwright: a node:sqlite file adapter with the same
 * prepare/bind/all/first/run surface, auto-migrated from migrations/.
 */

export interface DbStatement {
  bind(...values: unknown[]): DbStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number; last_row_id: number } }>;
}

export interface Db {
  prepare(sql: string): DbStatement;
  exec(sql: string): Promise<void>;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function uid(prefix = ""): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  return prefix ? `${prefix}_${rand}` : rand;
}

/* ------------------------------------------------------------------ */
/* Node (local) adapter over node:sqlite                               */
/* ------------------------------------------------------------------ */

interface SqliteDbLike {
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  };
  exec(sql: string): void;
}

let nodeDbPromise: Promise<Db> | null = null;

async function createNodeDb(): Promise<Db> {
  // Lazy require so the Worker bundle never resolves node builtins statically.
  const { createRequire } = await import("node:module");
  const req = createRequire(process.cwd() + "/package.json");
  const { DatabaseSync } = req("node:sqlite") as { DatabaseSync: new (path: string) => SqliteDbLike };
  const fs = req("node:fs") as typeof import("node:fs");
  const path = req("node:path") as typeof import("node:path");
  const dir = path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  const file = process.env.INFYOUTREACH_DB_PATH || path.join(dir, "infyoutreach.db");
  const raw = new DatabaseSync(file);

  const hasUsers = raw
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
    .get() as { name?: string } | undefined;
  if (!hasUsers?.name) {
    const migrationsDir = path.join(process.cwd(), "migrations");
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) raw.exec(fs.readFileSync(path.join(migrationsDir, f), "utf8"));
  }
  const db: Db = {
    prepare(sql: string) {
      let params: unknown[] = [];
      const stmt: DbStatement = {
        bind(...values: unknown[]) {
          params = values.map((v) => (typeof v === "boolean" ? (v ? 1 : 0) : v === undefined ? null : v));
          return stmt;
        },
        async all<T>() {
          // node:sqlite returns null-prototype rows; React Server Components
          // can only pass plain objects to Client Components, so normalise.
          const rows = raw.prepare(sql).all(...params) as Array<Record<string, unknown>>;
          return { results: rows.map((r) => ({ ...r })) as T[] };
        },
        async first<T>() {
          const row = raw.prepare(sql).get(...params) as Record<string, unknown> | undefined;
          return (row ? { ...row } : null) as T | null;
        },
        async run() {
          const r = raw.prepare(sql).run(...params);
          return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
        },
      };
      return stmt;
    },
    async exec(sql: string) {
      raw.exec(sql);
    },
  };
  if (process.env.INFYOUTREACH_DEMO === "1") {
    const { seedDemo } = await import("./seed");
    await seedDemo(db);
  }
  return db;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

export async function getDb(): Promise<Db> {
  // 0) An explicit local database path always wins — this is what plain
  // `next start` / `next dev` runs and the test suites use, even when the
  // OpenNext dev integration also exposes (empty) local D1 bindings.
  if (process.env.INFYOUTREACH_DB_PATH) {
    if (!nodeDbPromise) nodeDbPromise = createNodeDb();
    return nodeDbPromise;
  }
  // 1) Cloudflare D1 through the OpenNext context (production / wrangler dev).
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const ctx = await getCloudflareContext({ async: true });
    const env = ctx?.env as unknown as { DB?: Db } | undefined;
    if (env?.DB) return env.DB;
  } catch {
    /* not running on Cloudflare — fall through to the local adapter */
  }
  // 2) Local Node adapter.
  if (!nodeDbPromise) nodeDbPromise = createNodeDb();
  return nodeDbPromise;
}

/** Directly wrap a D1-like binding (worker entry, queues, cron). */
export function dbFromBinding(binding: Db): Db {
  return binding;
}

/* ------------------------------------------------------------------ */
/* Small query helpers                                                 */
/* ------------------------------------------------------------------ */

export async function q<T = Record<string, unknown>>(db: Db, sql: string, ...params: unknown[]): Promise<T[]> {
  const { results } = await db.prepare(sql).bind(...params).all<T>();
  return results;
}

export async function q1<T = Record<string, unknown>>(db: Db, sql: string, ...params: unknown[]): Promise<T | null> {
  return db.prepare(sql).bind(...params).first<T>();
}

export async function run(db: Db, sql: string, ...params: unknown[]): Promise<void> {
  await db.prepare(sql).bind(...params).run();
}

export async function getSetting(db: Db, key: string, fallback = ""): Promise<string> {
  const row = await q1<{ value: string }>(db, "SELECT value FROM settings WHERE key = ?", key);
  return row?.value ?? fallback;
}

export async function setSetting(db: Db, key: string, value: string): Promise<void> {
  await run(
    db,
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    value,
  );
}

export async function audit(
  db: Db,
  userId: string | null,
  action: string,
  entity = "",
  entityId = "",
  detail = "",
): Promise<void> {
  await run(
    db,
    "INSERT INTO audit_log (id, user_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid("aud"),
    userId,
    action,
    entity,
    entityId,
    detail,
    nowIso(),
  );
}

export async function notify(
  db: Db,
  kind: string,
  title: string,
  body = "",
  link = "",
  userId: string | null = null,
): Promise<void> {
  await run(
    db,
    "INSERT INTO notifications (id, user_id, kind, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    uid("ntf"),
    userId,
    kind,
    title,
    body,
    link,
    nowIso(),
  );
}
