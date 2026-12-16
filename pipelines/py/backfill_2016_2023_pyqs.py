#!/usr/bin/env python3
"""Task #5: Backfill 2016-2023 KPSC PYQ depth from cached Pachavellam catalog (digital-first + high-yield OCR)."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path
import requests

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "pipelines" / "py"))

from ingest_2014_2025_expansion import (
    HEADERS,
    _download_pdf,
    _load_textbooks_map,
    _load_valid_topics,
    _slugify_id,
    parse_answer_key_text,
    process_candidate,
)

KNOWN_LOW_YIELD_CODES = {"007/2018", "122/2021", "141/2023"}
KNOWN_GOOD_OCR_CODES = {"051/2020", "060/2022", "106/2022", "117/2022"}


def infer_exam_ids(title: str, subpage: str) -> tuple[list[str], str]:
    t = f"{title} {subpage}".lower()
    if "sub inspector" in t or "si of police" in t or "armed police sub" in t:
        return ["sub-inspector-police", "degree-prelims"], "sub-inspector"
    if "beat forest" in t or "bfo" in t:
        return ["beat-forest-officer", "plus-two-prelims"], "beat-forest-officer"
    if "excise" in t:
        return ["civil-excise-officer", "police-cpo-fire-excise"], "civil-excise"
    if "fire" in t or "police constable" in t or "cpo" in t or "prison" in t:
        return ["police-cpo-fire-excise", "plus-two-prelims"], "police-fire"
    if "lp school" in t or "l p school" in t or "up school" in t or "u p school" in t:
        return ["lp-up-school-teacher"], "lp-up-teacher"
    if "village field" in t or "vfa" in t or "veo" in t:
        return ["village-field-assistant", "sslc-prelims-ldc"], "vfa"
    if "university assistant" in t or "company" in t or "corporation" in t or "board" in t or "water authority" in t or "khadi" in t or "kfdc" in t:
        return ["university-board-assistant", "degree-prelims"], "univ-board-asst"
    if "secretariat" in t or "degree level main" in t or "administrative" in t or "superintendent" in t or "treasury" in t or "icds" in t:
        return ["secretariat-assistant-mains", "degree-prelims"], "degree-mains"
    if "degree" in t:
        return ["degree-prelims"], "degree-prelims"
    if "plus two" in t or "+2" in t or "plus 2" in t:
        return ["plus-two-prelims"], "plus-two-prelims"
    if "lgs" in t or "last grade" in t or "peon" in t or "ayah" in t or "attender" in t or "security guard" in t or "house keeper" in t:
        return ["sslc-lgs"], "sslc-lgs"
    if "ldc" in t or "ld clerk" in t or "l d clerk" in t or "lower division" in t or "10th" in t or "1oth" in t or "sslc" in t or "clerk" in t or "typist" in t:
        return ["sslc-prelims-ldc"], "ldc-sslc"
    return ["sslc-prelims-ldc"], "kpsc-exam"


def parse_year_and_code(title: str) -> tuple[int | None, str, str]:
    m = re.search(r"(\d{1,3})\s*/\s*(20\d\d|1\d|2\d)\b", title)
    if m:
        num = int(m.group(1))
        yr_s = m.group(2)
        yr = int(yr_s) if len(yr_s) == 4 else 2000 + int(yr_s)
        return yr, f"{num:03d}/{yr}", f"{num:03d}"
    m2 = re.search(r"\b(20\d\d)\b", title)
    if m2:
        yr = int(m2.group(1))
        st = re.search(r"stage\s*[-–]?\s*(\d)", title, re.I)
        suffix = f"s{st.group(1)}" if st else "gen"
        return yr, f"001/{yr}", suffix
    return None, "", ""


def probe_candidate(cand: tuple[int, str, list[str], str, str, str, str]) -> tuple[tuple[int, str, list[str], str, str, str, str], int, int]:
    yr, pid, exam_ids, qp_code, title, qp_url, key_url = cand
    pdftotext_bin = shutil.which("pdftotext") or "pdftotext"
    sess = requests.Session()
    sess.headers.update(HEADERS)
    try:
        with tempfile.TemporaryDirectory(prefix="kpsc-probe-") as tmp:
            fin_pdf = Path(tmp) / "fin.pdf"
            qp_pdf = Path(tmp) / "qp.pdf"
            _download_pdf(sess, key_url, fin_pdf, min_bytes=2_048)
            fin_txt = subprocess.run(
                [pdftotext_bin, "-layout", "-enc", "UTF-8", str(fin_pdf), "-"],
                capture_output=True, text=True, encoding="utf-8", errors="replace", check=True,
            ).stdout
            fin_txt = re.sub(r"\bCANCELLED\b", "Cancelled", re.sub(r"\bDELETED\b", "Deleted", fin_txt, flags=re.I), flags=re.I)
            fin_parsed = parse_answer_key_text(fin_txt, f"{yr}-06-15")
            n_keys = len(fin_parsed.get("answers") or {})
            if n_keys < 90:
                return cand, n_keys, 0
            _download_pdf(sess, qp_url, qp_pdf, min_bytes=15_000)
            qp_txt = subprocess.run(
                [pdftotext_bin, "-enc", "UTF-8", str(qp_pdf), "-"],
                capture_output=True, text=True, encoding="utf-8", errors="replace", check=True,
            ).stdout
            # Count ASCII alphanumeric chars as proxy for digital English text
            ascii_chars = len(re.findall(r"[A-Za-z0-9]", qp_txt))
            return cand, n_keys, ascii_chars
    except Exception:
        return cand, 0, 0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--min-clean", type=int, default=80)
    parser.add_argument("--max-add", type=int, default=25)
    parser.add_argument("--max-ocr", type=int, default=4)
    args = parser.parse_args()

    cat_path = REPO_ROOT / "storage" / "sync" / "expansion_2014_2025_catalog.json"
    catalog = json.loads(cat_path.read_text(encoding="utf-8"))
    pairs: list[dict[str, str]] = catalog.get("pachavellam_pairs", [])

    papers_dir = REPO_ROOT / "content" / "papers"
    sources_dir = REPO_ROOT / "content" / "sources"

    existing_urls: set[str] = set()
    for sp in sources_dir.glob("*.json"):
        try:
            sd = json.loads(sp.read_text(encoding="utf-8"))
            if sd.get("url"):
                existing_urls.add(str(sd["url"]).strip())
        except Exception:
            pass

    existing_codes: set[str] = set()
    existing_pids: set[str] = set()
    for pp in papers_dir.glob("*.json"):
        try:
            pd = json.loads(pp.read_text(encoding="utf-8"))
            existing_pids.add(str(pd.get("paper_id") or pp.stem))
            if pd.get("question_paper_code"):
                norm = re.sub(r"[^0-9/]", "", str(pd["question_paper_code"]))
                if norm:
                    existing_codes.add(norm)
        except Exception:
            pass

    candidates = []
    seen_urls: set[str] = set()
    seen_codes: set[str] = set()
    for pr in pairs:
        title = str(pr.get("title") or "").strip()
        qp_url = str(pr.get("qp_url") or "").strip()
        key_url = str(pr.get("key_url") or "").strip()
        subpage = str(pr.get("subpage") or "").strip()
        if not qp_url or not key_url or qp_url in existing_urls or qp_url in seen_urls:
            continue
        yr, qp_code, num_tag = parse_year_and_code(title)
        if not yr or yr < 2016 or yr > 2023:
            continue
        norm_code = re.sub(r"[^0-9/]", "", qp_code)
        if norm_code in KNOWN_LOW_YIELD_CODES:
            continue
        if norm_code and norm_code != f"001/{yr}" and (norm_code in existing_codes or norm_code in seen_codes):
            continue
        seen_urls.add(qp_url)
        if norm_code and norm_code != f"001/{yr}":
            seen_codes.add(norm_code)
        exam_ids, slug_prefix = infer_exam_ids(title, subpage)
        pid = _slugify_id(f"{slug_prefix}-{yr}-{num_tag}-m")
        idx = 2
        while pid in existing_pids:
            pid = _slugify_id(f"{slug_prefix}-{yr}-{num_tag}-{idx}-m")
            idx += 1
        existing_pids.add(pid)
        candidates.append((yr, pid, exam_ids, qp_code, title, qp_url, key_url))

    print(f"Probing {len(candidates)} candidate 2016-2023 papers in parallel...", flush=True)
    digital_cands = []
    ocr_cands = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(probe_candidate, c) for c in candidates]
        for fut in as_completed(futs):
            cand, n_keys, ascii_chars = fut.result()
            if n_keys < 90:
                continue
            if ascii_chars >= 6000:
                digital_cands.append((ascii_chars, cand))
            elif cand[3] in KNOWN_GOOD_OCR_CODES or cand[0] <= 2021:
                ocr_cands.append((cand[0], cand))

    digital_cands.sort(key=lambda x: (-x[0], x[1][0]))
    ocr_cands.sort(key=lambda x: (0 if x[1][3] in KNOWN_GOOD_OCR_CODES else 1, x[0]))
    print(f"Probe complete: {len(digital_cands)} fast digital-text papers, {len(ocr_cands)} OCR-eligible papers.", flush=True)

    valid_topic_ids = _load_valid_topics(REPO_ROOT)
    textbooks_by_id = _load_textbooks_map(REPO_ROOT)
    fts_path = REPO_ROOT / "storage" / "fts" / "kpsc_library.sqlite"
    fts_conn = sqlite3.connect(f"file:{fts_path.as_posix()}?mode=ro", uri=True) if fts_path.exists() else None
    session = requests.Session()
    session.headers.update(HEADERS)

    added = 0
    added_list = []
    try:
        # Phase 1: All fast digital-text papers
        for ascii_chars, cand in digital_cands:
            if added >= args.max_add:
                break
            yr, pid, exam_ids, qp_code, title, qp_url, key_url = cand
            print(f"\n[DIGITAL | added={added}] {pid} ({yr}, chars={ascii_chars}) — {title[:65]}", flush=True)
            try:
                ok, n_qs = process_candidate(
                    REPO_ROOT, session, tier="F_secondary", paper_id=pid, exam_ids=exam_ids,
                    year=yr, qp_code_default=f"{qp_code}-M", default_cats=[qp_code],
                    title_hint=title[:90], qp_url=qp_url, final_url=key_url, prov_url=None,
                    valid_topic_ids=valid_topic_ids, textbooks_by_id=textbooks_by_id,
                    fts_conn=fts_conn, remote_folder_cache=None, min_clean_qs=args.min_clean,
                )
                if ok:
                    added += 1
                    added_list.append({"paper_id": pid, "year": yr, "questions": n_qs, "mode": "digital"})
            except Exception as exc:
                print(f"  [ERR] {pid}: {exc}", flush=True)

        # Phase 2: Up to max_ocr high-yield OCR papers (2020-2022)
        ocr_done = 0
        for _, cand in ocr_cands:
            if added >= args.max_add or ocr_done >= args.max_ocr:
                break
            yr, pid, exam_ids, qp_code, title, qp_url, key_url = cand
            ocr_done += 1
            print(f"\n[OCR {ocr_done}/{args.max_ocr} | added={added}] {pid} ({yr}) — {title[:65]}", flush=True)
            try:
                ok, n_qs = process_candidate(
                    REPO_ROOT, session, tier="F_secondary", paper_id=pid, exam_ids=exam_ids,
                    year=yr, qp_code_default=f"{qp_code}-M", default_cats=[qp_code],
                    title_hint=title[:90], qp_url=qp_url, final_url=key_url, prov_url=None,
                    valid_topic_ids=valid_topic_ids, textbooks_by_id=textbooks_by_id,
                    fts_conn=fts_conn, remote_folder_cache=None, min_clean_qs=args.min_clean,
                )
                if ok:
                    added += 1
                    added_list.append({"paper_id": pid, "year": yr, "questions": n_qs, "mode": "ocr"})
            except Exception as exc:
                print(f"  [ERR] {pid}: {exc}", flush=True)
    finally:
        if fts_conn is not None:
            fts_conn.close()

    print("\n=== BACKFILL SUMMARY ===", flush=True)
    print(json.dumps({"added": added, "papers": added_list}, indent=2), flush=True)


if __name__ == "__main__":
    main()
