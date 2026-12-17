export type ThulasiApplicationStatus =
  | "applied_active"
  | "confirmation_pending"
  | "confirmed"
  | "admitted"
  | "disposed"
  | "result_published";

export type DisposedReason =
  | "rejected"
  | "exam_completed"
  | "not_shortlisted"
  | "cancelled"
  | "other";

export type KpscFeedItemType =
  | "shortlist"
  | "probability_list"
  | "ranked_list"
  | "provisional_key"
  | "final_key"
  | "exam_calendar"
  | "notification";

export interface ThulasiStatusHistoryEntry {
  from_status: ThulasiApplicationStatus | null;
  to_status: ThulasiApplicationStatus;
  changed_at: string;
  source: "manual" | "import" | "feed_alert";
  note?: string;
}

export interface ThulasiApplication {
  application_id: string;
  category_no: string;
  post_name: string;
  department_or_district: string;
  application_date: string | null;
  exam_date: string | null;
  confirmation_window_start: string | null;
  confirmation_window_end: string | null;
  register_no: string | null;
  status: ThulasiApplicationStatus;
  disposed_reason: DisposedReason | null;
  disposed_note: string | null;
  result_stage: KpscFeedItemType | null;
  result_url: string | null;
  exam_id: string | null;
  status_history: ThulasiStatusHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface KpscPublicFeedItem {
  feed_id: string;
  item_type: KpscFeedItemType;
  category_numbers: string[];
  title: string;
  published_at: string;
  url: string;
  source_endpoint: string;
}

export interface KpscPublicResultsFeed {
  version: number;
  polled_at: string;
  source: string;
  items: KpscPublicFeedItem[];
}

export interface ThulasiResultAlert {
  alert_id: string;
  dedup_key: string;
  application_id: string;
  category_no: string;
  post_name: string;
  item_type: KpscFeedItemType;
  title: string;
  url: string;
  published_at: string;
  matched_at: string;
  read: boolean;
  dismissed: boolean;
  requires_disposed_confirm: boolean;
  auto_applied: boolean;
}

export interface ThulasiTrackerStore {
  version: 1;
  applications: ThulasiApplication[];
  alerts: ThulasiResultAlert[];
  seen_alert_keys: string[];
  last_checked_at: string | null;
}

export const THULASI_PORTAL_URL = "https://thulasi.psc.kerala.gov.in/thulasi/";

export const THULASI_STATUS_META: Record<
  ThulasiApplicationStatus,
  {
    label: string;
    label_ml: string;
    group: "active" | "disposed";
    badge_bg: string;
    badge_text: string;
    badge_border: string;
  }
> = {
  applied_active: {
    label: "Applied / Active",
    label_ml: "അപേക്ഷിച്ചു / സജീവം",
    group: "active",
    badge_bg: "#e0f2fe",
    badge_text: "#075985",
    badge_border: "#7dd3fc",
  },
  confirmation_pending: {
    label: "Confirmation Pending",
    label_ml: "കൺഫർമേഷൻ ബാക്കി",
    group: "active",
    badge_bg: "#fef3c7",
    badge_text: "#92400e",
    badge_border: "#fcd34d",
  },
  confirmed: {
    label: "Confirmed",
    label_ml: "കൺഫേം ചെയ്തു",
    group: "active",
    badge_bg: "#dcfce7",
    badge_text: "#166534",
    badge_border: "#86efac",
  },
  admitted: {
    label: "Admitted (Hall Ticket)",
    label_ml: "അഡ്മിറ്റഡ് (അഡ്മിഷൻ ടിക്കറ്റ്)",
    group: "active",
    badge_bg: "#e0e7ff",
    badge_text: "#3730a3",
    badge_border: "#a5b4fc",
  },
  result_published: {
    label: "Result Published",
    label_ml: "ഫലം പ്രസിദ്ധീകരിച്ചു",
    group: "active",
    badge_bg: "#f3e8ff",
    badge_text: "#6b21a8",
    badge_border: "#d8b4fe",
  },
  disposed: {
    label: "Disposed",
    label_ml: "തീർപ്പാക്കി (Disposed)",
    group: "disposed",
    badge_bg: "#fee2e2",
    badge_text: "#991b1b",
    badge_border: "#fca5a5",
  },
};

export const DISPOSED_REASON_LABELS: Record<DisposedReason, string> = {
  rejected: "Application Rejected",
  exam_completed: "Exam Completed",
  not_shortlisted: "Not Shortlisted",
  cancelled: "Notification / Exam Cancelled",
  other: "Other",
};

export const FEED_ITEM_TYPE_LABELS: Record<KpscFeedItemType, string> = {
  shortlist: "Shortlist",
  probability_list: "Probability List",
  ranked_list: "Ranked List",
  provisional_key: "Provisional Answer Key",
  final_key: "Final Answer Key",
  exam_calendar: "Exam Calendar",
  notification: "Official Notification",
};

const RESULT_PUBLISHING_TYPES = new Set<KpscFeedItemType>([
  "shortlist",
  "probability_list",
  "ranked_list",
]);

/**
 * Normalizes a Kerala PSC Category Number to canonical "NNN/YYYY" format
 * (preserving 3-digit zero-padded display like "027/2026" when numeric).
 */
export function normalizeCategoryNo(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/cat(?:egory)?\.?\s*(?:no\.?)?\s*[:#-]?\s*/gi, "")
    .trim();
  const match = cleaned.match(/(\d{1,4})\s*[/\\-]\s*(\d{4})/);
  if (!match) return cleaned.toUpperCase();
  const numPart = match[1]!;
  const yearPart = match[2]!;
  const padded = numPart.length < 3 ? numPart.padStart(3, "0") : numPart;
  return `${padded}/${yearPart}`;
}

/**
 * Returns comparison key stripping leading zeros on the number part so "027/2026" === "27/2026".
 */
export function canonicalCategoryKey(raw: string): string {
  const norm = normalizeCategoryNo(raw);
  const match = norm.match(/^0*(\d+)\/(\d{4})$/);
  if (!match) return norm.toLowerCase();
  return `${Number(match[1])}/${match[2]}`;
}

export function matchCategoryNumbers(a: string, b: string): boolean {
  const ka = canonicalCategoryKey(a);
  const kb = canonicalCategoryKey(b);
  return Boolean(ka) && ka === kb;
}

/**
 * Extracts all distinct Kerala PSC Category Numbers (e.g. 123/2026, 027/2025) from text.
 */
export function extractCategoryNumbersFromText(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /\b(\d{1,4})\s*\/\s*(20\d{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || ""))) !== null) {
    const norm = normalizeCategoryNo(`${m[1]}/${m[2]}`);
    const key = canonicalCategoryKey(norm);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(norm);
    }
  }
  return out;
}

