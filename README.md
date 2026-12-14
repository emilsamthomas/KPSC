# KPSC Self-Study

**Live App:** [https://kpsc-self-study.web.app](https://kpsc-self-study.web.app)

A self-paced, bilingual (**Malayalam + English**), source-verified study platform for Kerala Public Service Commission (KPSC) examinations—engineered for low-end Android devices on slow or intermittent 3G connections.

> **Independent & Not Affiliated:** KPSC Self-Study is an independent, open-source study aid. It is **not** affiliated with, endorsed by, or connected to the Kerala Public Service Commission (`keralapsc.gov.in`). Always verify official exam dates, eligibility rules, syllabi, and final answer keys on `keralapsc.gov.in`.

## Current Completeness (Honest Status)

This project is actively under construction. Current coverage in the repository:

- **Exam Syllabi (`18 / 18` ingested, `0` pending):**
  - **Ingested (`official_pdf` & exam configs):** `degree-prelims`, `plus-two-prelims`, `sslc-prelims-ldc`, `sslc-lgs`, `secretariat-assistant-mains`, `police-cpo-fire-excise`, `lp-up-school-teacher`, `hsa-social-science`, `university-board-assistant`, `kas-prelims-mains`, `technical-overseer-civil`, `departmental-account-test`, `beat-forest-officer`, `civil-excise-officer`, `company-corporation-board-assistant`, `junior-cooperative-inspector`, `sub-inspector-police`, `village-field-assistant`
- **Curriculum:** `56` published lessons (`56/56` syllabus topics — 100% covered across all `18` exams; all `56` audited and stamped `verified_by: "ai-audit"`, `560` cited MCQs active in practice mode, `280` SM-2 flashcards, **Deep Study vs. 5-Min Cram Mode**, and **Web Speech Commute Audio**) across `21` shared modules (`0` validation warnings across all `883` files)
- **Past Question Papers (`2016–2026`):** `154` full KPSC papers (`14,796` verified questions across KAS Prelims, Secretariat Assistant I & II, LSGI Secretary, SI Mains & Prelims, DySP, Degree Prelims 2021–2026, Plus Two Prelims, 10th Prelims/LDC, LGS, BFO, CPO, Excise, VFA, Prison Officer, Fire & Rescue, Junior Co-op Inspector, Accountant/Cashier, Legal Assistant, LP/UP/HST/HSST School Teachers, Survey/Civil/Engineering, and 10-year yearly archives — `173` provisional-vs-final key changes, `480` cancellations, `7,561` direct SCERT & NCERT textbook proofs (`51.1%`), `8,591` questions with grounded distractor notes (`58.1%`), `200` cross-paper repeat groups / `376` repeated questions, `0` placeholders remaining, 100% bilingual explanations)
- **Textbook Index & Cloud Storage:** `72` official textbooks (`44` SCERT Kerala Std 5–12 including full-book OCR across all `22` core Std 8–10 Malayalam+English books + `28` NCERT Std 6–12 with 100% chapters completed across all partial books including Mathematics; `9,855` pages indexed in unified SQLite FTS5 with interactive **Chapter Capsule Mode** mapping chapters directly to KPSC PYQs) and `509` raw PDF/backup objects stored remotely on Google Drive (`config/gdrive-manifest.json`, `0` local PDFs kept in Git/public builds)
- **Shipped Infrastructure:** Confirmed KPSC `+1 / −1/3` scoring on all `18` exams, public no-login open study access, **Personal Mistake Vault, 2-in-a-Row Graduation, Question Bookmarks & 1-Tap Progress Backup/Restore (`/mistakes`)**, optional **Lean Cloud Sync & Public Error Reporting API** (`/api/auth/*`, `/api/sync/study-state`, `/api/error-reports`), **Official Signed Android APK `v1.2.0` + Install Hub (`apps/android/` `com.emilsamthomas.kpscselfstudy` + `/app` with SHA-256 verified auto-updater & CI `.github/workflows/{ci,android-apk}.yml`)**, **WhatsApp/Telegram Shareable OMR Scorecard PNG** (on `/mocks` & `/papers`), **Provisional Key Objection Helper (`/key-challenge`)**, **Primary Government Source Dossiers (`/dossiers` — Census 2011, Panchayati Raj/RTI/DM/CPA/IT Acts, Economic Review, Budgets, Nava Kerala Missions)**, **KAS & Degree Mains Descriptive/Translation/Essay Studio (`/mains`)**, statement/assertion/match/repeat drills (`/drills`), historical 14-district/PET cutoffs & simulator (`/cutoffs`), procedural Maths/Malayalam/English trainers & Kerala Mega-Atlas (`/trainers`), `Ctrl+K` global search, programmatic SEO hubs (`/exams/*` & `/topics/*` with `Course`/`Quiz`/`FAQPage`/`BreadcrumbList` JSON-LD + `1200×630` OpenGraph previews), Daily CA + **Auto-PR Weekly `keralapsc.gov.in` Watcher CI** (`.github/workflows/weekly-kpsc-watcher.yml`), curated exam calendar with `.ics` export (`/calendar`), SM-2 flashcards + OMR mock runner (`/mocks`, `/planner`, `/library`), static CDN + Cloud Run `/api/**` split, and sharded 3G bundles (`/papers/index.html` < `150 KB`, `index-shell.json` < `300 KB`) with Deep Emerald dark/light theming.
- **Remaining Roadmap:** Automated ingestion PR review for newly released `keralapsc.gov.in` OMR papers discovered weekly toward `200+` papers (`20,000+` Qs).

## Architecture Map

```text
kpsc-self-study/
├── apps/
│   ├── web/              # Astro + Preact static PWA (served via Firebase Hosting CDN)
│   ├── android/          # Capacitor Android APK wrapper (com.emilsamthomas.kpscselfstudy)
│   └── api/              # Node 24 HTTP API (deployed on Google Cloud Run, /api/**)
├── packages/
│   ├── core/             # Schemas validator, coverage matrix, SM-2, mock scorer, planner, FTS5 search
│   └── storage/          # ObjectStorageAdapter + LocalFsStorageAdapter (SHA-256 verified)
├── content/
│   ├── exams/            # Layer 2 exam configs (zero-code exam registration)
│   ├── modules/          # Layer 1 core + 15 special-topic modules, Layer 3 technical/departmental
│   ├── lessons/          # 6-section fast-learning lessons (<=5 summary lines, cited facts, 10 MCQs)
│   ├── papers/           # Parsed past papers with provisional & final answer keys
│   ├── sources/          # 6-tier source registry (A_official_kpsc .. F_secondary)
│   ├── textbooks/        # Fair-use SCERT/NCERT chapter & page search index (raw PDFs excluded)
│   └── queues/           # Human-review and unverified-citation quarantine queues
├── schemas/              # Strict Draft 2020-12 JSON Schemas for all content entities
├── pipelines/
│   ├── py/               # Python 3.13 PDF/OCR ingestion (Poppler + Tesseract mal+eng --psm 3)
│   └── ts/               # Static catalog builder, CA sync, KPSC watcher & Firebase Hosting deploy
├── config/               # access-rules.json, source-hierarchy.json, i18n (en/ml)
└── docs/                 # Android release & architecture runbooks
```

**Production Hosting Split (Google Free Tier):**
- **Firebase Hosting (`kpsc-self-study.web.app`)** serves all static pages and JSON shards (`apps/web/dist/`) directly from Google's CDN.
- **Cloud Run (`asia-south1`, Mumbai)** handles `/api/**` requests with scale-to-zero (`--min-instances=0 --max-instances=1`).

## Local Development

**Prerequisites:** Node.js `>= 24.0.0`, Python `3.13+` (for ingestion/OCR pipelines only).

```bash
# Install dependencies
npm install

# Build the static catalog and Astro web app
npm run build:web

# Start the unified local web + API server (http://127.0.0.1:8787)
npm start

# Run full verification (typecheck, JSON Schema validation, TS & Python tests)
npm run check

# Print the per-exam syllabus & content coverage report
npm run coverage
```

## Content Pipeline

1. **6-Tier Source Hierarchy (`config/source-hierarchy.json`):** Prioritizes `A_official_kpsc` (`keralapsc.gov.in`), `B_textbook` (SCERT/NCERT), `C_kerala_govt`, `D_statute`, and `E_central_govt`, reserving `F_secondary` for historical archives with explicit provenance badges.
2. **OCR & Legacy Malayalam Font Handling:** `pipelines/py/` detects legacy non-Unicode Malayalam fonts (`SHREE-MAL`, `KeralaLite`, `ML-TTKarthika`) and CMap corruption, routing affected pages to Tesseract `mal+eng --psm 3` with conjunct-safe ZWJ/chillu NFC normalization and queuing low-confidence (`< 80%`) items to `content/queues/review/`.
3. **Dual-Key Reconciliation:** Past papers record both provisional and final KPSC answer keys, flagging `changed` and `cancelled` questions and grading practice strictly against `final_answer`.

## Contributing

- **Citations are mandatory:** Every lesson fact and MCQ explanation must cite at least one registered source in `content/sources/`. Uncited facts are quarantined to `content/queues/unverified/` and fail `npm run validate`.
- **Zero-code exam additions:** Adding a new exam requires only a valid config JSON in `content/exams/` that passes `npm run validate`.
- **Run checks before opening a PR:** Ensure `npm run validate`, `npm test`, and `npm run build:web` pass with zero errors.

## Credits & Acknowledgements

- **Creator & Maintainer:** **Emil Sam Thomas**
- **Suggestions & Platform Improvements:** **Rinju Renny**

## Daily Current Affairs Sync

- **Daily Feed (`content/current-affairs/daily.json`):** Auto-updated daily at 06:00 IST (00:30 UTC) via `.github/workflows/daily-ca.yml` and `pipelines/ts/update-daily-ca.mjs` from official PIB India & Akashvani RSS feeds.
- **Static CA 2026–27 Dossier (`content/current-affairs/static-ca-2026.json`):** 29 high-yield Kerala PSC dossiers structured from Consolidated Overview → Subtopics → PSC Specifics with Tier A/B official citations.

## License

- **Code:** [MIT License](./LICENSE)
- **Content & Source Attribution:** See [CONTENT-LICENSE.md](./CONTENT-LICENSE.md)
