import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildResultAlertDedupKey,
  canonicalCategoryKey,
  createEmptyThulasiStore,
  createThulasiApplication,
  extractCategoryNumbersFromText,
  matchCategoryNumbers,
  matchFeedItemsToApplications,
  mergeSyncedThulasiApplications,
  normalizeCategoryNo,
  parseThulasiApplicationsPaste,
  transitionApplicationStatus,
  type KpscPublicFeedItem,
} from "../src/thulasi-tracker.ts";

describe("Thulasi Application Tracker — Category Number Matching", () => {
  it("normalizes and matches category numbers across formats and leading zeros", () => {
    assert.equal(normalizeCategoryNo("Cat. No. 27/2026"), "027/2026");
    assert.equal(normalizeCategoryNo("123/2026"), "123/2026");
    assert.equal(normalizeCategoryNo("Category No: 005-2025"), "005/2025");
    assert.equal(canonicalCategoryKey("027/2026"), "27/2026");
    assert.equal(matchCategoryNumbers("027/2026", "27/2026"), true);
    assert.equal(matchCategoryNumbers("Cat. No. 227/2026", "227/2026"), true);
    assert.equal(matchCategoryNumbers("227/2026", "227/2025"), false);
  });

  it("extracts multiple distinct category numbers from KPSC titles", () => {
    const cats = extractCategoryNumbersFromText(
      "Shortlist for Lower Division Clerk (Cat. No. 503/2023, 504/2023 & 027/2026) — Duplicate 27/2026",
    );
    assert.deepEqual(cats, ["503/2023", "504/2023", "027/2026"]);
  });
});

describe("Thulasi Application Tracker — Status Transitions & History", () => {
  it("records timestamped history through Active -> Confirmation Pending -> Confirmed -> Admitted -> Result Published", () => {
    const app0 = createThulasiApplication({
      category_no: "227/2026",
      post_name: "Police Constable (Trainee)",
      department_or_district: "Police Department / Armed Police Battalion",
      application_date: "15/06/2026",
      nowIso: "2026-06-15T10:00:00.000Z",
    });
    assert.equal(app0.application_date, "2026-06-15");
    assert.equal(app0.status, "applied_active");
    assert.equal(app0.status_history.length, 1);

    const step1 = transitionApplicationStatus(app0, {
      toStatus: "confirmation_pending",
      note: "Confirmation window opened",
      nowIso: "2026-08-01T09:00:00.000Z",
    });
    assert.equal(step1.changed, true);
    assert.equal(step1.application.status, "confirmation_pending");

    const step2 = transitionApplicationStatus(step1.application, {
      toStatus: "confirmed",
      note: "Submitted OTR confirmation",
      nowIso: "2026-08-05T11:30:00.000Z",
    });
    assert.equal(step2.application.status, "confirmed");

    const step3 = transitionApplicationStatus(step2.application, {
      toStatus: "admitted",
      note: "Admission ticket downloaded",
      nowIso: "2026-10-01T08:00:00.000Z",
    });
    assert.equal(step3.application.status, "admitted");

    const step4 = transitionApplicationStatus(step3.application, {
      toStatus: "result_published",
      source: "feed_alert",
      resultStage: "shortlist",
      resultUrl: "https://www.keralapsc.gov.in/sites/default/files/2026-12/sl-227-2026.pdf",
      nowIso: "2026-12-17T07:00:00.000Z",
    });
    assert.equal(step4.changed, true);
    assert.equal(step4.blocked_by_disposed_note, false);
    assert.equal(step4.application.status, "result_published");
    assert.equal(step4.application.result_stage, "shortlist");
    assert.equal(step4.application.status_history.length, 5);
    assert.equal(step4.application.status_history[4]?.from_status, "admitted");
    assert.equal(step4.application.status_history[4]?.to_status, "result_published");
    assert.equal(step4.application.status_history[4]?.source, "feed_alert");
  });

  it("protects manual Disposed note from silent overwrite by automated feed alerts unless confirmed", () => {
    const app = createThulasiApplication({
      category_no: "145/2024",
      post_name: "Lower Division Clerk",
      status: "disposed",
      disposed_reason: "not_shortlisted",
      disposed_note: "Scored 58.33, cutoff was 63.00",
      nowIso: "2026-09-01T10:00:00.000Z",
    });

    const blocked = transitionApplicationStatus(app, {
      toStatus: "result_published",
      source: "feed_alert",
      resultStage: "ranked_list",
      resultUrl: "https://www.keralapsc.gov.in/sites/default/files/2026-12/rl-145-2024.pdf",
      nowIso: "2026-12-17T07:00:00.000Z",
    });
    assert.equal(blocked.changed, false);
    assert.equal(blocked.blocked_by_disposed_note, true);
    assert.equal(blocked.application.status, "disposed");
    assert.equal(blocked.application.disposed_note, "Scored 58.33, cutoff was 63.00");

    const confirmed = transitionApplicationStatus(app, {
      toStatus: "result_published",
      source: "feed_alert",
      resultStage: "ranked_list",
      resultUrl: "https://www.keralapsc.gov.in/sites/default/files/2026-12/rl-145-2024.pdf",
      confirmOverwriteDisposed: true,
      nowIso: "2026-12-17T07:05:00.000Z",
    });
    assert.equal(confirmed.changed, true);
    assert.equal(confirmed.blocked_by_disposed_note, false);
    assert.equal(confirmed.application.status, "result_published");
    assert.equal(confirmed.application.disposed_note, "Scored 58.33, cutoff was 63.00");
  });
});