export function createEmptyThulasiStore(): ThulasiTrackerStore {
  return {
    version: 1,
    applications: [],
    alerts: [],
    seen_alert_keys: [],
    last_checked_at: null,
  };
}

export interface CreateApplicationInput {
  category_no: string;
  post_name: string;
  department_or_district?: string;
  application_date?: string | null;
  exam_date?: string | null;
  confirmation_window_start?: string | null;
  confirmation_window_end?: string | null;
  register_no?: string | null;
  status?: ThulasiApplicationStatus;
  disposed_reason?: DisposedReason | null;
  disposed_note?: string | null;
  exam_id?: string | null;
  source?: "manual" | "import";
  nowIso?: string;
}

export function createThulasiApplication(input: CreateApplicationInput): ThulasiApplication {
  const now = input.nowIso ?? new Date().toISOString();
  const cat = normalizeCategoryNo(input.category_no);
  const status: ThulasiApplicationStatus = input.status ?? "applied_active";
  const slug = canonicalCategoryKey(cat).replace(/[^a-z0-9]+/g, "-");
  const rand = Math.random().toString(36).slice(2, 7);

  return {
    application_id: `thulasi-${slug || "app"}-${Date.now().toString(36)}-${rand}`,
    category_no: cat,
    post_name: input.post_name.trim(),
    department_or_district: (input.department_or_district ?? "").trim() || "Kerala PSC / Statewide",
    application_date: cleanIsoDate(input.application_date),
    exam_date: cleanIsoDate(input.exam_date),
    confirmation_window_start: cleanIsoDate(input.confirmation_window_start),
    confirmation_window_end: cleanIsoDate(input.confirmation_window_end),
    register_no: input.register_no?.trim() ? input.register_no.trim() : null,
    status,
    disposed_reason: status === "disposed" ? (input.disposed_reason ?? "other") : null,
    disposed_note: status === "disposed" ? (input.disposed_note?.trim() || null) : null,
    result_stage: null,
    result_url: null,
    exam_id: input.exam_id?.trim() ? input.exam_id.trim() : null,
    status_history: [
      {
        from_status: null,
        to_status: status,
        changed_at: now,
        source: input.source ?? "manual",
        note:
          status === "disposed" && input.disposed_note
            ? input.disposed_note.trim()
            : `Tracked as ${THULASI_STATUS_META[status].label}`,
      },
    ],
    created_at: now,
    updated_at: now,
  };
}

