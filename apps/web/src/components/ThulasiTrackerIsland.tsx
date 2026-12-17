import { useEffect, useMemo, useState } from "preact/hooks";
import {
  canonicalCategoryKey,
  createEmptyThulasiStore,
  createThulasiApplication,
  DISPOSED_REASON_LABELS,
  FEED_ITEM_TYPE_LABELS,
  isDeadlineWithinDays,
  matchCategoryNumbers,
  matchFeedItemsToApplications,
  mergeSyncedThulasiApplications,
  normalizeCategoryNo,
  parseThulasiApplicationsPaste,
  THULASI_PORTAL_URL,
  THULASI_STATUS_META,
  transitionApplicationStatus,
  type DisposedReason,
  type KpscPublicFeedItem,
  type KpscPublicResultsFeed,
  type ThulasiApplication,
  type ThulasiApplicationStatus,
  type ThulasiResultAlert,
  type ThulasiTrackerStore,
} from "../../../../packages/core/src/thulasi-tracker.ts";

export interface CalendarLookupEntry {
  entry_id: string;
  exam_id: string;
  category_no: string;
  title_en: string;
  department: string;
  last_date: string | null;
  exam_date: string | null;
  window_type: string;
}

interface Props {
  calendarLookup: CalendarLookupEntry[];
  initialFeed: KpscPublicResultsFeed;
}

const STORAGE_KEY = "kpsc_thulasi_applications_v1";
const IDB_DB = "kpsc_self_study_db";
const IDB_STORE = "progress";
const IDB_MIRROR_KEY = "thulasi_applications_v1_mirror";

const SAMPLE_THULASI_PASTE = [
  "1\t227/2026\tPolice Constable (Trainee)\tPolice / Armed Police Battalion\t15/06/2026\t12/10/2026\t1045821\tAdmitted",
  "2\t503/2023\tLower Division Clerk (LDC)\tVarious Departments / Ernakulam\t20/12/2023\t27/07/2024\t1029384\tDisposed",
  "3\t041/2026\tAccountant / Accounts Clerk\tKerala State Co-op / Statewide\t05/04/2026\t18/09/2026\tConfirmation Pending",
].join("\n");

function loadStore(): ThulasiTrackerStore {
  if (typeof window === "undefined") return createEmptyThulasiStore();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyThulasiStore();
    const parsed = JSON.parse(raw) as Partial<ThulasiTrackerStore>;
    return {
      version: 1,
      applications: Array.isArray(parsed.applications) ? parsed.applications : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      seen_alert_keys: Array.isArray(parsed.seen_alert_keys) ? parsed.seen_alert_keys : [],
      last_checked_at: typeof parsed.last_checked_at === "string" ? parsed.last_checked_at : null,
    };
  } catch {
    return createEmptyThulasiStore();
  }
}

function persistStore(store: ThulasiTrackerStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
  try {
    if ("indexedDB" in window) {
      const req = window.indexedDB.open(IDB_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) return;
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put(store, IDB_MIRROR_KEY);
        } catch {
          // ignore
        }
      };
    }
  } catch {
    // ignore
  }
}

function sendBrowserNotifications(alerts: ThulasiResultAlert[]): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (window.Notification.permission !== "granted") return;
  for (const a of alerts.slice(0, 3)) {
    try {
      const n = new window.Notification(`KPSC ${FEED_ITEM_TYPE_LABELS[a.item_type]}: Cat. ${a.category_no}`, {
        body: `${a.post_name} — ${a.title}`,
        tag: a.dedup_key,
      });
      n.onclick = () => {
        window.open(a.url, "_blank", "noopener,noreferrer");
      };
    } catch {
      // ignore on restricted environments
    }
  }
}

interface FormState {
  editingId: string | null;
  category_no: string;
  post_name: string;
  department_or_district: string;
  application_date: string;
  exam_date: string;
  confirmation_window_start: string;
  confirmation_window_end: string;
  register_no: string;
  status: ThulasiApplicationStatus;
  disposed_reason: DisposedReason;
  disposed_note: string;
  exam_id: string;
}

const EMPTY_FORM: FormState = {
  editingId: null,
  category_no: "",
  post_name: "",
  department_or_district: "",
  application_date: "",
  exam_date: "",
  confirmation_window_start: "",
  confirmation_window_end: "",
  register_no: "",
  status: "applied_active",
  disposed_reason: "exam_completed",
  disposed_note: "",
  exam_id: "",
};

