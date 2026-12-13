import { useEffect, useState } from "preact/hooks";

interface SearchHit {
  textbook_id: string;
  subject_en: string;
  subject_ml: string;
  class_level: number;
  medium: string;
  page_no: number;
  chapter_no: number | null;
  snippet: string;
}

export default function TextbookLibraryIsland() {
  const [role, setRole] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [medium, setMedium] = useState<"" | "en" | "ml">("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        const data = (await res.json()) as { authenticated: boolean; role: string };
        setRole(data.authenticated && data.role !== "public" ? data.role : "public");
      } catch {
        setRole("public");
      }
    })();
  }, []);

  async function onSearch(e: Event) {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (medium) params.set("medium", medium);
      const res = await fetch(`/api/textbooks/search?${params.toString()}`, {
        credentials: "include",
      });
      const data = (await res.json()) as { hits?: SearchHit[]; reason?: string; error?: string };
      if (!res.ok) throw new Error(data.reason ?? data.error ?? `HTTP ${res.status}`);
      setHits(data.hits ?? []);
      setSearched(true);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (role === null) {
    return (
      <section class="card">
        <p style="margin:0; color:var(--muted);">Checking member access...</p>
      </section>
    );
  }

  if (role === "public") {
    return (
      <section class="card" style="border-left: 4px solid var(--accent);">
        <h2 style="margin-top:0;">Member Invite Required for Full Textbook Search</h2>
        <p style="margin-bottom:0.85rem;">
          Public lesson citations link exact chapter and page numbers. Full-text FTS5 snippet search across indexed
          SCERT textbooks requires an invite-only <code>member+</code> session.
        </p>
        <a
          href="/join"
          style="display:inline-block; background: var(--accent); color: #fff; text-decoration:none; padding:0.55rem 1rem; border-radius:8px; font-weight:700;"
        >
          Sign In / Redeem Invite &rarr;
        </a>
      </section>
    );
  }

  return (
    <section class="card">
      <span class="badge badge-ok">Member Active ({role})</span>
      <h2 style="margin:0.3rem 0 0.75rem;">Search SCERT Textbook Index (SQLite FTS5)</h2>
      {errorMsg && (
        <p style="color:#991b1b; background:#fef2f2; padding:0.55rem; border-radius:8px;">{errorMsg}</p>
      )}
      <form onSubmit={onSearch} style="display:flex; flex-wrap:wrap; gap:0.65rem; align-items:center;">
        <input
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          placeholder="Search Malayalam or English keywords..."
          style="flex:1; min-width:220px; padding:0.55rem 0.75rem; border-radius:8px; border:1px solid var(--border);"
          required
        />
        <select
          value={medium}
          onChange={(e) => setMedium((e.target as HTMLSelectElement).value as "" | "en" | "ml")}
          style="padding:0.55rem; border-radius:8px; border:1px solid var(--border);"
        >
          <option value="">All Media</option>
          <option value="ml">Malayalam</option>
          <option value="en">English</option>
        </select>
        <button
          type="submit"
          disabled={busy}
          style="background:var(--accent); color:#fff; border:0; border-radius:8px; padding:0.55rem 1rem; font-weight:700; cursor:pointer;"
        >
          {busy ? "Searching..." : "Search Library"}
        </button>
      </form>

      {searched && (
        <div style="margin-top:1rem;">
          <p style="font-size:0.9rem; color:var(--muted);">Found {hits.length} matching textbook page(s):</p>
          <div style="display:grid; gap:0.6rem;">
            {hits.map((h, i) => (
              <div key={`${h.textbook_id}-${h.page_no}-${i}`} style="padding:0.75rem; background:var(--surface-alt); border-radius:8px; border:1px solid var(--border);">
                <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.35rem;">
                  <span class="badge badge-cite">{h.textbook_id}</span>
                  <span class="badge">Class {h.class_level} · {h.subject_en}</span>
                  <span class="badge">Page {h.page_no}</span>
                  {h.medium && <span class="badge">{h.medium}</span>}
                </div>
                <p style="margin:0; font-size:0.92rem;">{h.snippet}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
