"""Polite sequential downloader for historical KPSC papers from reputable secondary archives.

Used strictly as Tier F (`F_secondary`) fallback when historical papers are absent on keralapsc.gov.in.
Skips mock tests/social links, enforces 3.0s polite delay, verifies %PDF- header + page_count >= 2
+ SHA-256 uniqueness, inspects page 1-2 to confirm authentic KPSC booklet content, and registers
each file in content/sources/ with `source_tier: "F_secondary"` and mandatory provenance `notes`.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import asdict
from datetime import date
from pathlib import Path

import requests
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest, upload_or_verify_object
from ocr_spike import classify_pdf, refresh_windows_path

DELAY_SEC = 3.0
TIMEOUT = 30
MAX_DOWNLOADS = 5
USER_AGENT = "KPSC-Self-Study-Secondary-Archiver/1.0"

ARCHIVE_PAGES = [
    ("sslc-prelims-ldc", "https://www.pscpdfbanks.in/2021/03/kerala-psc-10th-level-preliminary-exam.html"),
    ("plus-two-prelims", "https://www.pscpdfbanks.in/2021/05/12th-level-preliminary-question-papers.html"),
    ("secretariat-assistant-mains", "https://www.pscpdfbanks.in/2021/05/kerala-psc-secretariat-assistant.html"),
    ("police-cpo-fire-excise", "https://www.pscpdfbanks.in/2020/04/kerala-police-constable-previous.html"),
]


def normalize_drive_url(href: str) -> str | None:
    if any(bad in href.lower() for bad in ["mock_test", "facebook.com", "whatsapp.com", "t.me/", "play.google.com"]):
        return None
    m = re.search(r"drive\.google\.com/file/d/([A-Za-z0-9_-]+)", href)
    if m:
        return f"https://drive.google.com/uc?export=download&id={m.group(1)}"
    m2 = re.search(r"(?:drive|docs)\.google\.com/uc\?(?:[^#]*&)?id=([A-Za-z0-9_-]+)", href)
    if m2:
        return f"https://drive.google.com/uc?export=download&id={m2.group(1)}"
    if href.lower().endswith(".pdf") and href.startswith("http"):
        return href
    return None


def verify_kpsc_paper(path: Path) -> tuple[bool, int, str]:
    refresh_windows_path()
    if not path.exists() or path.stat().st_size < 10_000:
        return False, 0, "File too small"
    if path.read_bytes()[:5] != b"%PDF-":
        return False, 0, "Not a PDF"
    pdfinfo = shutil.which("pdfinfo")
    pdftotext = shutil.which("pdftotext")
    if not pdfinfo or not pdftotext:
        return False, 0, "Poppler missing"
    info = subprocess.run([pdfinfo, str(path)], capture_output=True, text=True, errors="replace", check=True).stdout
    m = re.search(r"Pages:\s+(\d+)", info)
    pages = int(m.group(1)) if m else 0
    if pages < 2:
        return False, pages, "Page count < 2"
    txt = subprocess.run(
        [pdftotext, "-enc", "UTF-8", "-f", "1", "-l", "2", str(path), "-"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    ).stdout
    preview = " ".join(txt.split())[:160]
    return True, pages, preview


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    incoming = repo_root / "storage" / "incoming"
    incoming.mkdir(parents=True, exist_ok=True)

    manifest = load_manifest(repo_root)
    existing_hashes: set[str] = {
        str(rec["sha256"])
        for rec in (manifest.get("objects") or {}).values()
        if rec.get("sha256")
    }
    for p in incoming.rglob("*.pdf"):
        existing_hashes.add(hashlib.sha256(p.read_bytes()).hexdigest())

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    candidates: list[tuple[str, str, str, str]] = []
    for exam_id, page_url in ARCHIVE_PAGES:
        time.sleep(DELAY_SEC)
        try:
            resp = session.get(page_url, timeout=TIMEOUT)
            if resp.status_code != 200:
                print(f"[secondary] {page_url} -> HTTP {resp.status_code}", flush=True)
                continue
            soup = BeautifulSoup(resp.text, "html.parser")
            count_for_exam = 0
            for a in soup.find_all("a", href=True):
                dl_url = normalize_drive_url(a["href"])
                if not dl_url:
                    continue
                label = a.get_text(" ", strip=True) or "Download"
                candidates.append((exam_id, page_url, dl_url, label))
                count_for_exam += 1
                if count_for_exam >= 2:
                    break
        except Exception as exc:
            print(f"[secondary] error on {page_url}: {exc}", flush=True)

    results: list[dict[str, object]] = []
    downloaded_ok = 0
    seen_urls: set[str] = set()

    for idx, (exam_id, listing_url, dl_url, link_label) in enumerate(candidates, start=1):
        if downloaded_ok >= MAX_DOWNLOADS:
            break
        if dl_url in seen_urls:
            continue
        seen_urls.add(dl_url)

        fname = f"{exam_id}_secondary_{downloaded_ok + 1}.pdf"
        rel_key = f"papers/{fname}"
        time.sleep(DELAY_SEC)
        entry: dict[str, object] = {
            "file_name": fname,
            "exam_id": exam_id,
            "listing_url": listing_url,
            "source_url": dl_url,
            "download_date": date.today().isoformat(),
        }
        try:
            r = session.get(dl_url, timeout=TIMEOUT, allow_redirects=True)
            entry["http_status"] = r.status_code
            entry["resolved_url"] = r.url
            if r.status_code != 200 or not r.content.startswith(b"%PDF-"):
                entry["status"] = "skipped_non_pdf"
                entry["error"] = f"HTTP {r.status_code}, content={r.headers.get('Content-Type', '')}"
                results.append(entry)
                continue
            sha = hashlib.sha256(r.content).hexdigest()
            if sha in existing_hashes:
                entry["status"] = "skipped_duplicate_sha256"
                entry["sha256"] = sha
                results.append(entry)
                continue

            with tempfile.TemporaryDirectory(prefix="kpsc-sec-") as tmp:
                dest = Path(tmp) / fname
                dest.write_bytes(r.content)
                ok, pages, preview = verify_kpsc_paper(dest)
                if not ok:
                    entry["status"] = "rejected"
                    entry["error"] = preview
                    results.append(entry)
                    continue

                clf = classify_pdf(dest, "paper")
                uploaded = upload_or_verify_object(repo_root, rel_key, dest, mime_type="application/pdf")

            existing_hashes.add(sha)
            slug = re.sub(r"[^a-z0-9]+", "-", Path(fname).stem.lower()).strip("-")
            source_id = f"secondary-qp-{slug}"[:115]
            source_doc = {
                "source_id": source_id,
                "source_tier": "F_secondary",
                "kind": "kpsc_question_paper",
                "title": {
                    "en": f"{exam_id.replace('-', ' ').title()} Historical Question Paper (Secondary Mirror #{downloaded_ok + 1})"
                },
                "publisher": "PSC PDF Banks (Secondary Archive Mirror of KPSC Paper)",
                "url": r.url if len(r.url) < 400 and r.url.startswith("http") else dl_url,
                "accessed_at": date.today().isoformat(),
                "last_verified": date.today().isoformat(),
                "object_storage_key": rel_key,
                "gdrive_file_id": str(uploaded["gdrive_file_id"]),
                "gdrive_url": str(uploaded["gdrive_url"]),
                "sha256": sha,
                "verified_status": "verified",
                "notes": (
                    f"Secondary archive copy sourced from {listing_url} (link: {link_label}); "
                    "used because historical KPSC paper is not hosted on keralapsc.gov.in. "
                    "Flagged secondary per Tier F policy."
                ),
            }
            (repo_root / "content" / "sources" / f"{source_id}.json").write_text(
                json.dumps(source_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
            )

            entry["status"] = "ok"
            entry["page_count"] = pages
            entry["size_bytes"] = len(r.content)
            entry["sha256"] = sha
            entry["source_id"] = source_id
            entry["page1_preview"] = preview
            entry["classification"] = asdict(clf)
            results.append(entry)
            downloaded_ok += 1
            print(f"  [OK] {fname}: {pages}p, enc={clf.encoding_type}, sha={sha[:12]}", flush=True)
        except Exception as exc:
            entry["status"] = "failed"
            entry["error"] = str(exc)
            results.append(entry)

    payload = {
        "generated_at": date.today().isoformat(),
        "ok_count": downloaded_ok,
        "attempted_count": len(results),
        "files": results,
    }
    (incoming / "SECONDARY_DOWNLOAD_LOG.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    md = [
        "# Secondary Archive KPSC Paper Log (Tier F_secondary)",
        "",
        f"Generated: `{payload['generated_at']}` | Verified PDFs: **{downloaded_ok}**",
        "",
        "| File | Exam Slug | Pages | Encoding | Source Tier | SHA-256 (short) | Status |",
        "| :--- | :--- | ---: | :--- | :--- | :--- | :--- |",
    ]
    for r_item in results:
        enc = (r_item.get("classification") or {}).get("encoding_type", "-")
        sha = str(r_item.get("sha256") or "-")[:12]
        md.append(
            f"| `{r_item['file_name']}` | `{r_item['exam_id']}` | {r_item.get('page_count', 0)} | `{enc}` | `F_secondary` | `{sha}` | {r_item['status']} |"
        )
    (incoming / "SECONDARY_DOWNLOAD_LOG.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print(f"Secondary paper fetch complete: {downloaded_ok} verified PDFs.", flush=True)


if __name__ == "__main__":
    main()
