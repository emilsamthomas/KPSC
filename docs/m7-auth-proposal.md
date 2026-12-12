# M7 Auth Proposal: Zero-Cost Invite-Only Authentication

## Goal
Provide simple, zero-cost, privacy-respecting authentication for invite-only **KPSC Self-Study** roles (`member`, `contributor`, `reviewer`, `admin`) without paid auth providers (Auth0/Clerk/Firebase SMS) or mandatory SMTP servers, while remaining fast on low-end phones and weak 3G connections.

## Recommended Method: `invite_code_scrypt_cookie`

### 1. Account Creation (Invite Redemption)
1. **Admin issues an invite code** (format `KPSC-XXXX-XXXX`, stored hashed in SQLite/D1 with `target_role`, `max_uses`, `expires_at`).
2. **Waitlist / Application form** (public route): aspirants without an invite can submit a lightweight request (name/handle, target exams, optional email/contact).
3. **Redemption (`/join`)**:
   - User enters **Invite Code** + chosen **handle or email** + **passphrase/PIN (min 8 chars)**.
   - Server hashes passphrase using Node's native **`crypto.scrypt`** (per-user 16-byte random salt, `N=16384, r=8, p=1` — zero external native binaries, portable to Cloudflare Workers/Node 24).
   - Server generates a **one-time 16-character Recovery Code** (hashed and stored) and displays it once for the user to save offline in case they forget their passphrase.

### 2. Sessions & Security
- On sign-in, server sets a compact **HMAC-SHA256 signed session cookie** (`kpsc_session`, `HttpOnly`, `SameSite=Lax`, `Secure` in production, 30-day TTL) containing `{ user_id, role, session_version, exp }`.
- Every protected API call checks the verified role against **`config/access-rules.json`** (`authorizeRoute` / `hasPermission`).
- Revoking a user or changing their role increments `session_version` in SQLite/D1, immediately invalidating old sessions.

### 3. Password Reset Without Paid Email
- **Primary (Zero-Cost Offline-Friendly):** User enters handle + saved **Recovery Code** -> sets a new passphrase -> receives a rotated Recovery Code.
- **Secondary (Manual Admin Fallback):** Admin issues a 15-minute single-use reset code.
- **Optional Upgrade:** If a free SMTP/Resend key is ever added via environment variables (`SMTP_URL`), magic-link reset can be enabled without changing the role/session model.

### 4. Why This Fits Target Constraints
- **$0/month recurring cost** (no MAU caps, no SMS fees, no email-deliverability blocking).
- **Zero client JS auth SDK** (simple standard HTML form submission works even before JS hydrates).
- **Zero-login public learning preserved:** Public syllabi, lessons, past papers, topic practice, and flashcards continue working entirely from IndexedDB/localStorage with no account required.
