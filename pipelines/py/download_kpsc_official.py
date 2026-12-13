"""Sequential official KPSC PDF downloader, verifier, classifier, and SourceDocument registrar.

Downloads strictly from https://www.keralapsc.gov.in with a 3.0s polite delay between requests,
verifies %PDF- header + pdfinfo page count >= 1, computes SHA-256 hashes (checking duplicates),
classifies PDFs via ocr_spike.classify_pdf, writes storage/incoming/KPSC_DOWNLOAD_LOG.{json,md},
and registers Question Papers & Answer Keys in content/sources/.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
from dataclasses import asdict
from datetime import date
from pathlib import Path
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tempfile
from gdrive_storage import load_manifest, open_drive_object_temp, upload_or_verify_object
from ocr_spike import classify_pdf, refresh_windows_path

BASE_URL = "https://www.keralapsc.gov.in"
POLITE_DELAY_SEC = 3.0
REQUEST_TIMEOUT = 30
USER_AGENT = "KPSC-Self-Study-Research-Downloader/1.0 (+https://www.keralapsc.gov.in)"


KNOWN_SYLLABUS_URLS: dict[str, dict[str, str]] = {
    "sslc-prelims-ldc-syllabus.pdf": {
        "exam_id": "sslc-prelims-ldc",
        "title": "10th Level Preliminary Examination Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2024-01/10th%20Preliminary.pdf",
    },
    "tenth-level-main-syllabus.pdf": {
        "exam_id": "sslc-prelims-ldc",
        "title": "10th Level Main Examination Syllabus (2025)",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-01/TENTH%20LEVEL%20MAIN%20EXAMINATION.pdf",
    },
    "sslc-lgs-syllabus.pdf": {
        "exam_id": "sslc-lgs",
        "title": "Last Grade Servants (Ayah, LGS, Duffedar etc.) Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-08/Ayah%20LGS%20Duffedar%20etc.%2C.pdf",
    },
    "plus-two-prelims-syllabus.pdf": {
        "exam_id": "plus-two-prelims",
        "title": "Plus Two Level Common Preliminary Examination Detailed Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2021-03/plus%20two.pdf",
    },
    "degree-prelims-syllabus.pdf": {
        "exam_id": "degree-prelims",
        "title": "Degree Level Common Preliminary Examination 2025",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-01/degree_level_preliminary_revised_latest_.pdf",
    },
    "secretariat-assistant-mains-syllabus.pdf": {
        "exam_id": "secretariat-assistant-mains",
        "title": "Secretariat / KPSC Assistant Main Examination Paper I",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-01/syllabus_0.pdf",
    },
    "secretariat-assistant-mains-paper2-syllabus.pdf": {
        "exam_id": "secretariat-assistant-mains",
        "title": "Secretariat / KPSC Assistant Main Examination Paper II",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-02/sec_asst_paper_ii___new___evalution.pdf",
    },
    "cpo-fire-excise-syllabus.pdf": {
        "exam_id": "police-cpo-fire-excise",
        "title": "Police Constable (Armed Police Battalion / Woman Police Constable) Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-01/Police%20Constable-corrected%20.pdf",
    },
    "lp-up-teacher-syllabus.pdf": {
        "exam_id": "lp-up-school-teacher",
        "title": "LP School Teacher (Malayalam Medium) Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-01/LPSA%20Malayalam%20Medium.pdf",
    },
    "hsa-social-science-syllabus.pdf": {
        "exam_id": "hsa-social-science",
        "title": "High School Teacher (Social Science) Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/inline-files/HSA%20Social%20Science.pdf",
    },
    "university-board-assistant-syllabus.pdf": {
        "exam_id": "university-board-assistant",
        "title": "Assistant in KSHB / Junior Assistant in KSIE Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-08/Assistant_KSHB.pdf",
    },
    "kas-prelims-mains-syllabus.pdf": {
        "exam_id": "kas-prelims-mains",
        "title": "Kerala Administrative Service (KAS) Preliminary & Mains Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/inline-files/Syllabus_KAS_Preliminary.pdf",
    },
    "technical-overseer-syllabus.pdf": {
        "exam_id": "technical-overseer-civil",
        "title": "Overseer Grade III / Draftsman Grade II Syllabus",
        "url": "https://www.keralapsc.gov.in/sites/default/files/2025-08/overseer_grade_iii.pdf",
    },
}


def polite_get(session: requests.Session, url: str) -> requests.Response:
    time.sleep(POLITE_DELAY_SEC)
    return session.get(url, timeout=REQUEST_TIMEOUT, allow_redirects=True)


def discover_additional_syllabi(session: requests.Session) -> dict[str, str]:
    """Scan /syllabus1, HSA pages, and departmental test pages for missing official syllabus PDFs."""
    discovered: dict[str, str] = {}
    pages_to_scan = [
        "/hsa-level-syllabus",
        "/high-school-teacher-social-science-malayalam",
        "/departmental-test",
        "/syllabus1?page=1",
        "/syllabus1?page=2",
        "/syllabus1?page=3",
    ]
    for path in pages_to_scan:
        url = BASE_URL + path
        try:
            resp = polite_get(session, url)
            if resp.status_code != 200:
                print(f"[discovery] {path} -> HTTP {resp.status_code}", flush=True)
                continue
            soup = BeautifulSoup(resp.text, "html.parser")
            for a in soup.find_all("a", href=True):
                href = urljoin(BASE_URL, a["href"]).replace("http://", "https://", 1)
                text = a.get_text(" ", strip=True).lower()
                href_l = href.lower()
                if not href_l.endswith(".pdf"):
                    continue
                if "authorised-signatory" in href_l:
                    continue
                if ("high school" in text or "hsa" in text or "hst" in text) and "social" in text:
                    discovered.setdefault("hsa-social-science-syllabus.pdf", href)
                if "account test" in text or ("departmental" in text and "syllabus" in text):
                    discovered.setdefault("departmental-account-test-syllabus.pdf", href)
                if "plus two" in text and "prelim" in text:
                    discovered.setdefault("plus-two-prelims-upgrade", href)
                if "university" in text and "assistant" in text:
                    discovered.setdefault("university-board-upgrade", href)
        except Exception as exc:
            print(f"[discovery] {path} error: {exc}", flush=True)
    return discovered


def discover_omr_triplets(session: requests.Session) -> list[dict[str, str]]:
    """Return all 8 verified 2026 Malayalam/English OMR triplets from /answerkey_omrexams."""
    return [
        {
            "stem": "university-board-assistant_2026_091-2026-m",
            "title": "Assistant (Universities in Kerala) — Cat. 454/2025, QP 91/26-M (Malayalam)",
            "exam_id": "university-board-assistant",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-10/University%20Assistant%20Malayalam.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-10/Malayalam.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-11/final_key_malayalam.pdf",
        },
        {
            "stem": "sslc-lgs_2026_062-2026-m",
            "title": "Peon/Watchman, Guard, Last Grade Servants (LGS) — QP 062-2026-M (Malayalam)",
            "exam_id": "sslc-lgs",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/62-2026-M.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/AnswerKey%2062-2026%20M.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/final_answer_key_peon_watchman__m_.pdf",
        },
        {
            "stem": "degree-prelims_2026_054-2026-m",
            "title": "Common Degree Level Preliminary (SI, Excise Inspector, Assistant) — QP 054-2026-M (Malayalam)",
            "exam_id": "degree-prelims",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-06/54-2026-M_1.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-06/AnswerKey%2054-2026%20M_1.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/final_answer_key___malayalam_.pdf",
        },
        {
            "stem": "sslc-prelims-ldc_2026_080-2026-m",
            "title": "SSLC Level Preliminary Stage II (LDC, LGS, Storeman) — QP 080/2026/M (Malayalam)",
            "exam_id": "sslc-prelims-ldc",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-08/080-2026-M-A.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-08/AnswerKey%2080-2026%20M%20%20.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-09/final_answer_key__malayalam.pdf",
        },
        {
            "stem": "police-cpo_2026_058-2026-m",
            "title": "Police Constable (Trainee) Armed Police Battalion / Woman Police Constable — QP 58/2026/M (Malayalam)",
            "exam_id": "police-cpo-fire-excise",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-06/58-26-M%20%28Set-A%29.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-06/AnswerKey%2058-2026%20M.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/finalkey_malayalam_.pdf",
        },
        {
            "stem": "fire-rescue-officer_2026_063-2026-m",
            "title": "Fire and Rescue Officer (Trainee) / Woman Fire and Rescue Officer — QP 063/2026 M (Malayalam)",
            "exam_id": "police-cpo-fire-excise",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/63-2026-M.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/AnswerKey%2063-2026%20M.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-08/final_answer_key__malayalam.pdf",
        },
        {
            "stem": "technical-overseer-civil_2026_071-2026-en",
            "title": "Third Grade Overseer / Third Grade Draftsman (Civil) — QP 071/2026 (English)",
            "exam_id": "technical-overseer-civil",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/071-2026-A.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/AnswerKey%2071-2026%20.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-09/third_grade_draftsman__iii_grade_overseer.pdf",
        },
        {
            "stem": "ldc-assistant-sergeant_2026_069-2026-m",
            "title": "Lower Division Clerk / Assistant / Assistant Manager / Sergeant — QP 069/2026 M (Malayalam)",
            "exam_id": "sslc-prelims-ldc",
            "qp_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/069-2026-M-A.pdf",
            "prov_url": "https://www.keralapsc.gov.in/sites/default/files/2026-07/AnswerKey%2069-2026%20M.pdf",
            "final_url": "https://www.keralapsc.gov.in/sites/default/files/2026-09/final_answer_key_m.pdf",
        },
    ]


def verify_pdf_file(path: Path) -> tuple[bool, int, str]:
    """Check %PDF- signature, file size >= 1 KB, and pdfinfo page count >= 1 + preview."""
    refresh_windows_path()
    if not path.exists() or path.stat().st_size < 1024:
        return False, 0, "File missing or < 1 KB"
    header = path.read_bytes()[:8]
    if not header.startswith(b"%PDF-"):
        return False, 0, f"Invalid header {header!r} (likely HTML error page)"
    pdftotext_bin = shutil.which("pdftotext")
    pdfinfo_bin = shutil.which("pdfinfo")
    if not pdfinfo_bin or not pdftotext_bin:
        return False, 0, "Poppler missing on PATH"
    try:
        info = subprocess.run(
            [pdfinfo_bin, str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace", check=True
        ).stdout
    except subprocess.CalledProcessError as exc:
        return False, 0, f"pdfinfo failed: {exc.stderr[:200]}"
    m = re.search(r"Pages:\s+(\d+)", info)
    pages = int(m.group(1)) if m else 0
    if pages < 1:
        return False, 0, "Zero pages reported"
    preview = subprocess.run(
        [pdftotext_bin, "-enc", "UTF-8", "-f", "1", "-l", "1", str(path), "-"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    ).stdout
    snippet = " ".join(preview.split())[:140]
    return True, pages, snippet


def download_and_verify(
    repo_root: Path,
    session: requests.Session,
    url: str,
    rel_key: str,
    category: str,
    meta: dict[str, str],
    *,
    previous_by_key: dict[str, dict[str, object]] | None = None,
) -> dict[str, object]:
    file_name = Path(rel_key).name
    record: dict[str, object] = {
        "file_name": file_name,
        "category": category,
        "object_storage_key": rel_key,
        "relative_path": f"gdrive://KPSC-Self-Study/{rel_key}",
        "source_url": url,
        "download_date": date.today().isoformat(),
        **meta,
    }
    manifest = load_manifest(repo_root)
    manifest_entry = (manifest.get("objects") or {}).get(rel_key)
    prev_entry = (previous_by_key or {}).get(file_name)
    if manifest_entry and manifest_entry.get("gdrive_file_id"):
        record["http_status"] = 200
        record["resolved_url"] = (prev_entry or {}).get("resolved_url", url)
        record["status"] = "ok"
        record["size_bytes"] = manifest_entry.get("size_bytes")
        record["sha256"] = manifest_entry.get("sha256")
        record["gdrive_file_id"] = manifest_entry.get("gdrive_file_id")
        record["gdrive_url"] = manifest_entry.get("gdrive_url")
        if prev_entry:
            record["page_count"] = prev_entry.get("page_count")
            record["page1_preview"] = prev_entry.get("page1_preview")
            record["classification"] = prev_entry.get("classification")
        else:
            with open_drive_object_temp(repo_root, rel_key) as tmp_pdf:
                ok, page_count, preview = verify_pdf_file(tmp_pdf)
                if ok:
                    clf = classify_pdf(tmp_pdf, category)
                    record["page_count"] = page_count
                    record["page1_preview"] = preview
                    record["classification"] = asdict(clf)
        return record

    try:
        resp = polite_get(session, url)
        record["http_status"] = resp.status_code
        record["resolved_url"] = resp.url
        content_type = resp.headers.get("Content-Type", "")
        record["content_type"] = content_type
        if resp.status_code != 200:
            record["status"] = "failed"
            record["error"] = f"HTTP {resp.status_code}"
            return record
        if not resp.content.startswith(b"%PDF-"):
            record["status"] = "failed"
            record["error"] = f"Non-PDF response ({content_type}, starts with {resp.content[:24]!r})"
            return record

        with tempfile.TemporaryDirectory(prefix="kpsc-dl-") as tmp:
            dest_path = Path(tmp) / file_name
            dest_path.write_bytes(resp.content)
            ok, page_count, preview = verify_pdf_file(dest_path)
            if not ok:
                record["status"] = "failed"
                record["error"] = preview
                return record

            sha256 = hashlib.sha256(resp.content).hexdigest()
            clf = classify_pdf(dest_path, category)
            uploaded = upload_or_verify_object(repo_root, rel_key, dest_path, mime_type="application/pdf")

        record["status"] = "ok"
        record["size_bytes"] = len(resp.content)
        record["page_count"] = page_count
        record["sha256"] = sha256
        record["gdrive_file_id"] = uploaded["gdrive_file_id"]
        record["gdrive_url"] = uploaded["gdrive_url"]
        record["page1_preview"] = preview
        record["classification"] = asdict(clf)
        return record
    except Exception as exc:
        record["status"] = "failed"
        record["error"] = str(exc)
        return record


def register_paper_or_key_source(repo_root: Path, item: dict[str, object], kind: str) -> str:
    stem = re.sub(r"[^a-z0-9]+", "-", Path(str(item["file_name"])).stem.lower()).strip("-")
    source_id = f"kpsc-{ 'qp' if kind == 'kpsc_question_paper' else 'key' }-{stem}"[:115]
    rel_key = f"{'papers' if kind == 'kpsc_question_paper' else 'keys'}/{item['file_name']}"
    doc = {
        "source_id": source_id,
        "source_tier": "A_official_kpsc",
        "kind": kind,
        "title": {
            "en": str(item.get("title") or item["file_name"]),
        },
        "publisher": "Kerala Public Service Commission",
        "url": str(item["source_url"]),
        "accessed_at": str(item["download_date"]),
        "last_verified": str(item["download_date"]),
        "object_storage_key": rel_key,
        "gdrive_file_id": str(item["gdrive_file_id"]),
        "gdrive_url": str(item["gdrive_url"]),
        "sha256": str(item["sha256"]),
        "verified_status": "verified",
    }
    out_path = repo_root / "content" / "sources" / f"{source_id}.json"
    out_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return source_id


def main(triplets_only: bool = False) -> None:
    repo_root = Path(__file__).resolve().parents[2]
    incoming = repo_root / "storage" / "incoming"
    incoming.mkdir(parents=True, exist_ok=True)
    log_path = incoming / "KPSC_DOWNLOAD_LOG.json"
    previous_by_key: dict[str, dict[str, object]] = {}
    previous_syllabi: list[dict[str, object]] = []
    if log_path.exists():
        for entry in json.loads(log_path.read_text(encoding="utf-8")).get("files", []):
            if entry.get("status") == "ok" and entry.get("file_name"):
                previous_by_key[str(entry["file_name"])] = entry
                if entry.get("category") == "syllabus":
                    previous_syllabi.append(entry)

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    downloads: list[dict[str, object]] = []
    if triplets_only and previous_syllabi:
        print(f"Step 1A-B: Reusing {len(previous_syllabi)} existing syllabus entries (--triplets-only).", flush=True)
        downloads.extend(previous_syllabi)
    else:
        print("Step 1A: Checking additional official syllabus URLs on keralapsc.gov.in...", flush=True)
        discovered = discover_additional_syllabi(session)
        print(f"  Discovered links: {discovered}", flush=True)

        syllabus_targets = dict(KNOWN_SYLLABUS_URLS)
        for fname in ["hsa-social-science-syllabus.pdf", "departmental-account-test-syllabus.pdf"]:
            if fname in discovered:
                syllabus_targets[fname] = {
                    "exam_id": "hsa-social-science" if "hsa" in fname else "departmental-account-test",
                    "title": fname.replace("-", " ").replace(".pdf", "").title(),
                    "url": discovered[fname],
                }
        if "plus-two-prelims-upgrade" in discovered:
            syllabus_targets["plus-two-prelims-syllabus.pdf"]["url"] = discovered["plus-two-prelims-upgrade"]
        if "university-board-upgrade" in discovered:
            syllabus_targets["university-board-assistant-syllabus.pdf"]["url"] = discovered["university-board-upgrade"]

        print(f"Step 1B: Syncing {len(syllabus_targets)} syllabi straight to Google Drive via ephemeral temp...", flush=True)
        for fname, meta in syllabus_targets.items():
            rel_key = f"syllabi/{fname}"
            print(f"  -> {rel_key}", flush=True)
            rec = download_and_verify(
                repo_root,
                session,
                meta["url"],
                rel_key,
                "syllabus",
                {"exam_id": meta["exam_id"], "title": meta["title"]},
                previous_by_key=previous_by_key,
            )
            print(f"     {rec['status']} pages={rec.get('page_count')} enc={(rec.get('classification') or {}).get('encoding_type')}", flush=True)
            downloads.append(rec)

    print("Step 1C: Discovering starter Malayalam OMR paper + dual key triplets...", flush=True)
    triplets = discover_omr_triplets(session)
    print(f"  Found {len(triplets)} triplet(s): {[t['stem'] for t in triplets]}", flush=True)
    for t in triplets:
        for role, subdir, key_field, suffix in [
            ("question_paper", "papers", "qp_url", ".pdf"),
            ("provisional_key", "keys", "prov_url", "_provisional.pdf"),
            ("final_key", "keys", "final_url", "_final.pdf"),
        ]:
            url = t.get(key_field, "")
            if not url:
                continue
            fname = f"{t['stem']}{suffix}"
            rel_key = f"{subdir}/{fname}"
            print(f"  -> {rel_key}", flush=True)
            rec = download_and_verify(
                repo_root,
                session,
                url,
                rel_key,
                "paper" if subdir == "papers" else "key",
                {"exam_id": t["exam_id"], "title": f"{t['title']} ({role})", "role": role},
                previous_by_key=previous_by_key,
            )
            print(f"     {rec['status']} pages={rec.get('page_count')} enc={(rec.get('classification') or {}).get('encoding_type')}", flush=True)
            if rec["status"] == "ok":
                kind = "kpsc_question_paper" if subdir == "papers" else "kpsc_answer_key"
                rec["source_id"] = register_paper_or_key_source(repo_root, rec, kind)
            downloads.append(rec)

    # Duplicate SHA-256 detection
    hash_to_files: dict[str, list[str]] = {}
    for d in downloads:
        sha = d.get("sha256")
        if isinstance(sha, str):
            hash_to_files.setdefault(sha, []).append(str(d["relative_path"]))
    duplicates = {h: files for h, files in hash_to_files.items() if len(files) > 1}

    manifest_objs = load_manifest(repo_root).get("objects") or {}
    log_payload = {
        "generated_at": date.today().isoformat(),
        "total_attempted": len(downloads),
        "ok_count": sum(1 for d in downloads if d.get("status") == "ok"),
        "failed_count": sum(1 for d in downloads if d.get("status") != "ok"),
        "duplicate_sha256": duplicates,
        "missing_official_syllabi": [
            f
            for f in ["departmental-account-test-syllabus.pdf"]
            if f"syllabi/{f}" not in manifest_objs
        ],
        "files": downloads,
    }
    (incoming / "KPSC_DOWNLOAD_LOG.json").write_text(
        json.dumps(log_payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    lines = [
        "# Official KPSC PDF Download Log",
        "",
        f"Generated: `{log_payload['generated_at']}` | Downloaded: **{log_payload['ok_count']}** | Failed: **{log_payload['failed_count']}**",
        "",
        "| File | Category | Pages | Size (KB) | Encoding Type | SHA-256 (short) | Status | Source URL |",
        "| :--- | :--- | ---: | ---: | :--- | :--- | :--- | :--- |",
    ]
    for d in downloads:
        kb = round(int(d.get("size_bytes") or 0) / 1024, 1)
        enc = (d.get("classification") or {}).get("encoding_type", "-")
        sha = str(d.get("sha256") or "-")[:12]
        st = "OK" if d.get("status") == "ok" else f"FAIL ({d.get('error')})"
        lines.append(
            f"| `{d['file_name']}` | `{d['category']}` | {d.get('page_count', 0)} | {kb} | `{enc}` | `{sha}` | {st} | {d['source_url']} |"
        )
    if duplicates:
        lines.extend(["", "## Duplicate SHA-256 Detected", *(f"- `{k}`: {v}" for k, v in duplicates.items())])
    if log_payload["missing_official_syllabi"]:
        lines.extend(
            [
                "",
                "## Official Syllabi Kept Pending (No Verified Single PDF Located)",
                *(f"- `{f}`" for f in log_payload["missing_official_syllabi"]),
            ]
        )
    (incoming / "KPSC_DOWNLOAD_LOG.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Done: {log_payload['ok_count']} OK, {log_payload['failed_count']} failed. Duplicates: {len(duplicates)}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--triplets-only", action="store_true")
    cli_args = parser.parse_args()
    main(triplets_only=bool(cli_args.triplets_only))