function cleanIsoDate(val: string | null | undefined): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // Convert DD/MM/YYYY or DD-MM-YYYY (common in Thulasi portal) -> YYYY-MM-DD
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1]!.padStart(2, "0");
    const mm = dmy[2]!.padStart(2, "0");
    const yyyy = dmy[3]!;
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export interface TransitionStatusOptions {
  toStatus: ThulasiApplicationStatus;
  source?: "manual" | "import" | "feed_alert";
  note?: string;
  disposedReason?: DisposedReason | null;
  disposedNote?: string | null;
  resultStage?: KpscFeedItemType | null;
  resultUrl?: string | null;
  confirmOverwriteDisposed?: boolean;
  nowIso?: string;
}

export interface TransitionStatusResult {
  application: ThulasiApplication;
  changed: boolean;
  blocked_by_disposed_note: boolean;
}

/**
 * Transitions an application to a new Thulasi status, recording a timestamped history entry.
 * Protects manual Disposed notes against silent overwrite from automated feed alerts unless confirmed.
 */
export function transitionApplicationStatus(
  app: ThulasiApplication,
  opts: TransitionStatusOptions,
): TransitionStatusResult {
  const source = opts.source ?? "manual";
  const now = opts.nowIso ?? new Date().toISOString();

  // Protect manual Disposed status/note from being silently overwritten by an automated feed alert
  if (
    source === "feed_alert" &&
    app.status === "disposed" &&
    opts.toStatus === "result_published" &&
    !opts.confirmOverwriteDisposed
  ) {
    return {
      application: app,
      changed: false,
      blocked_by_disposed_note: true,
    };
  }

  const nextDisposedReason =
    opts.toStatus === "disposed"
      ? (opts.disposedReason ?? app.disposed_reason ?? "other")
      : opts.confirmOverwriteDisposed
        ? app.disposed_reason
        : null;
  const nextDisposedNote =
    opts.toStatus === "disposed"
      ? (opts.disposedNote !== undefined ? opts.disposedNote : app.disposed_note)
      : opts.confirmOverwriteDisposed
        ? app.disposed_note
        : null;

  const sameStatus =
    app.status === opts.toStatus &&
    (opts.toStatus !== "disposed" ||
      (app.disposed_reason === nextDisposedReason && app.disposed_note === nextDisposedNote)) &&
    (opts.toStatus !== "result_published" ||
      (app.result_stage === (opts.resultStage ?? app.result_stage) &&
        app.result_url === (opts.resultUrl ?? app.result_url)));

  if (sameStatus) {
    return { application: app, changed: false, blocked_by_disposed_note: false };
  }

  const entry: ThulasiStatusHistoryEntry = {
    from_status: app.status,
    to_status: opts.toStatus,
    changed_at: now,
    source,
    ...(opts.note ? { note: opts.note } : {}),
  };

  const updated: ThulasiApplication = {
    ...app,
    status: opts.toStatus,
    disposed_reason: nextDisposedReason,
    disposed_note: nextDisposedNote,
    result_stage:
      opts.toStatus === "result_published"
        ? (opts.resultStage ?? app.result_stage ?? "shortlist")
        : app.result_stage,
    result_url: opts.resultUrl !== undefined ? opts.resultUrl : app.result_url,
    status_history: [...app.status_history, entry],
    updated_at: now,
  };

  return { application: updated, changed: true, blocked_by_disposed_note: false };
}

