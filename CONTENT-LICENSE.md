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
- **Local Indexing vs. Public Serving (No Full-Text Reproduction)**:
  - **Local author/verification index only:** The 22 SCERT Kerala textbooks (`624` pages) are indexed in a local SQLite FTS5 database solely for offline author search, syllabus-to-chapter mapping, and citation verification. Raw textbook PDFs and extracted page text (`pages[]`) are **excluded** from Git and **never** bundled into the public static build (`apps/web/dist/`), enforced by automated build tests (`packages/core/test/m3-library.test.ts`).
  - **What is served publicly:** Public pages serve **only original study summaries, structured fact tables, and short factual anchors** — never verbatim chapters, full textbook prose, or downloadable textbook copies.
- **Per-Chapter Attribution**: Every textbook reference in exam syllabus mappings (`content/exams/`) and lesson citations (`content/lessons/`) attributes the specific source at chapter/page granularity using `textbook_id`, `chapter_no`, `chapter_title` (when mapped), and `page_from`–`page_to`, linking back to the official portal metadata in `content/sources/`.

## 4. Statutes, Government Portals & Secondary Sources (`C`–`F`)

- **Tiers `C_kerala_govt`, `D_statute`, `E_central_govt`**: Cited to official portals (`prd.kerala.gov.in`, `spb.kerala.gov.in`, `indiacode.nic.in`, `pib.gov.in`, `rbi.org.in`) with document/section references and verification dates.
- **Tier `F_secondary`**: Used only when Tiers `A`–`E` lack an official downloadable copy (for example, historical past papers mirrored on archive sites). Secondary records require explicit provenance notes and are badged as secondary sources in the UI.

## 5. Takedown & Corrections

If any excerpt, attribution, or factual claim is inaccurate or should be updated or removed, open an issue in this repository or submit an error report through the app.
