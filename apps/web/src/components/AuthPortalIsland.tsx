import { createEmptyProgressSnapshot } from "@kpsc/core/progress-sync";
import { useEffect, useState } from "preact/hooks";
import { loadLocalProgress, saveLocalProgress } from "../lib/idb-progress.ts";

interface MeResponse {
  authenticated: boolean;
  role: string;
  user: {
    user_id: string;
    handle: string;
    role: string;
    session_version: number;
  } | null;
  permissions: string[];
}

export default function AuthPortalIsland() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"login" | "redeem" | "waitlist" | "recover">("login");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Form states
  const [loginHandle, setLoginHandle] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [redeemHandle, setRedeemHandle] = useState("");
  const [redeemPass, setRedeemPass] = useState("");
  const [waitName, setWaitName] = useState("");
  const [waitContact, setWaitContact] = useState("");
  const [waitExams, setWaitExams] = useState("degree-prelims, sslc-prelims-ldc");
  const [waitNote, setWaitNote] = useState("");
  const [recHandle, setRecHandle] = useState("");
  const [recCode, setRecCode] = useState("");
  const [recResetCode, setRecResetCode] = useState("");
  const [recNewPass, setRecNewPass] = useState("");

  async function refreshSession() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.ok) {
        setMe((await res.json()) as MeResponse);
      }
    } catch {
      setErrorMsg("Could not reach /api/auth/me (offline or API unavailable). Public study tools remain unlocked.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshSession();
  }, []);

  async function postJson(url: string, payload: unknown): Promise<Record<string, unknown>> {
    const res = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(String(data.reason ?? data.error ?? `HTTP ${res.status}`));
    }
    return data;
  }

  async function onLogin(e: Event) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await postJson("/api/auth/login", { handle: loginHandle, passphrase: loginPass });
      setLoginPass("");
      setStatusMsg("Signed in cleanly. Member tools and cloud sync are now active.");
      await refreshSession();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onRedeem(e: Event) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setRecoveryNotice(null);
    try {
      const data = await postJson("/api/auth/redeem", {
        invite_code: inviteCode,
        handle: redeemHandle,
        passphrase: redeemPass,
      });
      setRedeemPass("");
      setInviteCode("");
      setRecoveryNotice(String(data.recovery_code ?? ""));
      setStatusMsg("Account activated! Save your one-time Recovery Code below before navigating away.");
      await refreshSession();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onWaitlist(e: Event) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const exams = waitExams
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const data = await postJson("/api/waitlist", {
        handle_or_name: waitName,
        contact: waitContact || undefined,
        target_exam_ids: exams,
        note: waitNote || undefined,
      });
      const entry = data.entry as { entry_id?: string };
      setWaitName("");
      setWaitContact("");
      setWaitNote("");
      setStatusMsg(`Waitlist application submitted (ID: ${entry?.entry_id ?? "saved"}).`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onRecover(e: Event) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setRecoveryNotice(null);
    try {
      const data = await postJson("/api/auth/recover", {
        handle: recHandle,
        recovery_code: recCode || undefined,
        reset_code: recResetCode || undefined,
        new_passphrase: recNewPass,
      });
      setRecNewPass("");
      setRecCode("");
      setRecResetCode("");
      setRecoveryNotice(String(data.recovery_code ?? ""));
      setStatusMsg("Passphrase updated, old sessions invalidated, and a fresh Recovery Code was issued.");
      await refreshSession();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onCloudSync() {
    if (!me?.user) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const local = (await loadLocalProgress()) ?? createEmptyProgressSnapshot(me.user.user_id);
      const res = await postJson("/api/sync/progress", {
        user_id: me.user.user_id,
        snapshot: { ...local, user_id: me.user.user_id },
      });
      if (res.snapshot) {
        await saveLocalProgress(res.snapshot as ReturnType<typeof createEmptyProgressSnapshot>);
      }
      setStatusMsg("IndexedDB study progress reconciled cleanly with cloud sync.");
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onLogout() {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await postJson("/api/auth/logout", {});
      setRecoveryNotice(null);
      setStatusMsg("Signed out safely. Offline IndexedDB learning data stays on your device.");
      await refreshSession();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    width: "100%",
    padding: "0.55rem 0.7rem",
    borderRadius: "8px",
    border: "1px solid var(--border)",
    fontSize: "0.95rem",
    marginTop: "0.25rem",
  };

  return (
    <div>
      {statusMsg && (
        <div class="card" style="background: var(--ok-bg); color: var(--ok-text); border-color: #86efac;">
          <strong>{statusMsg}</strong>
        </div>
      )}

      {errorMsg && (
        <div class="card" style="background: #fef2f2; color: #991b1b; border-color: #fecaca;">
          <strong>Error:</strong> {errorMsg}
        </div>
      )}

      {recoveryNotice && (
        <div
          class="card"
          role="alert"
          style="background: var(--gold-bg); border: 2px solid var(--gold-border); color: var(--gold-text);"
        >
          <h3 style="margin: 0 0 0.35rem;">Save Your One-Time Recovery Code Offline</h3>
          <p style="margin: 0 0 0.45rem; font-size: 0.92rem;">
            This 16-character code is shown <strong>only once</strong> and lets you reset a forgotten passphrase
            without paid SMS or email:
          </p>
          <div style="font-family: monospace; font-size: 1.25rem; font-weight: 800; letter-spacing: 0.08em; background: #fff; padding: 0.65rem; border-radius: 8px; border: 1px solid var(--gold-border); display: inline-block;">
            {recoveryNotice}
          </div>
        </div>
      )}

      {loading ? (
        <section class="card">
          <p style="margin: 0; color: var(--muted);">Checking session...</p>
        </section>
      ) : me?.authenticated && me.user ? (
        <section class="card">
          <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem;">
            <div>
              <span class="badge badge-ok">Signed In · Role: {me.user.role}</span>
              <h2 style="margin: 0.35rem 0 0.15rem;">@{me.user.handle}</h2>
              <p style="margin: 0; font-size: 0.88rem; color: var(--muted);">
                User ID: <code>{me.user.user_id}</code> · Session v{me.user.session_version}
              </p>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
              <button
                type="button"
                class="badge badge-accent"
                style="padding: 0.5rem 0.9rem; cursor: pointer; font-size: 0.9rem;"
                onClick={onCloudSync}
                disabled={busy}
              >
                Sync Progress with Cloud
              </button>
              <button
                type="button"
                class="badge"
                style="padding: 0.5rem 0.9rem; cursor: pointer; font-size: 0.9rem;"
                onClick={onLogout}
                disabled={busy}
              >
                Sign Out
              </button>
            </div>
          </div>

          <hr style="border: 0; border-top: 1px solid var(--border); margin: 1rem 0;" />

          <h3 style="margin: 0 0 0.5rem;">Unlocked Member &amp; Workflow Surfaces</h3>
          <div style="display: flex; flex-wrap: wrap; gap: 0.55rem;">
            <a class="badge badge-cite" style="padding: 0.45rem 0.85rem; text-decoration: none;" href="/mocks">
              Full Pattern Mock Tests &rarr;
            </a>
            <a class="badge badge-cite" style="padding: 0.45rem 0.85rem; text-decoration: none;" href="/planner">
              Adaptive Study Planner &rarr;
            </a>
            <a class="badge badge-cite" style="padding: 0.45rem 0.85rem; text-decoration: none;" href="/library">
              SCERT Textbook Search (FTS5) &rarr;
            </a>
            {(me.role === "contributor" || me.role === "reviewer" || me.role === "admin") && (
              <a
                class="badge badge-gold"
                style="padding: 0.45rem 0.85rem; text-decoration: none;"
                href="/workspace"
              >
                Contributor / Reviewer / Admin Workspace &rarr;
              </a>
            )}
          </div>
        </section>
      ) : (
        <section class="card">
          <div style="display: flex; flex-wrap: wrap; gap: 0.45rem; margin-bottom: 1rem;">
            {(
              [
                ["login", "Sign In"],
                ["redeem", "Redeem Invite Code"],
                ["waitlist", "Join Waitlist"],
                ["recover", "Reset Passphrase"],
              ] as const
            ).map(([key, label]) => (
              <button
                type="button"
                key={key}
                class={tab === key ? "badge badge-accent" : "badge"}
                style="padding: 0.45rem 0.9rem; cursor: pointer; font-size: 0.9rem;"
                onClick={() => {
                  setTab(key);
                  setErrorMsg(null);
                  setStatusMsg(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "login" && (
            <form onSubmit={onLogin} style="display: grid; gap: 0.85rem; max-width: 460px;">
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Handle (3-64 chars)
                  <input
                    style={inputStyle}
                    value={loginHandle}
                    onInput={(e) => setLoginHandle((e.target as HTMLInputElement).value)}
                    placeholder="arun.kpsc"
                    required
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Passphrase / PIN (min 8 chars)
                  <input
                    type="password"
                    style={inputStyle}
                    value={loginPass}
                    onInput={(e) => setLoginPass((e.target as HTMLInputElement).value)}
                    required
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                style="background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 0.6rem 1.1rem; font-weight: 700; cursor: pointer;"
              >
                {busy ? "Signing in..." : "Sign In"}
              </button>
            </form>
          )}

          {tab === "redeem" && (
            <form onSubmit={onRedeem} style="display: grid; gap: 0.85rem; max-width: 460px;">
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Invite Code (e.g. <code>KPSC-XXXX-XXXX</code>)
                  <input
                    style={inputStyle}
                    value={inviteCode}
                    onInput={(e) => setInviteCode((e.target as HTMLInputElement).value)}
                    placeholder="KPSC-XXXX-XXXX"
                    required
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Choose Handle
                  <input
                    style={inputStyle}
                    value={redeemHandle}
                    onInput={(e) => setRedeemHandle((e.target as HTMLInputElement).value)}
                    placeholder="meera.ldc"
                    required
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Passphrase / PIN (min 8 chars)
                  <input
                    type="password"
                    style={inputStyle}
                    value={redeemPass}
                    onInput={(e) => setRedeemPass((e.target as HTMLInputElement).value)}
                    minLength={8}
                    required
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                style="background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 0.6rem 1.1rem; font-weight: 700; cursor: pointer;"
              >
                {busy ? "Activating..." : "Activate Invite Account"}
              </button>
            </form>
          )}

          {tab === "waitlist" && (
            <form onSubmit={onWaitlist} style="display: grid; gap: 0.85rem; max-width: 520px;">
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Name or Preferred Handle
                  <input
                    style={inputStyle}
                    value={waitName}
                    onInput={(e) => setWaitName((e.target as HTMLInputElement).value)}
                    placeholder="Anjali Krishnan"
                    required
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Optional Contact (Email / Telegram handle)
                  <input
                    style={inputStyle}
                    value={waitContact}
                    onInput={(e) => setWaitContact((e.target as HTMLInputElement).value)}
                    placeholder="Optional"
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Target KPSC Exams (comma-separated)
                  <input
                    style={inputStyle}
                    value={waitExams}
                    onInput={(e) => setWaitExams((e.target as HTMLInputElement).value)}
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Study Note (Optional)
                  <input
                    style={inputStyle}
                    value={waitNote}
                    onInput={(e) => setWaitNote((e.target as HTMLInputElement).value)}
                    placeholder="Preparing for Degree Prelims & LDC"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                style="background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 0.6rem 1.1rem; font-weight: 700; cursor: pointer;"
              >
                {busy ? "Submitting..." : "Apply to Invite Waitlist"}
              </button>
            </form>
          )}

          {tab === "recover" && (
            <form onSubmit={onRecover} style="display: grid; gap: 0.85rem; max-width: 480px;">
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Handle
                  <input
                    style={inputStyle}
                    value={recHandle}
                    onInput={(e) => setRecHandle((e.target as HTMLInputElement).value)}
                    required
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Saved Recovery Code (<code>XXXX-XXXX-XXXX-XXXX</code>)
                  <input
                    style={inputStyle}
                    value={recCode}
                    onInput={(e) => setRecCode((e.target as HTMLInputElement).value)}
                    placeholder="Leave blank if using Admin Reset Code"
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  Or Admin 15-Min Reset Code (<code>RST-XXXX-XXXX</code>)
                  <input
                    style={inputStyle}
                    value={recResetCode}
                    onInput={(e) => setRecResetCode((e.target as HTMLInputElement).value)}
                    placeholder="Optional"
                  />
                </label>
              </div>
              <div>
                <label style="font-weight: 600; font-size: 0.92rem;">
                  New Passphrase (min 8 chars)
                  <input
                    type="password"
                    style={inputStyle}
                    value={recNewPass}
                    onInput={(e) => setRecNewPass((e.target as HTMLInputElement).value)}
                    minLength={8}
                    required
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                style="background: var(--accent); color: #fff; border: 0; border-radius: 8px; padding: 0.6rem 1.1rem; font-weight: 700; cursor: pointer;"
              >
                {busy ? "Recovering..." : "Reset Passphrase & Rotate Sessions"}
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
