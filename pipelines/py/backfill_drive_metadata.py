"""Backfill gdrive_file_id + gdrive_url into content/sources/*.json, content/textbooks/*.json,
and scert-textbooks-app catalog metadata from config/gdrive-manifest.json.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest


def backfill(repo_root: Path) -> dict[str, int]:
    manifest = load_manifest(repo_root)
    objs: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]

    sources_updated = 0
    for src_path in sorted((repo_root / "content" / "sources").glob("*.json")):
        doc = json.loads(src_path.read_text(encoding="utf-8"))
        key = str(doc.get("object_storage_key") or "").lstrip("/")
        if key and key in objs:
            rec = objs[key]
            doc["gdrive_file_id"] = str(rec["gdrive_file_id"])
            doc["gdrive_url"] = str(rec["gdrive_url"])
            src_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            sources_updated += 1

    textbooks_updated = 0
    for tb_path in sorted((repo_root / "content" / "textbooks").glob("*.json")):
        doc = json.loads(tb_path.read_text(encoding="utf-8"))
        key = str(doc.get("object_storage_key") or "").lstrip("/")
        if key and key in objs:
            rec = objs[key]
            doc["gdrive_file_id"] = str(rec["gdrive_file_id"])
            doc["gdrive_url"] = str(rec["gdrive_url"])
            tb_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            textbooks_updated += 1

    # Also update sibling scert-textbooks-app catalog if present so removed local PDFs point to Google Drive
    sibling_catalog = repo_root.parent / "scert-textbooks-app" / "src" / "generated" / "catalog.json"
    sibling_updated = 0
    if sibling_catalog.exists():
        cat = json.loads(sibling_catalog.read_text(encoding="utf-8"))
        for book in cat.get("books", []):
            key = f"textbooks/{book.get('file_name', '')}"
            if key in objs:
                rec = objs[key]
                book["pdf_url"] = str(rec["gdrive_url"])
                book["gdrive_file_id"] = str(rec["gdrive_file_id"])
                sibling_updated += 1
        sibling_catalog.write_text(json.dumps(cat, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    result = {
        "sources_updated": sources_updated,
        "textbooks_updated": textbooks_updated,
        "scert_app_books_updated": sibling_updated,
    }
    print(json.dumps(result, indent=2), flush=True)
    return result


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    backfill(root)