export default function ThulasiTrackerIsland({ calendarLookup, initialFeed }: Props) {
  const [store, setStore] = useState<ThulasiTrackerStore>(createEmptyThulasiStore);
  const [hydrated, setHydrated] = useState(false);
  const [feed, setFeed] = useState<KpscPublicResultsFeed>(initialFeed);
  const [checkingFeed, setCheckingFeed] = useState(false);
  const [feedMessage, setFeedMessage] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>("default");
  interface LocalDashboardExtras {
    profile?: {
      personal?: Record<string, string>;
      education?: Array<{
        qualification?: string;
        subject?: string | null;
        issuing_authority?: string | null;
        percentage?: string | null;
        passed_on?: string | null;
        classification?: string | null;
      }>;
      experience?: Array<{
        institution?: string;
        from?: string | null;
        to?: string | null;
        details?: string | null;
      }>;
    };
    marks?: Array<{
      category_no?: string | null;
      post_name?: string;
      exam_date?: string | null;
      register_no?: string | null;
      marks_scored?: string | null;
      marks_words?: string | null;
    }>;
    common_tests?: Array<{
      raw_title?: string;
      exam_date?: string | null;
      register_no?: string | null;
      exam_center?: string | null;
    }>;
    years_synced?: string[];
  }

  const [isLocalHost, setIsLocalHost] = useState(false);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const [localSyncStatus, setLocalSyncStatus] = useState<string | null>(null);
  const [localExtras, setLocalExtras] = useState<LocalDashboardExtras | null>(null);
  const [localExtrasTab, setLocalExtrasTab] = useState<"marks" | "education" | "experience" | "profile">("marks");

  // Views & Filters
  const [groupTab, setGroupTab] = useState<"active" | "disposed" | "all">("active");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deadlineFilter, setDeadlineFilter] = useState<"all" | "confirmation" | "exam">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Drawers / Forms
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [disposingId, setDisposingId] = useState<string | null>(null);
  const [disposeReasonInput, setDisposeReasonInput] = useState<DisposedReason>("exam_completed");
  const [disposeNoteInput, setDisposeNoteInput] = useState<string>("");

  useEffect(() => {
    const loaded = loadStore();
    // Run automatic match against initialFeed on mount
    const matched = matchFeedItemsToApplications(loaded, initialFeed.items ?? []);
    const nextStore: ThulasiTrackerStore = {
      ...loaded,
      applications: matched.applications,
      alerts: matched.all_alerts,
      seen_alert_keys: matched.seen_alert_keys,
      last_checked_at: new Date().toISOString(),
    };
    setStore(nextStore);
    persistStore(nextStore);
    setHydrated(true);
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPermission(window.Notification.permission);
    }
    if (matched.new_alerts.length > 0) {
      sendBrowserNotifications(matched.new_alerts);
    }
    const host = typeof window !== "undefined" ? window.location.hostname : "";
    const local = host === "localhost" || host === "127.0.0.1";
    setIsLocalHost(local);
    if (local) {
      void pullLocalThulasiSnapshot(true);
    } else {
      void pullCloudAccountBundle();
    }
  }, [initialFeed]);

  function updateStore(updater: (prev: ThulasiTrackerStore) => ThulasiTrackerStore) {
    setStore((prev) => {
      const next = updater(prev);
      persistStore(next);
      return next;
    });
  }

  function applyBundleExtras(bundle: {
    synced_at?: string;
    years_synced?: string[];
    applications?: ThulasiApplication[];
    marks?: LocalDashboardExtras["marks"];
    education?: NonNullable<LocalDashboardExtras["profile"]>["education"];
    experience?: NonNullable<LocalDashboardExtras["profile"]>["experience"];
    physique?: Record<string, string>;
  }) {
    setLocalExtras({
      years_synced: bundle.years_synced,
      marks: bundle.marks ?? [],
      profile: {
        education: bundle.education ?? [],
        experience: bundle.experience ?? [],
        personal: bundle.physique ?? {},
      },
    });
    const rows = Array.isArray(bundle.applications) ? bundle.applications : [];
    if (rows.length > 0) {
      const hints = calendarLookup.map((c) => ({ category_no: c.category_no, exam_id: c.exam_id }));
      updateStore((prev) => {
        const merged = mergeSyncedThulasiApplications(prev.applications, rows, hints);
        const matched = matchFeedItemsToApplications(
          { ...prev, applications: merged.applications },
          feed.items ?? [],
        );
        return {
          ...prev,
          applications: matched.applications,
          alerts: matched.all_alerts,
          seen_alert_keys: matched.seen_alert_keys,
          last_checked_at: new Date().toISOString(),
        };
      });
    }
  }

  async function pullCloudAccountBundle() {
    if (typeof window === "undefined") return;
    // 1. Check cached localStorage study-engine state first (instant on Web & Android)
    try {
      const cached = JSON.parse(window.localStorage.getItem("kpsc_study_engine_v1") || "{}") as {
        thulasi_sync_bundle?: Parameters<typeof applyBundleExtras>[0];
      };
      if (cached?.thulasi_sync_bundle) {
        applyBundleExtras(cached.thulasi_sync_bundle);
      }
    } catch {
      // ignore
    }
    // 2. Also fetch fresh state from Cloud Run API if signed in
    try {
      const apiBase = (window as unknown as { __KPSC_API_BASE__?: string }).__KPSC_API_BASE__
        || "https://kpsc-5aroq6nuza-el.a.run.app";
      const token = window.localStorage.getItem("kpsc_auth_token_v1") || "";
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`${apiBase}/api/sync/study-state`, {
        credentials: "include",
        headers,
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        state?: { thulasi_sync_bundle?: Parameters<typeof applyBundleExtras>[0] } | null;
      };
      if (data?.state?.thulasi_sync_bundle) {
        applyBundleExtras(data.state.thulasi_sync_bundle);
      }
    } catch {
      // Not signed in or offline
    }
  }

  async function pullLocalThulasiSnapshot(silent = false) {
    if (typeof window === "undefined") return;
    const host = window.location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return;
    if (!silent) {
      setSyncingLocal(true);
      setLocalSyncStatus(null);
    }
    try {
      const res = await fetch("/api/local/thulasi-sync", { cache: "no-store" });
      if (!res.ok) {
        if (!silent) setLocalSyncStatus("Local sync endpoint unavailable on this host.");
        return;
      }
      const data = (await res.json()) as {
        synced_at?: string | null;
        applications?: ThulasiApplication[];
        dashboard_extras?: LocalDashboardExtras | null;
      };
      if (data.dashboard_extras && typeof data.dashboard_extras === "object") {
        setLocalExtras(data.dashboard_extras);
      }
      const rows = Array.isArray(data.applications) ? data.applications : [];
      if (rows.length === 0) {
        if (!silent) {
          setLocalSyncStatus("No local snapshot yet — run `npm run thulasi:sync:local` in your terminal.");
        }
        return;
      }
      let added = 0;
      let updated = 0;
      const hints = calendarLookup.map((c) => ({ category_no: c.category_no, exam_id: c.exam_id }));
      updateStore((prev) => {
        const merged = mergeSyncedThulasiApplications(prev.applications, rows, hints);
        added = merged.added_count;
        updated = merged.updated_count;
        const matched = matchFeedItemsToApplications(
          { ...prev, applications: merged.applications },
          feed.items ?? [],
        );
        if (matched.new_alerts.length > 0) {
          sendBrowserNotifications(matched.new_alerts);
        }
        return {
          ...prev,
          applications: matched.applications,
          alerts: matched.all_alerts,
          seen_alert_keys: matched.seen_alert_keys,
          last_checked_at: new Date().toISOString(),
        };
      });
      if (!silent || added > 0 || updated > 0) {
        const stamp = data.synced_at ? new Date(data.synced_at).toLocaleString() : "just now";
        setLocalSyncStatus(
          `Synced local Thulasi snapshot (${added} added, ${updated} updated · snapshot ${stamp}).`,
        );
      }
    } catch {
      if (!silent) setLocalSyncStatus("Could not reach local sync API.");
    } finally {
      if (!silent) setSyncingLocal(false);
    }
  }

  async function checkPublicKpscFeeds() {
    setCheckingFeed(true);
    setFeedMessage(null);
    let latestItems: KpscPublicFeedItem[] = feed.items ?? [];
    let latestFeed: KpscPublicResultsFeed = feed;

    // Try server-side API first, fall back to static /data/kpsc-results-feed.json
    const urls = ["/api/thulasi/results-feed", "/data/kpsc-results-feed.json"];
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as Partial<KpscPublicResultsFeed>;
          if (Array.isArray(data.items) && data.items.length > 0) {
            latestItems = data.items;
            latestFeed = {
              version: 1,
              polled_at: data.polled_at ?? new Date().toISOString(),
              source: data.source ?? "keralapsc.gov.in",
              items: data.items,
            };
            setFeed(latestFeed);
            break;
          }
        }
      } catch {
        // try next source
      }
    }

    let newCount = 0;
    updateStore((prev) => {
      const matched = matchFeedItemsToApplications(prev, latestItems);
      newCount = matched.new_alerts.length;
      if (matched.new_alerts.length > 0) {
        sendBrowserNotifications(matched.new_alerts);
      }
      return {
        ...prev,
        applications: matched.applications,
        alerts: matched.all_alerts,
        seen_alert_keys: matched.seen_alert_keys,
        last_checked_at: new Date().toISOString(),
      };
    });

    setFeedMessage(
      newCount > 0
        ? `Found ${newCount} new official KPSC update(s) matching your tracked Category Numbers!`
        : `Checked ${latestItems.length} public KPSC feed items — all tracked applications are up to date.`,
    );
    setCheckingFeed(false);
  }

  async function requestBrowserNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setFeedMessage("Browser notifications are not supported in this browser.");
      return;
    }
    try {
      const perm = await window.Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === "granted") {
        setFeedMessage("Browser notifications enabled for matching KPSC Shortlists, Ranked Lists & Answer Keys.");
      }
    } catch {
      // ignore
    }
  }

  function handleCategoryLookupChange(rawVal: string) {
    const match = calendarLookup.find((e) => matchCategoryNumbers(e.category_no, rawVal));
    if (match) {
      setForm((prev) => ({
        ...prev,
        category_no: rawVal,
        post_name: prev.post_name || match.title_en,
        department_or_district: prev.department_or_district || match.department,
        exam_date: prev.exam_date || match.exam_date || "",
        confirmation_window_end:
          prev.confirmation_window_end || (match.window_type === "confirmation" ? (match.last_date ?? "") : ""),
        exam_id: match.exam_id,
      }));
    } else {
      setForm((prev) => ({ ...prev, category_no: rawVal }));
    }
  }

  function handleSaveForm(e: Event) {
    e.preventDefault();
    if (!form.category_no.trim() || !form.post_name.trim()) return;
    const now = new Date().toISOString();

    if (form.editingId) {
      updateStore((prev) => {
        const nextApps = prev.applications.map((app) => {
          if (app.application_id !== form.editingId) return app;
          let updated: ThulasiApplication = {
            ...app,
            category_no: normalizeCategoryNo(form.category_no),
            post_name: form.post_name.trim(),
            department_or_district: form.department_or_district.trim() || "Kerala PSC / Statewide",
            application_date: form.application_date || null,
            exam_date: form.exam_date || null,
            confirmation_window_start: form.confirmation_window_start || null,
            confirmation_window_end: form.confirmation_window_end || null,
            register_no: form.register_no.trim() || null,
            exam_id: form.exam_id || app.exam_id,
            updated_at: now,
          };
          const trans = transitionApplicationStatus(updated, {
            toStatus: form.status,
            source: "manual",
            disposedReason: form.status === "disposed" ? form.disposed_reason : null,
            disposedNote: form.status === "disposed" ? form.disposed_note.trim() || null : null,
            note:
              form.status === "disposed" && form.disposed_note.trim()
                ? form.disposed_note.trim()
                : `Updated to ${THULASI_STATUS_META[form.status].label}`,
            nowIso: now,
          });
          return trans.application;
        });
        const matched = matchFeedItemsToApplications({ ...prev, applications: nextApps }, feed.items ?? [], now);
        return {
          ...prev,
          applications: matched.applications,
          alerts: matched.all_alerts,
          seen_alert_keys: matched.seen_alert_keys,
        };
      });
    } else {
      const matchedCal = calendarLookup.find((c) => matchCategoryNumbers(c.category_no, form.category_no));
      const created = createThulasiApplication({
        category_no: form.category_no,
        post_name: form.post_name,
        department_or_district: form.department_or_district,
        application_date: form.application_date || null,
        exam_date: form.exam_date || null,
        confirmation_window_start: form.confirmation_window_start || null,
        confirmation_window_end: form.confirmation_window_end || null,
        register_no: form.register_no || null,
        status: form.status,
        disposed_reason: form.status === "disposed" ? form.disposed_reason : null,
        disposed_note: form.status === "disposed" ? form.disposed_note : null,
        exam_id: form.exam_id || matchedCal?.exam_id || null,
        source: "manual",
        nowIso: now,
      });
      updateStore((prev) => {
        const nextStore = { ...prev, applications: [created, ...prev.applications] };
        const matched = matchFeedItemsToApplications(nextStore, feed.items ?? [], now);
        if (matched.new_alerts.length > 0) sendBrowserNotifications(matched.new_alerts);
        return {
          ...nextStore,
          applications: matched.applications,
          alerts: matched.all_alerts,
          seen_alert_keys: matched.seen_alert_keys,
        };
      });
    }

    setForm(EMPTY_FORM);
    setShowAddForm(false);
  }

  function startEdit(app: ThulasiApplication) {
    setForm({
      editingId: app.application_id,
      category_no: app.category_no,
      post_name: app.post_name,
      department_or_district: app.department_or_district,
      application_date: app.application_date ?? "",
      exam_date: app.exam_date ?? "",
      confirmation_window_start: app.confirmation_window_start ?? "",
      confirmation_window_end: app.confirmation_window_end ?? "",
      register_no: app.register_no ?? "",
      status: app.status,
      disposed_reason: app.disposed_reason ?? "exam_completed",
      disposed_note: app.disposed_note ?? "",
      exam_id: app.exam_id ?? "",
    });
    setShowAddForm(true);
    setShowPasteModal(false);
  }

  function handleQuickTransition(
    appId: string,
    toStatus: ThulasiApplicationStatus,
    extra?: { disposedReason?: DisposedReason; disposedNote?: string; note?: string },
  ) {
    const now = new Date().toISOString();
    updateStore((prev) => ({
      ...prev,
      applications: prev.applications.map((app) => {
        if (app.application_id !== appId) return app;
        return transitionApplicationStatus(app, {
          toStatus,
          source: "manual",
          disposedReason: extra?.disposedReason,
          disposedNote: extra?.disposedNote,
          note: extra?.note ?? `Moved to ${THULASI_STATUS_META[toStatus].label}`,
          nowIso: now,
        }).application;
      }),
    }));
  }

  function handleConfirmDisposedToResult(alert: ThulasiResultAlert) {
    const now = new Date().toISOString();
    updateStore((prev) => ({
      ...prev,
      applications: prev.applications.map((app) => {
        if (app.application_id !== alert.application_id) return app;
        return transitionApplicationStatus(app, {
          toStatus: "result_published",
          source: "feed_alert",
          resultStage: alert.item_type,
          resultUrl: alert.url,
          confirmOverwriteDisposed: true,
          note: `User confirmed update to Result Published (${FEED_ITEM_TYPE_LABELS[alert.item_type]})`,
          nowIso: now,
        }).application;
      }),
      alerts: prev.alerts.map((a) =>
        a.alert_id === alert.alert_id
          ? { ...a, read: true, requires_disposed_confirm: false, auto_applied: true }
          : a,
      ),
    }));
  }

  function handleDismissAlert(alertId: string) {
    updateStore((prev) => ({
      ...prev,
      alerts: prev.alerts.map((a) => (a.alert_id === alertId ? { ...a, read: true, dismissed: true } : a)),
    }));
  }

  function handleDeleteApp(appId: string) {
    updateStore((prev) => ({
      ...prev,
      applications: prev.applications.filter((a) => a.application_id !== appId),
    }));
  }

  const pastePreview = useMemo(() => parseThulasiApplicationsPaste(pasteText), [pasteText]);

  function handleImportPasted() {
    if (pastePreview.length === 0) return;
    const now = new Date().toISOString();
    updateStore((prev) => {
      const existingKeys = new Set(
        prev.applications.map((a) => `${canonicalCategoryKey(a.category_no)}::${a.post_name.toLowerCase()}`),
      );
      const fresh = pastePreview
        .filter((a) => !existingKeys.has(`${canonicalCategoryKey(a.category_no)}::${a.post_name.toLowerCase()}`))
        .map((a) => {
          const cal = calendarLookup.find((c) => matchCategoryNumbers(c.category_no, a.category_no));
          return cal ? { ...a, exam_id: cal.exam_id } : a;
        });
      const nextStore = { ...prev, applications: [...fresh, ...prev.applications] };
      const matched = matchFeedItemsToApplications(nextStore, feed.items ?? [], now);
      if (matched.new_alerts.length > 0) sendBrowserNotifications(matched.new_alerts);
      return {
        ...nextStore,
        applications: matched.applications,
        alerts: matched.all_alerts,
        seen_alert_keys: matched.seen_alert_keys,
      };
    });
    setPasteText("");
    setShowPasteModal(false);
    setFeedMessage(`Imported ${pastePreview.length} application(s) from Thulasi paste and checked official result feeds.`);
  }

  // Computed metrics
  const activeApps = useMemo(
    () => store.applications.filter((a) => THULASI_STATUS_META[a.status].group === "active"),
    [store.applications],
  );
  const disposedApps = useMemo(
    () => store.applications.filter((a) => THULASI_STATUS_META[a.status].group === "disposed"),
    [store.applications],
  );
  const visibleAlerts = useMemo(
    () => store.alerts.filter((a) => !a.dismissed),
    [store.alerts],
  );
  const upcomingDeadlinesCount = useMemo(
    () =>
      activeApps.filter(
        (a) =>
          isDeadlineWithinDays(a.confirmation_window_end, 30) ||
          isDeadlineWithinDays(a.exam_date, 30),
      ).length,
    [activeApps],
  );

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return store.applications.filter((app) => {
      const grp = THULASI_STATUS_META[app.status].group;
      if (groupTab === "active" && grp !== "active") return false;
      if (groupTab === "disposed" && grp !== "disposed") return false;
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (deadlineFilter === "confirmation" && !app.confirmation_window_end && app.status !== "confirmation_pending") {
        return false;
      }
      if (deadlineFilter === "exam" && !app.exam_date) return false;
      if (q) {
        const hay = `${app.category_no} ${app.post_name} ${app.department_or_district} ${app.register_no ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [store.applications, groupTab, statusFilter, deadlineFilter, searchQuery]);

  if (!hydrated) {
    return (
      <section class="card">
        <p style="margin:0;color:var(--muted);">Loading Thulasi Application Tracker…</p>
      </section>
    );
  }

  return (
    <div data-thulasi-tracker-root="true">
      {/* KPI Summary Strip */}
      <section class="card" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:0.55rem; padding:0.85rem;">
        <div class="subtopic-card" style="margin:0; text-align:center;">
          <div style="font-size:1.25rem; font-weight:800; color:var(--accent);">{activeApps.length}</div>
          <div style="font-size:0.78rem; color:var(--muted);">Active &amp; Admitted</div>
        </div>
        <div class="subtopic-card" style="margin:0; text-align:center;">
          <div style="font-size:1.25rem; font-weight:800; color:#92400e;">{upcomingDeadlinesCount}</div>
          <div style="font-size:0.78rem; color:var(--muted);">Upcoming (≤30d)</div>
        </div>
        <div class="subtopic-card" style="margin:0; text-align:center;">
          <div style="font-size:1.25rem; font-weight:800; color:#6b21a8;">
            {store.applications.filter((a) => a.status === "result_published").length}
          </div>
          <div style="font-size:0.78rem; color:var(--muted);">Result Published</div>
        </div>
        <div class="subtopic-card" style="margin:0; text-align:center;">
          <div style="font-size:1.25rem; font-weight:800; color:#991b1b;">{disposedApps.length}</div>
          <div style="font-size:0.78rem; color:var(--muted);">Disposed</div>
        </div>
        <div class="subtopic-card" style="margin:0; text-align:center;">
          <div style="font-size:1.25rem; font-weight:800; color:var(--accent);">{visibleAlerts.length}</div>
          <div style="font-size:0.78rem; color:var(--muted);">Result Alerts</div>
        </div>
      </section>

      {/* Automated KPSC Result & Update Notifications */}
      <section class="card" data-thulasi-alerts-panel="true" style="border-left:4px solid #6b21a8;">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.55rem;">
          <div>
            <strong style="font-size:0.98rem;">
              🔔 Automated KPSC Result &amp; Answer Key Alerts ({visibleAlerts.length})
            </strong>
            <div style="font-size:0.8rem; color:var(--muted);">
              Matches public keralapsc.gov.in Shortlists, Probability Lists, Ranked Lists &amp; Answer Keys against your Category Numbers (no Thulasi login/password ever stored).
            </div>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
            <button
              type="button"
              class="btn btn-primary"
              data-check-feeds-btn="true"
              disabled={checkingFeed}
              style="font-size:0.82rem; padding:0.35rem 0.7rem;"
              onClick={checkPublicKpscFeeds}
            >
              {checkingFeed ? "Checking KPSC Feeds…" : "🔄 Check Official KPSC Feeds"}
            </button>
            <button
              type="button"
              class="btn"
              style="font-size:0.82rem; padding:0.35rem 0.7rem;"
              onClick={requestBrowserNotifications}
            >
              {notifPermission === "granted" ? "✓ Push Alerts On" : "🔔 Enable Browser Alerts"}
            </button>
          </div>
        </div>

        {feedMessage && (
          <div style="font-size:0.83rem; padding:0.45rem 0.65rem; border-radius:6px; background:var(--ok-bg); color:var(--ok-text); border:1px solid var(--ok-border); margin-bottom:0.55rem;">
            {feedMessage}
          </div>
        )}

        {visibleAlerts.length === 0 ? (
          <p style="margin:0; font-size:0.86rem; color:var(--muted);">
            No active result alerts yet. Add or paste your Thulasi applications (e.g., Cat. <code>227/2026</code>, <code>503/2023</code>, <code>041/2026</code>) to automatically match published KPSC Shortlists, Ranked Lists, and Answer Keys.
          </p>
        ) : (
          <div style="display:grid; gap:0.5rem;">
            {visibleAlerts.map((alert) => (
              <div
                key={alert.alert_id}
                data-result-alert-item={alert.item_type}
                style="border:1px solid var(--border); border-radius:8px; padding:0.65rem 0.8rem; background:var(--surface);"
              >
                <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.4rem;">
                  <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.35rem;">
                    <span class="badge" style="background:#f3e8ff; color:#6b21a8; border-color:#d8b4fe;">
                      {FEED_ITEM_TYPE_LABELS[alert.item_type]}
                    </span>
                    <span class="badge badge-accent">Cat. {alert.category_no}</span>
                    <strong style="font-size:0.9rem;">{alert.post_name}</strong>
                  </div>
                  <span style="font-size:0.78rem; color:var(--muted);">Published {alert.published_at}</span>
                </div>
                <p style="margin:0.35rem 0 0.45rem; font-size:0.85rem; color:var(--text);">
                  {alert.title}
                </p>
                {alert.requires_disposed_confirm && (
                  <div
                    data-disposed-confirm-banner="true"
                    style="font-size:0.82rem; padding:0.45rem 0.65rem; border-radius:6px; background:var(--warn-bg); border:1px solid var(--warn-border); color:var(--warn-text); margin-bottom:0.45rem;"
                  >
                    This application is currently marked <strong>Disposed</strong>. Your manual note was preserved — confirm if you want to update status to <strong>Result Published</strong>:
                    <div style="margin-top:0.35rem; display:flex; gap:0.4rem; flex-wrap:wrap;">
                      <button
                        type="button"
                        class="btn btn-primary"
                        data-confirm-disposed-update="true"
                        style="font-size:0.78rem; padding:0.25rem 0.55rem;"
                        onClick={() => handleConfirmDisposedToResult(alert)}
                      >
                        ✓ Update to Result Published
                      </button>
                      <button
                        type="button"
                        class="btn"
                        style="font-size:0.78rem; padding:0.25rem 0.55rem;"
                        onClick={() => handleDismissAlert(alert.alert_id)}
                      >
                        Keep Disposed
                      </button>
                    </div>
                  </div>
                )}
                <div style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;">
                  <a
                    href={alert.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-primary"
                    style="font-size:0.8rem; padding:0.28rem 0.6rem; text-decoration:none;"
                  >
                    Open Official KPSC PDF / Page ↗
                  </a>
                  <button
                    type="button"
                    class="btn"
                    style="font-size:0.8rem; padding:0.28rem 0.6rem;"
                    onClick={() => handleDismissAlert(alert.alert_id)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Primary Action Toolbar */}
      <section class="card" style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center; justify-content:space-between;">
        <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
          <button
            type="button"
            class="btn btn-primary"
            data-open-add-form="true"
            onClick={() => {
              setForm(EMPTY_FORM);
              setShowAddForm((v) => !v);
              setShowPasteModal(false);
            }}
          >
            {showAddForm && !form.editingId ? "✕ Close Form" : "+ Add Application"}
          </button>
          <button
            type="button"
            class="btn"
            data-open-paste-import="true"
            onClick={() => {
              setShowPasteModal((v) => !v);
              setShowAddForm(false);
            }}
          >
            📋 Paste from Thulasi "My Applications"
          </button>
          {isLocalHost && (
            <button
              type="button"
              class="btn"
              data-sync-local-snapshot="true"
              disabled={syncingLocal}
              onClick={() => void pullLocalThulasiSnapshot(false)}
              title="Pull latest snapshot created by `npm run thulasi:sync:local` (localhost only)"
            >
              {syncingLocal ? "Syncing Local..." : "🔄 Sync Local Snapshot"}
            </button>
          )}
        </div>
        <a
          href={THULASI_PORTAL_URL}
          target="_blank"
          rel="noopener noreferrer"
          class="btn"
          style="text-decoration:none; font-weight:700;"
        >
          Open Official KPSC Thulasi Portal ↗
        </a>
        {isLocalHost && localSyncStatus && (
          <div style="flex-basis:100%; font-size:0.82rem; color:var(--accent); font-weight:600;">
            {localSyncStatus}
          </div>
        )}
      </section>

      {/* Private Local-Only Thulasi Profile, Education, Experience & Examination Marks */}
      {localExtras && (
        <section
          class="card"
          data-local-thulasi-extras="true"
          style="border-left:4px solid #0f766e;"
        >
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.65rem;">
            <div>
              <strong style="font-size:0.96rem;">
                {isLocalHost ? "?? Private Local Thulasi Snapshot" : "?? Synced Thulasi Snapshot (Cloud Account)"}
              </strong>
              <div style="font-size:0.78rem; color:var(--muted);">
                Years: {(localExtras.years_synced ?? []).join(", ") || "?"} ? Marks: {(localExtras.marks ?? []).length} ? Qualifications: {(localExtras.profile?.education ?? []).length} ? Experience: {(localExtras.profile?.experience ?? []).length}
              </div>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
              {(
                [
                  ["marks", `?? Marks (${(localExtras.marks ?? []).length})`],
                  ["education", `?? Education (${(localExtras.profile?.education ?? []).length})`],
                  ["experience", `?? Experience (${(localExtras.profile?.experience ?? []).length})`],
                  ["profile", "?? Physique & District"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  class={localExtrasTab === key ? "btn btn-primary" : "btn"}
                  style="font-size:0.78rem; padding:0.28rem 0.58rem;"
                  onClick={() => setLocalExtrasTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {localExtrasTab === "marks" && (
            <div style="display:grid; gap:0.45rem;">
              {(localExtras.marks ?? []).length === 0 ? (
                <p style="margin:0; font-size:0.84rem; color:var(--muted);">No published OMR examination marks found in your Thulasi snapshot yet.</p>
              ) : (
                (localExtras.marks ?? []).map((mk, idx) => (
                  <div
                    key={`${mk.category_no ?? idx}`}
                    style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.55rem 0.75rem; border:1px solid var(--border); border-radius:8px; background:var(--surface);"
                  >
                    <div>
                      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:0.35rem;">
                        {mk.category_no && <span class="badge badge-accent">Cat. {mk.category_no}</span>}
                        <strong style="font-size:0.88rem;">{mk.post_name}</strong>
                      </div>
                      <div style="font-size:0.78rem; color:var(--muted); margin-top:0.2rem;">
                        Exam: {mk.exam_date ?? "?"} ? Reg. No: {mk.register_no ?? "?"}
                      </div>
                    </div>
                    <div style="text-align:right;">
                      <div style="font-size:1.1rem; font-weight:800; color:#0f766e;">
                        {mk.marks_scored ?? "?"}
                      </div>
                      <div style="font-size:0.72rem; color:var(--muted);">OMR Mark</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {localExtrasTab === "education" && (
            <div style="display:grid; gap:0.45rem;">
              {(localExtras.profile?.education ?? []).map((ed, idx) => (
                <div
                  key={idx}
                  style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; padding:0.55rem 0.75rem; border:1px solid var(--border); border-radius:8px; background:var(--surface);"
                >
                  <div>
                    <strong style="font-size:0.88rem;">{ed.qualification}{ed.subject ? ` ? ${ed.subject}` : ""}</strong>
                    <div style="font-size:0.78rem; color:var(--muted); margin-top:0.15rem;">
                      {ed.issuing_authority ?? "?"} ? Passed: {ed.passed_on ?? "?"}
                    </div>
                  </div>
                  <div style="text-align:right;">
                    <span class="badge badge-accent">{ed.percentage ? `${ed.percentage}%` : "?"}</span>
                    {ed.classification && (
                      <div style="font-size:0.74rem; color:var(--muted); margin-top:0.15rem;">{ed.classification}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {localExtrasTab === "experience" && (
            <div style="display:grid; gap:0.45rem;">
              {(localExtras.profile?.experience ?? []).length === 0 ? (
                <p style="margin:0; font-size:0.84rem; color:var(--muted);">No work experience entries recorded in your Thulasi profile.</p>
              ) : (
                (localExtras.profile?.experience ?? []).map((ex, idx) => (
                  <div
                    key={idx}
                    style="padding:0.55rem 0.75rem; border:1px solid var(--border); border-radius:8px; background:var(--surface);"
                  >
                    <strong style="font-size:0.88rem;">{ex.institution}</strong>
                    <div style="font-size:0.78rem; color:var(--muted); margin-top:0.15rem;">
                      {ex.from ?? "?"} ? {ex.to ?? "?"} ? {ex.details ?? "?"}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {localExtrasTab === "profile" && (
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:0.45rem;">
              {[
                ["Native District", localExtras.profile?.personal?.["Native District"]],
                ["Residing District", localExtras.profile?.personal?.["Residing District"]],
                ["Height (cm)", localExtras.profile?.personal?.["Height (in cms)"]],
                ["Chest (Before Exp.)", localExtras.profile?.personal?.["Chest cms (Before Expansion)"]],
                ["Chest (After Exp.)", localExtras.profile?.personal?.["Chest cms (After Expansion)"]],
                ["Vision", localExtras.profile?.personal?.["Vision"]],
              ]
                .filter(([, val]) => Boolean(val))
                .map(([label, val]) => (
                  <div key={label} style="padding:0.45rem 0.65rem; border:1px solid var(--border); border-radius:8px; background:var(--surface);">
                    <div style="font-size:0.74rem; color:var(--muted);">{label}</div>
                    <div style="font-size:0.88rem; font-weight:700;">{val}</div>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Form */}
      {showAddForm && (
        <section class="card" data-application-form="true" style="border-left:4px solid var(--accent);">
          <h2 style="margin:0 0 0.65rem; font-size:1.05rem;">
            {form.editingId ? "Edit Tracked Application" : "Add Kerala PSC Thulasi Application"}
          </h2>
          <form onSubmit={handleSaveForm} style="display:grid; gap:0.65rem;">
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:0.6rem;">
              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Category Number * (lookup supported)
                <input
                  type="text"
                  required
                  list="kpsc-category-lookup-list"
                  placeholder="e.g. 227/2026"
                  value={form.category_no}
                  onInput={(e) => handleCategoryLookupChange((e.target as HTMLInputElement).value)}
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
                <datalist id="kpsc-category-lookup-list">
                  {calendarLookup.map((c) => (
                    <option key={c.entry_id} value={c.category_no}>
                      {c.title_en} ({c.department})
                    </option>
                  ))}
                </datalist>
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Post Name *
                <input
                  type="text"
                  required
                  placeholder="e.g. Police Constable (Trainee)"
                  value={form.post_name}
                  onInput={(e) => setForm((p) => ({ ...p, post_name: (e.target as HTMLInputElement).value }))}
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Department / District
                <input
                  type="text"
                  placeholder="e.g. Police / Statewide or Revenue / Ernakulam"
                  value={form.department_or_district}
                  onInput={(e) =>
                    setForm((p) => ({ ...p, department_or_district: (e.target as HTMLInputElement).value }))
                  }
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Thulasi Status
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      status: (e.target as HTMLSelectElement).value as ThulasiApplicationStatus,
                    }))
                  }
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                >
                  {(Object.keys(THULASI_STATUS_META) as ThulasiApplicationStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {THULASI_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:0.6rem;">
              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Application Date
                <input
                  type="date"
                  value={form.application_date}
                  onInput={(e) => setForm((p) => ({ ...p, application_date: (e.target as HTMLInputElement).value }))}
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Confirmation Window Start
                <input
                  type="date"
                  value={form.confirmation_window_start}
                  onInput={(e) =>
                    setForm((p) => ({ ...p, confirmation_window_start: (e.target as HTMLInputElement).value }))
                  }
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Confirmation Window End
                <input
                  type="date"
                  value={form.confirmation_window_end}
                  onInput={(e) =>
                    setForm((p) => ({ ...p, confirmation_window_end: (e.target as HTMLInputElement).value }))
                  }
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Exam Date
                <input
                  type="date"
                  value={form.exam_date}
                  onInput={(e) => setForm((p) => ({ ...p, exam_date: (e.target as HTMLInputElement).value }))}
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>

              <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600;">
                Register Number (Optional)
                <input
                  type="text"
                  placeholder="e.g. 1045821"
                  value={form.register_no}
                  onInput={(e) => setForm((p) => ({ ...p, register_no: (e.target as HTMLInputElement).value }))}
                  style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
                />
              </label>
            </div>

            {form.status === "disposed" && (
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.6rem; padding:0.65rem; border-radius:8px; background:#fef2f2; border:1px solid #fecaca;">
                <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600; color:#991b1b;">
                  Disposed Reason
                  <select
                    value={form.disposed_reason}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, disposed_reason: (e.target as HTMLSelectElement).value as DisposedReason }))
                    }
                    style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid #fca5a5; background:#fff; color:#111;"
                  >
                    {(Object.keys(DISPOSED_REASON_LABELS) as DisposedReason[]).map((r) => (
                      <option key={r} value={r}>
                        {DISPOSED_REASON_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </label>
                <label style="display:grid; gap:0.2rem; font-size:0.84rem; font-weight:600; color:#991b1b;">
                  Disposed Outcome Note
                  <input
                    type="text"
                    placeholder="e.g. Exam completed / Not shortlisted / Rejected reason"
                    value={form.disposed_note}
                    onInput={(e) => setForm((p) => ({ ...p, disposed_note: (e.target as HTMLInputElement).value }))}
                    style="padding:0.45rem 0.6rem; border-radius:6px; border:1px solid #fca5a5; background:#fff; color:#111;"
                  />
                </label>
              </div>
            )}

            <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
              <button type="submit" class="btn btn-primary" data-save-application-btn="true">
                {form.editingId ? "Save Changes" : "Save Application"}
              </button>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  setForm(EMPTY_FORM);
                  setShowAddForm(false);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Paste from Thulasi "My Applications" Importer */}
      {showPasteModal && (
        <section class="card" data-paste-import-panel="true" style="border-left:4px solid #075985;">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.45rem;">
            <strong style="font-size:0.98rem;">Import from KPSC Thulasi "My Applications"</strong>
            <button
              type="button"
              class="btn"
              data-load-sample-paste="true"
              style="font-size:0.8rem; padding:0.28rem 0.6rem;"
              onClick={() => setPasteText(SAMPLE_THULASI_PASTE)}
            >
              Load Sample Thulasi Rows
            </button>
          </div>
          <p style="margin:0 0 0.5rem; font-size:0.84rem; color:var(--muted);">
            Copy table rows from your Thulasi <em>My Applications</em> page (Active, Admitted, or Disposed tabs) and paste them below. Everything stays locally in your browser — no Thulasi password is ever requested.
          </p>
          <textarea
            rows={5}
            placeholder="Paste rows containing Category No (e.g. 227/2026), Post Name, Department, Dates, and Status…"
            value={pasteText}
            onInput={(e) => setPasteText((e.target as HTMLTextAreaElement).value)}
            style="width:100%; padding:0.55rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text); font-family:monospace; font-size:0.82rem;"
          />
          <div style="margin-top:0.5rem; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem;">
            <span style="font-size:0.83rem; color:var(--muted);">
              Detected <strong>{pastePreview.length}</strong> valid application row(s).
            </span>
            <div style="display:flex; gap:0.45rem;">
              <button
                type="button"
                class="btn btn-primary"
                data-confirm-paste-import="true"
                disabled={pastePreview.length === 0}
                onClick={handleImportPasted}
              >
                Import {pastePreview.length} Application(s)
              </button>
              <button type="button" class="btn" onClick={() => setShowPasteModal(false)}>
                Close
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Active vs Disposed Separation Tabs & Filters */}
      <section class="card">
        <div style="display:flex; flex-wrap:wrap; gap:0.45rem; margin-bottom:0.65rem;">
          <button
            type="button"
            class={`btn ${groupTab === "active" ? "btn-primary" : ""}`}
            data-tab-group="active"
            onClick={() => setGroupTab("active")}
          >
            Active &amp; Admitted ({activeApps.length})
          </button>
          <button
            type="button"
            class={`btn ${groupTab === "disposed" ? "btn-primary" : ""}`}
            data-tab-group="disposed"
            onClick={() => setGroupTab("disposed")}
          >
            Disposed / Archived ({disposedApps.length})
          </button>
          <button
            type="button"
            class={`btn ${groupTab === "all" ? "btn-primary" : ""}`}
            data-tab-group="all"
            onClick={() => setGroupTab("all")}
          >
            All ({store.applications.length})
          </button>
        </div>

        <div class="controls" style="display:flex; flex-wrap:wrap; gap:0.45rem;">
          <input
            type="search"
            placeholder="Filter by Category No (e.g. 227/2026) or Post…"
            value={searchQuery}
            onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
            style="flex:1; min-width:200px; padding:0.42rem 0.65rem; border-radius:6px; border:1px solid var(--border); background:var(--surface); color:var(--text);"
          />
          <select
            aria-label="Filter by Thulasi status"
            value={statusFilter}
            onChange={(e) => setStatusFilter((e.target as HTMLSelectElement).value)}
          >
            <option value="all">All Statuses</option>
            {(Object.keys(THULASI_STATUS_META) as ThulasiApplicationStatus[]).map((st) => (
              <option key={st} value={st}>
                {THULASI_STATUS_META[st].label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by upcoming deadlines"
            value={deadlineFilter}
            onChange={(e) => setDeadlineFilter((e.target as HTMLSelectElement).value as typeof deadlineFilter)}
          >
            <option value="all">All Deadlines</option>
            <option value="confirmation">Confirmation Window</option>
            <option value="exam">Scheduled Exam Date</option>
          </select>
        </div>
      </section>

      {/* Applications List */}
      {filteredApps.length === 0 ? (
        <section class="card" style="text-align:center; padding:1.5rem 1rem;">
          <p style="margin:0 0 0.65rem; color:var(--muted);">
            {store.applications.length === 0
              ? "No Kerala PSC applications tracked yet. Add one by Category Number or paste rows from Thulasi My Applications."
              : "No applications match your current tab/filter."}
          </p>
          {store.applications.length === 0 && (
            <div style="display:flex; justify-content:center; gap:0.5rem; flex-wrap:wrap;">
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => {
                  setShowAddForm(true);
                  setShowPasteModal(false);
                }}
              >
                + Add First Application
              </button>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  setPasteText(SAMPLE_THULASI_PASTE);
                  setShowPasteModal(true);
                }}
              >
                Try Sample Thulasi Import
              </button>
            </div>
          )}
        </section>
      ) : (
        <div style="display:grid; gap:0.75rem;">
          {filteredApps.map((app) => {
            const meta = THULASI_STATUS_META[app.status];
            const showHist = Boolean(expandedHistory[app.application_id]);
            return (
              <article
                key={app.application_id}
                class="card"
                data-application-card={app.category_no}
                data-application-status={app.status}
                style={`border-left:4px solid ${meta.badge_border}; margin-bottom:0;`}
              >
                <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
                  <div>
                    <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center; margin-bottom:0.3rem;">
                      <span class="badge badge-accent">Cat. {app.category_no}</span>
                      <span
                        class="badge"
                        style={`background:${meta.badge_bg}; color:${meta.badge_text}; border-color:${meta.badge_border}; font-weight:700;`}
                      >
                        {meta.label}
                      </span>
                      {app.result_stage && app.status === "result_published" && (
                        <span class="badge" style="background:#fef3c7; color:#92400e; border-color:#fcd34d;">
                          {FEED_ITEM_TYPE_LABELS[app.result_stage]}
                        </span>
                      )}
                      {app.register_no && (
                        <span class="badge">Reg. No: {app.register_no}</span>
                      )}
                    </div>
                    <h3 style="margin:0.1rem 0 0.15rem; font-size:1.02rem;">{app.post_name}</h3>
                    <div style="font-size:0.84rem; color:var(--muted);">{app.department_or_district}</div>
                  </div>
                  <div style="display:flex; flex-wrap:wrap; gap:0.35rem;">
                    {app.exam_id && (
                      <a
                        href={`/exams/${app.exam_id}/`}
                        class="btn"
                        style="font-size:0.78rem; padding:0.25rem 0.55rem; text-decoration:none;"
                      >
                        📋 Syllabus →
                      </a>
                    )}
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.78rem; padding:0.25rem 0.55rem;"
                      onClick={() => startEdit(app)}
                    >
                      ✏️ Edit
                    </button>
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.78rem; padding:0.25rem 0.55rem;"
                      onClick={() => handleDeleteApp(app.application_id)}
                    >
                      🗑
                    </button>
                  </div>
                </div>

                {/* Dates Strip */}
                <div style="display:flex; flex-wrap:wrap; gap:0.65rem; margin-top:0.55rem; font-size:0.82rem; color:var(--muted);">
                  {app.application_date && <span>Applied: <strong>{app.application_date}</strong></span>}
                  {(app.confirmation_window_start || app.confirmation_window_end) && (
                    <span>
                      Confirmation:{" "}
                      <strong>
                        {app.confirmation_window_start ?? "—"} to {app.confirmation_window_end ?? "—"}
                      </strong>
                    </span>
                  )}
                  {app.exam_date && <span>Exam Date: <strong>{app.exam_date}</strong></span>}
                </div>

                {/* Disposed Note */}
                {app.status === "disposed" && (
                  <div style="margin-top:0.5rem; padding:0.45rem 0.65rem; border-radius:6px; background:#fef2f2; border:1px solid #fecaca; color:#991b1b; font-size:0.83rem;">
                    <strong>Disposed ({DISPOSED_REASON_LABELS[app.disposed_reason ?? "other"]}):</strong>{" "}
                    {app.disposed_note || "No outcome note added."}
                  </div>
                )}

                {/* Result Published Link */}
                {app.status === "result_published" && app.result_url && (
                  <div style="margin-top:0.5rem;">
                    <a
                      href={app.result_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-primary"
                      style="font-size:0.8rem; padding:0.3rem 0.65rem; text-decoration:none;"
                    >
                      📄 Open Official {app.result_stage ? FEED_ITEM_TYPE_LABELS[app.result_stage] : "Result"} PDF ↗
                    </a>
                  </div>
                )}

                {/* Quick Status Stepper */}
                <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.65rem; padding-top:0.55rem; border-top:1px solid var(--border); align-items:center;">
                  <span style="font-size:0.78rem; color:var(--muted); font-weight:600;">Update Status:</span>
                  {app.status !== "confirmation_pending" && app.status !== "disposed" && (
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.76rem; padding:0.22rem 0.5rem;"
                      onClick={() => handleQuickTransition(app.application_id, "confirmation_pending")}
                    >
                      Confirmation Pending
                    </button>
                  )}
                  {app.status !== "confirmed" && app.status !== "disposed" && (
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.76rem; padding:0.22rem 0.5rem;"
                      onClick={() => handleQuickTransition(app.application_id, "confirmed")}
                    >
                      ✓ Confirmed
                    </button>
                  )}
                  {app.status !== "admitted" && app.status !== "disposed" && (
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.76rem; padding:0.22rem 0.5rem;"
                      onClick={() => handleQuickTransition(app.application_id, "admitted")}
                    >
                      🎫 Admitted
                    </button>
                  )}
                  {app.status !== "disposed" ? (
                    <button
                      type="button"
                      class="btn"
                      data-mark-disposed-btn={app.category_no}
                      style="font-size:0.76rem; padding:0.22rem 0.5rem; color:#991b1b; border-color:#fca5a5;"
                      onClick={() => {
                        setDisposingId(app.application_id);
                        setDisposeReasonInput("exam_completed");
                        setDisposeNoteInput("");
                      }}
                    >
                      Mark Disposed
                    </button>
                  ) : (
                    <button
                      type="button"
                      class="btn"
                      style="font-size:0.76rem; padding:0.22rem 0.5rem;"
                      onClick={() => handleQuickTransition(app.application_id, "applied_active", { note: "Restored to Active" })}
                    >
                      Restore to Active
                    </button>
                  )}
                  <button
                    type="button"
                    class="btn"
                    data-toggle-history-btn={app.category_no}
                    style="font-size:0.76rem; padding:0.22rem 0.5rem; margin-left:auto;"
                    onClick={() =>
                      setExpandedHistory((prev) => ({ ...prev, [app.application_id]: !prev[app.application_id] }))
                    }
                  >
                    🕒 History ({app.status_history.length}) {showHist ? "▴" : "▾"}
                  </button>
                </div>

                {/* Inline Dispose Reason Box */}
                {disposingId === app.application_id && (
                  <div style="margin-top:0.5rem; padding:0.55rem; border-radius:6px; background:#fef2f2; border:1px solid #fecaca; display:flex; flex-wrap:wrap; gap:0.45rem; align-items:center;">
                    <select
                      value={disposeReasonInput}
                      onChange={(e) => setDisposeReasonInput((e.target as HTMLSelectElement).value as DisposedReason)}
                      style="padding:0.3rem 0.5rem; border-radius:6px; border:1px solid #fca5a5;"
                    >
                      {(Object.keys(DISPOSED_REASON_LABELS) as DisposedReason[]).map((r) => (
                        <option key={r} value={r}>
                          {DISPOSED_REASON_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Outcome note (e.g. Exam completed / Not shortlisted)"
                      value={disposeNoteInput}
                      onInput={(e) => setDisposeNoteInput((e.target as HTMLInputElement).value)}
                      style="flex:1; min-width:180px; padding:0.3rem 0.5rem; border-radius:6px; border:1px solid #fca5a5;"
                    />
                    <button
                      type="button"
                      class="btn btn-primary"
                      style="font-size:0.78rem; padding:0.3rem 0.6rem; background:#991b1b; border-color:#991b1b;"
                      onClick={() => {
                        handleQuickTransition(app.application_id, "disposed", {
                          disposedReason: disposeReasonInput,
                          disposedNote: disposeNoteInput.trim() || DISPOSED_REASON_LABELS[disposeReasonInput],
                          note: disposeNoteInput.trim() || DISPOSED_REASON_LABELS[disposeReasonInput],
                        });
                        setDisposingId(null);
                      }}
                    >
                      Confirm Disposed
                    </button>
                    <button type="button" class="btn" style="font-size:0.78rem; padding:0.3rem 0.55rem;" onClick={() => setDisposingId(null)}>
                      Cancel
                    </button>
                  </div>
                )}

                {/* Timestamped Status History */}
                {showHist && (
                  <div data-status-history={app.category_no} style="margin-top:0.55rem; padding:0.55rem 0.7rem; border-radius:6px; background:var(--bg); font-size:0.8rem;">
                    <strong style="display:block; margin-bottom:0.35rem;">Status Transition History</strong>
                    <ul style="margin:0; padding-left:1.1rem; display:grid; gap:0.25rem;">
                      {app.status_history.map((h, idx) => (
                        <li key={`${h.changed_at}-${idx}`}>
                          <strong>{THULASI_STATUS_META[h.to_status].label}</strong>
                          {h.from_status ? ` (from ${THULASI_STATUS_META[h.from_status].label})` : ""} —{" "}
                          <span style="color:var(--muted);">{h.changed_at.slice(0, 16).replace("T", " ")} UTC</span>
                          {" · "}
                          <span class="badge" style="font-size:0.7rem; padding:0.05rem 0.35rem;">{h.source}</span>
                          {h.note && <div style="color:var(--muted);">{h.note}</div>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
