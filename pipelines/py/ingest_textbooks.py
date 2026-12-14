"""M3 Textbook Ingestion Pipeline: Object Storage, Tesseract --psm 3 + TSV confidence,
TOC Chapter Remapping, OCR Human-Review Queue, and SQLite FTS5 Index Builder.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import csv
import hashlib
import io
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest, open_drive_object_temp, upload_or_verify_object
from malayalam_text import normalize_for_search_index, normalize_malayalam_text
from ocr_spike import classify_pdf, refresh_windows_path

FLAGGED_CONFIDENCE_THRESHOLD = 0.80


def reconstruct_text_and_confidence_from_tsv(tsv_text: str) -> tuple[str, float]:
    """Rebuild reading-order paragraphs from Tesseract TSV output and compute mean confidence (0..1)."""
    reader = csv.DictReader(io.StringIO(tsv_text), delimiter="\t")
    lines_map: dict[tuple[int, int, int], list[str]] = {}
    confs: list[float] = []

    for row in reader:
        if row.get("level") != "5":
            continue
        word = (row.get("text") or "").strip()
        if not word:
            continue
        try:
            b = int(row.get("block_num") or 0)
            p = int(row.get("par_num") or 0)
            l = int(row.get("line_num") or 0)
        except ValueError:
            b, p, l = 0, 0, 0
        lines_map.setdefault((b, p, l), []).append(word)
        conf_raw = row.get("conf", "-1")
        try:
            c = float(conf_raw)
            if c >= 0:
                confs.append(c)
        except ValueError:
            pass

    ordered_lines: list[str] = []
    prev_block: int | None = None
    for key in sorted(lines_map.keys()):
        if prev_block is not None and key[0] != prev_block:
            ordered_lines.append("")
        ordered_lines.append(" ".join(lines_map[key]))
        prev_block = key[0]

    normalized = normalize_malayalam_text("\n".join(ordered_lines)).strip()
    mean_conf = round((sum(confs) / len(confs)) / 100.0, 4) if confs else 0.0
    mean_conf = max(0.0, min(1.0, mean_conf))
    return normalized, mean_conf


def _ocr_single_png_psm3(args: tuple[int, str, str]) -> tuple[int, str, float]:
    page_num, png_path, tesseract_bin = args
    env = os.environ.copy()
    env["OMP_THREAD_LIMIT"] = "1"
    res = subprocess.run(
        [tesseract_bin, png_path, "stdout", "-l", "mal+eng", "--psm", "3", "tsv"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
        check=True,
    )
    text, conf = reconstruct_text_and_confidence_from_tsv(res.stdout)
    return page_num, text, conf


def extract_raw_toc_entries(pages: list[dict[str, object]]) -> list[tuple[int, str, int]]:
    """Extract raw (chapter_no, title, printed_page) tuples from front/TOC pages."""
    entries: list[tuple[int, str, int]] = []
    skip_phrases = (
        "some symbols",
        "extended activities",
        "learning activity",
        "തുടർപ്രവർത്തനങ്ങൾ",
        "ചിഹ്നങ്ങൾ",
        "കണക്കു ചെയ്തുനോക്കാം",
    )
    toc_hit = False
    for p in pages[2:12]:
        text = str(p.get("text_nfc") or "")
        if not text:
            continue
        if re.search(r"(CONTENTS|ഉള്ളടക്കം|അധ്യായങ്ങൾ|UNITS)", text, re.IGNORECASE):
            toc_hit = True
        if not toc_hit:
            continue

        lines = [ln.strip(" \t|[]") for ln in text.splitlines() if ln.strip(" \t|[]")]
        i = 0
        while i < len(lines):
            ln = lines[i]
            low = ln.lower()
            if any(sp in low for sp in skip_phrases):
                i += 1
                continue

            # 1) Single-line: "1. Humanism 7-26" or "2 വൃത്തങ്ങളും കോണുകളും 31"
            m1 = re.match(
                r"^(?:(?:Unit|Chapter|അധ്യായം|യൂണിറ്റ്)\s*)?(\d{1,2})[.):\s-]+(.{3,95}?)(?:\s+\.{2,}\s*|\s+)(\d{1,3})(?:\s*-\s*\d{1,3})?$",
                ln,
                re.IGNORECASE,
            )
            if m1:
                cno, title, pno = int(m1.group(1)), m1.group(2).strip(" .:-|>"), int(m1.group(3))
                if 1 <= cno <= 30 and 3 <= pno <= 350 and re.search(r"[\u0D00-\u0D7FA-Za-z]{3,}", title):
                    entries.append((cno, title, pno))
                    i += 1
                    continue

            # 2) 3-line SCERT English layout: "1" / "Humanism" / "07-26"
            if re.fullmatch(r"\d{1,2}", ln) and i + 2 < len(lines):
                cand_title = lines[i + 1]
                m_rng = re.match(r"^(\d{1,3})(?:\s*-\s*\d{1,3})?$", lines[i + 2])
                if m_rng and not re.fullmatch(r"\d+", cand_title):
                    cno, title, pno = int(ln), cand_title.strip(" .:-|>"), int(m_rng.group(1))
                    if 1 <= cno <= 30 and 3 <= pno <= 350 and re.search(r"[\u0D00-\u0D7FA-Za-z]{3,}", title):
                        entries.append((cno, title, pno))
                        i += 3
                        continue

            # 3) 2-line SCERT layout: "3 Social Analysis: ..." / "47-64"
            m_head = re.match(r"^(?:(?:Unit|Chapter)\s*)?(\d{1,2})[.):\s-]+(.{3,95})$", ln, re.IGNORECASE)
            if m_head and i + 1 < len(lines):
                m_rng = re.match(r"^(\d{1,3})(?:\s*-\s*\d{1,3})?$", lines[i + 1])
                if m_rng:
                    cno, title, pno = int(m_head.group(1)), m_head.group(2).strip(" .:-|>"), int(m_rng.group(1))
                    if 1 <= cno <= 30 and 3 <= pno <= 350:
                        entries.append((cno, title, pno))
                        i += 2
                        continue

            i += 1
        if len(entries) >= 3 and not re.search(r"(CONTENTS|ഉള്ളടക്കം)", text, re.IGNORECASE):
            break
    return entries


def normalize_chapters(
    raw_entries: list[tuple[int, str, int]],
    medium: str,
    total_pages: int,
    part: int,
    part1_pages: int,
    subject_en: str,
    subject_ml: str,
) -> list[dict[str, object]]:
    """Remap Part 2 printed pages to PDF pages, drop OCR garbage, and compute page_start..page_end."""
    offset = part1_pages if part > 1 else 0
    cleaned: list[tuple[int, str, int]] = []
    seen_starts: set[int] = set()

    for raw_cno, raw_title, printed in raw_entries:
        pdf_page = printed - offset
        if pdf_page < 1 or pdf_page > total_pages:
            continue
        title = normalize_malayalam_text(raw_title)
        title = re.sub(r"^[\d\s|>\-.:˚]+", "", title)
        title = re.sub(r"[\d\s|>\-.:˚]+$", "", title).strip()
        latin = len(re.findall(r"[A-Za-z]", title))
        mal = len(re.findall(r"[\u0D00-\u0D7F]", title))
        if medium == "ml" and (latin >= 2 or mal < 4):
            continue
        if medium != "ml" and latin < 4:
            continue
        if pdf_page in seen_starts:
            continue
        seen_starts.add(pdf_page)
        cleaned.append((raw_cno, title, pdf_page))

    cleaned.sort(key=lambda item: item[2])

    chapters_out: list[dict[str, object]] = []
    for idx, (raw_cno, title, page_start) in enumerate(cleaned):
        next_start = cleaned[idx + 1][2] if idx + 1 < len(cleaned) else total_pages + 1
        page_end = max(page_start, min(total_pages, next_start - 1))
        ch_no = (idx + 1) if medium == "ml" else raw_cno
        title_obj = {"ml": title} if medium == "ml" else {"en": title}
        chapters_out.append(
            {
                "chapter_no": ch_no,
                "title": title_obj,
                "page_start": page_start,
                "page_end": page_end,
            }
        )

    if not chapters_out:
        chapters_out.append(
            {
                "chapter_no": 1,
                "title": {"ml": subject_ml, "en": f"{subject_en} (Part {part})"},
                "page_start": 1,
                "page_end": max(1, total_pages),
            }
        )
    return chapters_out


def ingest_textbooks(
    repo_root: Path,
    max_ocr_pages: int = 12,
    *,
    keep_local: bool = False,
    only_books: set[str] | None = None,
) -> dict[str, object]:
    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    pdftoppm_bin = shutil.which("pdftoppm")
    tesseract_bin = shutil.which("tesseract")
    if not pdftotext_bin or not pdftoppm_bin or not tesseract_bin:
        raise RuntimeError("Poppler and Tesseract binaries must be available on PATH.")

    incoming_tb = repo_root / "storage" / "incoming" / "textbooks"
    gt_dir = repo_root / "storage" / "incoming" / "ground_truth"
    cache_root = repo_root / "storage" / "ocr_cache"
    cache_root.mkdir(parents=True, exist_ok=True)
    content_tb_dir = repo_root / "content" / "textbooks"
    content_tb_dir.mkdir(parents=True, exist_ok=True)
    review_dir = repo_root / "content" / "queues" / "review"
    review_dir.mkdir(parents=True, exist_ok=True)
    fts_dir = repo_root / "storage" / "fts"
    fts_dir.mkdir(parents=True, exist_ok=True)
    fts_db_path = fts_dir / "kpsc_library.sqlite"

    dl_log_path = incoming_tb / "DOWNLOAD_LOG.json"
    dl_log = json.loads(dl_log_path.read_text(encoding="utf-8")) if dl_log_path.exists() else {"books": []}
    meta_by_file: dict[str, dict[str, object]] = {str(b["file_name"]): b for b in dl_log.get("books", [])}

    # Upload any newly dropped local textbook PDFs to Google Drive and optionally delete local copy
    if incoming_tb.exists():
        for local_pdf in sorted(incoming_tb.glob("*.pdf")):
            rel_key = f"textbooks/{local_pdf.name}"
            upload_or_verify_object(repo_root, rel_key, local_pdf, mime_type="application/pdf")
            if not keep_local:
                local_pdf.unlink(missing_ok=True)

    manifest = load_manifest(repo_root)
    manifest_objs: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]
    tb_keys = sorted(k for k in manifest_objs if k.startswith("textbooks/") and k.lower().endswith(".pdf"))

    part1_pages_by_key: dict[tuple[object, object, object], int] = {}
    for b in dl_log.get("books", []):
        if int(b.get("part") or 1) == 1:
            part1_pages_by_key[(b.get("class"), b.get("subject_en"), b.get("medium"))] = int(
                b.get("page_count") or 0
            )

    if fts_db_path.exists():
        fts_db_path.unlink()
    conn = sqlite3.connect(str(fts_db_path))
    conn.executescript(
        """
        CREATE TABLE textbooks_meta (
          textbook_id TEXT PRIMARY KEY,
          class_level INTEGER NOT NULL,
          subject_en TEXT NOT NULL,
          subject_ml TEXT NOT NULL,
          part TEXT NOT NULL,
          medium TEXT NOT NULL,
          edition_year INTEGER NOT NULL,
          total_pages INTEGER NOT NULL
        );
        CREATE TABLE textbook_pages (
          textbook_id TEXT NOT NULL,
          page_no INTEGER NOT NULL,
          chapter_no INTEGER,
          extraction_method TEXT NOT NULL,
          ocr_confidence REAL NOT NULL,
          review_status TEXT NOT NULL,
          text_nfc TEXT NOT NULL,
          PRIMARY KEY (textbook_id, page_no)
        );
        CREATE VIRTUAL TABLE textbook_pages_fts USING fts5(
          textbook_id UNINDEXED,
          page_no UNINDEXED,
          subject_en,
          subject_ml,
          text_nfc,
          norm_text,
          tokenize='unicode61'
        );
        """
    )

    summary_books = 0
    total_indexed_pages = 0
    total_flagged_pages = 0
    review_items_written = 0

    for rel_key in tb_keys:
        file_name = Path(rel_key).name
        textbook_id = Path(file_name).stem
        drive_rec = manifest_objs[rel_key]
        meta = meta_by_file.get(file_name, {})
        verified_sha = str(drive_rec.get("sha256") or meta.get("sha256") or "")

        existing_tb_path = content_tb_dir / f"{textbook_id}.json"
        existing_tb = (
            json.loads(existing_tb_path.read_text(encoding="utf-8"))
            if existing_tb_path.exists()
            else {}
        )
        total_pages = int(meta.get("page_count") or existing_tb.get("total_pages") or 0)
        medium_hint = str(meta.get("medium") or existing_tb.get("medium") or "ml")
        is_selectable = medium_hint == "en"

        cache_file = cache_root / f"{textbook_id}_psm3.json"
        cached_pages: dict[int, dict[str, object]] = {}
        if cache_file.exists():
            for item in json.loads(cache_file.read_text(encoding="utf-8")).get("pages", []):
                cached_pages[int(item["page_no"])] = item
        elif existing_tb.get("pages"):
            for item in existing_tb["pages"]:
                if item.get("text_nfc") or item.get("extraction_method") == "pdf_text":
                    cached_pages[int(item["page_no"])] = item

        need_remote_pdf = total_pages <= 0
        if only_books is not None and textbook_id not in only_books:
            need_remote_pdf = False
        elif not need_remote_pdf:
            if is_selectable:
                need_remote_pdf = any(
                    not (gt_dir / f"{textbook_id}_page_{p}.txt").exists()
                    and not (p in cached_pages and cached_pages[p].get("extraction_method") == "pdf_text")
                    for p in range(1, total_pages + 1)
                )
            else:
                target_last = total_pages if max_ocr_pages <= 0 else min(total_pages, max_ocr_pages)
                need_remote_pdf = any(
                    not (gt_dir / f"{textbook_id}_page_{p}.txt").exists()
                    and not (p in cached_pages and cached_pages[p].get("text_nfc"))
                    for p in range(1, target_last + 1)
                )

        pages: list[dict[str, object]] = []
        if not need_remote_pdf:
            for pno in range(1, total_pages + 1):
                gt_file = gt_dir / f"{textbook_id}_page_{pno}.txt"
                if gt_file.exists():
                    txt = normalize_malayalam_text(gt_file.read_text(encoding="utf-8")).strip()
                    pages.append(
                        {
                            "page_no": pno,
                            "text_nfc": txt,
                            "extraction_method": "manual_corrected",
                            "legacy_font_detected": not is_selectable,
                            "ocr_confidence": 1.0,
                            "review_status": "verified",
                        }
                    )
                elif pno in cached_pages:
                    pages.append(dict(cached_pages[pno]))
                else:
                    pages.append(
                        {
                            "page_no": pno,
                            "text_nfc": "",
                            "extraction_method": "ocr_tesseract",
                            "legacy_font_detected": True,
                            "ocr_confidence": 0.0,
                            "review_status": "pending",
                        }
                    )
        else:
            with open_drive_object_temp(repo_root, rel_key) as pdf_path:
                clf = classify_pdf(pdf_path, "textbook")
                total_pages = int(meta.get("page_count") or existing_tb.get("total_pages") or clf.page_count)
                is_selectable = clf.encoding_type == "selectable_unicode" or (
                    medium_hint == "en" and not clf.cmap_corrupted
                )
                if is_selectable:
                    for pno in range(1, total_pages + 1):
                        gt_file = gt_dir / f"{textbook_id}_page_{pno}.txt"
                        if gt_file.exists():
                            txt = normalize_malayalam_text(gt_file.read_text(encoding="utf-8")).strip()
                            pages.append(
                                {
                                    "page_no": pno,
                                    "text_nfc": txt,
                                    "extraction_method": "manual_corrected",
                                    "legacy_font_detected": False,
                                    "ocr_confidence": 1.0,
                                    "review_status": "verified",
                                }
                            )
                            continue
                        if pno in cached_pages and cached_pages[pno].get("extraction_method") == "pdf_text":
                            pages.append(cached_pages[pno])
                            continue
                        raw = subprocess.run(
                            [pdftotext_bin, "-enc", "UTF-8", "-f", str(pno), "-l", str(pno), str(pdf_path), "-"],
                            capture_output=True,
                            text=True,
                            encoding="utf-8",
                            errors="replace",
                            check=False,
                        ).stdout
                        clean_txt = normalize_malayalam_text(raw).strip()
                        item = {
                            "page_no": pno,
                            "text_nfc": clean_txt,
                            "extraction_method": "pdf_text",
                            "legacy_font_detected": False,
                            "ocr_confidence": 1.0,
                            "review_status": "verified",
                        }
                        cached_pages[pno] = item
                        pages.append(item)
                else:
                    target_last = total_pages if max_ocr_pages <= 0 else min(total_pages, max_ocr_pages)
                    missing = [
                        p
                        for p in range(1, target_last + 1)
                        if not (gt_dir / f"{textbook_id}_page_{p}.txt").exists()
                        and not (p in cached_pages and cached_pages[p].get("text_nfc"))
                    ]
                    if missing:
                        print(f"  OCR --psm 3 {textbook_id}: pages {missing[0]}..{missing[-1]} ({len(missing)}p)...", flush=True)
                        with tempfile.TemporaryDirectory() as tmp:
                            tmp_dir = Path(tmp)
                            prefix = tmp_dir / "pg"
                            subprocess.run(
                                [pdftoppm_bin, "-png", "-r", "165", "-f", str(missing[0]), "-l", str(missing[-1]), str(pdf_path), str(prefix)],
                                check=True,
                                capture_output=True,
                            )
                            tasks: list[tuple[int, str, str]] = []
                            for pno in missing:
                                exact = [m for m in tmp_dir.glob("pg-*.png") if int(m.stem.split("-")[-1]) == pno]
                                if exact:
                                    tasks.append((pno, str(exact[0]), tesseract_bin))
                            workers = min(4, max(1, os.cpu_count() or 2))
                            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
                                for pno, text, conf in pool.map(_ocr_single_png_psm3, tasks):
                                    status = "flagged" if conf < FLAGGED_CONFIDENCE_THRESHOLD else "pending"
                                    cached_pages[pno] = {
                                        "page_no": pno,
                                        "text_nfc": text,
                                        "extraction_method": "ocr_tesseract",
                                        "legacy_font_detected": True,
                                        "ocr_confidence": conf,
                                        "review_status": status,
                                    }
                        cache_file.write_text(
                            json.dumps(
                                {
                                    "textbook_id": textbook_id,
                                    "pages": [cached_pages[k] for k in sorted(cached_pages.keys())],
                                },
                                ensure_ascii=False,
                            ),
                            encoding="utf-8",
                        )
                    for pno in range(1, total_pages + 1):
                        gt_file = gt_dir / f"{textbook_id}_page_{pno}.txt"
                        if gt_file.exists():
                            txt = normalize_malayalam_text(gt_file.read_text(encoding="utf-8")).strip()
                            pages.append(
                                {
                                    "page_no": pno,
                                    "text_nfc": txt,
                                    "extraction_method": "manual_corrected",
                                    "legacy_font_detected": True,
                                    "ocr_confidence": 1.0,
                                    "review_status": "verified",
                                }
                            )
                        elif pno in cached_pages:
                            pages.append(dict(cached_pages[pno]))
                        else:
                            pages.append(
                                {
                                    "page_no": pno,
                                    "text_nfc": "",
                                    "extraction_method": "ocr_tesseract",
                                    "legacy_font_detected": True,
                                    "ocr_confidence": 0.0,
                                    "review_status": "pending",
                                }
                            )

        medium = str(meta.get("medium") or existing_tb.get("medium") or "ml")
        part_num = int(meta.get("part") or existing_tb.get("part") or 1)
        raw_cls = meta.get("class") or existing_tb.get("class_level") or 10
        class_level = int(raw_cls) if isinstance(raw_cls, int) or str(raw_cls).isdigit() else raw_cls
        subj_existing = existing_tb.get("subject") if isinstance(existing_tb.get("subject"), dict) else {}
        subject_en = str(meta.get("subject_en") or subj_existing.get("en") or textbook_id)
        subject_ml = str(meta.get("subject_ml") or subj_existing.get("ml") or textbook_id)
        edition_year = int(meta.get("edition_year") or existing_tb.get("edition_year") or 2025)
        board = str(
            meta.get("board")
            or existing_tb.get("board")
            or ("ncert" if textbook_id.startswith("ncert-") else "scert_kerala")
        )
        part1_pages = part1_pages_by_key.get((meta.get("class"), meta.get("subject_en"), medium), 0)

        existing_chapters = list(existing_tb.get("chapters") or [])
        raw_toc = extract_raw_toc_entries(pages)
        parsed_chapters = normalize_chapters(raw_toc, medium, total_pages, part_num, part1_pages, subject_en, subject_ml)
        if len(existing_chapters) >= 3 and (board == "ncert" or len(parsed_chapters) < 3 or len(existing_chapters) >= len(parsed_chapters)):
            chapters = existing_chapters
        else:
            chapters = parsed_chapters

        # Assign chapter_no per page based on chapter start..end
        for pg in pages:
            pno = int(pg["page_no"])
            matched_ch = next(
                (int(c["chapter_no"]) for c in chapters if int(c["page_start"]) <= pno <= int(c["page_end"])),
                None,
            )
            if matched_ch is not None:
                pg["chapter_no"] = matched_ch

        textbook_doc = {
            "textbook_id": textbook_id,
            "source_id": str(existing_tb.get("source_id") or textbook_id),
            "board": board,
            "class_level": class_level,
            "subject": {"en": subject_en, "ml": subject_ml},
            "part": str(part_num),
            "medium": medium,
            "edition_year": edition_year,
            "object_storage_key": rel_key,
            "gdrive_file_id": str(drive_rec["gdrive_file_id"]),
            "gdrive_url": str(drive_rec["gdrive_url"]),
            "sha256": verified_sha,
            "total_pages": total_pages,
            "chapters": chapters,
            "pages": pages,
        }
        (content_tb_dir / f"{textbook_id}.json").write_text(
            json.dumps(textbook_doc, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        conn.execute(
            "INSERT INTO textbooks_meta VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (textbook_id, class_level, subject_en, subject_ml, str(part_num), medium, edition_year, total_pages),
        )
        for pg in pages:
            txt_val = str(pg["text_nfc"])
            conn.execute(
                "INSERT INTO textbook_pages VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    textbook_id,
                    int(pg["page_no"]),
                    pg.get("chapter_no"),
                    str(pg["extraction_method"]),
                    float(pg["ocr_confidence"]),
                    str(pg["review_status"]),
                    txt_val,
                ),
            )
            if txt_val.strip():
                conn.execute(
                    "INSERT INTO textbook_pages_fts VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        textbook_id,
                        int(pg["page_no"]),
                        subject_en,
                        subject_ml,
                        txt_val,
                        normalize_for_search_index(txt_val),
                    ),
                )
                total_indexed_pages += 1

        flagged = [
            {"page_no": int(pg["page_no"]), "ocr_confidence": float(pg["ocr_confidence"])}
            for pg in pages
            if pg["review_status"] == "flagged"
        ]
        review_path = review_dir / f"ocr-{textbook_id}.json"
        if flagged:
            total_flagged_pages += len(flagged)
            lowest = min(flagged, key=lambda x: x["ocr_confidence"])
            rev_item = {
                "item_id": f"rev-ocr-{textbook_id}",
                "queue_type": "ocr_error",
                "entity_type": "textbook_page",
                "entity_id": textbook_id,
                "status": "open",
                "reason": (
                    f"{len(flagged)} OCR page(s) fell below {int(FLAGGED_CONFIDENCE_THRESHOLD * 100)}% "
                    f"confidence (lowest: p.{lowest['page_no']} at {round(lowest['ocr_confidence'] * 100, 1)}%)."
                ),
                "details": {
                    "flagged_pages": flagged,
                    "lowest_confidence_page": lowest["page_no"],
                    "ocr_pages_processed": sum(
                        1 for pg in pages if pg["extraction_method"] == "ocr_tesseract" and pg["text_nfc"]
                    ),
                },
                "created_at": f"{date.today().isoformat()}T00:00:00Z",
            }
            review_path.write_text(json.dumps(rev_item, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            review_items_written += 1
        elif review_path.exists():
            review_path.unlink()

        summary_books += 1

    conn.commit()
    conn.close()
    result = {
        "books_ingested": summary_books,
        "indexed_pages_fts5": total_indexed_pages,
        "flagged_ocr_pages": total_flagged_pages,
        "ocr_review_items": review_items_written,
        "fts_db_path": str(fts_db_path),
    }
    print(json.dumps(result, indent=2), flush=True)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--full-ocr", action="store_true", help="OCR all pages of legacy/CMap Malayalam PDFs.")
    parser.add_argument("--max-ocr-pages", type=int, default=12, help="Max pages per Malayalam PDF to OCR (default: 12).")
    parser.add_argument("--books", type=str, default="", help="Optional comma-separated textbook_ids to OCR.")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    only_set = {b.strip() for b in args.books.split(",") if b.strip()} or None
    ingest_textbooks(root, max_ocr_pages=0 if args.full_ocr else args.max_ocr_pages, only_books=only_set)
