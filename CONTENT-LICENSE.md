# Content Sourcing, Attribution & License Policy

Code in this repository is licensed under the MIT License (`LICENSE`). Educational content, metadata, and external references follow the sourcing and attribution rules below.

## 1. Original Authored Content

Original study summaries, mnemonics, practice MCQ explanations, and schema metadata authored for KPSC Self-Study (`content/lessons/`, `content/modules/`, `content/exams/`) are licensed under **CC BY-SA 4.0** unless otherwise noted, subject to third-party rights in cited source material.

## 2. Official Kerala PSC Documents (`A_official_kpsc`)

- **Sources**: Official syllabi, notifications, OMR question papers, and provisional/final answer keys published at `keralapsc.gov.in`.
- **Attribution**: Every ingested syllabus, question paper, and answer key links back to its registered source record in `content/sources/` with the official URL, access date, and SHA-256 checksum.
- **Non-Affiliation**: KPSC Self-Study is an independent study aid and is not affiliated with or endorsed by the Kerala Public Service Commission. Always confirm exam dates, eligibility, syllabi, and final keys against official KPSC announcements.

## 3. SCERT Kerala & NCERT Textbooks (`B_textbook`)

- **Sources**: SCERT Kerala (`samagra.kite.kerala.gov.in`) and NCERT (`ncert.nic.in`) textbooks.
- **Fair-Use Study Indexing & Raw PDF Exclusion**:
  - **Public study index & proof lookup:** `72` SCERT Kerala & NCERT textbooks (`9,855` pages) are indexed in compressed static shards and a unified SQLite FTS5 database for **non-commercial fair-use KPSC study search, syllabus-to-chapter mapping, chapter-level PYQ proof lookup, and Answer Key Objection verification**.
  - **Raw PDF exclusion:** Original proprietary textbook `.pdf` files are **strictly excluded** from Git and **never** bundled into the public static build (`apps/web/dist/`), stored solely as private backup archives (`config/gdrive-manifest.json`), and enforced automatically by `packages/core/test/m3-library.test.ts`.
  - **Structured study companions:** Alongside searchable page proofs, original lesson summaries, structured fact tables, and 560 bilingual practice MCQs in `content/lessons/` are newly authored study aids.
- **Per-Chapter Attribution**: Every textbook reference in exam syllabus mappings (`content/exams/`), past papers (`content/papers/`), and lesson citations (`content/lessons/`) attributes the specific source at chapter/page granularity using `textbook_id`, `chapter_no`, `chapter_title` (when mapped), and `page_from`–`page_to`, linking back to the official portal metadata in `content/sources/`.

## 4. Statutes, Government Portals & Secondary Sources (`C`–`F`)

- **Tiers `C_kerala_govt`, `D_statute`, `E_central_govt`**: Cited to official portals (`prd.kerala.gov.in`, `spb.kerala.gov.in`, `indiacode.nic.in`, `pib.gov.in`, `rbi.org.in`) with document/section references and verification dates.
- **Tier `F_secondary`**: Used only when Tiers `A`–`E` lack an official downloadable copy (for example, historical past papers mirrored on archive sites). Secondary records require explicit provenance notes and are badged as secondary sources in the UI.

## 5. Takedown & Corrections

If any excerpt, attribution, or factual claim is inaccurate or should be updated or removed, open an issue in this repository or submit an error report through the app.
