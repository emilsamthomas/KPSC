"""Ingest official KPSC syllabus PDFs dropped into storage/incoming/syllabi/.

Never fabricates syllabus lines or scoring rules. Exams without an official PDF remain
in `syllabus_source: "pending"` with `scoring.status: "unconfirmed"`.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest, open_drive_object_temp, upload_or_verify_object
from malayalam_text import normalize_malayalam_text
from ocr_spike import detect_cmap_corruption


def _refresh_windows_path() -> None:
    if os.name != "nt":
        return
    try:
        import winreg

        parts: list[str] = []
        for hive, subkey in [
            (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
            (winreg.HKEY_CURRENT_USER, r"Environment"),
        ]:
            try:
                with winreg.OpenKey(hive, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, "Path")
                    if val:
                        parts.extend(str(val).split(";"))
            except FileNotFoundError:
                pass
        existing = os.environ.get("PATH", "").split(";")
        merged = [p for p in dict.fromkeys([*existing, *parts]) if p]
        os.environ["PATH"] = ";".join(merged)
    except Exception:
        pass


def _has_valid_script(text: str) -> bool:
    stripped = re.sub(r"\s+", "", text)
    if len(stripped) < 30:
        return False
    mal_or_en = len(re.findall(r"[\u0D00-\u0D7FA-Za-z0-9]", stripped))
    if (mal_or_en / len(stripped)) < 0.65:
        return False
    _, _, corrupted = detect_cmap_corruption(text)
    return not corrupted


def extract_pdf_text(pdf_path: Path) -> tuple[str, str]:
    """Extract text via Poppler pdftotext, falling back to pdftoppm + Tesseract mal+eng."""
    _refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    if pdftotext_bin:
        res = subprocess.run(
            [pdftotext_bin, "-enc", "UTF-8", str(pdf_path), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        if res.returncode == 0 and _has_valid_script(res.stdout):
            return normalize_malayalam_text(res.stdout), "pdftotext"

    pdftoppm_bin = shutil.which("pdftoppm")
    tesseract_bin = shutil.which("tesseract")
    if not pdftoppm_bin or not tesseract_bin:
        raise RuntimeError(
            "OCR fallback required but pdftoppm or tesseract binary was not found on PATH."
        )

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        prefix = tmp_dir / "page"
        subprocess.run(
            [pdftoppm_bin, "-png", "-r", "300", str(pdf_path), str(prefix)],
            check=True,
            capture_output=True,
        )
        chunks: list[str] = []
        for png in sorted(tmp_dir.glob("page-*.png")):
            ocr_res = subprocess.run(
                [tesseract_bin, str(png), "stdout", "-l", "mal+eng", "--psm", "6"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            )
            chunks.append(ocr_res.stdout)
        return normalize_malayalam_text("\n".join(chunks)), "ocr_tesseract"


def scan_incoming_syllabi(repo_root: Path, *, keep_local: bool = False) -> dict[str, object]:
    incoming_dir = repo_root / "storage" / "incoming" / "syllabi"
    exams_dir = repo_root / "content" / "exams"
    sources_dir = repo_root / "content" / "sources"
    review_dir = repo_root / "content" / "queues" / "review"

    log_path = repo_root / "storage" / "incoming" / "KPSC_DOWNLOAD_LOG.json"
    download_meta_by_file: dict[str, dict[str, object]] = {}
    if log_path.exists():
        dl_data = json.loads(log_path.read_text(encoding="utf-8"))
        for entry in dl_data.get("files", []):
            if entry.get("status") == "ok" and entry.get("file_name"):
                download_meta_by_file[str(entry["file_name"])] = entry

    # Sync any newly dropped local syllabi to Google Drive before reading exclusively via temp streaming
    if incoming_dir.exists():
        for local_pdf in sorted(incoming_dir.glob("*.pdf")):
            rel_key = f"syllabi/{local_pdf.name}"
            upload_or_verify_object(repo_root, rel_key, local_pdf, mime_type="application/pdf")
            if not keep_local:
                local_pdf.unlink(missing_ok=True)

    manifest = load_manifest(repo_root)
    manifest_objs: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]
    available_keys: dict[str, dict[str, object]] = {
        Path(k).name: rec
        for k, rec in sorted(manifest_objs.items())
        if k.startswith("syllabi/") and k.lower().endswith(".pdf")
    }

    report: dict[str, object] = {
        "scanned_at": date.today().isoformat(),
        "pdfs_found": sorted(available_keys.keys()),
        "ingested_exams": [],
        "pending_exams": [],
    }

    for exam_file in sorted(exams_dir.glob("*.json")):
        exam = json.loads(exam_file.read_text(encoding="utf-8"))
        expected_pdf = exam.get("expected_pdf_filename")
        if not expected_pdf or expected_pdf not in available_keys:
            report["pending_exams"].append(
                {
                    "exam_id": exam["exam_id"],
                    "expected_pdf": expected_pdf,
                    "status": exam["syllabus_source"],
                }
            )
            continue

        drive_rec = available_keys[expected_pdf]
        rel_key = str(drive_rec["key"])
        sha256 = str(drive_rec.get("sha256") or "")
        with open_drive_object_temp(repo_root, rel_key) as pdf_path:
            if not sha256:
                sha256 = hashlib.sha256(pdf_path.read_bytes()).hexdigest()
            raw_text, method = extract_pdf_text(pdf_path)

        dl_meta = download_meta_by_file.get(expected_pdf, {})
        source_url = str(dl_meta.get("source_url") or "https://www.keralapsc.gov.in/")
        accessed_at = str(dl_meta.get("download_date") or date.today().isoformat())

        source_id = f"kpsc-syllabus-{exam['exam_id']}"
        source_doc = {
            "source_id": source_id,
            "source_tier": "A_official_kpsc",
            "kind": "kpsc_syllabus",
            "title": exam["title"],
            "publisher": "Kerala Public Service Commission",
            "url": source_url,
            "accessed_at": accessed_at,
            "last_verified": date.today().isoformat(),
            "object_storage_key": rel_key,
            "gdrive_file_id": str(drive_rec["gdrive_file_id"]),
            "gdrive_url": str(drive_rec["gdrive_url"]),
            "sha256": sha256,
            "verified_status": "verified",
        }
        (sources_dir / f"{source_id}.json").write_text(
            json.dumps(source_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

        # Queue extracted syllabus lines for reviewer confirmation & topic mapping
        extracted_lines = [
            line.strip()
            for line in raw_text.splitlines()
            if len(line.strip()) > 12
        ]
        review_item = {
            "item_id": f"rev-syllabus-{exam['exam_id']}",
            "queue_type": "draft_submission",
            "entity_type": "exam_config",
            "entity_id": exam["exam_id"],
            "status": "open",
            "reason": f"Extracted {len(extracted_lines)} candidate lines via {method} from {expected_pdf}; confirm unit boundaries, topic_ids, and scoring.",
            "details": {
                "source_id": source_id,
                "extraction_method": method,
                "candidate_lines_preview": extracted_lines[:40],
            },
            "created_at": f"{date.today().isoformat()}T00:00:00Z",
        }
        review_dir.mkdir(parents=True, exist_ok=True)
        (review_dir / f"syllabus-{exam['exam_id']}.json").write_text(
            json.dumps(review_item, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        report["ingested_exams"].append(
            {
                "exam_id": exam["exam_id"],
                "pdf": expected_pdf,
                "method": method,
                "candidate_lines": len(extracted_lines),
            }
        )

    # Also register supplementary official syllabus PDFs (e.g. Paper II or 10th Main) in content/sources/
    matched_files = {item["pdf"] for item in report["ingested_exams"]}
    for extra_name, drive_rec in sorted(available_keys.items()):
        if extra_name in matched_files:
            continue
        dl_meta = download_meta_by_file.get(extra_name, {})
        slug = re.sub(r"[^a-z0-9]+", "-", Path(extra_name).stem.lower()).strip("-")
        source_id = f"kpsc-syllabus-{slug}"[:115]
        source_doc = {
            "source_id": source_id,
            "source_tier": "A_official_kpsc",
            "kind": "kpsc_syllabus",
            "title": {"en": str(dl_meta.get("title") or extra_name)},
            "publisher": "Kerala Public Service Commission",
            "url": str(dl_meta.get("source_url") or "https://www.keralapsc.gov.in/"),
            "accessed_at": str(dl_meta.get("download_date") or date.today().isoformat()),
            "last_verified": date.today().isoformat(),
            "object_storage_key": str(drive_rec["key"]),
            "gdrive_file_id": str(drive_rec["gdrive_file_id"]),
            "gdrive_url": str(drive_rec["gdrive_url"]),
            "sha256": str(drive_rec.get("sha256") or ""),
            "verified_status": "verified",
        }
        (sources_dir / f"{source_id}.json").write_text(
            json.dumps(source_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

    return report


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    summary = scan_incoming_syllabi(root)
    print(json.dumps(summary, indent=2, ensure_ascii=False))
