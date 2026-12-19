import { useEffect, useMemo, useState } from "preact/hooks";
import { exportTextFile } from "../lib/exportFile.ts";
import {
  buildExamCalendarIcs,
  type ExamCalendarEntry,
  type ExpectedExamCycle,
  type QualificationLevel,
} from "@kpsc/core/calendar-ics";
import {
  evaluateCycleEligibility,
  evaluateEntryEligibility,
  SPECIAL_CREDENTIAL_OPTIONS,
  type EligibilityResult,
} from "@kpsc/core/eligibility";
import {
  createDefaultCandidateProfile,
  type AppliedCalendarEntryRecord,
  type AppliedCalendarStatus,
  type CandidateEducation,
  type CandidateProfile,
  type CandidateQuotaCategory,
} from "@kpsc/core/study-state";
import {
  loadStudyState,
  pullAndMergeCloudStudyState,
  pushAndMergeCloudStudyState,
  saveStudyState,
} from "../lib/studyEngine.ts";

interface StandingEquivalencyOrder {
  title: string;
  pdf_url: string;
  source_page: string;
}

interface CategoryEquivalencyRecord {
  category_no: string;
  post_title: string;
  equivalency_pdf_url: string;
  accepted_qualifications: string[];
}

interface EquivalencyOrdersDocument {
  generated_at: string;
  official_qualifications_url: string;
  standing_orders: StandingEquivalencyOrder[];
  category_equivalencies: CategoryEquivalencyRecord[];
}

interface Props {
  curatedAt: string;
  officialPortalUrl: string;
  officialNotificationsUrl: string;
  entries?: ExamCalendarEntry[];
  expectedCycles?: ExpectedExamCycle[];
  equivalencyOrders?: EquivalencyOrdersDocument;
}

const GENERAL_ONLY_STORAGE_KEY = "kpsc.calendar.generalOnly";
const ELIGIBLE_ONLY_STORAGE_KEY = "kpsc.calendar.eligibleOnly";
const APPLIED_ONLY_STORAGE_KEY = "kpsc.calendar.appliedOnly";

function isActiveAppliedRecord(rec: AppliedCalendarEntryRecord | undefined): boolean {
  return Boolean(rec && (rec.status === "applied" || rec.status === "otr_confirmed"));
}

const LEVEL_LABELS: Record<QualificationLevel, string> = {
  degree: "Degree",
  plus_two: "Plus Two",
  sslc: "SSLC / 10th",
  technical: "Technical / ITI",
  other: "Teaching / Special",
};

function daysUntil(isoDate: string | null, todayUtcMs: number | null): number | null {
  if (!isoDate || todayUtcMs === null) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtcMs) / 86_400_000);
}

function formatCountdown(
  days: number | null,
  label: string,
  hasDate: boolean,
): { text: string; tone: "urgent" | "ok" | "muted" } {
  if (!hasDate) return { text: "Date TBA", tone: "muted" };
  if (days === null) return { text: `${label}: Scheduled`, tone: "ok" };
  if (days < 0) return { text: `${label}: closed (${Math.abs(days)}d ago)`, tone: "muted" };
  if (days === 0) return { text: `${label}: TODAY`, tone: "urgent" };
  if (days <= 7) return { text: `${label} in ${days}d`, tone: "urgent" };
  return { text: `${label} in ${days}d`, tone: "ok" };
}

function downloadEntryIcs(entry: ExamCalendarEntry) {
  const ics = buildExamCalendarIcs([entry]);
  void exportTextFile(`${entry.entry_id}.ics`, ics, "text/calendar;charset=utf-8", "Add KPSC Exam to Calendar");
}