/**
 * Deterministic deduplication key: one distinct alert per (application, update_type, category, feed_id/url).
 * Different update types (e.g., provisional_key vs shortlist vs ranked_list) produce distinct keys.
 */
export function buildResultAlertDedupKey(
  applicationId: string,
  item: Pick<KpscPublicFeedItem, "feed_id" | "item_type" | "url">,
  canonicalCategory: string,
): string {
  const urlSlug = (item.url || item.feed_id || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[^a-z0-9/_-]+/g, "-")
    .slice(0, 96);
  return `${applicationId}::${item.item_type}::${canonicalCategoryKey(canonicalCategory)}::${item.feed_id || urlSlug}`;
}

export interface MatchFeedResult {
  applications: ThulasiApplication[];
  new_alerts: ThulasiResultAlert[];
  all_alerts: ThulasiResultAlert[];
  seen_alert_keys: string[];
}

/**
 * Matches public KPSC result/key/calendar feed items against user-tracked applications.
 * Deduplicates via `seen_alert_keys` so each distinct update fires at most once.
 * Automatically updates Active/Admitted applications to `result_published` for Shortlist/Probability/Ranked Lists,
 * while flagging `requires_disposed_confirm: true` instead of overwriting Disposed applications.
 */
export function matchFeedItemsToApplications(
  store: ThulasiTrackerStore,
  feedItems: KpscPublicFeedItem[],
  nowIso: string = new Date().toISOString(),
): MatchFeedResult {
  const seen = new Set(store.seen_alert_keys ?? []);
  const nextApps = store.applications.map((a) => ({ ...a }));
  const newAlerts: ThulasiResultAlert[] = [];

  for (let i = 0; i < nextApps.length; i++) {
    let app = nextApps[i]!;
    for (const item of feedItems) {
      const cats =
        item.category_numbers && item.category_numbers.length > 0
          ? item.category_numbers
          : extractCategoryNumbersFromText(item.title);

      const matched = cats.some((c) => matchCategoryNumbers(c, app.category_no));
      if (!matched) continue;

      const dedupKey = buildResultAlertDedupKey(app.application_id, item, app.category_no);
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      let requiresDisposedConfirm = false;
      let autoApplied = false;

      if (RESULT_PUBLISHING_TYPES.has(item.item_type)) {
        const res = transitionApplicationStatus(app, {
          toStatus: "result_published",
          source: "feed_alert",
          note: `${FEED_ITEM_TYPE_LABELS[item.item_type]} published: ${item.title}`,
          resultStage: item.item_type,
          resultUrl: item.url,
          confirmOverwriteDisposed: false,
          nowIso,
        });
        if (res.blocked_by_disposed_note) {
          requiresDisposedConfirm = true;
        } else if (res.changed) {
          app = res.application;
          nextApps[i] = app;
          autoApplied = true;
        }
      }

      newAlerts.push({
        alert_id: `alert-${Date.now().toString(36)}-${newAlerts.length}-${Math.random().toString(36).slice(2, 6)}`,
        dedup_key: dedupKey,
        application_id: app.application_id,
        category_no: app.category_no,
        post_name: app.post_name,
        item_type: item.item_type,
        title: item.title,
        url: item.url,
        published_at: item.published_at,
        matched_at: nowIso,
        read: false,
        dismissed: false,
        requires_disposed_confirm: requiresDisposedConfirm,
        auto_applied: autoApplied,
      });
    }
  }

  return {
    applications: nextApps,
    new_alerts: newAlerts,
    all_alerts: [...newAlerts, ...(store.alerts ?? [])],
    seen_alert_keys: Array.from(seen),
  };
}

