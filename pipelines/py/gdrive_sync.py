"""Sync all local heavy assets (PDFs + FTS5/OCR backups) to Google Drive & verify remote state."""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import ensure_drive_folders, load_manifest, upload_or_verify_object, verify_manifest_remote


def sync_all_assets(repo_root: Path, *, verify_only: bool = False, check_each_info: bool = False) -> dict[str, object]:
    if verify_only:
        summary = verify_manifest_remote(repo_root, check_each_info=check_each_info)
        local_pdfs = sorted(str(p.relative_to(repo_root).as_posix()) for p in (repo_root / "storage").rglob("*.pdf"))
        summary["local_pdfs_remaining"] = len(local_pdfs)
        summary["local_pdf_paths"] = local_pdfs
        print(json.dumps(summary, indent=2), flush=True)
        return summary

    ensure_drive_folders(repo_root)
    incoming = repo_root / "storage" / "incoming"
    uploaded: list[dict[str, object]] = []
    folder_cache: dict[str, list[dict[str, object]]] = {}

    for sub, mime in [
        ("textbooks", "application/pdf"),
        ("syllabi", "application/pdf"),
        ("papers", "application/pdf"),
        ("keys", "application/pdf"),
    ]:
        sub_dir = incoming / sub
        if not sub_dir.exists():
            continue
        for pdf_path in sorted(sub_dir.glob("*.pdf")):
            key = f"{sub}/{pdf_path.name}"
            print(f"[gdrive-sync] Checking/uploading {key} ({round(pdf_path.stat().st_size / 1024 / 1024, 2)} MB)...", flush=True)
            rec = upload_or_verify_object(repo_root, key, pdf_path, mime_type=mime, remote_folder_cache=folder_cache)
            uploaded.append({"key": key, "gdrive_file_id": rec["gdrive_file_id"], "size_bytes": rec["size_bytes"]})

    # Backup OCR cache zip + SQLite FTS5 DB into backups/
    ocr_cache_dir = repo_root / "storage" / "ocr_cache"
    if ocr_cache_dir.exists() and any(ocr_cache_dir.glob("*.json")):
        with tempfile.TemporaryDirectory() as tmp:
            zip_path = Path(tmp) / "ocr_cache_m3.zip"
            with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for jf in sorted(ocr_cache_dir.glob("*.json")):
                    zf.write(jf, arcname=jf.name)
            print("[gdrive-sync] Uploading backups/ocr_cache_m3.zip...", flush=True)
            rec = upload_or_verify_object(
                repo_root,
                "backups/ocr_cache_m3.zip",
                zip_path,
                mime_type="application/zip",
                remote_folder_cache=folder_cache,
            )
            uploaded.append({"key": "backups/ocr_cache_m3.zip", "gdrive_file_id": rec["gdrive_file_id"], "size_bytes": rec["size_bytes"]})

    fts_db = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    if fts_db.exists():
        print("[gdrive-sync] Uploading backups/kpsc_library.sqlite...", flush=True)
        rec = upload_or_verify_object(
            repo_root,
            "backups/kpsc_library.sqlite",
            fts_db,
            mime_type="application/vnd.sqlite3",
            remote_folder_cache=folder_cache,
        )
        uploaded.append({"key": "backups/kpsc_library.sqlite", "gdrive_file_id": rec["gdrive_file_id"], "size_bytes": rec["size_bytes"]})

    verification = verify_manifest_remote(repo_root, check_each_info=True)
    result = {
        "synced_count": len(uploaded),
        "manifest_total": len((load_manifest(repo_root).get("objects") or {})),
        "verification": verification,
    }
    print(json.dumps(result, indent=2), flush=True)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-only", action="store_true", help="Only verify remote Google Drive objects against manifest.")
    parser.add_argument("--deep", action="store_true", help="Call `gdrive readonly info` on every object during verification.")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    out = sync_all_assets(root, verify_only=args.verify_only, check_each_info=args.deep)
    if args.verify_only and not out.get("ok"):
        sys.exit(1)