describe("Thulasi Application Tracker — Result Matching & Alert Deduplication", () => {
  it("deduplicates identical alerts while emitting distinct alerts for Answer Key, Shortlist, and Ranked List", () => {
    const appActive = createThulasiApplication({
      category_no: "227/2026",
      post_name: "Police Constable (Trainee)",
      status: "admitted",
      nowIso: "2026-10-01T08:00:00.000Z",
    });
    const appDisposed = createThulasiApplication({
      category_no: "503/2023",
      post_name: "Lower Division Clerk (Ernakulam)",
      status: "disposed",
      disposed_reason: "exam_completed",
      disposed_note: "Attended exam in July",
      nowIso: "2026-08-01T08:00:00.000Z",
    });

    const initialStore = {
      ...createEmptyThulasiStore(),
      applications: [appActive, appDisposed],
    };

    const feedRound1: KpscPublicFeedItem[] = [
      {
        feed_id: "key-227-2026-prov",
        item_type: "provisional_key",
        category_numbers: ["227/2026"],
        title: "Provisional Answer Key — Police Constable (Cat. No. 227/2026)",
        published_at: "2026-11-05",
        url: "https://www.keralapsc.gov.in/sites/default/files/2026-11/prov-227-2026.pdf",
        source_endpoint: "kpsc_omr_key",
      },
      {
        feed_id: "sl-227-2026",
        item_type: "shortlist",
        category_numbers: ["227/2026"],
        title: "Shortlist — Police Constable (Cat. No. 227/2026)",
        published_at: "2026-12-10",
        url: "https://www.keralapsc.gov.in/sites/default/files/2026-12/sl-227-2026.pdf",
        source_endpoint: "kpsc_shortlist",
      },
      {
        feed_id: "rl-503-2023",
        item_type: "ranked_list",
        category_numbers: ["503/2023"],
        title: "Ranked List — LDC Ernakulam (Cat. No. 503/2023)",
        published_at: "2026-12-12",
        url: "https://www.keralapsc.gov.in/sites/default/files/2026-12/rl-503-2023.pdf",
        source_endpoint: "kpsc_ranked_list",
      },
    ];

    const res1 = matchFeedItemsToApplications(initialStore, feedRound1, "2026-12-17T08:00:00.000Z");
    assert.equal(res1.new_alerts.length, 3);
    assert.equal(res1.applications[0]?.status, "result_published");
    assert.equal(res1.applications[0]?.result_stage, "shortlist");
    assert.equal(res1.applications[1]?.status, "disposed");
    const disposedAlert = res1.new_alerts.find((a) => a.category_no === "503/2023");
    assert.equal(disposedAlert?.requires_disposed_confirm, true);
    assert.equal(disposedAlert?.auto_applied, false);

    const storeAfter1 = {
      ...initialStore,
      applications: res1.applications,
      alerts: res1.all_alerts,
      seen_alert_keys: res1.seen_alert_keys,
    };
    const res2 = matchFeedItemsToApplications(storeAfter1, feedRound1, "2026-12-17T09:00:00.000Z");
    assert.equal(res2.new_alerts.length, 0);

    const feedRound2: KpscPublicFeedItem[] = [
      ...feedRound1,
      {
        feed_id: "rl-227-2026",
        item_type: "ranked_list",
        category_numbers: ["227/2026"],
        title: "Ranked List — Police Constable (Cat. No. 227/2026)",
        published_at: "2026-12-17",
        url: "https://www.keralapsc.gov.in/sites/default/files/2026-12/rl-227-2026.pdf",
        source_endpoint: "kpsc_ranked_list",
      },
    ];
    const res3 = matchFeedItemsToApplications(storeAfter1, feedRound2, "2026-12-17T10:00:00.000Z");
    assert.equal(res3.new_alerts.length, 1);
    assert.equal(res3.new_alerts[0]?.item_type, "ranked_list");
    assert.equal(res3.applications[0]?.result_stage, "ranked_list");
    assert.notEqual(
      buildResultAlertDedupKey(appActive.application_id, feedRound1[1]!, "227/2026"),
      buildResultAlertDedupKey(appActive.application_id, feedRound2[3]!, "227/2026"),
    );
  });
});