export default function ExamCalendarIsland({
  curatedAt,
  officialPortalUrl,
  officialNotificationsUrl,
  entries: initialEntries = [],
  expectedCycles: initialExpectedCycles = [],
  equivalencyOrders: initialEquivalencyOrders,
}: Props) {
  const [entries, setEntries] = useState<ExamCalendarEntry[]>(initialEntries);
  const [expectedCycles, setExpectedCycles] = useState<ExpectedExamCycle[]>(initialExpectedCycles);
  const [equivalencyOrders, setEquivalencyOrders] = useState<EquivalencyOrdersDocument | undefined>(
    initialEquivalencyOrders,
  );
  const [loadingCalendar, setLoadingCalendar] = useState<boolean>(initialEntries.length === 0);
  const [activeTab, setActiveTab] = useState<"active" | "expected" | "equivalencies">("active");
  const [query, setQuery] = useState("");
  const [eqQuery, setEqQuery] = useState("");
  const [windowFilter, setWindowFilter] = useState<"all" | "application" | "confirmation" | "exam_scheduled">("all");
  const [levelFilter, setLevelFilter] = useState<"all" | QualificationLevel>("all");
  const [generalOnly, setGeneralOnly] = useState<boolean>(true);
  const [eligibleOnly, setEligibleOnly] = useState<boolean>(false);
  const [appliedOnly, setAppliedOnly] = useState<boolean>(false);
  const [hideClosed, setHideClosed] = useState<boolean>(true);
  const [candidateProfile, setCandidateProfile] = useState<CandidateProfile>(() => createDefaultCandidateProfile());
  const [appliedEntries, setAppliedEntries] = useState<Record<string, AppliedCalendarEntryRecord>>({});
  const [showQuickElig, setShowQuickElig] = useState<boolean>(false);
  const [quickEligSavedNotice, setQuickEligSavedNotice] = useState<string | null>(null);
  const [todayUtcMs, setTodayUtcMs] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const now = new Date();
    setTodayUtcMs(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    try {
      const savedGeneral = window.localStorage.getItem(GENERAL_ONLY_STORAGE_KEY);
      if (savedGeneral === "false") setGeneralOnly(false);
      const savedEligible = window.localStorage.getItem(ELIGIBLE_ONLY_STORAGE_KEY);
      if (savedEligible === "true") setEligibleOnly(true);
      const savedApplied = window.localStorage.getItem(APPLIED_ONLY_STORAGE_KEY);
      if (savedApplied === "true") setAppliedOnly(true);
      const savedHideClosed = window.localStorage.getItem("kpsc.calendar.hideClosed");
      if (savedHideClosed === "false") setHideClosed(false);

      const st = loadStudyState();
      if (st.candidate_profile) {
        setCandidateProfile({ ...createDefaultCandidateProfile(), ...st.candidate_profile });
      }
      if (st.applied_calendar_entries) {
        setAppliedEntries(st.applied_calendar_entries);
      }
      const hash = window.location.hash.replace("#", "");
      if (hash === "equivalencies" || hash === "expected" || hash === "active") {
        setActiveTab(hash);
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
    // Fetch externalized calendar & equivalency shards when not inlined in Astro HTML
    if (initialEntries.length === 0) {
      fetch("/data/exam-calendar.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((doc: { entries?: ExamCalendarEntry[]; expected_cycles?: ExpectedExamCycle[] } | null) => {
          if (!active || !doc) return;
          if (Array.isArray(doc.entries)) setEntries(doc.entries);
          if (Array.isArray(doc.expected_cycles)) setExpectedCycles(doc.expected_cycles);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingCalendar(false);
        });
    }
    if (!initialEquivalencyOrders) {
      fetch("/data/equivalency-orders.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((doc: EquivalencyOrdersDocument | null) => {
          if (active && doc) setEquivalencyOrders(doc);
        })
        .catch(() => {});
    }

    // Pull latest cloud state quietly if the student is signed in (e.g. fresh session / new device)
    pullAndMergeCloudStudyState().then((res) => {
      if (!active || !res.synced) return;
      if (res.state.candidate_profile) {
        setCandidateProfile({ ...createDefaultCandidateProfile(), ...res.state.candidate_profile });
      }
      if (res.state.applied_calendar_entries) {
        setAppliedEntries(res.state.applied_calendar_entries);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  function persistCandidateProfile(
    updater: (prev: CandidateProfile) => CandidateProfile,
    notice?: string,
  ) {
    setCandidateProfile((prev) => {
      const updated: CandidateProfile = {
        ...updater(prev),
        updated_at: new Date().toISOString(),
      };
      try {
        const st = loadStudyState();
        const nextState = { ...st, candidate_profile: updated };
        saveStudyState(nextState);
        void pushAndMergeCloudStudyState(nextState);
      } catch {
        // ignore storage errors
      }
      return updated;
    });
    if (notice) {
      setQuickEligSavedNotice(notice);
      setTimeout(() => setQuickEligSavedNotice(null), 3500);
    }
  }

  function toggleQuickCredential(credId: string) {
    persistCandidateProfile(
      (prev) => {
        const has = prev.special_credentials.includes(credId);
        return {
          ...prev,
          special_credentials: has
            ? prev.special_credentials.filter((c) => c !== credId)
            : [...prev.special_credentials, credId],
        };
      },
      "Qualifications auto-saved.",
    );
  }

  function handleSaveQuickProfile(ev: Event) {
    ev.preventDefault();
    persistCandidateProfile(
      (prev) => prev,
      "Saved! Showing eligible & ViewEQ-matched posts for your profile.",
    );
    toggleEligibleOnly(true);
  }

  function toggleEligibleOnly(nextVal: boolean) {
    setEligibleOnly(nextVal);
    try {
      window.localStorage.setItem(ELIGIBLE_ONLY_STORAGE_KEY, String(nextVal));
    } catch {
      // Ignore storage failures
    }
  }

  function toggleAppliedOnly(nextVal: boolean) {
    setAppliedOnly(nextVal);
    try {
      window.localStorage.setItem(APPLIED_ONLY_STORAGE_KEY, String(nextVal));
    } catch {
      // Ignore storage failures
    }
  }

  function toggleHideClosed(nextVal: boolean) {
    setHideClosed(nextVal);
    try {
      window.localStorage.setItem("kpsc.calendar.hideClosed", String(nextVal));
    } catch {
      // Ignore storage failures
    }
  }

  function toggleAppliedStatus(entryId: string, status: AppliedCalendarStatus) {
    setAppliedEntries((prev) => {
      const next = { ...prev };
      const nowIso = new Date().toISOString();
      if (next[entryId]?.status === status) {
        next[entryId] = { status: "none", updated_at: nowIso };
      } else {
        next[entryId] = { status, updated_at: nowIso };
      }
      try {
        const st = loadStudyState();
        const nextState = {
          ...st,
          applied_calendar_entries: next,
        };
        saveStudyState(nextState);
        void pushAndMergeCloudStudyState(nextState);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const entryEligibilityMap = useMemo(() => {
    const map = new Map<string, EligibilityResult>();
    for (const entry of entries) {
      map.set(entry.entry_id, evaluateEntryEligibility(entry, candidateProfile));
    }
    return map;
  }, [entries, candidateProfile]);

  const cycleEligibilityMap = useMemo(() => {
    const map = new Map<string, EligibilityResult>();
    for (const cycle of expectedCycles) {
      map.set(cycle.cycle_id, evaluateCycleEligibility(cycle, candidateProfile));
    }
    return map;
  }, [expectedCycles, candidateProfile]);

  function toggleGeneralOnly(nextVal: boolean) {
    setGeneralOnly(nextVal);
    try {
      window.localStorage.setItem(GENERAL_ONLY_STORAGE_KEY, String(nextVal));
    } catch {
      // Ignore storage failures
    }
  }

  const generalCount = useMemo(
    () => entries.filter((e) => e.is_general_direct).length,
    [entries],
  );
  const nonGeneralCount = entries.length - generalCount;
  const appliedCount = useMemo(
    () => entries.filter((e) => isActiveAppliedRecord(appliedEntries[e.entry_id])).length,
    [entries, appliedEntries],
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      const isApplied = isActiveAppliedRecord(appliedEntries[e.entry_id]);
      if (appliedOnly && !isApplied) return false;
      if (hideClosed && !appliedOnly && !isApplied && todayUtcMs !== null && e.last_date) {
        const dLeft = daysUntil(e.last_date, todayUtcMs);
        if (dLeft !== null && dLeft < 0) return false;
      }
      if (generalOnly && !e.is_general_direct) return false;
      if (eligibleOnly) {
        const ev = entryEligibilityMap.get(e.entry_id);
        if (ev && ev.status === "not_eligible") return false;
      }
      if (windowFilter !== "all" && e.window_type !== windowFilter) return false;
      if (levelFilter !== "all" && e.qualifications.level !== levelFilter) return false;
      if (!q) return true;
      const hay = [
        e.title.en,
        e.title.ml,
        e.category_no,
        e.department,
        e.exam_id,
        e.quota_label,
        e.qualifications.education.en,
        e.qualifications.education.ml,
        e.qualifications.age_limit,
        ...(e.qualifications.equivalent_qualifications ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query, windowFilter, levelFilter, generalOnly, eligibleOnly, appliedOnly, hideClosed, todayUtcMs, appliedEntries, entryEligibilityMap]);

  const filteredCycles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expectedCycles.filter((c) => {
      if (eligibleOnly) {
        const ev = cycleEligibilityMap.get(c.cycle_id);
        if (ev && ev.status === "not_eligible") return false;
      }
      if (levelFilter !== "all" && c.qualifications.level !== levelFilter) return false;
      if (!q) return true;
      const hay = [
        c.title.en,
        c.title.ml,
        c.exam_id,
        c.recurrence_pattern,
        c.qualifications.education.en,
        c.qualifications.education.ml,
        c.next_expected_window,
        c.rank_list_validity.duration_label,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [expectedCycles, query, levelFilter, eligibleOnly, cycleEligibilityMap]);

  return (
    <section aria-label="KPSC Exam Calendar" data-calendar-enhanced="true">
      <div
        class="card"
        style="background:var(--warn-bg);color:var(--warn-text);border-color:var(--warn-border)"
      >
        <strong>Manually curated dates (last checked {curatedAt}):</strong>{" "}
        Always verify official deadlines, qualifications, and exam schedules directly on{" "}
        <a href={officialPortalUrl} target="_blank" rel="noopener noreferrer" style="color:inherit;font-weight:700">
          keralapsc.gov.in/examinations ↗
        </a>{" "}
        and{" "}
        <a href={officialNotificationsUrl} target="_blank" rel="noopener noreferrer" style="color:inherit;font-weight:700">
          keralapsc.gov.in/notifications ↗
        </a>
        .
        <div lang="ml" style="margin-top:0.25rem;font-size:0.9rem">
          ഈ തീയതികളും യോഗ്യതകളും ഔദ്യോഗിക വിജ്ഞാപനങ്ങളിൽ നിന്ന് ശേഖരിച്ചതാണ്. അപേക്ഷിക്കുന്നതിന് മുമ്പ് എല്ലായ്പ്പോഴും keralapsc.gov.in-ൽ പരിശോധിക്കുക.
        </div>
      </div>

      {/* Primary View Tabs */}
      {loadingCalendar && (
        <div class="card" role="status" style="color:var(--muted); font-size:0.9rem;">
          Loading KPSC exam calendar &amp; equivalency data…
        </div>
      )}
      <div
        role="tablist"
        aria-label="Calendar sections"
        style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.85rem"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "active"}
          data-tab="active"
          class={activeTab === "active" ? "btn btn-primary" : "btn"}
          onClick={() => setActiveTab("active")}
        >
          Active Notifications &amp; Exams ({filteredEntries.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "expected"}
          data-tab="expected"
          class={activeTab === "expected" ? "btn btn-primary" : "btn"}
          onClick={() => setActiveTab("expected")}
        >
          Expected Recurring Cycles &amp; Rank List Validity ({filteredCycles.length})
        </button>
        {equivalencyOrders && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "equivalencies"}
            data-tab="equivalencies"
            class={activeTab === "equivalencies" ? "btn btn-primary" : "btn"}
            onClick={() => setActiveTab("equivalencies")}
          >
            Equivalency Orders &amp; ViewEQ (
            {equivalencyOrders.standing_orders.length + equivalencyOrders.category_equivalencies.length})
          </button>
        )}
      </div>

      {/* General Quota & Eligibility Filter Banner */}
      <div
        class="card"
        style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.65rem;border-left:4px solid #16a34a;padding:0.75rem 1rem"
      >
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:1rem">
          <label
            style="display:inline-flex;align-items:center;gap:0.5rem;cursor:pointer;font-weight:700;font-size:0.93rem"
          >
            <input
              type="checkbox"
              checked={generalOnly}
              data-general-only-toggle="true"
              onChange={(ev) => toggleGeneralOnly((ev.target as HTMLInputElement).checked)}
              style="width:1.05rem;height:1.05rem;accent-color:#16a34a"
            />
            <span>General Quota &amp; Direct Posts Only</span>
            <span class="badge badge-ok" style="font-size:0.76rem">
              {generalCount} Direct General
            </span>
          </label>
          <label
            style="display:inline-flex;align-items:center;gap:0.5rem;cursor:pointer;font-weight:700;font-size:0.93rem"
          >
            <input
              type="checkbox"
              checked={eligibleOnly}
              data-eligible-only-toggle="true"
              onChange={(ev) => toggleEligibleOnly((ev.target as HTMLInputElement).checked)}
              style="width:1.05rem;height:1.05rem;accent-color:var(--accent)"
            />
            <span>Eligible for Me Only</span>
          </label>
          <label
            style="display:inline-flex;align-items:center;gap:0.5rem;cursor:pointer;font-weight:700;font-size:0.93rem"
          >
            <input
              type="checkbox"
              checked={appliedOnly}
              data-applied-only-toggle="true"
              onChange={(ev) => toggleAppliedOnly((ev.target as HTMLInputElement).checked)}
              style="width:1.05rem;height:1.05rem;accent-color:#16a34a"
            />
            <span>Applied &amp; Tracking</span>
            <span class="badge" style="font-size:0.75rem">
              {appliedCount}
            </span>
          </label>
          <label
            style="display:inline-flex;align-items:center;gap:0.5rem;cursor:pointer;font-weight:700;font-size:0.93rem"
          >
            <input
              type="checkbox"
              checked={hideClosed}
              data-hide-closed-toggle="true"
              onChange={(ev) => toggleHideClosed((ev.target as HTMLInputElement).checked)}
              style="width:1.05rem;height:1.05rem;accent-color:var(--accent)"
            />
            <span>Hide Closed Deadlines</span>
          </label>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.6rem;font-size:0.84rem;color:var(--muted)">
          {(candidateProfile.date_of_birth || candidateProfile.special_credentials.length > 0) && (
            <span class="badge badge-ok" data-saved-profile-pill="true" style="font-size:0.75rem">
              ✓ Saved: {candidateProfile.highest_education.replace("_", " ").toUpperCase()}
              {candidateProfile.date_of_birth ? ` · DOB ${candidateProfile.date_of_birth}` : ""}
              {candidateProfile.special_credentials.length > 0
                ? ` · ${candidateProfile.special_credentials.length} cred${candidateProfile.special_credentials.length === 1 ? "" : "s"}`
                : ""}
            </span>
          )}
          <span>
            {generalOnly ? (
              <>
                Hiding <strong>{nonGeneralCount}</strong> NCA / Special posts.
              </>
            ) : (
              <>Showing all quotas ({generalCount} General + {nonGeneralCount} NCA).</>
            )}
          </span>
          <button
            type="button"
            class={showQuickElig ? "btn btn-primary" : "btn"}
            data-quick-eligibility-toggle="true"
            style="font-size:0.8rem;padding:0.28rem 0.65rem"
            onClick={() => setShowQuickElig((v) => !v)}
          >
            {showQuickElig
              ? "Hide Quick Eligibility ▲"
              : candidateProfile.date_of_birth
                ? "Edit Eligibility (15 sec) ▾"
                : "⚡ Check My Eligibility (15 sec) ▾"}
          </button>
          <a href="/account/#profile" class="btn" style="text-decoration:none;font-size:0.8rem;padding:0.25rem 0.6rem">
            Full Profile →
          </a>
        </div>
      </div>

      {/* Inline 15-Second Eligibility Quick-Drawer */}
      {showQuickElig && (
        <form
          class="card"
          data-quick-eligibility-drawer="true"
          onSubmit={handleSaveQuickProfile}
          style="border-left:4px solid var(--accent);margin-bottom:0.85rem;display:flex;flex-direction:column;gap:0.7rem"
        >
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem">
            <div>
              <strong style="font-size:0.96rem">Check My KPSC Eligibility in 15 Seconds</strong>
              <div style="font-size:0.82rem;color:var(--muted)">
                Auto-saved immediately as you edit (local + Cloud Sync when signed in).
              </div>
            </div>
            <button type="submit" class="btn btn-primary" data-quick-eligibility-save="true" style="font-size:0.84rem">
              Save &amp; Filter Eligible Posts
            </button>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));gap:0.65rem">
            <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.82rem;font-weight:700">
              <span>Date of Birth (for Jan-1 Age)</span>
              <input
                type="date"
                data-quick-elig-dob="true"
                value={candidateProfile.date_of_birth ?? ""}
                onInput={(ev) => {
                  const val = (ev.target as HTMLInputElement).value || null;
                  persistCandidateProfile(
                    (prev) => ({ ...prev, date_of_birth: val }),
                    "DOB auto-saved.",
                  );
                }}
              />
            </label>
            <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.82rem;font-weight:700">
              <span>Highest Education</span>
              <select
                data-quick-elig-edu="true"
                value={candidateProfile.highest_education}
                onChange={(ev) => {
                  const val = (ev.target as HTMLSelectElement).value as CandidateEducation;
                  persistCandidateProfile(
                    (prev) => ({ ...prev, highest_education: val }),
                    "Education auto-saved.",
                  );
                }}
              >
                <option value="sslc">SSLC / 10th</option>
                <option value="plus_two">Plus Two / VHSE</option>
                <option value="diploma_iti">Diploma / ITI</option>
                <option value="degree">Degree (BA/BSc/BCom/BTech)</option>
                <option value="pg">Postgraduate (MA/MSc/MBA/MTech)</option>
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.82rem;font-weight:700">
              <span>Reservation / Age Quota</span>
              <select
                data-quick-elig-quota="true"
                value={candidateProfile.quota_category}
                onChange={(ev) => {
                  const val = (ev.target as HTMLSelectElement).value as CandidateQuotaCategory;
                  persistCandidateProfile(
                    (prev) => ({ ...prev, quota_category: val }),
                    "Quota auto-saved.",
                  );
                }}
              >
                <option value="general">General / Direct</option>
                <option value="obc">OBC / Ezhava / Muslim (+3 yrs)</option>
                <option value="sc_st">SC / ST (+5 yrs)</option>
                <option value="ex_servicemen">Ex-Servicemen</option>
                <option value="differently_abled">Differently Abled</option>
              </select>
            </label>
          </div>

          <div>
            <div style="font-size:0.8rem;font-weight:700;color:var(--muted);margin-bottom:0.35rem">
              Optional Specialist Credentials (for Agriculture, Engineering, Commerce, Nursing, KGTE, etc.)
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:0.4rem">
              {SPECIAL_CREDENTIAL_OPTIONS.map((opt) => {
                const checked = candidateProfile.special_credentials.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    style={`display:inline-flex;align-items:center;gap:0.35rem;padding:0.25rem 0.55rem;border-radius:999px;border:1px solid ${checked ? "var(--accent)" : "var(--border)"};background:${checked ? "var(--surface-alt)" : "transparent"};font-size:0.78rem;cursor:pointer`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleQuickCredential(opt.id)}
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {quickEligSavedNotice && (
            <div role="status" style="font-size:0.84rem;font-weight:700;color:#15803d">
              ✓ {quickEligSavedNotice}
            </div>
          )}
        </form>
      )}

      {/* Search & Filters */}
      <div class="controls" style="flex-wrap:wrap">
        <input
          type="search"
          aria-label="Search exam calendar"
          placeholder="Search post, category no., qualification, or department..."
          value={query}
          onInput={(ev) => setQuery((ev.target as HTMLInputElement).value)}
          style="flex:1;min-width:200px"
        />
        <select
          aria-label="Filter by qualification level"
          value={levelFilter}
          onChange={(ev) => setLevelFilter((ev.target as HTMLSelectElement).value as typeof levelFilter)}
        >
          <option value="all">All Qualifications</option>
          <option value="degree">Degree Level</option>
          <option value="plus_two">Plus Two Level</option>
          <option value="sslc">SSLC / 10th Level</option>
          <option value="technical">Technical / ITI</option>
          <option value="other">Teaching / Other</option>
        </select>
        {activeTab === "active" && (
          <select
            aria-label="Filter calendar window type"
            value={windowFilter}
            onChange={(ev) => setWindowFilter((ev.target as HTMLSelectElement).value as typeof windowFilter)}
          >
            <option value="all">All Windows</option>
            <option value="application">Application Open</option>
            <option value="confirmation">Confirmation Window</option>
            <option value="exam_scheduled">Scheduled Exams</option>
          </select>
        )}
        <a
          href="/data/kpsc-exam-calendar.ics"
          download="kpsc-exam-calendar.ics"
          class="btn btn-primary"
          style="text-decoration:none;display:inline-flex;align-items:center"
        >
          Export All (.ics)
        </a>
      </div>

      {/* TAB 1: Active Notifications & Scheduled Exams */}
      {activeTab === "active" && (
        <div class="calendar-grid" data-active-entries-grid="true">
          {filteredEntries.map((entry) => {
            const lastDays = daysUntil(entry.last_date, todayUtcMs);
            const examDays = daysUntil(entry.exam_date, todayUtcMs);
            const primaryCountdown = entry.last_date
              ? todayUtcMs === null || (lastDays !== null && lastDays >= 0)
                ? formatCountdown(lastDays, entry.window_type === "confirmation" ? "Confirm" : "Last date", true)
                : formatCountdown(examDays, "Exam", Boolean(entry.exam_date))
              : formatCountdown(examDays, "Exam", Boolean(entry.exam_date));

            const badgeClass =
              primaryCountdown.tone === "urgent"
                ? "badge badge-pending"
                : primaryCountdown.tone === "ok"
                  ? "badge badge-ok"
                  : "badge";

            const cardBorder = entry.is_general_direct
              ? "border-left:4px solid #16a34a"
              : "border-left:4px solid var(--border);opacity:0.9";

            const elig = entryEligibilityMap.get(entry.entry_id);
            const eligBadgeClass =
              elig?.status === "eligible"
                ? "badge badge-ok"
                : elig?.status === "check_criteria"
                  ? "badge badge-pending"
                  : "badge";
            const eligBadgeLabel =
              elig?.status === "eligible"
                ? "✓ Eligible for You"
                : elig?.status === "check_criteria"
                  ? "⚠ Check Criteria"
                  : "✕ Not Eligible";

            return (
              <article
                class="card"
                key={entry.entry_id}
                data-general-direct={String(entry.is_general_direct)}
                data-eligibility-status={elig?.status ?? "check_criteria"}
                style={`display:flex;flex-direction:column;gap:0.55rem;min-width:0;${cardBorder}`}
              >
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.4rem;flex-wrap:wrap">
                  <div style="display:flex;flex-wrap:wrap;gap:0.35rem;align-items:center">
                    <span class="badge badge-accent">Cat. {entry.category_no}</span>
                    <span class={entry.is_general_direct ? "badge badge-ok" : "badge"}>
                      {entry.is_general_direct ? "✓ General / Direct" : entry.quota_label}
                    </span>
                    <span class="badge">{LEVEL_LABELS[entry.qualifications.level]}</span>
                    {elig && (
                      <span
                        class={eligBadgeClass}
                        data-eligibility-badge="true"
                        style={elig.status === "not_eligible" ? "background:#fee2e2;color:#991b1b;border-color:#fca5a5" : undefined}
                      >
                        {eligBadgeLabel}
                      </span>
                    )}
                  </div>
                  <span class={badgeClass} data-countdown="true">{primaryCountdown.text}</span>
                </div>

                {elig && (elig.reasons.length > 0 || elig.age_out_warning) && (
                  <div style="font-size:0.8rem;color:var(--muted);line-height:1.35">
                    {elig.reasons[0]}
                    {elig.age_out_warning && (
                      <span style="display:block;color:#b45309;font-weight:600">{elig.age_out_warning}</span>
                    )}
                  </div>
                )}

                <div>
                  <h2 style="margin:0;font-size:1.02rem">{entry.title.en}</h2>
                  <div lang="ml" style="font-size:0.9rem;color:var(--muted)">{entry.title.ml}</div>
                  <div style="font-size:0.82rem;color:var(--muted);margin-top:0.15rem">{entry.department}</div>
                </div>

                {/* Qualifications Box */}
                <div
                  data-qualifications="true"
                  style="background:var(--bg-subtle, rgba(127,127,127,0.08));border-radius:8px;padding:0.55rem 0.7rem;font-size:0.84rem;display:flex;flex-direction:column;gap:0.2rem"
                >
                  <div>
                    <strong>Qualification:</strong> {entry.qualifications.education.en}
                  </div>
                  <div lang="ml" style="color:var(--muted);font-size:0.82rem">
                    {entry.qualifications.education.ml}
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:0.65rem;margin-top:0.15rem">
                    <span>
                      <strong>Age:</strong> {entry.qualifications.age_limit}
                    </span>
                    {entry.qualifications.extra_requirements && (
                      <span style="color:var(--muted)">
                        <strong>Note:</strong> {entry.qualifications.extra_requirements}
                      </span>
                    )}
                  </div>
                  {(entry.qualifications.equivalent_qualifications?.length ?? 0) > 0 && (
                    <details
                      data-equivalency-box="true"
                      style="margin-top:0.35rem;border-top:1px solid var(--border);padding-top:0.35rem"
                    >
                      <summary style="cursor:pointer;font-weight:700;color:var(--accent);font-size:0.82rem">
                        ✓ {entry.qualifications.equivalent_qualifications!.length} KPSC Accepted Equivalent / Higher Qualifications
                      </summary>
                      <ul style="margin:0.35rem 0 0.25rem;padding-left:1.1rem;font-size:0.8rem;line-height:1.4">
                        {entry.qualifications.equivalent_qualifications!.map((eq) => (
                          <li key={eq}>{eq}</li>
                        ))}
                      </ul>
                      {entry.qualifications.equivalency_pdf_url && (
                        <a
                          href={entry.qualifications.equivalency_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style="font-size:0.78rem;font-weight:700"
                        >
                          Official Thulasi ViewEQ PDF ↗
                        </a>
                      )}
                    </details>
                  )}
                </div>

                <dl style="display:grid;grid-template-columns:auto 1fr;gap:0.25rem 0.75rem;margin:0;font-size:0.85rem">
                  <dt style="color:var(--muted)">Notification:</dt>
                  <dd style="margin:0">{entry.notification_date}</dd>
                  {entry.last_date && (
                    <>
                      <dt style="color:var(--muted)">
                        {entry.window_type === "confirmation" ? "Confirm by:" : "Apply by:"}
                      </dt>
                      <dd style="margin:0;font-weight:700">{entry.last_date}</dd>
                    </>
                  )}
                  {entry.exam_date && (
                    <>
                      <dt style="color:var(--muted)">Exam date:</dt>
                      <dd style="margin:0;font-weight:700">{entry.exam_date}</dd>
                    </>
                  )}
                </dl>

                {entry.notes && (
                  <p style="margin:0;font-size:0.83rem;color:var(--muted)">{entry.notes}</p>
                )}

                {/* Thulasi Apply / OTR Confirmed Tracker */}
                {(() => {
                  const rec = appliedEntries[entry.entry_id];
                  const tracked = isActiveAppliedRecord(rec) ? rec?.status : undefined;
                  return (
                    <div
                      data-applied-tracker={entry.entry_id}
                      style="display:flex;flex-wrap:wrap;align-items:center;gap:0.4rem;padding-top:0.25rem;border-top:1px dashed var(--border)"
                    >
                      <button
                        type="button"
                        data-mark-applied-btn="true"
                        aria-pressed={tracked === "applied"}
                        class={tracked === "applied" ? "btn btn-primary" : "btn"}
                        style="font-size:0.78rem;padding:0.25rem 0.55rem"
                        onClick={() => toggleAppliedStatus(entry.entry_id, "applied")}
                      >
                        {tracked === "applied" ? "✓ Applied on Thulasi" : "Mark Applied"}
                      </button>
                      <button
                        type="button"
                        data-mark-otr-btn="true"
                        aria-pressed={tracked === "otr_confirmed"}
                        class={tracked === "otr_confirmed" ? "btn btn-primary" : "btn"}
                        style="font-size:0.78rem;padding:0.25rem 0.55rem"
                        onClick={() => toggleAppliedStatus(entry.entry_id, "otr_confirmed")}
                      >
                        {tracked === "otr_confirmed" ? "✓ OTR Confirmed" : "Mark OTR Confirmed"}
                      </button>
                      {tracked && (
                        <span class="badge badge-ok" style="font-size:0.74rem">
                          Deadline alerts muted
                        </span>
                      )}
                    </div>
                  );
                })()}

                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:auto;padding-top:0.3rem">
                  <a
                    href={entry.notification_pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-primary"
                    data-notification-link="true"
                    style="text-decoration:none;font-size:0.84rem"
                  >
                    Official Notification PDF ↗
                  </a>
                  <button
                    type="button"
                    class="btn"
                    style="font-size:0.84rem"
                    onClick={() => downloadEntryIcs(entry)}
                  >
                    Add (.ics)
                  </button>
                  <a
                    href={`/exams/${entry.exam_id}/`}
                    class="btn"
                    style="text-decoration:none;font-size:0.84rem"
                  >
                    Study Hub →
                  </a>
                </div>
              </article>
            );
          })}

          {filteredEntries.length === 0 && (
            <div class="card" style="grid-column:1 / -1">
              <p style="margin:0;color:var(--muted)">
                No active calendar entries match your current filters. Try switching qualification level or unchecking General Quota Only.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Expected Recurring Exams & Rank List Validity */}
      {activeTab === "expected" && (
        <div data-expected-cycles-panel="true">
          <div
            class="card"
            style="border-left:4px solid var(--accent);margin-bottom:0.85rem;font-size:0.88rem"
          >
            <strong>How KPSC Rank List Validity Drives Recurring Exams:</strong> Standard Kerala PSC Rank Lists stay valid for a{" "}
            <strong>minimum of 1 year and a maximum of 3 years</strong> from publication (or until a new Rank List takes effect / vacancies exhaust). Uniformed trainee lists (like CPO / Fire) and KAS typically run on a{" "}
            <strong>1-year validity cycle</strong>, so notifications repeat more frequently. All expected windows below are{" "}
            <strong>historical estimates for General / Direct Recruitment</strong>—always confirm official gazettes on{" "}
            <a href={officialNotificationsUrl} target="_blank" rel="noopener noreferrer" style="font-weight:700">
              keralapsc.gov.in ↗
            </a>
            .
          </div>

          <div class="calendar-grid">
            {filteredCycles.map((cycle) => {
              const elig = cycleEligibilityMap.get(cycle.cycle_id);
              const eligBadgeClass =
                elig?.status === "eligible"
                  ? "badge badge-ok"
                  : elig?.status === "check_criteria"
                    ? "badge badge-pending"
                    : "badge";
              const eligBadgeLabel =
                elig?.status === "eligible"
                  ? "✓ Eligible for You"
                  : elig?.status === "check_criteria"
                    ? "⚠ Check Criteria"
                    : "✕ Not Eligible";

              return (
              <article
                class="card"
                key={cycle.cycle_id}
                data-expected-cycle-card="true"
                data-eligibility-status={elig?.status ?? "check_criteria"}
                style="display:flex;flex-direction:column;gap:0.55rem;min-width:0;border-left:4px solid #16a34a"
              >
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.4rem;flex-wrap:wrap">
                  <div style="display:flex;flex-wrap:wrap;gap:0.35rem;align-items:center">
                    <span class="badge badge-ok">✓ General / Direct</span>
                    <span class="badge badge-accent">{LEVEL_LABELS[cycle.qualifications.level]}</span>
                    {elig && (
                      <span
                        class={eligBadgeClass}
                        data-eligibility-badge="true"
                        style={elig.status === "not_eligible" ? "background:#fee2e2;color:#991b1b;border-color:#fca5a5" : undefined}
                      >
                        {eligBadgeLabel}
                      </span>
                    )}
                  </div>
                  <span class="badge badge-pending">Estimated Cycle</span>
                </div>

                {elig && (elig.reasons.length > 0 || elig.age_out_warning) && (
                  <div style="font-size:0.8rem;color:var(--muted);line-height:1.35">
                    {elig.reasons[0]}
                    {elig.age_out_warning && (
                      <span style="display:block;color:#b45309;font-weight:600">{elig.age_out_warning}</span>
                    )}
                  </div>
                )}

                <div>
                  <h2 style="margin:0;font-size:1.02rem">{cycle.title.en}</h2>
                  <div lang="ml" style="font-size:0.9rem;color:var(--muted)">{cycle.title.ml}</div>
                </div>

                {/* Qualifications Box */}
                <div
                  style="background:var(--bg-subtle, rgba(127,127,127,0.08));border-radius:8px;padding:0.55rem 0.7rem;font-size:0.84rem;display:flex;flex-direction:column;gap:0.2rem"
                >
                  <div>
                    <strong>Qualification:</strong> {cycle.qualifications.education.en}
                  </div>
                  <div lang="ml" style="color:var(--muted);font-size:0.82rem">
                    {cycle.qualifications.education.ml}
                  </div>
                  <div>
                    <strong>Age (General):</strong> {cycle.qualifications.age_limit}
                  </div>
                  {cycle.qualifications.extra_requirements && (
                    <div style="color:var(--muted)">
                      <strong>Criteria:</strong> {cycle.qualifications.extra_requirements}
                    </div>
                  )}
                </div>

                {/* Historical & Rank List Validity Metadata */}
                <dl style="display:grid;grid-template-columns:auto 1fr;gap:0.28rem 0.75rem;margin:0;font-size:0.85rem">
                  <dt style="color:var(--muted)">Recurrence:</dt>
                  <dd style="margin:0;font-weight:600">{cycle.recurrence_pattern}</dd>

                  <dt style="color:var(--muted)">Last Exam Held:</dt>
                  <dd style="margin:0">
                    <strong>{cycle.last_exam_date}</strong>
                    {cycle.last_paper_code && (
                      <span style="color:var(--muted)"> (Code {cycle.last_paper_code})</span>
                    )}
                  </dd>

                  <dt style="color:var(--muted)">Rank List Validity:</dt>
                  <dd style="margin:0">
                    <strong>{cycle.rank_list_validity.duration_label}</strong>
                    <div style="font-size:0.8rem;color:var(--muted)">
                      {cycle.rank_list_validity.rule_summary}
                    </div>
                  </dd>

                  <dt style="color:var(--muted)">Est. List Expiry:</dt>
                  <dd style="margin:0">{cycle.rank_list_validity.estimated_expiry_window}</dd>

                  <dt style="color:var(--muted)">Next Expected:</dt>
                  <dd style="margin:0;font-weight:700;color:var(--accent)">
                    {cycle.next_expected_window}
                  </dd>
                </dl>

                {cycle.notes && (
                  <p style="margin:0;font-size:0.82rem;color:var(--muted)">{cycle.notes}</p>
                )}

                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:auto;padding-top:0.3rem">
                  <a
                    href={`/exams/${cycle.exam_id}/`}
                    class="btn btn-primary"
                    style="text-decoration:none;font-size:0.84rem"
                  >
                    Syllabus &amp; PYQs →
                  </a>
                  <a
                    href={cycle.official_reference_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn"
                    style="text-decoration:none;font-size:0.84rem"
                  >
                    Official KPSC Lists ↗
                  </a>
                </div>
              </article>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === "equivalencies" && equivalencyOrders && (() => {
        const qNorm = eqQuery.trim().toLowerCase();
        const filteredStanding = equivalencyOrders.standing_orders.filter(
          (o) => !qNorm || o.title.toLowerCase().includes(qNorm),
        );
        const filteredCategories = equivalencyOrders.category_equivalencies.filter((cat) => {
          if (!qNorm) return true;
          return (
            cat.category_no.toLowerCase().includes(qNorm) ||
            cat.post_title.toLowerCase().includes(qNorm) ||
            cat.accepted_qualifications.some((q) => q.toLowerCase().includes(qNorm))
          );
        });
        return (
          <div data-equivalency-browser="true" style="display:flex;flex-direction:column;gap:0.9rem">
            <div class="card" style="display:flex;flex-direction:column;gap:0.6rem">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem">
                <div>
                  <h2 style="margin:0;font-size:1.08rem">
                    KPSC Standing Equivalency Orders &amp; Thulasi ViewEQ Browser
                  </h2>
                  <p style="margin:0.2rem 0 0;font-size:0.84rem;color:var(--muted)">
                    Search accepted equivalent &amp; higher qualifications across official KPSC standing orders and category-wise Thulasi ViewEQ lists (synced {equivalencyOrders.generated_at.slice(0, 10)}).
                  </p>
                </div>
                <a
                  href={equivalencyOrders.official_qualifications_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn"
                  style="text-decoration:none;font-size:0.84rem"
                >
                  Official KPSC Qualifications Page ↗
                </a>
              </div>
              <input
                type="search"
                data-equivalency-search="true"
                value={eqQuery}
                onInput={(ev) => setEqQuery((ev.target as HTMLInputElement).value)}
                placeholder="Search by degree, diploma, KGTE, BSc Agriculture, MBA, PGDM, or Category No (e.g. 181/2026)..."
                style="width:100%;max-width:640px"
              />
            </div>

            <div class="card">
              <h3 style="margin:0 0 0.55rem;font-size:0.98rem">
                Standing KPSC Equivalency Orders ({filteredStanding.length})
              </h3>
              {filteredStanding.length === 0 ? (
                <p style="margin:0;font-size:0.85rem;color:var(--muted)">
                  No standing orders match &ldquo;{eqQuery}&rdquo;.
                </p>
              ) : (
                <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(260px, 1fr));gap:0.65rem">
                  {filteredStanding.map((ord) => (
                    <article
                      key={ord.pdf_url}
                      data-standing-order-card="true"
                      style="padding:0.7rem 0.8rem;border:1px solid var(--border);border-radius:8px;background:var(--surface-alt);display:flex;flex-direction:column;gap:0.45rem"
                    >
                      <strong style="font-size:0.88rem;line-height:1.35">{ord.title}</strong>
                      <div style="margin-top:auto;display:flex;gap:0.45rem;flex-wrap:wrap">
                        <a
                          href={ord.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="btn btn-primary"
                          style="text-decoration:none;font-size:0.8rem;padding:0.3rem 0.65rem"
                        >
                          Open Official PDF ↗
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <div class="card">
              <h3 style="margin:0 0 0.55rem;font-size:0.98rem">
                Category-Wise Thulasi ViewEQ Lists ({filteredCategories.length})
              </h3>
              {filteredCategories.length === 0 ? (
                <p style="margin:0;font-size:0.85rem;color:var(--muted)">
                  No category ViewEQ records match &ldquo;{eqQuery}&rdquo;.
                </p>
              ) : (
                <div style="display:grid;gap:0.75rem">
                  {filteredCategories.map((cat) => {
                    const cleanQuals = cat.accepted_qualifications.filter(
                      (item) => item.length > 0 && item.length <= 180 && !item.startsWith("THIRUVANANTHAPURAM KERALA PUBLIC SERVICE"),
                    );
                    return (
                      <article
                        key={cat.category_no}
                        data-vieweq-category-card="true"
                        style="padding:0.75rem 0.85rem;border:1px solid var(--border);border-radius:9px;background:var(--surface-alt);display:flex;flex-direction:column;gap:0.45rem"
                      >
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:0.5rem">
                          <div>
                            <span class="badge badge-accent" style="margin-right:0.45rem">
                              Cat {cat.category_no}
                            </span>
                            <strong style="font-size:0.92rem">{cat.post_title}</strong>
                          </div>
                          <a
                            href={cat.equivalency_pdf_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            class="btn"
                            style="text-decoration:none;font-size:0.8rem;padding:0.28rem 0.6rem"
                          >
                            Official ViewEQ PDF ↗
                          </a>
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:0.35rem">
                          {cleanQuals.map((qual) => (
                            <span
                              key={qual}
                              class="badge"
                              style="font-size:0.77rem;font-weight:500;white-space:normal;text-align:left"
                            >
                              {qual}
                            </span>
                          ))}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </section>
  );
}
