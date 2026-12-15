"""Multi-Board Textbook Expansion Pipeline (SCERT Kerala Std 5-7 & +1/+2 + NCERT Std 6-12).

Downloads official English-medium selectable-Unicode textbooks into ephemeral temp
directories (zero persistent local PDFs), extracts full page text & chapter TOCs,
uploads single verified PDFs to Google Drive with rate-limit pacing, and writes
schema-valid SourceDocument + TextbookDocument JSONs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
from datetime import date
from pathlib import Path

import pypdf
import requests
import urllib3

urllib3.disable_warnings()

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import upload_or_verify_object  # noqa: E402
from ingest_textbooks import extract_raw_toc_entries, normalize_chapters  # noqa: E402
from malayalam_text import normalize_malayalam_text  # noqa: E402
from ocr_spike import refresh_windows_path  # noqa: E402

SAMAGRA_API = "https://samagra.kite.kerala.gov.in/v2/api/public/getSubjectTextbooks"
NCERT_BASE = "https://ncert.nic.in/textbook/pdf"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) KPSC-Self-Study/2.0"}

# 26 Verified NCERT Std 6-12 Books (fetched chapter-by-chapter via curl.exe to bypass NIC SSL/5MB resets)
NCERT_SPECS: list[dict[str, object]] = [
    {"id": "ncert-std6-social-en", "code": "fees1", "chapters": 14, "cls": 6, "sub_en": "Social Science (Exploring Society)", "sub_ml": "സാമൂഹ്യശാസ്ത്രം (NCERT Std 6)", "year": 2025},
    {"id": "ncert-std6-science-en", "code": "fecu1", "chapters": 12, "cls": 6, "sub_en": "Science (Curiosity)", "sub_ml": "ശാസ്ത്രം (NCERT Std 6)", "year": 2025},
    {"id": "ncert-std7-history-en", "code": "gess1", "chapters": 8, "cls": 7, "sub_en": "History (Our Pasts II)", "sub_ml": "ഇന്ത്യൻ ചരിത്രം (NCERT Std 7)", "year": 2024},
    {"id": "ncert-std7-geography-en", "code": "gess2", "chapters": 7, "cls": 7, "sub_en": "Geography (Our Environment)", "sub_ml": "ഭൂമിശാസ്ത്രം (NCERT Std 7)", "year": 2024},
    {"id": "ncert-std7-science-en", "code": "gesc1", "chapters": 13, "cls": 7, "sub_en": "Science", "sub_ml": "ശാസ്ത്രം (NCERT Std 7)", "year": 2024},
    {"id": "ncert-std8-history-en", "code": "hess2", "chapters": 8, "cls": 8, "sub_en": "History (Our Pasts III)", "sub_ml": "ആധുനിക ഇന്ത്യൻ ചരിത്രം (NCERT Std 8)", "year": 2024},
    {"id": "ncert-std8-polity-en", "code": "hess3", "chapters": 8, "cls": 8, "sub_en": "Polity (Social and Political Life III)", "sub_ml": "പൗരശാസ്ത്രം (NCERT Std 8)", "year": 2024},
    {"id": "ncert-std8-geography-en", "code": "hess4", "chapters": 5, "cls": 8, "sub_en": "Geography (Resources and Development)", "sub_ml": "ഭൂമിശാസ്ത്രം (NCERT Std 8)", "year": 2024},
    {"id": "ncert-std8-science-en", "code": "hesc1", "chapters": 13, "cls": 8, "sub_en": "Science", "sub_ml": "ശാസ്ത്രം (NCERT Std 8)", "year": 2024},
    {"id": "ncert-std9-science-en", "code": "iesc1", "chapters": 12, "cls": 9, "sub_en": "Science", "sub_ml": "ശാസ്ത്രം (NCERT Std 9)", "year": 2025},
    {"id": "ncert-std9-social-part1-en", "code": "iest1", "chapters": 9, "cls": 9, "sub_en": "Social Science Part 1 (Exploring Society)", "sub_ml": "സാമൂഹ്യശാസ്ത്രം ഭാഗം 1 (NCERT Std 9)", "year": 2026},
    {"id": "ncert-std9-social-part2-en", "code": "iest2", "chapters": 6, "cls": 9, "sub_en": "Social Science Part 2 (Exploring Society)", "sub_ml": "സാമൂഹ്യശാസ്ത്രം ഭാഗം 2 (NCERT Std 9)", "year": 2026},
    {"id": "ncert-std9-maths-part1-en", "code": "iemh1", "chapters": 8, "cls": 9, "sub_en": "Mathematics Part 1", "sub_ml": "ഗണിതം ഭാഗം 1 (NCERT Std 9)", "year": 2026},
    {"id": "ncert-std9-maths-part2-en", "code": "iemh2", "chapters": 6, "cls": 9, "sub_en": "Mathematics Part 2", "sub_ml": "ഗണിതം ഭാഗം 2 (NCERT Std 9)", "year": 2026},
    {"id": "ncert-std10-geography-en", "code": "jess1", "chapters": 7, "cls": 10, "sub_en": "Geography (Contemporary India II)", "sub_ml": "ഇന്ത്യൻ ഭൂമിശാസ്ത്രം (NCERT Std 10)", "year": 2025},
    {"id": "ncert-std10-economics-en", "code": "jess2", "chapters": 5, "cls": 10, "sub_en": "Economics (Economic Development)", "sub_ml": "സാമ്പത്തികശാസ്ത്രം (NCERT Std 10)", "year": 2025},
    {"id": "ncert-std10-history-en", "code": "jess3", "chapters": 5, "cls": 10, "sub_en": "History (India and Contemporary World II)", "sub_ml": "ചരിത്രം (NCERT Std 10)", "year": 2025},
    {"id": "ncert-std10-polity-en", "code": "jess4", "chapters": 5, "cls": 10, "sub_en": "Polity (Democratic Politics II)", "sub_ml": "ജനാധിപത്യ രാഷ്ട്രീയം (NCERT Std 10)", "year": 2025},
    {"id": "ncert-std10-science-en", "code": "jesc1", "chapters": 13, "cls": 10, "sub_en": "Science", "sub_ml": "ശാസ്ത്രം (NCERT Std 10)", "year": 2025},
    {"id": "ncert-std11-geography-india-en", "code": "kegy1", "chapters": 6, "cls": 11, "sub_en": "Geography (India: Physical Environment)", "sub_ml": "ഇന്ത്യൻ ഭൂമിശാസ്ത്രം (NCERT +1)", "year": 2025},
    {"id": "ncert-std11-geography-phys-en", "code": "kegy2", "chapters": 14, "cls": 11, "sub_en": "Geography (Physical Geography)", "sub_ml": "ഭൗതിക ഭൂമിശാസ്ത്രം (NCERT +1)", "year": 2025},
    {"id": "ncert-std11-polity-const-en", "code": "keps2", "chapters": 10, "cls": 11, "sub_en": "Polity (Indian Constitution at Work)", "sub_ml": "ഇന്ത്യൻ ഭരണഘടന (NCERT +1)", "year": 2025},
    {"id": "ncert-std11-economics-india-en", "code": "keec1", "chapters": 8, "cls": 11, "sub_en": "Economics (Indian Economic Development)", "sub_ml": "ഇന്ത്യൻ സമ്പദ്‌വ്യവസ്ഥ (NCERT +1)", "year": 2025},
    {"id": "ncert-std11-history-world-en", "code": "kehs1", "chapters": 7, "cls": 11, "sub_en": "History (Themes in World History)", "sub_ml": "ലോകചരിത്രം (NCERT +1)", "year": 2025},
    {"id": "ncert-std12-history-part1-en", "code": "lehs1", "chapters": 4, "cls": 12, "sub_en": "History (Themes in Indian History I)", "sub_ml": "ഇന്ത്യൻ ചരിത്രം ഭാഗം 1 (NCERT +2)", "year": 2025},
    {"id": "ncert-std12-history-part2-en", "code": "lehs2", "chapters": 4, "cls": 12, "sub_en": "History (Themes in Indian History II)", "sub_ml": "ഇന്ത്യൻ ചരിത്രം ഭാഗം 2 (NCERT +2)", "year": 2025},
    {"id": "ncert-std12-history-part3-en", "code": "lehs3", "chapters": 4, "cls": 12, "sub_en": "History (Themes in Indian History III)", "sub_ml": "ഇന്ത്യൻ ചരിത്രം ഭാഗം 3 (NCERT +2)", "year": 2025},
    {"id": "ncert-std12-geography-india-en", "code": "legy2", "chapters": 9, "cls": 12, "sub_en": "Geography (India: People & Economy)", "sub_ml": "ഇന്ത്യ: ജനങ്ങളും സമ്പദ്‌വ്യവസ്ഥയും (NCERT +2)", "year": 2025},
    {"id": "ncert-std12-polity-india-en", "code": "leps2", "chapters": 8, "cls": 12, "sub_en": "Polity (Politics Since Independence)", "sub_ml": "സ്വതന്ത്ര ഇന്ത്യയിലെ രാഷ്ട്രീയം (NCERT +2)", "year": 2025},
    {"id": "ncert-std12-macroeconomics-en", "code": "leec1", "chapters": 6, "cls": 12, "sub_en": "Economics (Introductory Macroeconomics)", "sub_ml": "സ്ഥൂല സാമ്പത്തികശാസ്ത്രം (NCERT +2)", "year": 2025},
    {"id": "ncert-std8-maths-en", "code": "hemh1", "chapters": 13, "cls": 8, "sub_en": "Mathematics", "sub_ml": "ഗണിതം (NCERT Std 8)", "year": 2025},
    {"id": "ncert-std10-maths-en", "code": "jemh1", "chapters": 14, "cls": 10, "sub_en": "Mathematics", "sub_ml": "ഗണിതം (NCERT Std 10)", "year": 2025},
]

# High-yield SCERT +1/+2 English-Medium Books (complementing NCERT without duplicating)
SCERT_11_12_SPECS: list[dict[str, object]] = [
    {"id": "scert-kl-std11-gandhian-en", "cls": 11, "sub_match": "gandhian", "url_match": "gandhian", "part": 1, "sub_en": "Gandhian Studies", "sub_ml": "ഗാന്ധിയൻ പഠനം"},
    {"id": "scert-kl-std11-computer-en", "cls": 11, "sub_match": "computer science", "url_match": "computer science", "part": 1, "sub_en": "Computer Science", "sub_ml": "കമ്പ്യൂട്ടർ സയൻസ്"},
    {"id": "scert-kl-std11-sociology-part1-en", "cls": 11, "sub_match": "sociology", "url_match": "introducingsociology", "part": 1, "sub_en": "Sociology I (Introducing Sociology)", "sub_ml": "സോഷ്യോളജി ഭാഗം 1"},
    {"id": "scert-kl-std11-physics-part1-en", "cls": 11, "sub_match": "physics", "url_match": "physics_", "part": 1, "sub_en": "Physics", "sub_ml": "ഭൗതികശാസ്ത്രം"},
    {"id": "scert-kl-std11-chemistry-part1-en", "cls": 11, "sub_match": "chemistry", "url_match": "chemistry_1", "part": 1, "sub_en": "Chemistry", "sub_ml": "രസതന്ത്രം"},
    {"id": "scert-kl-std11-biology-en", "cls": 11, "sub_match": "biology", "url_match": "biology", "part": 1, "sub_en": "Biology", "sub_ml": "ജീവശാസ്ത്രം"},
    {"id": "scert-kl-std11-polity-theory-en", "cls": 11, "sub_match": "political science", "url_match": "politicaltheory", "part": 1, "sub_en": "Political Science (Political Theory)", "sub_ml": "പൊളിറ്റിക്കൽ തിയറി"},
    {"id": "scert-kl-std11-economics-stats-en", "cls": 11, "sub_match": "economics", "url_match": "staticsforeconomics", "part": 1, "sub_en": "Economics (Statistics for Economics)", "sub_ml": "സാമ്പത്തികശാസ്ത്ര സ്ഥിതിവിവരക്കണക്ക്"},
    {"id": "scert-kl-std12-gandhian-en", "cls": 12, "sub_match": "gandhian", "url_match": "gandhian", "part": 1, "sub_en": "Gandhian Studies", "sub_ml": "ഗാന്ധിയൻ പഠനം"},
    {"id": "scert-kl-std12-computer-part1-en", "cls": 12, "sub_match": "computer science", "url_match": "computersciencepart1", "part": 1, "sub_en": "Computer Science", "sub_ml": "കമ്പ്യൂട്ടർ സയൻസ്"},
    {"id": "scert-kl-std12-computer-part2-en", "cls": 12, "sub_match": "computer science", "url_match": "computersciencepart2", "part": 2, "sub_en": "Computer Science", "sub_ml": "കമ്പ്യൂട്ടർ സയൻസ്"},
    {"id": "scert-kl-std12-sociology-part1-en", "cls": 12, "sub_match": "sociology", "url_match": "sociology_1", "part": 1, "sub_en": "Sociology I (Indian Society)", "sub_ml": "സോഷ്യോളജി ഭാഗം 1"},
    {"id": "scert-kl-std12-biology-en", "cls": 12, "sub_match": "biology", "url_match": "biology", "part": 1, "sub_en": "Biology", "sub_ml": "ജീവശാസ്ത്രം"},
    {"id": "scert-kl-std12-economics-part1-en", "cls": 12, "sub_match": "economics", "url_match": "1781158220334", "part": 1, "sub_en": "Economics Part 1 (Microeconomics)", "sub_ml": "സൂക്ഷ്മ സാമ്പത്തികശാസ്ത്രം (SCERT +2)"},
    {"id": "scert-kl-std12-economics-part2-en", "cls": 12, "sub_match": "economics", "url_match": "1781159167164", "part": 2, "sub_en": "Economics Part 2 (Macroeconomics)", "sub_ml": "സ്ഥൂല സാമ്പത്തികശാസ്ത്രം (SCERT +2)"},
]


def _get_content_length(url: str) -> int | None:
    res = subprocess.run(
        ["curl.exe", "-k", "-sS", "-I", "-L", "--max-time", "20", "-A", HEADERS["User-Agent"], url],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        return None
    lengths = re.findall(r"(?im)^content-length:\s*(\d+)\s*$", res.stdout)
    return int(lengths[-1]) if lengths else None


def _download_with_ranges(url: str, dest: Path, chunk_bytes: int = 900_000) -> bool:
    total = _get_content_length(url)
    if not total or total < 2048:
        return False
    parts_dir = dest.parent / f".chunks_{dest.stem}"
    parts_dir.mkdir(parents=True, exist_ok=True)
    try:
        offset = 0
        idx = 0
        slice_paths: list[Path] = []
        while offset < total:
            end = min(total - 1, offset + chunk_bytes - 1)
            expected = end - offset + 1
            sl = parts_dir / f"part_{idx:03d}.bin"
            ok = False
            for attempt in range(4):
                res = subprocess.run(
                    [
                        "curl.exe",
                        "-k",
                        "-sS",
                        "-L",
                        "-r",
                        f"{offset}-{end}",
                        "--max-time",
                        "20",
                        "-A",
                        HEADERS["User-Agent"],
                        "-o",
                        str(sl),
                        url,
                    ],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if res.returncode == 0 and sl.exists() and sl.stat().st_size == expected:
                    ok = True
                    break
                time.sleep(0.5 * (attempt + 1))
            if not ok:
                return False
            slice_paths.append(sl)
            offset = end + 1
            idx += 1

        with dest.open("wb") as out_fh:
            for sl in slice_paths:
                out_fh.write(sl.read_bytes())
        return dest.exists() and dest.stat().st_size == total and dest.read_bytes()[:5] == b"%PDF-"
    finally:
        shutil.rmtree(parts_dir, ignore_errors=True)


def _curl_download(url: str, dest: Path, timeout_sec: int = 45) -> bool:
    if "ncert.nic.in" in url:
        clen = _get_content_length(url)
        if clen and clen > 1_200_000:
            if _download_with_ranges(url, dest):
                return True
    for attempt in range(3):
        cmd = [
            "curl.exe",
            "-k",
            "-sS",
            "-L",
            "--retry",
            "2",
            "--max-time",
            str(timeout_sec),
            "-A",
            HEADERS["User-Agent"],
            "-o",
            str(dest),
            url,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if res.returncode == 0 and dest.exists() and dest.stat().st_size > 2048 and dest.read_bytes()[:5] == b"%PDF-":
            return True
        time.sleep(1.5 * (attempt + 1))
    if "ncert.nic.in" in url:
        return _download_with_ranges(url, dest)
    return False


def _extract_pdf_pages_digital(pdf_path: Path, pdftotext_bin: str) -> list[dict[str, object]]:
    reader = pypdf.PdfReader(str(pdf_path))
    total_pages = len(reader.pages)
    pages: list[dict[str, object]] = []
    for pno in range(1, total_pages + 1):
        res = subprocess.run(
            [pdftotext_bin, "-enc", "UTF-8", "-f", str(pno), "-l", str(pno), str(pdf_path), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        txt = normalize_malayalam_text(res.stdout).strip()
        pages.append(
            {
                "page_no": pno,
                "text_nfc": txt,
                "extraction_method": "pdf_text",
                "legacy_font_detected": False,
                "ocr_confidence": 1.0,
                "review_status": "verified",
            }
        )
    return pages


def _build_fallback_units(total_pages: int, subject_en: str, subject_ml: str) -> list[dict[str, object]]:
    n_units = min(6, max(3, total_pages // 18))
    step = max(1, total_pages // n_units)
    chapters: list[dict[str, object]] = []
    cur = 1
    for i in range(1, n_units + 1):
        end = total_pages if i == n_units else min(total_pages, cur + step - 1)
        chapters.append(
            {
                "chapter_no": i,
                "title": {
                    "en": f"Unit {i}: {subject_en} (pp. {cur}–{end})",
                    "ml": f"യൂണിറ്റ് {i}: {subject_ml} (പേജ് {cur}–{end})",
                },
                "page_start": cur,
                "page_end": end,
            }
        )
        cur = end + 1
        if cur > total_pages:
            break
    return chapters


def _assign_chapters_to_pages(pages: list[dict[str, object]], chapters: list[dict[str, object]]) -> None:
    for pg in pages:
        pno = int(pg["page_no"])
        matched = next(
            (int(c["chapter_no"]) for c in chapters if int(c["page_start"]) <= pno <= int(c["page_end"])),
            int(chapters[0]["chapter_no"]) if chapters else 1,
        )
        pg["chapter_no"] = matched


def _write_source_and_textbook(
    repo_root: Path,
    *,
    tb_id: str,
    board: str,
    cls: int,
    subject_en: str,
    subject_ml: str,
    part: str,
    edition_year: int,
    publisher: str,
    url: str,
    pdf_path: Path,
    chapters: list[dict[str, object]],
    pages: list[dict[str, object]],
    force_update: bool = False,
) -> None:
    today = date.today().isoformat()
    rel_key = f"textbooks/{tb_id}.pdf"
    uploaded: dict[str, object] | None = None
    try:
        uploaded = upload_or_verify_object(
            repo_root,
            rel_key,
            pdf_path,
            mime_type="application/pdf",
            force_update=force_update,
        )
    except Exception as exc:
        print(f"  [INFO] Skipping optional Google Drive mirror for {tb_id}: {exc}", flush=True)
    sha = hashlib.sha256(pdf_path.read_bytes()).hexdigest()

    board_tag = "NCERT" if board == "ncert" else "SCERT Kerala"
    part_sfx = f" Part {part}" if part and part != "1" or "Part" not in subject_en else ""
    title_en = f"{board_tag} Std {cls} {subject_en}{part_sfx} (English Medium)"

    src_doc = {
        "source_id": tb_id,
        "source_tier": "B_textbook",
        "kind": "textbook",
        "title": {"en": title_en, "ml": subject_ml},
        "publisher": publisher,
        "url": url,
        "publication_year": edition_year,
        "accessed_at": today,
        "last_verified": today,
        "object_storage_key": rel_key,
        "sha256": sha,
        "verified_status": "verified",
    }
    if uploaded and uploaded.get("gdrive_file_id"):
        src_doc["gdrive_file_id"] = str(uploaded["gdrive_file_id"])
        src_doc["gdrive_url"] = str(uploaded["gdrive_url"])
    (repo_root / "content" / "sources" / f"{tb_id}.json").write_text(
        json.dumps(src_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    tb_doc = {
        "textbook_id": tb_id,
        "source_id": tb_id,
        "board": board,
        "class_level": cls,
        "subject": {"en": subject_en, "ml": subject_ml},
        "part": str(part),
        "medium": "en",
        "edition_year": edition_year,
        "object_storage_key": rel_key,
        "sha256": sha,
        "total_pages": len(pages),
        "chapters": chapters,
        "pages": pages,
    }
    if uploaded and uploaded.get("gdrive_file_id"):
        tb_doc["gdrive_file_id"] = str(uploaded["gdrive_file_id"])
        tb_doc["gdrive_url"] = str(uploaded["gdrive_url"])
    (repo_root / "content" / "textbooks" / f"{tb_id}.json").write_text(
        json.dumps(tb_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def _samagra_full_url(rel_pdf: str) -> str:
    if rel_pdf.startswith("/eng/") or rel_pdf.startswith("/mal/"):
        base = "https://samagra.kite.kerala.gov.in/files/samagra-resource/uploads2/tbookscmq"
    else:
        base = "https://samagra.kite.kerala.gov.in/files/samagra-resource/uploads/tbookscmq"
    return f"{base}{urllib.parse.quote(rel_pdf, safe='/()_-.')}"


def _fetch_samagra_class(session: requests.Session, cls: int, med_id: int = 2) -> tuple[dict[int, str], list[dict[str, object]]]:
    r = session.get(f"{SAMAGRA_API}/{med_id}/{cls}", timeout=20, verify=False)
    r.raise_for_status()
    data = r.json()["data"]
    subj_map = {int(s["id"]): str(s["subjectName"]) for s in data.get("subjectData", [])}
    return subj_map, list(data.get("textbookData", []))


def ingest_scert_5_7(repo_root: Path, session: requests.Session, pdftotext_bin: str, force: bool = False) -> int:
    added = 0
    seen_hashes: set[str] = set()
    for p in (repo_root / "content" / "textbooks").glob("*.json"):
        try:
            seen_hashes.add(str(json.loads(p.read_text(encoding="utf-8")).get("sha256") or ""))
        except Exception:
            pass

    for cls in (5, 6, 7, 8):
        subj_map, tb_rows = _fetch_samagra_class(session, cls, med_id=2)
        grouped: dict[str, list[tuple[str, str]]] = {"social": [], "basicscience": []}
        for row in tb_rows:
            sid = int(row.get("subjectId") or 0)
            sname = subj_map.get(sid, "").lower()
            rel = str(row.get("chapterPdfUrl") or "")
            if not rel.lower().endswith(".pdf"):
                continue
            cname = str(row.get("chapterName") or "")
            if "social science" in sname:
                grouped["social"].append((cname, _samagra_full_url(rel)))
            elif "basic science" in sname:
                grouped["basicscience"].append((cname, _samagra_full_url(rel)))

        for skey, entries in grouped.items():
            # Deduplicate URLs preserving order
            uniq_entries: list[tuple[str, str]] = []
            seen_u: set[str] = set()
            for cn, u in entries:
                if u not in seen_u:
                    seen_u.add(u)
                    uniq_entries.append((cn, u))

            subj_en = "Social Science" if skey == "social" else "Basic Science"
            subj_ml = "സാമൂഹ്യശാസ്ത്രം" if skey == "social" else "അടിസ്ഥാന ശാസ്ത്രം"

            used_parts: set[int] = set()
            for idx, (cname, pdf_url) in enumerate(uniq_entries, start=1):
                part_guess = 2 if re.search(r"part[\s_-]*(?:ii|2)\b", f"{cname} {pdf_url}", re.I) else idx
                if part_guess in used_parts:
                    part_guess = 1 if 1 not in used_parts else max(used_parts) + 1
                used_parts.add(part_guess)

                tb_id = f"scert-kl-std{cls}-{skey}-part{part_guess}-en"
                if (repo_root / "content" / "textbooks" / f"{tb_id}.json").exists() and not force:
                    print(f"[SKIP] {tb_id} already exists.", flush=True)
                    continue

                print(f"[SCERT 5-7] Downloading {tb_id} <- {pdf_url}", flush=True)
                with tempfile.TemporaryDirectory(prefix="scert57-") as tmp:
                    pdf_path = Path(tmp) / f"{tb_id}.pdf"
                    if not _curl_download(pdf_url, pdf_path, timeout_sec=90):
                        print(f"  [ERR] Failed to download {tb_id}", flush=True)
                        continue
                    sha = hashlib.sha256(pdf_path.read_bytes()).hexdigest()
                    if sha in seen_hashes and not force:
                        print(f"  [SKIP-DUP] {tb_id} duplicate SHA-256 of existing book.", flush=True)
                        continue
                    pages = _extract_pdf_pages_digital(pdf_path, pdftotext_bin)
                    if sum(1 for pg in pages if pg["text_nfc"]) < 10:
                        print(f"  [ERR] {tb_id}: too few text pages extracted.", flush=True)
                        continue
                    raw_toc = extract_raw_toc_entries(pages)
                    chapters = normalize_chapters(raw_toc, "en", len(pages), part_guess, 0, subj_en, subj_ml)
                    if len(chapters) < 3:
                        chapters = _build_fallback_units(len(pages), subj_en, subj_ml)
                    _assign_chapters_to_pages(pages, chapters)
                    _write_source_and_textbook(
                        repo_root,
                        tb_id=tb_id,
                        board="scert_kerala",
                        cls=cls,
                        subject_en=subj_en,
                        subject_ml=subj_ml,
                        part=str(part_guess),
                        edition_year=2025,
                        publisher="SCERT Kerala (Samagra KITE)",
                        url=pdf_url,
                        pdf_path=pdf_path,
                        chapters=chapters,
                        pages=pages,
                    )
                    seen_hashes.add(sha)
                    added += 1
                    print(f"  [OK] {tb_id}: {len(pages)}p, {len(chapters)} chapters", flush=True)
    return added


def ingest_scert_11_12(repo_root: Path, session: requests.Session, pdftotext_bin: str, force: bool = False) -> int:
    added = 0
    cache_cls: dict[int, tuple[dict[int, str], list[dict[str, object]]]] = {}
    for spec in SCERT_11_12_SPECS:
        tb_id = str(spec["id"])
        if (repo_root / "content" / "textbooks" / f"{tb_id}.json").exists() and not force:
            print(f"[SKIP] {tb_id} already exists.", flush=True)
            continue
        cls = int(spec["cls"])
        if cls not in cache_cls:
            cache_cls[cls] = _fetch_samagra_class(session, cls, med_id=2)
        subj_map, tb_rows = cache_cls[cls]

        sub_pat = str(spec["sub_match"]).lower()
        url_pat = str(spec["url_match"]).lower()
        matched_url = None
        for row in tb_rows:
            sname = subj_map.get(int(row.get("subjectId") or 0), "").lower()
            rel = str(row.get("chapterPdfUrl") or "")
            if not rel.lower().endswith(".pdf"):
                continue
            if sub_pat in sname and url_pat in rel.lower():
                matched_url = _samagra_full_url(rel)
                break
        if not matched_url:
            # Fallback match on URL/chapterName alone
            for row in tb_rows:
                rel = str(row.get("chapterPdfUrl") or "")
                cname = str(row.get("chapterName") or "").lower()
                if rel.lower().endswith(".pdf") and (url_pat in rel.lower() or sub_pat in cname):
                    matched_url = _samagra_full_url(rel)
                    break
        if not matched_url:
            print(f"  [MISS] {tb_id}: no Samagra URL matched.", flush=True)
            continue

        print(f"[SCERT +1/+2] Downloading {tb_id} <- {matched_url}", flush=True)
        with tempfile.TemporaryDirectory(prefix="scert11-") as tmp:
            pdf_path = Path(tmp) / f"{tb_id}.pdf"
            if not _curl_download(matched_url, pdf_path, timeout_sec=120):
                print(f"  [ERR] Failed to download {tb_id}", flush=True)
                continue
            pages = _extract_pdf_pages_digital(pdf_path, pdftotext_bin)
            if sum(1 for pg in pages if pg["text_nfc"]) < 10:
                print(f"  [ERR] {tb_id}: too few text pages extracted.", flush=True)
                continue
            subj_en = str(spec["sub_en"])
            subj_ml = str(spec["sub_ml"])
            part = int(spec["part"])
            raw_toc = extract_raw_toc_entries(pages)
            chapters = normalize_chapters(raw_toc, "en", len(pages), part, 0, subj_en, subj_ml)
            if len(chapters) < 3:
                chapters = _build_fallback_units(len(pages), subj_en, subj_ml)
            _assign_chapters_to_pages(pages, chapters)
            _write_source_and_textbook(
                repo_root,
                tb_id=tb_id,
                board="scert_kerala",
                cls=cls,
                subject_en=subj_en,
                subject_ml=subj_ml,
                part=str(part),
                edition_year=2025,
                publisher="SCERT Kerala (Samagra KITE)",
                url=matched_url,
                pdf_path=pdf_path,
                chapters=chapters,
                pages=pages,
            )
            added += 1
            print(f"  [OK] {tb_id}: {len(pages)}p, {len(chapters)} chapters", flush=True)
    return added


def _extract_ncert_chapter_title(ch_pdf: Path, pdftotext_bin: str, fallback: str) -> str:
    res = subprocess.run(
        [pdftotext_bin, "-enc", "UTF-8", "-f", "1", "-l", "1", str(ch_pdf), "-"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in res.stdout.splitlines() if ln.strip()]
    skip = re.compile(
        r"^(?:rationalised|reprint|\d{4}-\d{2}|chapter\s*\d*|unit\s*[ivx0-9]*|theme\s*\w*|\d+|learning\s*objectives)$",
        re.I,
    )
    for ln in lines[:10]:
        if skip.match(ln):
            continue
        cleaned = re.sub(r"^\d+[.)]\s*", "", ln).strip(" :-|")
        if 4 <= len(cleaned) <= 85 and re.search(r"[A-Za-z]{3,}", cleaned):
            if "in this chapter" in cleaned.lower() or "this unit deals" in cleaned.lower():
                continue
            return cleaned
    return fallback


def ingest_ncert(
    repo_root: Path,
    pdftotext_bin: str,
    force: bool = False,
    target_ids: set[str] | None = None,
) -> int:
    added = 0
    for spec in NCERT_SPECS:
        tb_id = str(spec["id"])
        if target_ids is not None and tb_id not in target_ids:
            continue
        if (repo_root / "content" / "textbooks" / f"{tb_id}.json").exists() and not force:
            print(f"[SKIP] {tb_id} already exists.", flush=True)
            continue

        code = str(spec["code"])
        n_ch = int(spec["chapters"])
        cls = int(spec["cls"])
        subj_en = str(spec["sub_en"])
        subj_ml = str(spec["sub_ml"])
        year = int(spec["year"])

        print(f"[NCERT] Fetching {tb_id} ({code}01..{code}{n_ch:02d})...", flush=True)
        with tempfile.TemporaryDirectory(prefix="ncert-") as tmp:
            tmp_dir = Path(tmp)
            writer = pypdf.PdfWriter()
            chapters_toc: list[dict[str, object]] = []
            cur_page = 1

            # Optional prelims file
            ps_pdf = tmp_dir / f"{code}ps.pdf"
            if _curl_download(f"{NCERT_BASE}/{code}ps.pdf", ps_pdf, timeout_sec=30):
                try:
                    ps_reader = pypdf.PdfReader(str(ps_pdf))
                    for pg in ps_reader.pages:
                        writer.add_page(pg)
                    cur_page += len(ps_reader.pages)
                except Exception:
                    pass

            ok_chapters = 0
            for ch in range(1, n_ch + 1):
                ch_pdf = tmp_dir / f"{code}{ch:02d}.pdf"
                url_ch = f"{NCERT_BASE}/{code}{ch:02d}.pdf"
                if not _curl_download(url_ch, ch_pdf, timeout_sec=45):
                    print(f"  [WARN] Missing chapter {ch} of {code}", flush=True)
                    continue
                try:
                    ch_reader = pypdf.PdfReader(str(ch_pdf))
                    cnt = len(ch_reader.pages)
                    if cnt < 1:
                        continue
                    for pg in ch_reader.pages:
                        writer.add_page(pg)
                    ch_title = _extract_ncert_chapter_title(ch_pdf, pdftotext_bin, f"Chapter {ch}")
                    chapters_toc.append(
                        {
                            "chapter_no": ch,
                            "title": {"en": ch_title},
                            "page_start": cur_page,
                            "page_end": cur_page + cnt - 1,
                        }
                    )
                    cur_page += cnt
                    ok_chapters += 1
                except Exception as exc:
                    print(f"  [WARN] Bad chapter PDF {code}{ch:02d}: {exc}", flush=True)
                time.sleep(0.25)

            if ok_chapters < 3 or cur_page <= 20:
                print(f"  [ERR] {tb_id}: insufficient chapters downloaded ({ok_chapters}/{n_ch}).", flush=True)
                continue

            merged_pdf = tmp_dir / f"{tb_id}.pdf"
            with merged_pdf.open("wb") as fh:
                writer.write(fh)

            pages = _extract_pdf_pages_digital(merged_pdf, pdftotext_bin)
            _assign_chapters_to_pages(pages, chapters_toc)
            part_m = re.search(r"part(\d+)", tb_id)
            part_str = part_m.group(1) if part_m else "1"

            _write_source_and_textbook(
                repo_root,
                tb_id=tb_id,
                board="ncert",
                cls=cls,
                subject_en=subj_en,
                subject_ml=subj_ml,
                part=part_str,
                edition_year=year,
                publisher="National Council of Educational Research and Training (NCERT)",
                url=f"https://ncert.nic.in/textbook.php?{code}=0-{n_ch}",
                pdf_path=merged_pdf,
                chapters=chapters_toc,
                pages=pages,
                force_update=force,
            )
            added += 1
            print(f"  [OK] {tb_id}: {len(pages)}p, {len(chapters_toc)} chapters merged & indexed", flush=True)
    return added


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--scope", choices=["scert57", "scert1112", "ncert", "all"], default="all")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--ids", default="", help="Comma-separated textbook IDs for NCERT targeted update")
    args = parser.parse_args()

    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    if not pdftotext_bin:
        raise RuntimeError("Poppler pdftotext must be installed on PATH.")

    repo_root = Path(__file__).resolve().parents[2]
    session = requests.Session()
    session.headers.update(HEADERS)

    target_ids = {s.strip() for s in args.ids.split(",") if s.strip()} if args.ids.strip() else None

    added_57 = added_1112 = added_ncert = 0
    if args.scope in ("scert57", "all"):
        added_57 = ingest_scert_5_7(repo_root, session, pdftotext_bin, force=args.force)
    if args.scope in ("scert1112", "all"):
        added_1112 = ingest_scert_11_12(repo_root, session, pdftotext_bin, force=args.force)
    if args.scope in ("ncert", "all"):
        added_ncert = ingest_ncert(repo_root, pdftotext_bin, force=args.force, target_ids=target_ids)

    total_books = len(list((repo_root / "content" / "textbooks").glob("*.json")))
    print(
        json.dumps(
            {
                "added_scert57": added_57,
                "added_scert1112": added_1112,
                "added_ncert": added_ncert,
                "total_textbooks": total_books,
            },
            indent=2,
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
