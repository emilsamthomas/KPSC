import { useEffect, useState } from "preact/hooks";

interface MeResponse {
  authenticated: boolean;
  role: string;
  user: { user_id: string; handle: string; role: string } | null;
  permissions: string[];
}

interface DraftSummary {
  lesson_id: string;
  module_id: string;
  topic_id: string;
  workflow_state: string;
  title: { en: string; ml: string };
}

interface QueueSummary {
  item_id: string;
  queue_type: string;
  entity_id: string;
  status: string;
  reason: string;
}

interface InviteRow {
  invite_id: string;
  code_hint: string;
  target_role: string;
  used_count: number;
  max_uses: number;
  revoked: boolean;
}

interface WaitlistRow {
  entry_id: string;
  handle_or_name: string;
  contact: string | null;
  status: string;
  target_exams: string[];
}

interface UserRow {
  user_id: string;
  handle: string;
  role: string;
  status: string;
  session_version: number;
}

export default function ContributorWorkspaceIsland() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [queueItems, setQueueItems] = useState<QueueSummary[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [draftJson, setDraftJson] = useState("");
  const [newInviteRole, setNewInviteRole] = useState("member");
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function apiJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
    const res = await fetch(url, { credentials: "include", ...init });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(data.reason ?? data.error ?? `HTTP ${res.status}`));
    return data;
  }

  async function loadAll() {
    setLoading(true);
    try {
      const meData = (await apiJson("/api/auth/me")) as unknown as MeResponse;
      setMe(meData);
      const perms = new Set(meData.permissions ?? []);
      if (perms.has("drafts:create_edit")) {
        const d = await apiJson("/api/contributor/drafts");
        setDrafts((d.drafts as DraftSummary[]) ?? []);
      }
      if (perms.has("review_queue:resolve")) {
        const q = await apiJson("/api/reviewer/queue");
        setQueueItems((q.items as QueueSummary[]) ?? []);
      }
      if (perms.has("invites:issue_revoke")) {
        const [inv, wl, usr] = await Promise.all([
          apiJson("/api/admin/invites"),
          apiJson("/api/admin/waitlist"),
          apiJson("/api/admin/users"),
        ]);
        setInvites((inv.invites as InviteRow[]) ?? []);
        setWaitlist((wl.entries as WaitlistRow[]) ?? []);
        setUsers((usr.users as UserRow[]) ?? []);
      }
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function postAction(url: string, body: unknown, okText: string) {
    setErrMsg(null);
    setMsg(null);
    setIssuedSecret(null);
    try {
      const out = await apiJson(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setMsg(okText);
      const inv = out.invite as { invite_code?: string } | undefined;
      if (inv?.invite_code) setIssuedSecret(`Issued Invite Code: ${inv.invite_code}`);
      if (typeof out.reset_code === "string") setIssuedSecret(`Reset Code (15m): ${out.reset_code}`);
      await loadAll();
    } catch (err) {
      setErrMsg((err as Error).message);
    }
  }

  if (loading) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Loading workspace...</p>
      </section>
    );
  }

  const perms = new Set(me?.permissions ?? []);
  if (!me?.authenticated || !perms.has("drafts:create_edit")) {
    return (
      <section class="card" style="border-left:4px solid var(--accent);">
        <h2 style="margin-top:0;">Contributor, Reviewer, or Admin Role Required</h2>
        <p style="margin-bottom:0.85rem;">
          Current role: <code>{me?.role ?? "public"}</code>. Sign in on <code>/join</code> with a{" "}
          <code>contributor</code>, <code>reviewer</code>, or <code>admin</code> account to manage drafts, review
          queues, or invite codes.
        </p>
        <a
          href="/join"
          style="display:inline-block; background: var(--accent); color: #fff; text-decoration:none; padding:0.55rem 1rem; border-radius:8px; font-weight:700;"
        >
          Go to Sign In Portal &rarr;
        </a>
      </section>
    );
  }

  return (
    <div style="display:grid; gap:1rem;">
      {msg && (
        <div class="card" style="background:var(--ok-bg); color:var(--ok-text); border-color:#86efac;">
          <strong>{msg}</strong>
        </div>
      )}
      {errMsg && (
        <div class="card" style="background:#fef2f2; color:#991b1b; border-color:#fecaca;">
          <strong>Error:</strong> {errMsg}
        </div>
      )}
      {issuedSecret && (
        <div class="card" style="background:var(--gold-bg); border:2px solid var(--gold-border); color:var(--gold-text);">
          <strong>Copy Secret Once:</strong> <code>{issuedSecret}</code>
        </div>
      )}

      {/* Contributor Drafts */}
      <section class="card">
        <span class="badge badge-accent">Contributor ({drafts.length} drafts)</span>
        <h2 style="margin:0.3rem 0 0.65rem;">Lesson Drafts &amp; Source Check Pipeline</h2>
        {drafts.map((d) => (
          <div key={d.lesson_id} style="padding:0.65rem; margin-bottom:0.5rem; background:var(--surface-alt); border-radius:8px; border:1px solid var(--border);">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; align-items:center;">
              <div>
                <strong>{d.lesson_id}</strong> · <span class="badge">{d.workflow_state}</span>
                <div style="font-size:0.88rem; color:var(--muted);">{d.title.en}</div>
              </div>
              <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
                {d.workflow_state === "draft" && (
                  <button
                    type="button"
                    class="badge badge-accent"
                    style="cursor:pointer; padding:0.35rem 0.65rem;"
                    onClick={() =>
                      void postAction(
                        "/api/contributor/drafts/submit",
                        { lesson_id: d.lesson_id },
                        `Submitted ${d.lesson_id} for automated citation verification.`,
                      )
                    }
                  >
                    Submit for Source Check
                  </button>
                )}
                {d.workflow_state === "unverified" && (
                  <button
                    type="button"
                    class="badge badge-pending"
                    style="cursor:pointer; padding:0.35rem 0.65rem;"
                    onClick={() =>
                      void postAction(
                        "/api/contributor/drafts/reopen",
                        { lesson_id: d.lesson_id },
                        `Reopened ${d.lesson_id} to draft.`,
                      )
                    }
                  >
                    Reopen Draft
                  </button>
                )}
                {perms.has("lessons:approve_publish") && d.workflow_state === "source_check" && (
                  <button
                    type="button"
                    class="badge badge-ok"
                    style="cursor:pointer; padding:0.35rem 0.65rem;"
                    onClick={() =>
                      void postAction(
                        "/api/reviewer/drafts/approve",
                        { lesson_id: d.lesson_id },
                        `Recorded reviewer sign-off for ${d.lesson_id}.`,
                      )
                    }
                  >
                    Reviewer Sign-Off
                  </button>
                )}
                {perms.has("lessons:approve_publish") && d.workflow_state === "reviewer_approval" && (
                  <button
                    type="button"
                    class="badge badge-gold"
                    style="cursor:pointer; padding:0.35rem 0.65rem;"
                    onClick={() =>
                      void postAction(
                        "/api/reviewer/drafts/publish",
                        { lesson_id: d.lesson_id },
                        `Published ${d.lesson_id} cleanly to content/lessons/.`,
                      )
                    }
                  >
                    Publish Lesson
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}

        <details style="margin-top:0.75rem;">
          <summary style="cursor:pointer; font-weight:700;">Paste Lesson Draft JSON</summary>
          <div style="margin-top:0.5rem;">
            <textarea
              rows={6}
              value={draftJson}
              onInput={(e) => setDraftJson((e.target as HTMLTextAreaElement).value)}
              placeholder='{"lesson_id":"lesson-demo","module_id":"..."}'
              style="width:100%; font-family:monospace; font-size:0.85rem; padding:0.5rem; border-radius:8px; border:1px solid var(--border);"
            />
            <button
              type="button"
              style="margin-top:0.4rem; background:var(--accent); color:#fff; border:0; border-radius:8px; padding:0.45rem 0.9rem; font-weight:700; cursor:pointer;"
              onClick={() => {
                try {
                  const parsed = JSON.parse(draftJson) as Record<string, unknown>;
                  void postAction("/api/contributor/drafts", { lesson: parsed }, "Saved draft JSON.");
                } catch {
                  setErrMsg("Invalid JSON in draft editor.");
                }
              }}
            >
              Save Draft JSON
            </button>
          </div>
        </details>
      </section>

      {/* Reviewer Queue */}
      {perms.has("review_queue:resolve") && (
        <section class="card">
          <span class="badge badge-cite">Reviewer ({queueItems.length} queue items)</span>
          <h2 style="margin:0.3rem 0 0.65rem;">Human Review, Quarantine &amp; Error Reports</h2>
          {queueItems.slice(0, 15).map((q) => (
            <div key={q.item_id} style="padding:0.55rem; margin-bottom:0.45rem; background:var(--surface-alt); border-radius:8px; border:1px solid var(--border);">
              <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; align-items:center;">
                <div>
                  <code>{q.item_id}</code> · <span class="badge">{q.queue_type}</span> ·{" "}
                  <span class="badge badge-pending">{q.status}</span>
                  <div style="font-size:0.86rem; color:var(--muted);">{q.reason}</div>
                </div>
                {q.status !== "resolved" && (
                  <button
                    type="button"
                    class="badge badge-ok"
                    style="cursor:pointer; padding:0.35rem 0.65rem;"
                    onClick={() =>
                      void postAction(
                        "/api/reviewer/queue/triage",
                        { item_id: q.item_id, status: "resolved", resolution_note: "Resolved in workspace" },
                        `Marked ${q.item_id} resolved.`,
                      )
                    }
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Admin Controls */}
      {perms.has("invites:issue_revoke") && (
        <section class="card">
          <span class="badge badge-gold">Admin Console</span>
          <h2 style="margin:0.3rem 0 0.65rem;">Invite Codes, Waitlist &amp; User Roles</h2>
          <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; margin-bottom:0.85rem;">
            <select
              value={newInviteRole}
              onChange={(e) => setNewInviteRole((e.target as HTMLSelectElement).value)}
              style="padding:0.45rem; border-radius:8px; border:1px solid var(--border);"
            >
              <option value="member">member</option>
              <option value="contributor">contributor</option>
              <option value="reviewer">reviewer</option>
              <option value="admin">admin</option>
            </select>
            <button
              type="button"
              style="background:var(--accent); color:#fff; border:0; border-radius:8px; padding:0.48rem 0.9rem; font-weight:700; cursor:pointer;"
              onClick={() =>
                void postAction(
                  "/api/admin/invites/issue",
                  { target_role: newInviteRole, max_uses: 1, expires_in_days: 30 },
                  `Issued single-use ${newInviteRole} invite code.`,
                )
              }
            >
              Issue Invite Code
            </button>
          </div>

          <h3 style="margin:0.5rem 0 0.35rem;">Pending Waitlist ({waitlist.length})</h3>
          {waitlist.map((w) => (
            <div key={w.entry_id} style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; padding:0.5rem; border-bottom:1px solid var(--border);">
              <span>
                <strong>{w.handle_or_name}</strong> ({w.status}) — {w.target_exams.join(", ")}
              </span>
              {w.status === "pending" && (
                <button
                  type="button"
                  class="badge badge-ok"
                  style="cursor:pointer;"
                  onClick={() =>
                    void postAction(
                      "/api/admin/waitlist/approve",
                      { entry_id: w.entry_id, target_role: "member" },
                      `Approved waitlist application ${w.entry_id}.`,
                    )
                  }
                >
                  Approve &amp; Issue Invite
                </button>
              )}
            </div>
          ))}

          <h3 style="margin:0.85rem 0 0.35rem;">Issued Invites ({invites.length})</h3>
          {invites.slice(0, 10).map((inv) => (
            <div key={inv.invite_id} style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; padding:0.45rem; border-bottom:1px solid var(--border);">
              <span>
                <code>{inv.code_hint}</code> · {inv.target_role} · uses {inv.used_count}/{inv.max_uses} ·{" "}
                {inv.revoked ? "revoked" : "active"}
              </span>
              {!inv.revoked && (
                <button
                  type="button"
                  class="badge"
                  style="cursor:pointer;"
                  onClick={() =>
                    void postAction(
                      "/api/admin/invites/revoke",
                      { invite_id: inv.invite_id },
                      `Revoked invite ${inv.invite_id}.`,
                    )
                  }
                >
                  Revoke
                </button>
              )}
            </div>
          ))}

          <h3 style="margin:0.85rem 0 0.35rem;">Accounts ({users.length})</h3>
          {users.slice(0, 15).map((u) => (
            <div key={u.user_id} style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:0.5rem; padding:0.45rem; border-bottom:1px solid var(--border);">
              <span>
                <strong>@{u.handle}</strong> · {u.role} · {u.status} (v{u.session_version})
              </span>
              <div style="display:flex; gap:0.35rem;">
                <button
                  type="button"
                  class="badge"
                  style="cursor:pointer;"
                  onClick={() =>
                    void postAction(
                      "/api/admin/users/reset-code",
                      { user_id: u.user_id, ttl_minutes: 15 },
                      `Issued 15-minute reset code for @${u.handle}.`,
                    )
                  }
                >
                  Reset Code
                </button>
                <button
                  type="button"
                  class="badge badge-pending"
                  style="cursor:pointer;"
                  onClick={() =>
                    void postAction(
                      "/api/admin/users/role",
                      { user_id: u.user_id, status: u.status === "active" ? "revoked" : "active" },
                      `Updated access status for @${u.handle}.`,
                    )
                  }
                >
                  {u.status === "active" ? "Revoke" : "Restore"}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