/**
 * Parses pasted rows from the Kerala PSC Thulasi "My Applications" page.
 * Supports tab-separated, pipe-separated, or comma-separated lines containing a Category Number (NNN/YYYY).
 */
export function parseThulasiApplicationsPaste(
  rawText: string,
  nowIso: string = new Date().toISOString(),
): ThulasiApplication[] {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: ThulasiApplication[] = [];
  const seenKeys = new Set<string>();

  for (const line of lines) {
    const cats = extractCategoryNumbersFromText(line);
    if (cats.length === 0) continue;
    const cat = cats[0]!;

    // Split by tab, pipe, or 2+ spaces
    const cols = line
      .split(/\t|\s*\|\s*|\s{2,}/)
      .map((c) => c.trim())
      .filter(Boolean);

    const catIdx = cols.findIndex((c) => extractCategoryNumbersFromText(c).length > 0);
    const nonCatCols = cols.filter((_, idx) => idx !== catIdx);

    // Detect status keyword
    const lowerLine = line.toLowerCase();
    let status: ThulasiApplicationStatus = "applied_active";
    if (lowerLine.includes("disposed") || lowerLine.includes("rejected")) {
      status = "disposed";
    } else if (lowerLine.includes("admitted") || lowerLine.includes("hall ticket") || lowerLine.includes("admission ticket")) {
      status = "admitted";
    } else if (lowerLine.includes("result") || lowerLine.includes("ranked list") || lowerLine.includes("shortlist") || lowerLine.includes("probability")) {
      status = "result_published";
    } else if (lowerLine.includes("confirmation pending") || lowerLine.includes("confirm pending")) {
      status = "confirmation_pending";
    } else if (lowerLine.includes("confirmed")) {
      status = "confirmed";
    }

    // Extract dates (YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY)
    const dateMatches = line.match(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/g) ?? [];
    const isoDates = dateMatches.map((d) => cleanIsoDate(d)).filter((d): d is string => Boolean(d));

    // Extract optional register number (6-9 digit numeric token)
    const regMatch = line.match(/\b(?:reg(?:ister)?\.?\s*(?:no\.?)?[:#\s-]*)?(\d{6,9})\b/i);
    const registerNo = regMatch ? regMatch[1]! : null;

    // Pick post name and department from remaining non-date, non-status columns
    const textCols = nonCatCols.filter((c) => {
      const lc = c.toLowerCase();
      if (/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})$/.test(c)) return false;
      if (/^\d{1,2}$/.test(c)) return false; // serial number column
      if (/^\d{6,9}$/.test(c)) return false; // register number
      if (/^(?:applied|active|admitted|disposed|confirmed|confirmation pending|result published|rejected)$/i.test(lc)) return false;
      return true;
    });

    const postName = textCols[0] || `Kerala PSC Post (Cat. ${cat})`;
    const dept = textCols[1] || "Kerala PSC / Statewide";
    const dedupKey = `${canonicalCategoryKey(cat)}::${postName.toLowerCase()}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    parsed.push(
      createThulasiApplication({
        category_no: cat,
        post_name: postName,
        department_or_district: dept,
        application_date: isoDates[0] ?? null,
        exam_date: isoDates[1] ?? null,
        register_no: registerNo,
        status,
        disposed_reason: status === "disposed" ? (lowerLine.includes("rejected") ? "rejected" : "other") : null,
        disposed_note: status === "disposed" ? "Imported from Thulasi My Applications" : null,
        source: "import",
        nowIso,
      }),
    );
  }

  return parsed;
}

export function isDeadlineWithinDays(isoDate: string | null, days: number, nowDate: Date = new Date()): boolean {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const [y = 2026, m = 1, d = 1] = isoDate.split("-").map(Number);
  const todayUtc = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate());
  const targetUtc = Date.UTC(y, m - 1, d);
  const diff = Math.round((targetUtc - todayUtc) / 86_400_000);
  return diff >= 0 && diff <= days;
}

export interface SyncedThulasiApplicationInput {
  category_no: string;
  post_name: string;
  department_or_district?: string;
  application_date?: string | null;
  exam_date?: string | null;
  confirmation_window_start?: string | null;
  confirmation_window_end?: string | null;
  register_no?: string | null;
  status: ThulasiApplicationStatus;
  disposed_reason?: DisposedReason | null;
  disposed_note?: string | null;
  exam_id?: string | null;
  status_note?: string;
}

export interface CalendarExamLookupHint {
  category_no: string;
  exam_id: string;
}

export interface MergeSyncedApplicationsResult {
  applications: ThulasiApplication[];
  added_count: number;
  updated_count: number;
  unchanged_count: number;
}

/**
 * Idempotently merges synced Thulasi portal rows into existing tracked applications.
 * - Matches by canonical Category Number (`NNN/YYYY`) so re-syncing never duplicates rows.
 * - Preserves manual `disposed_note`, manual `exam_id`, and `result_published` / `result_url` metadata.
 * - Records timestamped `status_history` entries (`source: "import"`) only when status actually changes.
 */
export function mergeSyncedThulasiApplications(
  existingApps: ThulasiApplication[],
  syncedRows: SyncedThulasiApplicationInput[],
  calendarHints: CalendarExamLookupHint[] = [],
  nowIso: string = new Date().toISOString(),
): MergeSyncedApplicationsResult {
  const hintExamByCatKey = new Map<string, string>();
  for (const hint of calendarHints) {
    if (!hint.exam_id) continue;
    for (const cat of extractCategoryNumbersFromText(hint.category_no)) {
      const k = canonicalCategoryKey(cat);
      if (k && !hintExamByCatKey.has(k)) {
        hintExamByCatKey.set(k, hint.exam_id);
      }
    }
    const directKey = canonicalCategoryKey(hint.category_no);
    if (directKey && !hintExamByCatKey.has(directKey)) {
      hintExamByCatKey.set(directKey, hint.exam_id);
    }
  }

  const nextApps = existingApps.map((a) => ({ ...a }));
  const indexByCatKey = new Map<string, number>();
  nextApps.forEach((app, idx) => {
    const key = canonicalCategoryKey(app.category_no);
    if (key && !indexByCatKey.has(key)) {
      indexByCatKey.set(key, idx);
    }
  });

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;
  const seenIncomingKeys = new Set<string>();

  for (const row of syncedRows) {
    const normCat = normalizeCategoryNo(row.category_no ?? "");
    const catKey = canonicalCategoryKey(normCat);
    if (!catKey || !row.post_name?.trim() || seenIncomingKeys.has(catKey)) continue;
    seenIncomingKeys.add(catKey);

    const resolvedExamId = row.exam_id?.trim() || hintExamByCatKey.get(catKey) || null;
    const existingIdx = indexByCatKey.get(catKey);

    if (existingIdx === undefined) {
      const created = createThulasiApplication({
        category_no: normCat,
        post_name: row.post_name.trim(),
        department_or_district: row.department_or_district,
        application_date: row.application_date,
        exam_date: row.exam_date,
        confirmation_window_start: row.confirmation_window_start,
        confirmation_window_end: row.confirmation_window_end,
        register_no: row.register_no,
        status: row.status,
        disposed_reason: row.disposed_reason,
        disposed_note: row.disposed_note,
        exam_id: resolvedExamId,
        source: "import",
        nowIso,
      });
      nextApps.unshift(created);
      indexByCatKey.clear();
      nextApps.forEach((app, idx) => {
        const k = canonicalCategoryKey(app.category_no);
        if (k && !indexByCatKey.has(k)) indexByCatKey.set(k, idx);
      });
      addedCount++;
      continue;
    }

    const existing = nextApps[existingIdx]!;
    const cleanAppDate = cleanIsoDate(row.application_date);
    const cleanExamDate = cleanIsoDate(row.exam_date);
    const cleanConfStart = cleanIsoDate(row.confirmation_window_start);
    const cleanConfEnd = cleanIsoDate(row.confirmation_window_end);
    const cleanRegNo = row.register_no?.trim() || null;
    const cleanDept = row.department_or_district?.trim() || "";

    let fieldChanged = false;
    const nextPostName = row.post_name.trim() || existing.post_name;
    const nextDept =
      cleanDept && (existing.department_or_district === "Kerala PSC / Statewide" || !existing.department_or_district)
        ? cleanDept
        : existing.department_or_district;
    const nextAppDate = cleanAppDate ?? existing.application_date;
    const nextExamDate = cleanExamDate ?? existing.exam_date;
    const nextConfStart = cleanConfStart ?? existing.confirmation_window_start;
    const nextConfEnd = cleanConfEnd ?? existing.confirmation_window_end;
    const nextRegNo = cleanRegNo ?? existing.register_no;
    const nextExamId = existing.exam_id ?? resolvedExamId;

    if (
      nextPostName !== existing.post_name ||
      nextDept !== existing.department_or_district ||
      nextAppDate !== existing.application_date ||
      nextExamDate !== existing.exam_date ||
      nextConfStart !== existing.confirmation_window_start ||
      nextConfEnd !== existing.confirmation_window_end ||
      nextRegNo !== existing.register_no ||
      nextExamId !== existing.exam_id
    ) {
      fieldChanged = true;
    }

    let candidate: ThulasiApplication = {
      ...existing,
      post_name: nextPostName,
      department_or_district: nextDept,
      application_date: nextAppDate,
      exam_date: nextExamDate,
      confirmation_window_start: nextConfStart,
      confirmation_window_end: nextConfEnd,
      register_no: nextRegNo,
      exam_id: nextExamId,
      updated_at: fieldChanged ? nowIso : existing.updated_at,
    };

    const skipStatusTransition =
      existing.status === "result_published" && row.status !== "disposed" && row.status !== "result_published";

    let statusChanged = false;
    if (!skipStatusTransition && row.status !== existing.status) {
      const preservedDisposedNote =
        existing.disposed_note && existing.disposed_note.trim()
          ? existing.disposed_note
          : (row.disposed_note ?? null);
      const trans = transitionApplicationStatus(candidate, {
        toStatus: row.status,
        source: "import",
        note: row.status_note ?? `Synced from Thulasi portal (${THULASI_STATUS_META[row.status].label})`,
        disposedReason: row.status === "disposed" ? (row.disposed_reason ?? existing.disposed_reason ?? "other") : null,
        disposedNote: row.status === "disposed" ? preservedDisposedNote : null,
        nowIso,
      });
      candidate = trans.application;
      statusChanged = trans.changed;
    }

    nextApps[existingIdx] = candidate;
    if (fieldChanged || statusChanged) {
      updatedCount++;
    } else {
      unchangedCount++;
    }
  }

  return {
    applications: nextApps,
    added_count: addedCount,
    updated_count: updatedCount,
    unchanged_count: unchangedCount,
  };
}
