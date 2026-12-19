import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AccessRulesConfig, RoleName } from "./types.ts";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;
const DUMMY_SALT_HEX = "00112233445566778899aabbccddeeff";
const authDbCache = new Map<string, DatabaseSync>();
const VALID_ASSIGNABLE_ROLES: ReadonlySet<RoleName> = new Set([
  "member",
  "contributor",
  "reviewer",
  "admin",
]);
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class AuthError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface AuthenticatedUser {
  user_id: string;
  handle: string;
  role: RoleName;
  session_version: number;
}

export interface PublicInviteSummary {
  invite_id: string;
  code_hint: string;
  target_role: RoleName;
  max_uses: number;
  used_count: number;
  expires_at: string | null;
  revoked: boolean;
  issued_by: string;
  note: string | null;
  created_at: string;
}

export interface WaitlistEntry {
  entry_id: string;
  handle_or_name: string;
  contact: string | null;
  target_exams: string[];
  note: string | null;
  status: "pending" | "approved" | "rejected";
  approved_by: string | null;
  issued_invite_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicUserSummary {
  user_id: string;
  handle: string;
  role: RoleName;
  session_version: number;
  status: "active" | "revoked";
  created_at: string;
  updated_at: string;
}

interface SessionPayload {
  uid: string;
  role: RoleName;
  ver: number;
  exp: number;
}

function nowIsoNoMs(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function readAccessRulesSync(repoRoot: string): AccessRulesConfig {
  const raw = fs.readFileSync(path.join(repoRoot, "config", "access-rules.json"), "utf8");
  return JSON.parse(raw) as AccessRulesConfig;
}

function getAuthDbPath(repoRoot: string): string {
  return path.join(repoRoot, "storage", "auth", "kpsc_auth.sqlite");
}

function withAuthDb<T>(repoRoot: string, fn: (db: DatabaseSync) => T): T {
  const dbPath = path.resolve(getAuthDbPath(repoRoot));
  let db = authDbCache.get(dbPath);
  if (db && !fs.existsSync(dbPath)) {
    try {
      db.close();
    } catch {
      // ignore
    }
    authDbCache.delete(dbPath);
    db = undefined;
  }
  if (!db) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    db = new DatabaseSync(dbPath);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS server_secrets (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        handle TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        recovery_salt TEXT NOT NULL,
        recovery_hash TEXT NOT NULL,
        session_version INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invites (
        invite_id TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL UNIQUE,
        code_hint TEXT NOT NULL,
        target_role TEXT NOT NULL,
        max_uses INTEGER NOT NULL DEFAULT 1,
        used_count INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        revoked INTEGER NOT NULL DEFAULT 0,
        issued_by TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS waitlist (
        entry_id TEXT PRIMARY KEY,
        handle_or_name TEXT NOT NULL,
        contact TEXT,
        target_exams_json TEXT NOT NULL,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        approved_by TEXT,
        issued_invite_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reset_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
    `);
    authDbCache.set(dbPath, db);
  }
  return fn(db);
}

export function closeAuthDbForTests(repoRootOrDbPath?: string): void {
  if (repoRootOrDbPath) {
    const resolved = repoRootOrDbPath.endsWith(".sqlite")
      ? path.resolve(repoRootOrDbPath)
      : path.resolve(getAuthDbPath(repoRootOrDbPath));
    const db = authDbCache.get(resolved);
    if (db) {
      db.close();
      authDbCache.delete(resolved);
    }
    return;
  }
  for (const [key, db] of authDbCache.entries()) {
    db.close();
    authDbCache.delete(key);
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function scryptHash(secret: string, saltHex: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(secret, saltHex, 64, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString("hex"));
    });
  });
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, "hex");
  const bBuf = Buffer.from(bHex, "hex");
  if (aBuf.length === 0 || aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function randomFromAlphabet(len: number): string {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length]!;
  }
  return out;
}

function generateFormattedInviteCode(): string {
  return `KPSC-${randomFromAlphabet(4)}-${randomFromAlphabet(4)}`;
}

function generateFormattedRecoveryCode(): string {
  return [
    randomFromAlphabet(4),
    randomFromAlphabet(4),
    randomFromAlphabet(4),
    randomFromAlphabet(4),
  ].join("-");
}

function normalizeRecoveryCodeInput(raw: string): string {
  if (typeof raw !== "string") {
    throw new AuthError("invalid_recovery_code", "Recovery code must be a string.", 400);
  }
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function normalizeHandle(raw: string): string {
  if (typeof raw !== "string") {
    throw new AuthError("invalid_handle", "Handle must be a string.", 400);
  }
  const clean = raw.trim().toLowerCase();
  if (!/^[a-z0-9._@-]{3,64}$/.test(clean)) {
    throw new AuthError(
      "invalid_handle",
      "Handle must be 3-64 characters using lowercase letters, digits, '.', '_', '-', or '@'.",
      400,
    );
  }
  return clean;
}

function validatePassphrase(raw: string): string {
  if (typeof raw !== "string" || raw.length < 8 || raw.length > 256) {
    throw new AuthError(
      "invalid_passphrase",
      "Passphrase must be between 8 and 256 characters.",
      400,
    );
  }
  return raw;
}

function assertAssignableRole(role: RoleName): void {
  if (!VALID_ASSIGNABLE_ROLES.has(role)) {
    throw new AuthError(
      "invalid_role",
      `Role "${role}" cannot be assigned to an account.`,
      400,
    );
  }
}

function getOrCreateHmacSecret(db: DatabaseSync): string {
  const envSecret = process.env.KPSC_SESSION_SECRET?.trim() ?? "";
  if (envSecret.length >= 32) {
    return envSecret;
  }
  const existing = db
    .prepare("SELECT value FROM server_secrets WHERE key = 'session_hmac_secret'")
    .get() as { value: string } | undefined;
  if (existing?.value && existing.value.length >= 32) {
    return existing.value;
  }
  const fresh = crypto.randomBytes(32).toString("hex");
  db.prepare(
    "INSERT OR REPLACE INTO server_secrets (key, value, created_at) VALUES ('session_hmac_secret', ?, ?)",
  ).run(fresh, nowIsoNoMs());
  return fresh;
}

function signPayloadWithSecret(payload: SessionPayload, secret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded, "utf8").digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  repoRoot: string,
  token: string | null | undefined,
): AuthenticatedUser | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);

  return withAuthDb(repoRoot, (db) => {
    const secret = getOrCreateHmacSecret(db);
    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(encoded, "utf8")
      .digest("base64url");
    const aBuf = Buffer.from(providedSig, "utf8");
    const bBuf = Buffer.from(expectedSig, "utf8");
    if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
      return null;
    }

    let parsed: SessionPayload;
    try {
      parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    } catch {
      return null;
    }

    if (
      !parsed ||
      typeof parsed.uid !== "string" ||
      typeof parsed.exp !== "number" ||
      typeof parsed.ver !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    const row = db
      .prepare(
        "SELECT user_id, handle, role, session_version, status FROM users WHERE user_id = ?",
      )
      .get(parsed.uid) as
      | {
          user_id: string;
          handle: string;
          role: RoleName;
          session_version: number;
          status: string;
        }
      | undefined;

    if (!row || row.status !== "active" || row.session_version !== parsed.ver) {
      return null;
    }
    if (!VALID_ASSIGNABLE_ROLES.has(row.role)) {
      return null;
    }
    return {
      user_id: row.user_id,
      handle: row.handle,
      role: row.role,
      session_version: row.session_version,
    };
  });
}

function issueInviteInDb(
  db: DatabaseSync,
  input: {
    issuedBy: string;
    targetRole: RoleName;
    maxUses?: number;
    expiresInDays?: number;
    note?: string;
  },
): PublicInviteSummary & { invite_code: string } {
  assertAssignableRole(input.targetRole);
  const rawMaxUses = typeof input.maxUses === "number" && Number.isFinite(input.maxUses) ? input.maxUses : 1;
  const maxUses = Math.max(1, Math.min(100, Math.floor(rawMaxUses)));
  const expiresAt =
    typeof input.expiresInDays === "number" && Number.isFinite(input.expiresInDays) && input.expiresInDays > 0
      ? nowIsoNoMs(Math.min(3650, input.expiresInDays) * 86400 * 1000)
      : null;
  const cleanNote = typeof input.note === "string" ? input.note.trim().slice(0, 500) || null : null;
  const createdAt = nowIsoNoMs();

  for (let attempt = 0; attempt < 5; attempt++) {
    const inviteCode = generateFormattedInviteCode();
    const codeHash = sha256Hex(inviteCode);
    const codeHint = `KPSC-****-${inviteCode.slice(-4)}`;
    const inviteId = `inv-${crypto.randomBytes(6).toString("hex")}`;
    try {
      db.prepare(
        `INSERT INTO invites
          (invite_id, code_hash, code_hint, target_role, max_uses, used_count, expires_at, revoked, issued_by, note, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?)`,
      ).run(
        inviteId,
        codeHash,
        codeHint,
        input.targetRole,
        maxUses,
        expiresAt,
        input.issuedBy,
        cleanNote,
        createdAt,
      );
      return {
        invite_id: inviteId,
        invite_code: inviteCode,
        code_hint: codeHint,
        target_role: input.targetRole,
        max_uses: maxUses,
        used_count: 0,
        expires_at: expiresAt,
        revoked: false,
        issued_by: input.issuedBy,
        note: cleanNote,
        created_at: createdAt,
      };
    } catch (err) {
      if (attempt === 4) throw err;
    }
  }
  throw new AuthError("invite_generation_failed", "Could not generate unique invite code.", 500);
}

export function issueInviteCode(
  repoRoot: string,
  input: {
    issuedBy: string;
    targetRole: RoleName;
    maxUses?: number;
    expiresInDays?: number;
    note?: string;
  },
): PublicInviteSummary & { invite_code: string } {
  return withAuthDb(repoRoot, (db) => issueInviteInDb(db, input));
}

export function listInvites(repoRoot: string): PublicInviteSummary[] {
  return withAuthDb(repoRoot, (db) => {
    const rows = db
      .prepare(
        `SELECT invite_id, code_hint, target_role, max_uses, used_count, expires_at, revoked, issued_by, note, created_at
         FROM invites
         ORDER BY created_at DESC, invite_id DESC`,
      )
      .all() as Array<{
      invite_id: string;
      code_hint: string;
      target_role: RoleName;
      max_uses: number;
      used_count: number;
      expires_at: string | null;
      revoked: number;
      issued_by: string;
      note: string | null;
      created_at: string;
    }>;
    return rows.map((r) => ({
      invite_id: r.invite_id,
      code_hint: r.code_hint,
      target_role: r.target_role,
      max_uses: r.max_uses,
      used_count: r.used_count,
      expires_at: r.expires_at,
      revoked: Boolean(r.revoked),
      issued_by: r.issued_by,
      note: r.note,
      created_at: r.created_at,
    }));
  });
}

export function revokeInvite(repoRoot: string, inviteId: string): { invite_id: string; revoked: true } {
  const cleanId = typeof inviteId === "string" ? inviteId.trim() : "";
  if (!cleanId) {
    throw new AuthError("invalid_invite_id", "Invite ID is required.", 400);
  }
  return withAuthDb(repoRoot, (db) => {
    const info = db
      .prepare("UPDATE invites SET revoked = 1 WHERE invite_id = ?")
      .run(cleanId);
    if (info.changes === 0) {
      throw new AuthError("invite_not_found", `Invite "${cleanId}" was not found.`, 404);
    }
    return { invite_id: cleanId, revoked: true };
  });
}

export function submitWaitlistApplication(
  repoRoot: string,
  input: {
    handleOrName: string;
    contact?: string;
    targetExamIds?: string[];
    note?: string;
  },
): WaitlistEntry {
  const cleanName = typeof input.handleOrName === "string" ? input.handleOrName.trim() : "";
  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new AuthError(
      "invalid_waitlist_name",
      "Please enter a name or handle (2-100 characters).",
      400,
    );
  }
  const exams = Array.isArray(input.targetExamIds)
    ? input.targetExamIds
        .filter((e): e is string => typeof e === "string" && e.trim().length > 0)
        .map((e) => e.trim())
        .slice(0, 12)
    : [];
  const entryId = `wait-${crypto.randomBytes(6).toString("hex")}`;
  const now = nowIsoNoMs();
  const cleanContact = typeof input.contact === "string" ? input.contact.trim().slice(0, 120) || null : null;
  const cleanNote = typeof input.note === "string" ? input.note.trim().slice(0, 500) || null : null;

  return withAuthDb(repoRoot, (db) => {
    db.prepare(
      `INSERT INTO waitlist
        (entry_id, handle_or_name, contact, target_exams_json, note, status, approved_by, issued_invite_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', NULL, NULL, ?, ?)`,
    ).run(entryId, cleanName, cleanContact, JSON.stringify(exams), cleanNote, now, now);

    return {
      entry_id: entryId,
      handle_or_name: cleanName,
      contact: cleanContact,
      target_exams: exams,
      note: cleanNote,
      status: "pending",
      approved_by: null,
      issued_invite_id: null,
      created_at: now,
      updated_at: now,
    };
  });
}

export function listWaitlistApplications(
  repoRoot: string,
  status?: string,
): WaitlistEntry[] {
  return withAuthDb(repoRoot, (db) => {
    const query = status
      ? `SELECT * FROM waitlist WHERE status = ? ORDER BY created_at DESC`
      : `SELECT * FROM waitlist ORDER BY created_at DESC`;
    const rows = (status ? db.prepare(query).all(status) : db.prepare(query).all()) as Array<{
      entry_id: string;
      handle_or_name: string;
      contact: string | null;
      target_exams_json: string;
      note: string | null;
      status: "pending" | "approved" | "rejected";
      approved_by: string | null;
      issued_invite_id: string | null;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map((r) => ({
      entry_id: r.entry_id,
      handle_or_name: r.handle_or_name,
      contact: r.contact,
      target_exams: JSON.parse(r.target_exams_json) as string[],
      note: r.note,
      status: r.status,
      approved_by: r.approved_by,
      issued_invite_id: r.issued_invite_id,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  });
}

export function approveWaitlistApplication(
  repoRoot: string,
  input: {
    entryId: string;
    approvedBy: string;
    targetRole?: RoleName;
    expiresInDays?: number;
  },
): { entry: WaitlistEntry; invite: PublicInviteSummary & { invite_code: string } } {
  const cleanId = typeof input.entryId === "string" ? input.entryId.trim() : "";
  if (!cleanId) {
    throw new AuthError("invalid_waitlist_id", "Waitlist entry_id is required.", 400);
  }
  return withAuthDb(repoRoot, (db) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const existing = db
        .prepare("SELECT * FROM waitlist WHERE entry_id = ?")
        .get(cleanId) as
        | {
            entry_id: string;
            handle_or_name: string;
            contact: string | null;
            target_exams_json: string;
            note: string | null;
            status: "pending" | "approved" | "rejected";
            approved_by: string | null;
            issued_invite_id: string | null;
            created_at: string;
            updated_at: string;
          }
        | undefined;
      if (!existing) {
        throw new AuthError("waitlist_not_found", `Waitlist entry "${cleanId}" not found.`, 404);
      }
      if (existing.status === "approved") {
        throw new AuthError("waitlist_already_approved", "Waitlist entry was already approved.", 409);
      }

      const invite = issueInviteInDb(db, {
        issuedBy: input.approvedBy,
        targetRole: input.targetRole ?? "member",
        maxUses: 1,
        ...(typeof input.expiresInDays === "number" ? { expiresInDays: input.expiresInDays } : {}),
        note: `Waitlist approval for ${existing.handle_or_name}`,
      });
      const now = nowIsoNoMs();
      db.prepare(
        "UPDATE waitlist SET status = 'approved', approved_by = ?, issued_invite_id = ?, updated_at = ? WHERE entry_id = ?",
      ).run(input.approvedBy, invite.invite_id, now, cleanId);
      db.exec("COMMIT");

      return {
        entry: {
          entry_id: existing.entry_id,
          handle_or_name: existing.handle_or_name,
          contact: existing.contact,
          target_exams: JSON.parse(existing.target_exams_json) as string[],
          note: existing.note,
          status: "approved",
          approved_by: input.approvedBy,
          issued_invite_id: invite.invite_id,
          created_at: existing.created_at,
          updated_at: now,
        },
        invite,
      };
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  });
}

export async function registerPublicMember(
  repoRoot: string,
  input: {
    handle: string;
    passphrase: string;
  },
): Promise<{
  user: AuthenticatedUser;
  recovery_code: string;
  session_token: string;
  ttl_seconds: number;
}> {
  const rules = readAccessRulesSync(repoRoot);
  const cleanHandle = normalizeHandle(input.handle);
  const passphrase = validatePassphrase(input.passphrase);
  const now = nowIsoNoMs();

  const userId = `usr-${crypto.randomBytes(6).toString("hex")}`;
  const passwordSalt = crypto.randomBytes(16).toString("hex");
  const recoveryCode = generateFormattedRecoveryCode();
  const recoverySalt = crypto.randomBytes(16).toString("hex");
  const [passwordHash, recoveryHash] = await Promise.all([
    scryptHash(passphrase, passwordSalt),
    scryptHash(normalizeRecoveryCodeInput(recoveryCode), recoverySalt),
  ]);

  return withAuthDb(repoRoot, (db) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const dupHandle = db
        .prepare("SELECT user_id FROM users WHERE handle = ?")
        .get(cleanHandle) as { user_id: string } | undefined;
      if (dupHandle) {
        throw new AuthError("handle_taken", `Handle "${cleanHandle}" is already registered.`, 409);
      }

      db.prepare(
        `INSERT INTO users
          (user_id, handle, role, password_salt, password_hash, recovery_salt, recovery_hash, session_version, status, created_at, updated_at)
         VALUES (?, ?, 'member', ?, ?, ?, ?, 1, 'active', ?, ?)`,
      ).run(
        userId,
        cleanHandle,
        passwordSalt,
        passwordHash,
        recoverySalt,
        recoveryHash,
        now,
        now,
      );

      const user: AuthenticatedUser = {
        user_id: userId,
        handle: cleanHandle,
        role: "member",
        session_version: 1,
      };
      const secret = getOrCreateHmacSecret(db);
      const ttlSeconds = Math.max(60, Math.floor(rules.auth.session_ttl_days * 86400));
      const sessionToken = signPayloadWithSecret(
        {
          uid: user.user_id,
          role: user.role,
          ver: user.session_version,
          exp: Math.floor(Date.now() / 1000) + ttlSeconds,
        },
        secret,
      );

      db.exec("COMMIT");
      return {
        user,
        recovery_code: recoveryCode,
        session_token: sessionToken,
        ttl_seconds: ttlSeconds,
      };
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  });
}

export async function redeemInviteCode(
  repoRoot: string,
  input: {
    inviteCode: string;
    handle: string;
    passphrase: string;
  },
): Promise<{
  user: AuthenticatedUser;
  recovery_code: string;
  session_token: string;
  ttl_seconds: number;
}> {
  const rules = readAccessRulesSync(repoRoot);
  const cleanCode = typeof input.inviteCode === "string" ? input.inviteCode.trim().toUpperCase() : "";
  const codePattern = new RegExp(rules.auth.invite_code_pattern);
  if (!codePattern.test(cleanCode)) {
    throw new AuthError(
      "invalid_invite_format",
      `Invite code must match ${rules.auth.invite_code_pattern}.`,
      400,
    );
  }
  const cleanHandle = normalizeHandle(input.handle);
  const passphrase = validatePassphrase(input.passphrase);
  const codeHash = sha256Hex(cleanCode);
  const now = nowIsoNoMs();

  const userId = `usr-${crypto.randomBytes(6).toString("hex")}`;
  const passwordSalt = crypto.randomBytes(16).toString("hex");
  const recoveryCode = generateFormattedRecoveryCode();
  const recoverySalt = crypto.randomBytes(16).toString("hex");
  const [passwordHash, recoveryHash] = await Promise.all([
    scryptHash(passphrase, passwordSalt),
    scryptHash(normalizeRecoveryCodeInput(recoveryCode), recoverySalt),
  ]);

  return withAuthDb(repoRoot, (db) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const invite = db
        .prepare(
          `SELECT invite_id, target_role, max_uses, used_count, expires_at, revoked
           FROM invites WHERE code_hash = ?`,
        )
        .get(codeHash) as
        | {
            invite_id: string;
            target_role: RoleName;
            max_uses: number;
            used_count: number;
            expires_at: string | null;
            revoked: number;
          }
        | undefined;

      if (!invite) {
        throw new AuthError("invalid_invite_code", "Invite code is invalid or unknown.", 400);
      }
      if (invite.revoked) {
        throw new AuthError("invite_revoked", "This invite code has been revoked.", 409);
      }
      if (invite.used_count >= invite.max_uses) {
        throw new AuthError("invite_exhausted", "This invite code has already reached its usage limit.", 409);
      }
      if (invite.expires_at && invite.expires_at <= now) {
        throw new AuthError("invite_expired", "This invite code has expired.", 409);
      }
      assertAssignableRole(invite.target_role);

      const dupHandle = db
        .prepare("SELECT user_id FROM users WHERE handle = ?")
        .get(cleanHandle) as { user_id: string } | undefined;
      if (dupHandle) {
        throw new AuthError("handle_taken", `Handle "${cleanHandle}" is already registered.`, 409);
      }

      db.prepare(
        `INSERT INTO users
          (user_id, handle, role, password_salt, password_hash, recovery_salt, recovery_hash, session_version, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)`,
      ).run(
        userId,
        cleanHandle,
        invite.target_role,
        passwordSalt,
        passwordHash,
        recoverySalt,
        recoveryHash,
        now,
        now,
      );

      const updateInvite = db
        .prepare(
          "UPDATE invites SET used_count = used_count + 1 WHERE invite_id = ? AND used_count < max_uses AND revoked = 0",
        )
        .run(invite.invite_id);
      if (updateInvite.changes === 0) {
        throw new AuthError("invite_exhausted", "This invite code is no longer available.", 409);
      }

      const user: AuthenticatedUser = {
        user_id: userId,
        handle: cleanHandle,
        role: invite.target_role,
        session_version: 1,
      };
      const secret = getOrCreateHmacSecret(db);
      const ttlSeconds = Math.max(60, Math.floor(rules.auth.session_ttl_days * 86400));
      const sessionToken = signPayloadWithSecret(
        {
          uid: user.user_id,
          role: user.role,
          ver: user.session_version,
          exp: Math.floor(Date.now() / 1000) + ttlSeconds,
        },
        secret,
      );

      db.exec("COMMIT");
      return {
        user,
        recovery_code: recoveryCode,
        session_token: sessionToken,
        ttl_seconds: ttlSeconds,
      };
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  });
}

export async function authenticateWithPassphrase(
  repoRoot: string,
  input: { handle: string; passphrase: string },
): Promise<{ user: AuthenticatedUser; session_token: string; ttl_seconds: number }> {
  const rules = readAccessRulesSync(repoRoot);
  const cleanHandle = normalizeHandle(input.handle);
  if (typeof input.passphrase !== "string" || input.passphrase.length === 0) {
    throw new AuthError("invalid_credentials", "Invalid handle or passphrase.", 401);
  }

  const row = withAuthDb(repoRoot, (db) => {
    return db
      .prepare(
        `SELECT user_id, handle, role, password_salt, password_hash, session_version, status
         FROM users WHERE handle = ?`,
      )
      .get(cleanHandle) as
      | {
          user_id: string;
          handle: string;
          role: RoleName;
          password_salt: string;
          password_hash: string;
          session_version: number;
          status: string;
        }
      | undefined;
  });

  if (!row) {
    await scryptHash(input.passphrase, DUMMY_SALT_HEX);
    throw new AuthError("invalid_credentials", "Invalid handle or passphrase.", 401);
  }

  const candidateHash = await scryptHash(input.passphrase, row.password_salt);
  if (!timingSafeHexEqual(candidateHash, row.password_hash)) {
    throw new AuthError("invalid_credentials", "Invalid handle or passphrase.", 401);
  }
  if (row.status !== "active") {
    throw new AuthError("account_revoked", "This account has been suspended or revoked.", 403);
  }

  const user: AuthenticatedUser = {
    user_id: row.user_id,
    handle: row.handle,
    role: row.role,
    session_version: row.session_version,
  };
  const secret = withAuthDb(repoRoot, (db) => getOrCreateHmacSecret(db));
  const ttlSeconds = Math.max(60, Math.floor(rules.auth.session_ttl_days * 86400));
  const sessionToken = signPayloadWithSecret(
    {
      uid: user.user_id,
      role: user.role,
      ver: user.session_version,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    },
    secret,
  );
  return {
    user,
    session_token: sessionToken,
    ttl_seconds: ttlSeconds,
  };
}

export function issueSingleUseResetCode(
  repoRoot: string,
  input: { userId: string; ttlMinutes?: number },
): { user_id: string; reset_code: string; expires_at: string } {
  const cleanUserId = typeof input.userId === "string" ? input.userId.trim() : "";
  if (!cleanUserId) {
    throw new AuthError("invalid_user_id", "user_id is required.", 400);
  }
  const rawTtl =
    typeof input.ttlMinutes === "number" && Number.isFinite(input.ttlMinutes) ? input.ttlMinutes : 15;
  const ttlMinutes = Math.max(1, Math.min(120, Math.floor(rawTtl)));
  const resetCode = `RST-${randomFromAlphabet(4)}-${randomFromAlphabet(4)}`;
  const tokenHash = sha256Hex(resetCode);
  const now = nowIsoNoMs();
  const expiresAt = nowIsoNoMs(ttlMinutes * 60 * 1000);

  return withAuthDb(repoRoot, (db) => {
    const userRow = db
      .prepare("SELECT user_id FROM users WHERE user_id = ?")
      .get(cleanUserId) as { user_id: string } | undefined;
    if (!userRow) {
      throw new AuthError("user_not_found", `User "${cleanUserId}" not found.`, 404);
    }
    db.prepare(
      `INSERT INTO reset_tokens (token_hash, user_id, expires_at, used, created_at)
       VALUES (?, ?, ?, 0, ?)`,
    ).run(tokenHash, cleanUserId, expiresAt, now);
    return { user_id: cleanUserId, reset_code: resetCode, expires_at: expiresAt };
  });
}

export async function recoverUserAccount(
  repoRoot: string,
  input: {
    handle: string;
    newPassphrase: string;
    recoveryCode?: string;
    resetCode?: string;
  },
): Promise<{
  user: AuthenticatedUser;
  recovery_code: string;
  session_token: string;
  ttl_seconds: number;
}> {
  const rules = readAccessRulesSync(repoRoot);
  const cleanHandle = normalizeHandle(input.handle);
  const newPassphrase = validatePassphrase(input.newPassphrase);
  if (input.recoveryCode !== undefined && typeof input.recoveryCode !== "string") {
    throw new AuthError("invalid_recovery_code", "Recovery code must be a string.", 400);
  }
  if (input.resetCode !== undefined && typeof input.resetCode !== "string") {
    throw new AuthError("invalid_reset_code", "Reset code must be a string.", 400);
  }
  const cleanRecovery = input.recoveryCode ? normalizeRecoveryCodeInput(input.recoveryCode) : "";
  const cleanReset = input.resetCode ? input.resetCode.trim().toUpperCase() : "";
  if (!cleanRecovery && !cleanReset) {
    throw new AuthError(
      "missing_recovery_secret",
      "Provide either your saved Recovery Code or an admin reset code.",
      400,
    );
  }
  const now = nowIsoNoMs();

  const existingRow = withAuthDb(repoRoot, (db) => {
    return db
      .prepare(
        `SELECT user_id, handle, role, recovery_salt, recovery_hash, session_version, status
         FROM users WHERE handle = ?`,
      )
      .get(cleanHandle) as
      | {
          user_id: string;
          handle: string;
          role: RoleName;
          recovery_salt: string;
          recovery_hash: string;
          session_version: number;
          status: string;
        }
      | undefined;
  });

  if (!existingRow || existingRow.status !== "active") {
    await scryptHash(cleanRecovery || cleanReset, DUMMY_SALT_HEX);
    throw new AuthError("recovery_failed", "Invalid handle or recovery credential.", 401);
  }

  let recoveryVerified = false;
  if (cleanRecovery) {
    const candidateRec = await scryptHash(cleanRecovery, existingRow.recovery_salt);
    if (timingSafeHexEqual(candidateRec, existingRow.recovery_hash)) {
      recoveryVerified = true;
    }
  }

  const newPassSalt = crypto.randomBytes(16).toString("hex");
  const nextRecoveryCode = generateFormattedRecoveryCode();
  const nextRecoverySalt = crypto.randomBytes(16).toString("hex");
  const [newPassHash, nextRecoveryHash] = await Promise.all([
    scryptHash(newPassphrase, newPassSalt),
    scryptHash(normalizeRecoveryCodeInput(nextRecoveryCode), nextRecoverySalt),
  ]);

  return withAuthDb(repoRoot, (db) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db
        .prepare(
          `SELECT user_id, handle, role, session_version, status
           FROM users WHERE user_id = ?`,
        )
        .get(existingRow.user_id) as
        | {
            user_id: string;
            handle: string;
            role: RoleName;
            session_version: number;
            status: string;
          }
        | undefined;

      if (!row || row.status !== "active") {
        throw new AuthError("recovery_failed", "Invalid handle or recovery credential.", 401);
      }

      let verified = recoveryVerified;
      if (!verified && cleanReset) {
        const resetHash = sha256Hex(cleanReset);
        const tokenRow = db
          .prepare(
            "SELECT token_hash, expires_at, used FROM reset_tokens WHERE token_hash = ? AND user_id = ?",
          )
          .get(resetHash, row.user_id) as
          | { token_hash: string; expires_at: string; used: number }
          | undefined;
        if (tokenRow && !tokenRow.used && tokenRow.expires_at > now) {
          db.prepare("UPDATE reset_tokens SET used = 1 WHERE token_hash = ?").run(resetHash);
          verified = true;
        }
      }

      if (!verified) {
        throw new AuthError("recovery_failed", "Recovery code or reset code is invalid or expired.", 401);
      }

      const nextVersion = row.session_version + 1;
      db.prepare(
        `UPDATE users
         SET password_salt = ?, password_hash = ?, recovery_salt = ?, recovery_hash = ?, session_version = ?, updated_at = ?
         WHERE user_id = ?`,
      ).run(newPassSalt, newPassHash, nextRecoverySalt, nextRecoveryHash, nextVersion, now, row.user_id);

      const user: AuthenticatedUser = {
        user_id: row.user_id,
        handle: row.handle,
        role: row.role,
        session_version: nextVersion,
      };
      const secret = getOrCreateHmacSecret(db);
      const ttlSeconds = Math.max(60, Math.floor(rules.auth.session_ttl_days * 86400));
      const sessionToken = signPayloadWithSecret(
        {
          uid: user.user_id,
          role: user.role,
          ver: user.session_version,
          exp: Math.floor(Date.now() / 1000) + ttlSeconds,
        },
        secret,
      );

      db.exec("COMMIT");
      return {
        user,
        recovery_code: nextRecoveryCode,
        session_token: sessionToken,
        ttl_seconds: ttlSeconds,
      };
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  });
}

export function listUsers(repoRoot: string): PublicUserSummary[] {
  return withAuthDb(repoRoot, (db) => {
    return db
      .prepare(
        `SELECT user_id, handle, role, session_version, status, created_at, updated_at
         FROM users
         ORDER BY created_at DESC`,
      )
      .all() as unknown as PublicUserSummary[];
  });
}

export function updateUserAccess(
  repoRoot: string,
  input: { userId: string; role?: RoleName; status?: "active" | "revoked" },
): PublicUserSummary {
  const cleanId = typeof input.userId === "string" ? input.userId.trim() : "";
  if (!cleanId) {
    throw new AuthError("invalid_user_id", "user_id is required.", 400);
  }
  if (input.role !== undefined) {
    assertAssignableRole(input.role);
  }
  if (input.status !== undefined && input.status !== "active" && input.status !== "revoked") {
    throw new AuthError("invalid_status", "Status must be 'active' or 'revoked'.", 400);
  }

  return withAuthDb(repoRoot, (db) => {
    const existing = db
      .prepare(
        "SELECT user_id, handle, role, session_version, status, created_at FROM users WHERE user_id = ?",
      )
      .get(cleanId) as
      | {
          user_id: string;
          handle: string;
          role: RoleName;
          session_version: number;
          status: "active" | "revoked";
          created_at: string;
        }
      | undefined;

    if (!existing) {
      throw new AuthError("user_not_found", `User "${cleanId}" not found.`, 404);
    }

    const nextRole = input.role ?? existing.role;
    const nextStatus = input.status ?? existing.status;
    const nextVersion = existing.session_version + 1;
    const now = nowIsoNoMs();

    db.prepare(
      "UPDATE users SET role = ?, status = ?, session_version = ?, updated_at = ? WHERE user_id = ?",
    ).run(nextRole, nextStatus, nextVersion, now, cleanId);

    return {
      user_id: existing.user_id,
      handle: existing.handle,
      role: nextRole,
      session_version: nextVersion,
      status: nextStatus,
      created_at: existing.created_at,
      updated_at: now,
    };
  });
}

export function buildSessionSetCookies(
  token: string,
  ttlSeconds: number,
  cookieName: string,
  isSecure: boolean,
): string[] {
  const secureFlag = isSecure ? "; Secure" : "";
  const names = cookieName === "__session" ? ["__session"] : [cookieName, "__session"];
  return names.map(
    (name) =>
      `${name}=${encodeURIComponent(token)}; Path=/; Max-Age=${ttlSeconds}; HttpOnly; SameSite=Lax${secureFlag}`,
  );
}

export function buildClearSessionSetCookies(cookieName: string, isSecure: boolean): string[] {
  const secureFlag = isSecure ? "; Secure" : "";
  const names = cookieName === "__session" ? ["__session"] : [cookieName, "__session"];
  return names.map(
    (name) => `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag}`,
  );
}

function parseCookieHeader(rawCookie: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!rawCookie) return map;
  for (const part of rawCookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    try {
      map.set(k, decodeURIComponent(v));
    } catch {
      map.set(k, v);
    }
  }
  return map;
}

export function extractSessionTokenFromHeaders(
  headers: Record<string, string | string[] | undefined>,
  cookieName: string,
): string | null {
  const cookieHeaderRaw = headers.cookie;
  const cookieHeader = Array.isArray(cookieHeaderRaw) ? cookieHeaderRaw.join("; ") : cookieHeaderRaw;
  const cookies = parseCookieHeader(cookieHeader);

  const primary = cookies.get(cookieName);
  if (primary) return primary;

  const fbSession = cookies.get("__session");
  if (fbSession) return fbSession;

  const authRaw = headers.authorization;
  const authHeader = Array.isArray(authRaw) ? authRaw[0] : authRaw;
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim() || null;
  }
  return null;
}

export interface StoredUserRecord {
  user_id: string;
  handle: string;
  role: RoleName;
  password_salt: string;
  password_hash: string;
  recovery_salt: string;
  recovery_hash: string;
  session_version: number;
  status: "active" | "revoked";
  created_at: string;
  updated_at: string;
}

export function peekSessionTokenUid(token: string | null | undefined): string | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(token.slice(0, dotIdx), "base64url").toString("utf8"),
    ) as { uid?: unknown };
    return typeof parsed?.uid === "string" && parsed.uid.length > 0 ? parsed.uid : null;
  } catch {
    return null;
  }
}

