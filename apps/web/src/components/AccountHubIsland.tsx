import { useEffect, useMemo, useState } from "preact/hooks";
import { exportTextFile } from "../lib/exportFile.ts";
import type { ExamCalendarDocument } from "@kpsc/core/calendar-ics";
import {
  buildPersonalEligibleIcs,
  computeKpscAgeOnJan1,
  evaluateCycleEligibility,
  evaluateEntryEligibility,
  evaluateExamTargetEligibility,
  SPECIAL_CREDENTIAL_OPTIONS,
  syncProfileTargetExams,
} from "@kpsc/core/eligibility";
import {
  computeHonestReadiness,
  type ExamReadinessTargetMeta,
} from "@kpsc/core/readiness";
import { generateUserAlerts } from "@kpsc/core/alerts";
import {
  createDefaultAlertPreferences,
  createDefaultCandidateProfile,
  mergeStudyEngineStates,
  type AlertPreferences,
  type CandidateEducation,
  type CandidateGender,
  type CandidateProfile,
  type CandidateQuotaCategory,
  type StudyEngineState,
} from "@kpsc/core/study-state";
import {
  clearStoredSessionToken,
  getAuthHeaders,
  loadStudyState,
  pullAndMergeCloudStudyState,
  resolveApiBase,
  saveStudyState,
  setStoredSessionToken,
} from "../lib/studyEngine.ts";
import {
  exportUnifiedBackupJson,
  loadUnifiedProgress,
  restoreUnifiedBackupJson,
} from "../lib/unifiedProgress.ts";
import {
  TARGET_EXAM_EVENT,
  readPreferredTargetExamId,
} from "../lib/targetExamBus.ts";

interface Props {
  exams: ExamReadinessTargetMeta[];
  calendar?: ExamCalendarDocument;
  apiBase?: string;
}

const EMPTY_CALENDAR: ExamCalendarDocument = {
  curated_at: "",
  official_portal_url: "https://www.keralapsc.gov.in/examinations",
  official_notifications_url: "https://www.keralapsc.gov.in/notifications",
  entries: [],
  expected_cycles: [],
};

interface AuthSessionUser {
  user_id: string;
  handle: string;
  display_name?: string;
  role: string;
}

function downloadTextFile(filename: string, content: string, mime: string) {
  void exportTextFile(filename, content, mime);
}