describe("Thulasi Application Tracker — Paste Importer", () => {
  it("parses pasted Thulasi My Applications rows with status, dates, and register numbers", () => {
    const pasted = [
      "1\t227/2026\tPolice Constable (Trainee)\tPolice / Armed Police Battalion\t15/06/2026\t12/10/2026\t1045821\tAdmitted",
      "2\t503/2023\tLower Division Clerk\tVarious / Ernakulam\t20/12/2023\tDisposed",
      "3\t041/2026\tAccountant / Accounts Clerk\tStatewide\t05/04/2026\tConfirmation Pending",
    ].join("\n");

    const imported = parseThulasiApplicationsPaste(pasted, "2026-12-17T08:00:00.000Z");
    assert.equal(imported.length, 3);
    assert.equal(imported[0]?.category_no, "227/2026");
    assert.equal(imported[0]?.status, "admitted");
    assert.equal(imported[0]?.register_no, "1045821");
    assert.equal(imported[0]?.application_date, "2026-06-15");
    assert.equal(imported[0]?.exam_date, "2026-10-12");

    assert.equal(imported[1]?.category_no, "503/2023");
    assert.equal(imported[1]?.status, "disposed");

    assert.equal(imported[2]?.category_no, "041/2026");
    assert.equal(imported[2]?.status, "confirmation_pending");
  });
});

describe("Thulasi Application Tracker — Idempotent Local Sync Merge", () => {
  it("upserts by canonical Category Number, records status transitions, and preserves manual notes & exam_id", () => {
    const existing = [
      createThulasiApplication({
        category_no: "051/2026",
        post_name: "Degree Level Prelims",
        status: "applied_active",
        exam_id: "degree-prelims",
        nowIso: "2026-10-01T08:00:00.000Z",
      }),
      createThulasiApplication({
        category_no: "503/2023",
        post_name: "Lower Division Clerk",
        status: "disposed",
        disposed_reason: "not_shortlisted",
        disposed_note: "Manual note: scored 61.33, missed cutoff by 1.67",
        exam_id: "sslc-prelims-ldc",
        nowIso: "2026-09-01T08:00:00.000Z",
      }),
    ];

    const round1 = mergeSyncedThulasiApplications(
      existing,
      [
        {
          category_no: "51/2026",
          post_name: "Degree Level Prelims",
          exam_date: "11/02/2027",
          register_no: "2048192",
          status: "admitted",
        },
        {
          category_no: "227/2026",
          post_name: "Police Constable (Trainee)",
          department_or_district: "Kerala Police / Armed Police Battalion",
          application_date: "15/06/2026",
          confirmation_window_end: "2026-12-28",
          status: "confirmation_pending",
        },
        {
          category_no: "503/2023",
          post_name: "Lower Division Clerk",
          status: "disposed",
          disposed_reason: "other",
          disposed_note: "Portal generic disposed text",
        },
      ],
      [{ category_no: "227/2026", exam_id: "police-cpo-fire-excise" }],
      "2026-12-17T16:00:00.000Z",
    );

    assert.equal(round1.added_count, 1);
    assert.equal(round1.updated_count, 1);
    assert.equal(round1.unchanged_count, 1);
    assert.equal(round1.applications.length, 3);

    const deg = round1.applications.find((a) => canonicalCategoryKey(a.category_no) === "51/2026")!;
    assert.equal(deg.status, "admitted");
    assert.equal(deg.register_no, "2048192");
    assert.equal(deg.exam_date, "2027-02-11");
    assert.equal(deg.exam_id, "degree-prelims");
    assert.equal(deg.status_history.length, 2);
    assert.equal(deg.status_history[1]?.source, "import");

    const cpo = round1.applications.find((a) => canonicalCategoryKey(a.category_no) === "227/2026")!;
    assert.equal(cpo.status, "confirmation_pending");
    assert.equal(cpo.exam_id, "police-cpo-fire-excise");

    const ldc = round1.applications.find((a) => canonicalCategoryKey(a.category_no) === "503/2023")!;
    assert.equal(ldc.disposed_note, "Manual note: scored 61.33, missed cutoff by 1.67");
    assert.equal(ldc.exam_id, "sslc-prelims-ldc");

    const round2 = mergeSyncedThulasiApplications(
      round1.applications,
      [
        {
          category_no: "051/2026",
          post_name: "Degree Level Prelims",
          exam_date: "2027-02-11",
          register_no: "2048192",
          status: "admitted",
        },
        {
          category_no: "227/2026",
          post_name: "Police Constable (Trainee)",
          department_or_district: "Kerala Police / Armed Police Battalion",
          application_date: "2026-06-15",
          confirmation_window_end: "2026-12-28",
          status: "confirmation_pending",
        },
      ],
      [{ category_no: "227/2026", exam_id: "police-cpo-fire-excise" }],
      "2026-12-17T16:15:00.000Z",
    );
    assert.equal(round2.added_count, 0);
    assert.equal(round2.updated_count, 0);
    assert.equal(round2.unchanged_count, 2);
    assert.equal(round2.applications.length, 3);
    const deg2 = round2.applications.find((a) => canonicalCategoryKey(a.category_no) === "51/2026")!;
    assert.equal(deg2.status_history.length, 2);
  });
});