/**
 * Verifies the HMAC-SHA256 signature and expiration of a session token BEFORE
 * returning its `uid`, preventing forged or expired tokens from triggering
 * upstream Firestore user lookups.
 */
export function verifySessionTokenSignatureAndPeekUid(
  repoRoot: string,
  token: string | null | undefined,
): string | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);

  return withAuthDb(repoRoot, (db) => {
    const secret = getOrCreateHmacSecret(db);
    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(encoded, "utf8")
      .digest("base64url");
    const aBuf = Buffer.from(providedSig, "utf8");
    const bBuf = Buffer.from(expectedSig, "utf8");
    if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
      return null;
    }

    let parsed: SessionPayload;
    try {
      parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
    } catch {
      return null;
    }

    if (
      !parsed ||
      typeof parsed.uid !== "string" ||
      parsed.uid.length === 0 ||
      typeof parsed.exp !== "number" ||
      typeof parsed.ver !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.uid;
  });
}

export function getOrSetSessionHmacSecret(repoRoot: string, overrideSecret?: string): string {
  return withAuthDb(repoRoot, (db) => {
    if (overrideSecret && overrideSecret.trim().length >= 32) {
      const clean = overrideSecret.trim();
      db.prepare(
        "INSERT OR REPLACE INTO server_secrets (key, value, created_at) VALUES ('session_hmac_secret', ?, ?)",
      ).run(clean, nowIsoNoMs());
      return clean;
    }
    return getOrCreateHmacSecret(db);
  });
}