export default function AccountHubIsland({ exams, calendar: initialCalendar, apiBase = "" }: Props) {
  const effectiveApiBase = useMemo(() => resolveApiBase(apiBase || undefined), [apiBase]);
  const [calendar, setCalendar] = useState<ExamCalendarDocument>(initialCalendar ?? EMPTY_CALENDAR);
  const [activeTab, setActiveTab] = useState<"readiness" | "profile" | "alerts" | "auth">("readiness");
  const [studyState, setStudyState] = useState<StudyEngineState>(() => loadStudyState());
  const [profile, setProfile] = useState<CandidateProfile>(() =>
    syncProfileTargetExams(
      {
        ...createDefaultCandidateProfile(),
        ...(loadStudyState().candidate_profile ?? {}),
      },
      exams,
      calendar,
    ),
  );
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>(() => ({
    ...createDefaultAlertPreferences(),
    ...(loadStudyState().alert_preferences ?? {}),
  }));
  const [selectedExamId, setSelectedExamId] = useState<string>(() => {
    const validIds = exams.map((e) => e.exam_id);
    const preferred = readPreferredTargetExamId(validIds);
    if (preferred) return preferred;
    const fromProfile = loadStudyState().candidate_profile?.target_exams?.[0];
    if (fromProfile && validIds.includes(fromProfile)) return fromProfile;
    if (validIds.includes("degree-prelims")) return "degree-prelims";
    return exams[0]?.exam_id ?? "degree-prelims";
  });
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [dobError, setDobError] = useState<string | null>(null);

  function validateDobInput(dob: string | null): string | null {
    if (!dob || !dob.trim()) return null;
    const trimmed = dob.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return "Enter a valid Date of Birth (YYYY-MM-DD).";
    }
    const [yStr, mStr, dStr] = trimmed.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    const d = Number(dStr);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getUTCFullYear() !== y ||
      parsed.getUTCMonth() !== m - 1 ||
      parsed.getUTCDate() !== d
    ) {
      return "Date of Birth is not a valid calendar date.";
    }
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    if (parsed.getTime() > todayUtc) {
      return "Date of Birth cannot be in the future.";
    }
    const refAge = computeKpscAgeOnJan1(trimmed, now.getUTCFullYear());
    if (refAge !== null && refAge < 14) {
      return "Please enter a realistic Date of Birth (KPSC candidates must be at least 14+ years old).";
    }
    if (refAge !== null && refAge > 80) {
      return "Date of Birth appears too far in the past (over 80 years). Please verify the year.";
    }
    return null;
  }

  // Cloud auth state
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register" | "recover">("login");
  const [handleInput, setHandleInput] = useState("");
  const [passInput, setPassInput] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>("default");
  const [sm2CardCount, setSm2CardCount] = useState<number>(0);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!initialCalendar) {
      fetch("/data/exam-calendar.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((doc: ExamCalendarDocument | null) => {
          if (!active || !doc) return;
          setCalendar(doc);
          setProfile((prev) => syncProfileTargetExams(prev, exams, doc));
        })
        .catch(() => {});
    }
    const validIds = exams.map((e) => e.exam_id);
    const syncPreferredExam = () => {
      const preferred = readPreferredTargetExamId(validIds);
      if (preferred) setSelectedExamId(preferred);
    };
    syncPreferredExam();
    if (typeof window !== "undefined") {
      window.addEventListener("storage", syncPreferredExam);
      window.addEventListener(TARGET_EXAM_EVENT, syncPreferredExam);
    }
    loadUnifiedProgress().then((bundle) => {
      if (!active) return;
      const loaded = bundle.studyState;
      setStudyState(loaded);
      const preferred =
        readPreferredTargetExamId(validIds) ??
        (loaded.profile?.exam_id && validIds.includes(loaded.profile.exam_id) ? loaded.profile.exam_id : null);
      if (preferred) {
        setSelectedExamId(preferred);
      }
      if (loaded.candidate_profile) {
        setProfile(
          syncProfileTargetExams(
            { ...createDefaultCandidateProfile(), ...loaded.candidate_profile },
            exams,
            calendar,
          ),
        );
      }
      if (loaded.alert_preferences) {
        setAlertPrefs({ ...createDefaultAlertPreferences(), ...loaded.alert_preferences });
      }
      const sm2States = bundle.sm2Snapshot?.sm2_states;
      setSm2CardCount(sm2States && typeof sm2States === "object" ? Object.keys(sm2States).length : 0);
    });
    if (typeof window !== "undefined") {
      if ("Notification" in window) {
        setNotifPermission(window.Notification.permission);
      }
      const hash = window.location.hash.replace("#", "");
      if (hash === "profile" || hash === "alerts" || hash === "auth" || hash === "readiness") {
        setActiveTab(hash);
      }
    }
    // Check existing cloud session quietly and pull latest cloud state
    fetch(`${effectiveApiBase}/api/auth/me`, {
      credentials: "include",
      headers: getAuthHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.authenticated && data?.user) {
          setAuthUser(data.user as AuthSessionUser);
          pullAndMergeCloudStudyState(effectiveApiBase || undefined).then((res) => {
            if (!active || !res.synced) return;
            setStudyState(res.state);
            if (res.state.candidate_profile) {
              setProfile(
                syncProfileTargetExams(
                  { ...createDefaultCandidateProfile(), ...res.state.candidate_profile },
                  exams,
                  calendar,
                ),
              );
            }
            if (res.state.alert_preferences) {
              setAlertPrefs({ ...createDefaultAlertPreferences(), ...res.state.alert_preferences });
            }
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", syncPreferredExam);
        window.removeEventListener(TARGET_EXAM_EVENT, syncPreferredExam);
      }
    };
  }, [effectiveApiBase]);

  function persistState(nextState: StudyEngineState, notice?: string) {
    saveStudyState(nextState);
    setStudyState(nextState);
    if (notice) {
      setSaveNotice(notice);
      setTimeout(() => setSaveNotice(null), 3500);
    }
    if (authUser) {
      syncToCloud(nextState);
    }
  }

  async function syncToCloud(stateToSync: StudyEngineState) {
    try {
      setSyncStatus("Syncing to cloud...");
      const res = await fetch(`${effectiveApiBase}/api/sync/study-state`, {
        method: "POST",
        credentials: "include",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ state: stateToSync }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.state) {
          const merged = mergeStudyEngineStates(stateToSync, data.state as StudyEngineState);
          saveStudyState(merged);
          setStudyState(merged);
          if (merged.candidate_profile) {
            setProfile(
              syncProfileTargetExams(
                { ...createDefaultCandidateProfile(), ...merged.candidate_profile },
                exams,
                calendar,
              ),
            );
          }
          if (merged.alert_preferences) {
            setAlertPrefs({ ...createDefaultAlertPreferences(), ...merged.alert_preferences });
          }
        }
        setSyncStatus(`Synced at ${new Date().toLocaleTimeString()}`);
      } else {
        setSyncStatus("Local saved (cloud sync unavailable)");
      }
    } catch {
      setSyncStatus("Local saved (offline)");
    }
  }

  function handleSaveProfile(ev: Event) {
    ev.preventDefault();
    const validationErr = validateDobInput(profile.date_of_birth ?? null);
    if (validationErr) {
      setDobError(validationErr);
      setSaveNotice(null);
      return;
    }
    setDobError(null);
    const synced = syncProfileTargetExams(profile, exams, calendar);
    const updatedProfile: CandidateProfile = {
      ...synced,
      updated_at: new Date().toISOString(),
    };
    const nextState: StudyEngineState = {
      ...studyState,
      candidate_profile: updatedProfile,
      selected_exams: updatedProfile.target_exams,
      profile: {
        ...studyState.profile,
        exam_id: updatedProfile.target_exams[0] ?? studyState.profile.exam_id,
        updated_at: new Date().toISOString(),
      },
    };
    setProfile(updatedProfile);
    persistState(nextState, "Qualifications & eligibility profile saved.");
  }

  function handleSaveAlerts(nextPrefs: AlertPreferences) {
    const updated: AlertPreferences = { ...nextPrefs, updated_at: new Date().toISOString() };
    setAlertPrefs(updated);
    const nextState: StudyEngineState = {
      ...studyState,
      alert_preferences: updated,
    };
    persistState(nextState, "Alert preferences updated.");
    if (authUser) {
      const days: number[] = [];
      if (updated.deadline_7d) days.push(7);
      if (updated.deadline_3d) days.push(3);
      if (updated.deadline_1d) days.push(1);
      fetch(`${effectiveApiBase}/api/alerts/subscribe`, {
        method: "POST",
        credentials: "include",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          browser_notifications: updated.browser_notifications,
          email_digest: Boolean(updated.email_digest),
          email: updated.email_digest ?? null,
          deadline_days_before: days.length > 0 ? days : [7, 3, 1],
        }),
      })
        .then((r) => {
          if (!r.ok) setSyncStatus("Alert prefs saved locally (cloud subscribe unavailable)");
        })
        .catch(() => {
          setSyncStatus("Alert prefs saved locally (offline)");
        });
    }
  }

  function dismissAlert(alertId: string) {
    const prev = studyState.dismissed_alert_ids ?? [];
    if (prev.includes(alertId)) return;
    persistState({
      ...studyState,
      dismissed_alert_ids: [...prev, alertId],
    });
  }

  function restoreDismissedAlerts() {
    persistState({
      ...studyState,
      dismissed_alert_ids: [],
    }, "Restored all dismissed alerts.");
  }

  async function requestBrowserNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setSaveNotice("Browser notifications are not supported on this device.");
      return;
    }
    const perm = await window.Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === "granted") {
      handleSaveAlerts({ ...alertPrefs, browser_notifications: true });
      new window.Notification("KPSC Self-Study Alerts Active", {
        body: "You will be notified about eligible deadlines and readiness gaps.",
        icon: "/icon-192.png",
      });
    }
  }

  async function handleAuthSubmit(ev: Event) {
    ev.preventDefault();
    setAuthMessage(null);
    setIssuedRecoveryCode(null);
    const endpoint =
      authMode === "register"
        ? "/api/auth/register"
        : authMode === "recover"
          ? "/api/auth/recover"
          : "/api/auth/login";

    const payload =
      authMode === "recover"
        ? { handle: handleInput.trim(), recovery_code: recoveryInput.trim(), new_passphrase: passInput }
        : { handle: handleInput.trim(), passphrase: passInput };

    try {
      const res = await fetch(`${effectiveApiBase}${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthMessage(data?.reason || data?.error || "Authentication failed.");
        return;
      }
      if (data?.session_token) {
        setStoredSessionToken(String(data.session_token));
      }
      if (data?.user) {
        setAuthUser(data.user as AuthSessionUser);
      }
      if (data?.recovery_code) {
        setIssuedRecoveryCode(String(data.recovery_code));
      }
      setAuthMessage(
        authMode === "register"
          ? "Account created & signed in. Save your recovery code below!"
          : "Signed in! Syncing your study state across Web & Android APK...",
      );
      setPassInput("");
      await syncToCloud(loadStudyState());
    } catch {
      setAuthMessage("Could not reach Cloud Sync API (working in offline local mode).");
    }
  }

  async function handleExportUnifiedBackup() {
    try {
      saveStudyState(effectiveState);
      const { json, bundle } = await exportUnifiedBackupJson();
      const cardCount = bundle.sm2Snapshot?.sm2_states
        ? Object.keys(bundle.sm2Snapshot.sm2_states).length
        : 0;
      setSm2CardCount(cardCount);
      downloadTextFile(
        `kpsc-unified-backup-${new Date().toISOString().slice(0, 10)}.json`,
        json,
        "application/json",
      );
      setBackupMessage(
        `Exported unified backup (${bundle.studyState.error_log.length} mistakes · ${cardCount} SM-2 flashcards).`,
      );
    } catch {
      setBackupMessage("Could not export backup. Please try again.");
    }
  }

  async function handleImportUnifiedBackupFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const res = await restoreUnifiedBackupJson(raw);
      if (!res.ok) {
        setBackupMessage(`Restore failed: ${res.error}`);
        return;
      }
      if (res.state.candidate_profile) {
        setProfile(
          syncProfileTargetExams(
            { ...createDefaultCandidateProfile(), ...res.state.candidate_profile },
            exams,
            calendar,
          ),
        );
      }
      if (res.state.alert_preferences) {
        setAlertPrefs({ ...createDefaultAlertPreferences(), ...res.state.alert_preferences });
      }
      const restoredCards = res.sm2Snapshot?.sm2_states
        ? Object.keys(res.sm2Snapshot.sm2_states).length
        : sm2CardCount;
      setSm2CardCount(restoredCards);
      persistState(
        res.state,
        `Unified backup restored (${res.state.error_log.length} mistakes · ${restoredCards} SM-2 flashcards).`,
      );
      setBackupMessage(
        `Restored ${res.state.error_log.length} mistakes and ${restoredCards} SM-2 flashcards from ${file.name}.`,
      );
    } catch {
      setBackupMessage("Restore failed: could not read the selected JSON file.");
    } finally {
      input.value = "";
    }
  }

  async function handleLogout() {
    try {
      await fetch(`${effectiveApiBase}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: getAuthHeaders(),
      });
    } catch {}
    clearStoredSessionToken();
    setAuthUser(null);
    setSyncStatus(null);
    setAuthMessage("Signed out. Your local study progress remains saved on this device.");
  }

  const effectiveState = useMemo<StudyEngineState>(
    () => ({
      ...studyState,
      candidate_profile: profile,
      alert_preferences: alertPrefs,
    }),
    [studyState, profile, alertPrefs],
  );

  const readinessMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeHonestReadiness>>();
    for (const ex of exams) {
      map.set(ex.exam_id, computeHonestReadiness(effectiveState, ex));
    }
    return map;
  }, [effectiveState, exams]);

  const activeReadiness =
    readinessMap.get(selectedExamId) ?? readinessMap.values().next().value;

  const targetReports = useMemo(
    () =>
      (profile.target_exams.length > 0 ? profile.target_exams : [selectedExamId])
        .map((id) => readinessMap.get(id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [profile.target_exams, selectedExamId, readinessMap],
  );

  const alerts = useMemo(
    () => generateUserAlerts(effectiveState, calendar, targetReports),
    [effectiveState, calendar, targetReports],
  );
  const activeAlerts = alerts.filter((a) => !a.dismissed);
  const dismissedCount = alerts.length - activeAlerts.length;

  const entryEligibility = useMemo(
    () => calendar.entries.map((entry) => ({ entry, res: evaluateEntryEligibility(entry, profile) })),
    [calendar.entries, profile],
  );
  const cycleEligibility = useMemo(
    () => (calendar.expected_cycles ?? []).map((cycle) => ({ cycle, res: evaluateCycleEligibility(cycle, profile) })),
    [calendar.expected_cycles, profile],
  );

  const eligibleActiveCount = entryEligibility.filter((x) => x.res.status === "eligible").length;
  const checkActiveCount = entryEligibility.filter((x) => x.res.status === "check_criteria").length;
  const eligibleCycleCount = cycleEligibility.filter((x) => x.res.status === "eligible").length;

  const age2026 = computeKpscAgeOnJan1(profile.date_of_birth, 2026);
  const age2027 = computeKpscAgeOnJan1(profile.date_of_birth, 2027);

  const examTargetEligibility = useMemo(
    () =>
      exams.map((ex) => ({
        exam: ex,
        res: evaluateExamTargetEligibility(ex, calendar, profile),
      })),
    [exams, calendar, profile],
  );
  const eligibleTargetExams = useMemo(
    () => examTargetEligibility.filter((x) => x.res.status !== "not_eligible"),
    [examTargetEligibility],
  );
  const ineligibleTargetExams = useMemo(
    () => examTargetEligibility.filter((x) => x.res.status === "not_eligible"),
    [examTargetEligibility],
  );

  function updateEligibilityCriteria(patch: Partial<CandidateProfile>) {
    setProfile((prev) =>
      syncProfileTargetExams({ ...prev, ...patch }, exams, calendar, { forceAuto: true }),
    );
  }

  function toggleCredential(credId: string) {
    const has = profile.special_credentials.includes(credId);
    updateEligibilityCriteria({
      special_credentials: has
        ? profile.special_credentials.filter((c) => c !== credId)
        : [...profile.special_credentials, credId],
    });
  }

  function toggleTargetExam(examId: string) {
    const eligibleIds = eligibleTargetExams.map((x) => x.exam.exam_id);
    if (!eligibleIds.includes(examId)) return;
    const has = profile.target_exams.includes(examId);
    const next = has
      ? profile.target_exams.filter((id) => id !== examId)
      : eligibleIds.filter((id) => profile.target_exams.includes(id) || id === examId);
    const finalTargetExams = next.length > 0 ? next : [examId];
    setProfile({
      ...profile,
      target_exams: finalTargetExams,
      target_exams_mode:
        finalTargetExams.length === eligibleIds.length ? "auto_eligible" : "custom",
    });
  }

  function selectAllEligibleTargetExams() {
    setProfile((prev) => syncProfileTargetExams(prev, exams, calendar, { forceAuto: true }));
  }

  return (
    <section aria-label="KPSC Account & Readiness Hub" data-account-hub="true">
      {/* Top Status Strip */}
      <div
        class="card"
        style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.65rem;border-left:4px solid var(--accent)"
      >
        <div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center">
          <span class="badge badge-ok">
            {authUser ? `Signed in: @${authUser.handle}` : "Local Offline Mode (Sign in to Cloud Sync)"}
          </span>
          <span class="badge badge-accent">
            Quota: {profile.quota_category === "general" ? "General / Direct" : profile.quota_category.toUpperCase()}
          </span>
          {age2027 !== null && !validateDobInput(profile.date_of_birth ?? null) && (
            <span class="badge" data-kpsc-age-2027="true">
              KPSC Age (Jan 1, 2027): {age2027} yrs{age2026 !== null ? ` · 2026: ${age2026}` : ""}
            </span>
          )}
          <span class={activeAlerts.some((a) => a.severity === "urgent") ? "badge badge-pending" : "badge"}>
            🔔 {activeAlerts.length} Active Alert{activeAlerts.length === 1 ? "" : "s"}
          </span>
        </div>
        {syncStatus && <span style="font-size:0.82rem;color:var(--muted)">{syncStatus}</span>}
      </div>

      {saveNotice && (
        <div
          class="card"
          role="status"
          style="background:var(--ok-bg, rgba(22,163,74,0.12));border-color:#16a34a;padding:0.65rem 0.95rem;font-weight:600"
        >
          ✓ {saveNotice}
        </div>
      )}

      {/* Primary Tabs */}
      <div
        role="tablist"
        aria-label="Account Hub Sections"
        style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-bottom:0.85rem"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "readiness"}
          data-account-tab="readiness"
          class={activeTab === "readiness" ? "btn btn-primary" : "btn"}
          onClick={() => setActiveTab("readiness")}
        >
          Honest Readiness Score
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "profile"}
          data-account-tab="profile"
          class={activeTab === "profile" ? "btn btn-primary" : "btn"}
          onClick={() => setActiveTab("profile")}
        >
          Qualifications &amp; Eligibility ({eligibleActiveCount + checkActiveCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "alerts"}
          data-account-tab="alerts"
          class={activeTab === "alerts" ? "btn btn-primary" : "btn"}
          onClick={() => setActiveTab("alerts")}
        >
          Automated Alerts ({activeAlerts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "auth"}
          data-account-tab="auth"
          class={activeTab === "auth" ? "btn btn-primary" : "btn"}
          onClick={() => setActiveTab("auth")}
        >
          Account &amp; Cloud Sync
        </button>
      </div>

      {/* TAB 1: HONEST READINESS SCORE */}
      {activeTab === "readiness" && activeReadiness && (
        <div data-readiness-panel="true" style="display:flex;flex-direction:column;gap:0.85rem">
          <div class="card">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.6rem;margin-bottom:0.75rem">
              <div>
                <h2 style="margin:0;font-size:1.15rem">Honest Exam Readiness Score</h2>
                <p style="margin:0.2rem 0 0;font-size:0.86rem;color:var(--muted)">
                  Anti-vanity 5-factor score using KPSC -1/3 negative marking, timed mock stamina, Mistake Vault backlog, and 14-day retention decay.
                </p>
              </div>
              <select
                aria-label="Select exam for readiness score"
                value={selectedExamId}
                onChange={(ev) => setSelectedExamId((ev.target as HTMLSelectElement).value)}
              >
                {exams.map((ex) => (
                  <option value={ex.exam_id} key={ex.exam_id}>
                    {ex.title_en}
                  </option>
                ))}
              </select>
            </div>

            {/* Score Hero */}
            <div
              style="display:grid;grid-template-columns:repeat(auto-fit, minmax(220px, 1fr));gap:0.85rem;align-items:stretch"
            >
              <div
                style="padding:1rem;border-radius:10px;border:1px solid var(--border);display:flex;flex-direction:column;justify-content:center;gap:0.35rem"
              >
                <div style="font-size:0.82rem;color:var(--muted);text-transform:uppercase;letter-spacing:0.04em">
                  Honest Score ({activeReadiness.exam_title})
                </div>
                <div style="display:flex;align-items:baseline;gap:0.5rem">
                  <span
                    data-readiness-score="true"
                    style="font-size:2.4rem;font-weight:800;line-height:1"
                  >
                    {activeReadiness.score}
                  </span>
                  <span style="font-size:1rem;color:var(--muted)">/ 100</span>
                  <span
                    class={
                      activeReadiness.score >= 75
                        ? "badge badge-ok"
                        : activeReadiness.score >= 60
                          ? "badge badge-accent"
                          : "badge badge-pending"
                    }
                  >
                    {activeReadiness.band_label}
                  </span>
                </div>
                <div style="font-size:0.84rem;color:var(--muted)">
                  Est. Net Score: <strong>{activeReadiness.estimated_net_score_100} / 100</strong> vs{" "}
                  <strong>~{activeReadiness.general_cutoff_benchmark}</strong> General cutoff (
                  <strong
                    style={
                      activeReadiness.cutoff_gap_marks >= 0
                        ? "color:#16a34a"
                        : "color:#d97706"
                    }
                  >
                    {activeReadiness.cutoff_gap_marks >= 0
                      ? `+${activeReadiness.cutoff_gap_marks} marks above`
                      : `${Math.abs(activeReadiness.cutoff_gap_marks)} marks short`}
                  </strong>
                  )
                </div>
              </div>

              {/* #1 Bottleneck Action Card */}
              <div
                style="padding:1rem;border-radius:10px;border:1px solid var(--border);border-left:4px solid #d97706;display:flex;flex-direction:column;justify-content:space-between;gap:0.5rem"
              >
                <div>
                  <div style="font-size:0.82rem;font-weight:700;color:#d97706;text-transform:uppercase">
                    #1 Bottleneck Holding Your Score Back
                  </div>
                  <p style="margin:0.35rem 0 0;font-size:0.9rem">{activeReadiness.bottleneck.summary}</p>
                </div>
                <div>
                  <a
                    href={activeReadiness.bottleneck.action_href}
                    class="btn btn-primary"
                    style="text-decoration:none;font-size:0.86rem"
                  >
                    {activeReadiness.bottleneck.action_label}
                  </a>
                </div>
              </div>
            </div>

            {activeReadiness.confidence_cap_applied && (
              <div
                data-confidence-cap="true"
                style="margin-top:0.85rem;padding:0.7rem 0.9rem;border-radius:8px;background:var(--warn-bg);color:var(--warn-text);border:1px solid var(--warn-border);font-size:0.86rem"
              >
                <strong>Honesty Cap Active:</strong> {activeReadiness.confidence_cap_reason}
              </div>
            )}

            {/* 5-Factor Breakdown */}
            <div style="margin-top:1rem;display:flex;flex-direction:column;gap:0.65rem">
              <h3 style="margin:0;font-size:0.98rem">5-Factor Transparent Breakdown</h3>
              {activeReadiness.factors.map((f) => (
                <div key={f.id} style="display:flex;flex-direction:column;gap:0.2rem">
                  <div style="display:flex;justify-content:space-between;font-size:0.86rem;gap:0.5rem;flex-wrap:wrap">
                    <strong>
                      {f.label} <span style="color:var(--muted);font-weight:400">({f.weight_pct}% weight)</span>
                    </strong>
                    <strong>{f.score_0_100} / 100</strong>
                  </div>
                  <div style="height:8px;background:var(--border);border-radius:999px;overflow:hidden">
                    <div
                      style={`height:100%;width:${f.score_0_100}%;background:${
                        f.score_0_100 >= 75 ? "#16a34a" : f.score_0_100 >= 45 ? "var(--accent)" : "#d97706"
                      };border-radius:999px`}
                    />
                  </div>
                  <div style="font-size:0.8rem;color:var(--muted)">{f.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: QUALIFICATIONS & ELIGIBILITY PROFILE */}
      {activeTab === "profile" && (
        <div data-profile-panel="true" style="display:flex;flex-direction:column;gap:0.85rem">
          <form class="card" noValidate onSubmit={handleSaveProfile} style="display:flex;flex-direction:column;gap:0.85rem">
            <div>
              <h2 style="margin:0;font-size:1.12rem">My Qualifications, Quota &amp; Eligibility Profile</h2>
              <p style="margin:0.2rem 0 0;font-size:0.86rem;color:var(--muted)">
                Used to automatically flag eligible KPSC posts, enforce KPSC Jan-1 age limits, check LGS non-graduate rules, and filter your Calendar &amp; Alerts.
              </p>
            </div>

            {dobError && (
              <div
                role="alert"
                data-dob-error="true"
                style="padding:0.55rem 0.75rem;border-radius:8px;border:1px solid var(--err-border);background:var(--err-bg);color:var(--err-text);font-size:0.86rem;font-weight:600"
              >
                ⚠️ {dobError}
              </div>
            )}

            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:0.75rem">
              <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.88rem">
                <strong>Date of Birth (KPSC Jan 1 Age Rule)</strong>
                <input
                  type="date"
                  data-profile-dob="true"
                  min="1946-01-01"
                  max={new Date().toISOString().slice(0, 10)}
                  value={profile.date_of_birth ?? ""}
                  onInput={(ev) => {
                    const nextDob = (ev.target as HTMLInputElement).value || null;
                    setDobError(validateDobInput(nextDob));
                    updateEligibilityCriteria({ date_of_birth: nextDob });
                  }}
                />
                {age2026 !== null && !validateDobInput(profile.date_of_birth ?? null) ? (
                  <span style="font-size:0.78rem;color:var(--muted)">
                    Age on Jan 1, 2026: <strong>{age2026}</strong> · Jan 1, 2027: <strong>{age2027}</strong>
                  </span>
                ) : profile.date_of_birth ? (
                  <span style="font-size:0.78rem;color:var(--err-text);font-weight:600">
                    {validateDobInput(profile.date_of_birth)}
                  </span>
                ) : null}
              </label>

              <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.88rem">
                <strong>Recruitment Quota Category</strong>
                <select
                  data-profile-quota="true"
                  value={profile.quota_category}
                  onChange={(ev) =>
                    updateEligibilityCriteria({
                      quota_category: (ev.target as HTMLSelectElement).value as CandidateQuotaCategory,
                    })
                  }
                >
                  <option value="general">General / Open Direct Only (No relaxation)</option>
                  <option value="obc">OBC / Ezhava / Muslim (+3 yrs upper age)</option>
                  <option value="sc_st">SC / ST (+5 yrs upper age)</option>
                  <option value="ex_servicemen">Ex-Servicemen</option>
                  <option value="differently_abled">Differently Abled (PwBD)</option>
                </select>
              </label>

              <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.88rem">
                <strong>Highest Education</strong>
                <select
                  data-profile-education="true"
                  value={profile.highest_education}
                  onChange={(ev) =>
                    updateEligibilityCriteria({
                      highest_education: (ev.target as HTMLSelectElement).value as CandidateEducation,
                    })
                  }
                >
                  <option value="sslc">SSLC / 10th Standard</option>
                  <option value="plus_two">Plus Two (HSE)</option>
                  <option value="diploma_iti">Diploma / ITI</option>
                  <option value="degree">Bachelor&apos;s Degree (Any)</option>
                  <option value="pg">Postgraduate (PG / MBA / M.Sc / etc.)</option>
                </select>
                {(profile.highest_education === "degree" || profile.highest_education === "pg") && (
                  <span style="font-size:0.78rem;color:#d97706">
                    Note: Graduates are eligible for Degree/Plus Two/LDC/VFA, but disqualified from general LGS.
                  </span>
                )}
              </label>

              <label style="display:flex;flex-direction:column;gap:0.25rem;font-size:0.88rem">
                <strong>Gender (Optional — for Male/Women-only posts)</strong>
                <select
                  value={profile.gender}
                  onChange={(ev) =>
                    updateEligibilityCriteria({
                      gender: (ev.target as HTMLSelectElement).value as CandidateGender,
                    })
                  }
                >
                  <option value="prefer_not_to_say">Prefer not to say</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
            </div>

            <div>
              <strong style="display:block;font-size:0.88rem;margin-bottom:0.35rem">
                Special Degrees, Licences &amp; Physical Criteria (Check all that apply)
              </strong>
              <div style="display:flex;flex-wrap:wrap;gap:0.5rem">
                {SPECIAL_CREDENTIAL_OPTIONS.map((cred) => (
                  <label
                    key={cred.id}
                    style="display:inline-flex;align-items:center;gap:0.35rem;padding:0.35rem 0.6rem;border:1px solid var(--border);border-radius:8px;font-size:0.83rem;cursor:pointer"
                  >
                    <input
                      type="checkbox"
                      checked={profile.special_credentials.includes(cred.id)}
                      onChange={() => toggleCredential(cred.id)}
                    />
                    <span>{cred.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.4rem;margin-bottom:0.35rem">
                <strong style="font-size:0.88rem">
                  Target Exams (All {eligibleTargetExams.length} eligible auto-included · {profile.target_exams.length} tracked in Readiness &amp; Alerts)
                </strong>
                {profile.target_exams.length < eligibleTargetExams.length && (
                  <button
                    type="button"
                    class="btn"
                    style="font-size:0.76rem;padding:0.2rem 0.55rem"
                    onClick={selectAllEligibleTargetExams}
                  >
                    Select All Eligible ({eligibleTargetExams.length})
                  </button>
                )}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:0.4rem">
                {eligibleTargetExams.map(({ exam: ex, res }) => {
                  const active = profile.target_exams.includes(ex.exam_id);
                  return (
                    <button
                      type="button"
                      key={ex.exam_id}
                      data-target-exam={ex.exam_id}
                      class={active ? "btn btn-primary" : "btn"}
                      style="font-size:0.8rem;padding:0.3rem 0.6rem"
                      title={res.reasons[0]}
                      onClick={() => toggleTargetExam(ex.exam_id)}
                    >
                      {active ? "✓ " : ""}{ex.title_en}
                    </button>
                  );
                })}
              </div>
              {ineligibleTargetExams.length > 0 && (
                <div style="margin-top:0.5rem;font-size:0.78rem;color:var(--muted)">
                  <span>Auto-excluded ({ineligibleTargetExams.length} ineligible for your profile): </span>
                  {ineligibleTargetExams.map(({ exam: ex, res }, idx) => (
                    <span key={ex.exam_id} title={res.reasons[0]}>
                      {idx > 0 ? " · " : ""}
                      {ex.title_en}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:0.55rem;align-items:center">
              <button type="submit" class="btn btn-primary" data-save-profile-btn="true">
                Save Profile &amp; Recalculate Eligibility
              </button>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  const ics = buildPersonalEligibleIcs(calendar.entries, profile);
                  downloadTextFile("my-eligible-kpsc-calendar.ics", ics, "text/calendar;charset=utf-8");
                }}
              >
                Export My Eligible Calendar (.ics with Alarms)
              </button>
              <a href="/calendar/" class="btn" style="text-decoration:none">
                Open Filtered Calendar →
              </a>
            </div>
          </form>

          {/* Live Eligibility Summary Matrix */}
          <div class="card" data-eligibility-summary="true">
            <h3 style="margin:0 0 0.5rem;font-size:1.02rem">
              Your Live KPSC Eligibility Matrix ({eligibleActiveCount} Active Eligible · {eligibleCycleCount} Recurring Cycles Eligible)
            </h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(260px, 1fr));gap:0.6rem">
              {cycleEligibility.map(({ cycle, res }) => (
                <div
                  key={cycle.cycle_id}
                  data-cycle-elig={res.status}
                  style={`padding:0.65rem 0.8rem;border-radius:8px;border:1px solid var(--border);border-left:4px solid ${
                    res.status === "eligible"
                      ? "#16a34a"
                      : res.status === "check_criteria"
                        ? "#d97706"
                        : "var(--muted)"
                  }`}
                >
                  <div style="display:flex;justify-content:space-between;gap:0.4rem;align-items:flex-start">
                    <strong style="font-size:0.88rem">{cycle.title.en}</strong>
                    <span
                      class={
                        res.status === "eligible"
                          ? "badge badge-ok"
                          : res.status === "check_criteria"
                            ? "badge badge-pending"
                            : "badge"
                      }
                      style="white-space:nowrap"
                    >
                      {res.status === "eligible"
                        ? "✓ Eligible"
                        : res.status === "check_criteria"
                          ? "⚠ Check"
                          : "✕ Ineligible"}
                    </span>
                  </div>
                  <div style="font-size:0.8rem;color:var(--muted);margin-top:0.25rem">
                    {res.reasons[0]}
                  </div>
                  {res.age_out_warning && (
                    <div style="font-size:0.78rem;color:#d97706;font-weight:600;margin-top:0.2rem">
                      ⏳ {res.age_out_warning}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUTOMATED ALERTS */}
      {activeTab === "alerts" && (
        <div data-alerts-panel="true" style="display:flex;flex-direction:column;gap:0.85rem">
          <div class="card" style="display:flex;flex-direction:column;gap:0.75rem">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem">
              <div>
                <h2 style="margin:0;font-size:1.12rem">Automated Alert Preferences</h2>
                <p style="margin:0.2rem 0 0;font-size:0.85rem;color:var(--muted)">
                  Automatically filters deadlines, OTR confirmation windows, recurring cycles, and readiness nudges to your profile.
                </p>
              </div>
              <button
                type="button"
                class="btn btn-primary"
                onClick={requestBrowserNotifications}
              >
                {notifPermission === "granted"
                  ? "🔔 Browser Alerts Enabled (Send Test)"
                  : "🔔 Enable Browser Alerts"}
              </button>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:0.55rem">
              {(
                [
                  ["deadline_7d", "7-Day Deadline Alerts"],
                  ["deadline_3d", "3-Day Deadline Alerts"],
                  ["deadline_1d", "Final-Day / Today Urgent Alerts"],
                  ["new_eligible_posts", "New Eligible Open Posts"],
                  ["expected_cycles", "Expected Recurring Cycles & Age-Out Watch"],
                  ["readiness_nudges", "Honest Readiness & Mistake Vault Nudges"],
                ] as Array<[keyof AlertPreferences, string]>
              ).map(([key, label]) => (
                <label
                  key={key}
                  style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.35rem 0.65rem;border:1px solid var(--border);border-radius:8px;font-size:0.84rem;cursor:pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(alertPrefs[key])}
                    onChange={(ev) =>
                      handleSaveAlerts({
                        ...alertPrefs,
                        [key]: (ev.target as HTMLInputElement).checked,
                      })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div class="card" style="display:flex;flex-direction:column;gap:0.65rem">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem">
              <h3 style="margin:0;font-size:1.02rem">Active Alerts Inbox ({activeAlerts.length})</h3>
              {dismissedCount > 0 && (
                <button type="button" class="btn" style="font-size:0.8rem" onClick={restoreDismissedAlerts}>
                  Restore {dismissedCount} Dismissed
                </button>
              )}
            </div>

            {activeAlerts.length === 0 ? (
              <p style="margin:0;color:var(--muted);font-size:0.88rem">
                No active alerts right now. You&apos;re all caught up!
              </p>
            ) : (
              activeAlerts.map((al) => (
                <article
                  key={al.alert_id}
                  data-alert-item="true"
                  style={`padding:0.75rem 0.9rem;border-radius:8px;border:1px solid var(--border);border-left:4px solid ${
                    al.severity === "urgent"
                      ? "#dc2626"
                      : al.severity === "warning"
                        ? "#d97706"
                        : "var(--accent)"
                  };display:flex;flex-direction:column;gap:0.35rem`}
                >
                  <div style="display:flex;justify-content:space-between;gap:0.5rem;align-items:flex-start;flex-wrap:wrap">
                    <strong style="font-size:0.94rem">{al.title}</strong>
                    <span
                      class={
                        al.severity === "urgent"
                          ? "badge badge-pending"
                          : al.severity === "warning"
                            ? "badge badge-accent"
                            : "badge"
                      }
                    >
                      {al.severity.toUpperCase()} · {al.category.replace("_", " ")}
                    </span>
                  </div>
                  <p style="margin:0;font-size:0.85rem;color:var(--muted)">{al.body}</p>
                  <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.2rem">
                    <a
                      href={al.action_href}
                      target={al.external ? "_blank" : undefined}
                      rel={al.external ? "noopener noreferrer" : undefined}
                      class="btn btn-primary"
                      style="text-decoration:none;font-size:0.82rem"
                    >
                      {al.action_label}
                    </a>
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.82rem"
                      onClick={() => dismissAlert(al.alert_id)}
                    >
                      Dismiss
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ACCOUNT & CLOUD SYNC */}
      {activeTab === "auth" && (
        <div data-auth-panel="true" style="display:flex;flex-direction:column;gap:0.85rem">
          <div class="card">
            <h2 style="margin:0 0 0.3rem;font-size:1.12rem">
              {authUser ? `Signed In as @${authUser.handle}` : "Optional Cloud Sync Account"}
            </h2>
            <p style="margin:0 0 0.85rem;font-size:0.86rem;color:var(--muted)">
              Everything works 100% offline in your browser without an account. Sign in with a handle + passphrase to sync your Qualifications, Readiness Score, Mistake Vault, and Flashcards across phone and desktop.
            </p>

            {authUser ? (
              <div style="display:flex;flex-wrap:wrap;gap:0.55rem">
                <button type="button" class="btn btn-primary" onClick={() => syncToCloud(effectiveState)}>
                  Sync Now
                </button>
                <button type="button" class="btn" onClick={handleLogout}>
                  Sign Out
                </button>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} style="display:flex;flex-direction:column;gap:0.65rem;max-width:440px">
                <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
                  <button
                    type="button"
                    class={authMode === "login" ? "btn btn-primary" : "btn"}
                    style="font-size:0.82rem"
                    onClick={() => setAuthMode("login")}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    class={authMode === "register" ? "btn btn-primary" : "btn"}
                    style="font-size:0.82rem"
                    onClick={() => setAuthMode("register")}
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    class={authMode === "recover" ? "btn btn-primary" : "btn"}
                    style="font-size:0.82rem"
                    onClick={() => setAuthMode("recover")}
                  >
                    Recover Account
                  </button>
                </div>

                <input
                  type="text"
                  required
                  placeholder="Handle (e.g. emil_kpsc)"
                  value={handleInput}
                  onInput={(ev) => setHandleInput((ev.target as HTMLInputElement).value)}
                />
                {authMode === "recover" && (
                  <input
                    type="text"
                    required
                    placeholder="Recovery Code"
                    value={recoveryInput}
                    onInput={(ev) => setRecoveryInput((ev.target as HTMLInputElement).value)}
                  />
                )}
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder={authMode === "recover" ? "New Passphrase (min 8 chars)" : "Passphrase (min 8 chars)"}
                  value={passInput}
                  onInput={(ev) => setPassInput((ev.target as HTMLInputElement).value)}
                />
                <button type="submit" class="btn btn-primary">
                  {authMode === "register"
                    ? "Create Cloud Account"
                    : authMode === "recover"
                      ? "Reset Passphrase & Sign In"
                      : "Sign In & Sync"}
                </button>
              </form>
            )}

            {authMessage && (
              <p style="margin:0.65rem 0 0;font-size:0.86rem;font-weight:600">{authMessage}</p>
            )}
            {issuedRecoveryCode && (
              <div style="margin-top:0.65rem;padding:0.65rem;border-radius:8px;background:var(--warn-bg);color:var(--warn-text)">
                <strong>Save Your Recovery Code:</strong> <code>{issuedRecoveryCode}</code>
              </div>
            )}
          </div>

          <div class="card" data-unified-backup-panel="true">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.45rem;margin-bottom:0.4rem">
              <h3 style="margin:0;font-size:1rem">Unified Local Backup &amp; Restore</h3>
              <span class="badge">
                {effectiveState.error_log.length} mistakes · {sm2CardCount} SM-2 flashcards
              </span>
            </div>
            <p style="margin:0 0 0.7rem;font-size:0.84rem;color:var(--muted)">
              Exports and restores one combined snapshot covering your Qualifications Profile, Readiness &amp; Mock History, Mistake Vault, and IndexedDB SM-2 Flashcards — fully compatible with{" "}
              <a href="/mistakes/">Mistake Vault</a> backups.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center">
              <button
                type="button"
                class="btn btn-primary"
                data-export-unified-backup="true"
                onClick={handleExportUnifiedBackup}
              >
                Export Unified Backup (.json)
              </button>
              <label class="btn" style="cursor:pointer;margin:0">
                Restore Backup (.json)
                <input
                  type="file"
                  accept="application/json,.json"
                  data-import-unified-backup="true"
                  onChange={handleImportUnifiedBackupFile}
                  style="display:none"
                />
              </label>
            </div>
            {backupMessage && (
              <p role="status" style="margin:0.6rem 0 0;font-size:0.84rem;font-weight:600">
                {backupMessage}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
