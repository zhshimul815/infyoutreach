import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Db } from "./db";
import { getDb, nowIso, q1, run, uid } from "./db";
import { hashPassword, sha256Hex, randomToken, verifyPassword } from "./crypto";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "owner" | "admin" | "member" | "reviewer";
  totpEnabled: boolean;
}

export const SESSION_COOKIE = "infy_session";
const SESSION_DAYS = 30;

export async function createUser(
  db: Db,
  email: string,
  name: string,
  password: string,
  role: SessionUser["role"],
): Promise<string> {
  const id = uid("usr");
  await run(
    db,
    "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    id,
    email.trim().toLowerCase(),
    name,
    await hashPassword(password),
    role,
    nowIso(),
  );
  return id;
}

export async function authenticate(db: Db, email: string, password: string): Promise<SessionUser | null> {
  const row = await q1<{ id: string; email: string; name: string; role: SessionUser["role"]; password_hash: string; totp_secret: string | null; status: string }>(
    db,
    "SELECT * FROM users WHERE email = ?",
    email.trim().toLowerCase(),
  );
  if (!row || row.status !== "active" || !row.password_hash) return null;
  if (!(await verifyPassword(password, row.password_hash))) return null;
  await run(db, "UPDATE users SET last_login_at = ? WHERE id = ?", nowIso(), row.id);
  return { id: row.id, email: row.email, name: row.name, role: row.role, totpEnabled: !!row.totp_secret };
}

export async function startSession(db: Db, userId: string, userAgent = ""): Promise<string> {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  await run(
    db,
    "INSERT INTO sessions (id, user_id, expires_at, created_at, user_agent) VALUES (?, ?, ?, ?, ?)",
    await sha256Hex(token),
    userId,
    expires,
    nowIso(),
    userAgent.slice(0, 200),
  );
  return token;
}

export async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function clearSessionCookie(db: Db): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await run(db, "DELETE FROM sessions WHERE id = ?", await sha256Hex(token));
  jar.delete(SESSION_COOKIE);
}

export async function getCurrentUser(db?: Db): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const database = db ?? (await getDb());
  const row = await q1<{ id: string; email: string; name: string; role: SessionUser["role"]; totp_secret: string | null; status: string }>(
    database,
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ?`,
    await sha256Hex(token),
    nowIso(),
  );
  if (!row || row.status !== "active") return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role, totpEnabled: !!row.totp_secret };
}

export async function requireUser(): Promise<{ db: Db; user: SessionUser }> {
  const db = await getDb();
  const user = await getCurrentUser(db);
  if (!user) redirect("/login");
  return { db, user: user as SessionUser };
}

export async function userCount(db: Db): Promise<number> {
  const row = await q1<{ n: number }>(db, "SELECT COUNT(*) AS n FROM users");
  return row?.n ?? 0;
}

/** API-key auth for the REST API + extension. Returns the key row or null. */
export async function authenticateApiKey(db: Db, authHeader: string | null): Promise<boolean> {
  if (!authHeader?.startsWith("Bearer ")) return false;
  const key = authHeader.slice("Bearer ".length).trim();
  if (!key.startsWith("infy_")) return false;
  const row = await q1<{ id: string }>(db, "SELECT id FROM api_keys WHERE key_hash = ? AND revoked = 0", await sha256Hex(key));
  if (!row) return false;
  await run(db, "UPDATE api_keys SET last_used_at = ? WHERE id = ?", nowIso(), row.id);
  return true;
}

export async function createApiKey(db: Db, label: string): Promise<{ id: string; key: string; prefix: string }> {
  const key = `infy_${randomToken(24)}`;
  const id = uid("key");
  const prefix = key.slice(0, 12);
  await run(
    db,
    "INSERT INTO api_keys (id, label, key_hash, key_prefix, created_at) VALUES (?, ?, ?, ?, ?)",
    id,
    label,
    await sha256Hex(key),
    prefix,
    nowIso(),
  );
  return { id, key, prefix };
}