export function getStoredUserById(repoRoot: string, userId: string): StoredUserRecord | null {
  const cleanId = typeof userId === "string" ? userId.trim() : "";
  if (!cleanId) return null;
  return withAuthDb(repoRoot, (db) => {
    const row = db
      .prepare(
        `SELECT user_id, handle, role, password_salt, password_hash, recovery_salt, recovery_hash,
                session_version, status, created_at, updated_at
         FROM users WHERE user_id = ?`,
      )
      .get(cleanId) as StoredUserRecord | undefined;
    return row ?? null;
  });
}

export function upsertStoredUser(repoRoot: string, record: StoredUserRecord): void {
  withAuthDb(repoRoot, (db) => {
    db.prepare(
      `INSERT INTO users
        (user_id, handle, role, password_salt, password_hash, recovery_salt, recovery_hash,
         session_version, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         handle = excluded.handle,
         role = excluded.role,
         password_salt = excluded.password_salt,
         password_hash = excluded.password_hash,
         recovery_salt = excluded.recovery_salt,
         recovery_hash = excluded.recovery_hash,
         session_version = excluded.session_version,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    ).run(
      record.user_id,
      record.handle,
      record.role,
      record.password_salt,
      record.password_hash,
      record.recovery_salt,
      record.recovery_hash,
      record.session_version,
      record.status,
      record.created_at,
      record.updated_at,
    );
  });
}
