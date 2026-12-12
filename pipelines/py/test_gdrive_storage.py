"""Unit tests for Google Drive ephemeral storage adapter helpers."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gdrive_storage


class GdriveStorageTests(unittest.TestCase):
    def test_validate_object_key_blocks_traversal_and_invalid_folders(self) -> None:
        self.assertEqual(gdrive_storage.validate_object_key("textbooks/sample.pdf"), ("textbooks", "sample.pdf"))
        self.assertEqual(gdrive_storage.validate_object_key("/keys/key.pdf"), ("keys", "key.pdf"))
        for bad in ["../secret.pdf", "textbooks/../x.pdf", "unknown/a.pdf", "a\\b.pdf", ""]:
            with self.assertRaises(ValueError):
                gdrive_storage.validate_object_key(bad)

    def test_open_drive_object_temp_cleans_up_even_on_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo_root = Path(tmp)
            cfg_dir = repo_root / "config"
            cfg_dir.mkdir(parents=True)
            payload = b"%PDF-1.7\nhello kpsc\n"
            import hashlib

            sha = hashlib.sha256(payload).hexdigest()
            manifest = {
                "schema_version": 1,
                "provider": "google_drive",
                "account": "emilsamthomas@gmail.com",
                "root_folder_id": "root-id",
                "root_folder_name": "KPSC-Self-Study",
                "root_web_view_link": "https://drive.google.com/drive/folders/root-id",
                "folders": {"keys": {"id": "keys-id", "web_view_link": "https://drive.google.com/drive/folders/keys-id"}},
                "updated_at": "2026-12-06T00:00:00Z",
                "objects": {
                    "keys/test.pdf": {
                        "key": "keys/test.pdf",
                        "name": "test.pdf",
                        "folder_key": "keys",
                        "parent_folder_id": "keys-id",
                        "gdrive_file_id": "file-12345",
                        "gdrive_url": "https://drive.google.com/file/d/file-12345/view",
                        "mime_type": "application/pdf",
                        "size_bytes": len(payload),
                        "sha256": sha,
                        "uploaded_at": "2026-12-06T00:00:00Z",
                    }
                },
            }
            (cfg_dir / "gdrive-manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

            def fake_run_gdrive(args: list[str], gdrive_bin: str | None = None) -> str:
                out_idx = args.index("--out") + 1
                Path(args[out_idx]).write_bytes(payload)
                return ""

            captured_path: Path | None = None
            with patch.object(gdrive_storage, "_run_gdrive", side_effect=fake_run_gdrive):
                with self.assertRaises(RuntimeError):
                    with gdrive_storage.open_drive_object_temp(repo_root, "keys/test.pdf") as temp_pdf:
                        captured_path = temp_pdf
                        self.assertTrue(temp_pdf.exists())
                        self.assertEqual(temp_pdf.read_bytes(), payload)
                        raise RuntimeError("Simulated consumer failure")

            assert captured_path is not None
            self.assertFalse(captured_path.exists())
            self.assertFalse(captured_path.parent.exists())


if __name__ == "__main__":
    unittest.main()
