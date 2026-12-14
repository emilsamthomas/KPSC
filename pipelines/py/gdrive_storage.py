"""Google Drive storage helper & manifest manager for KPSC Self-Study.

Replaces persistent local PDF storage with on-demand ephemeral temp streaming via `gdrive`.
All Drive operations strictly use the `gdrive` CLI (`readonly` / `mutate`) under the
private `KPSC-Self-Study` Drive root folder without widening sharing permissions.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import time
from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

ROOT_FOLDER_NAME = "KPSC-Self-Study"
SUBFOLDER_KEYS = ("textbooks", "syllabi", "papers", "keys", "backups")
MANIFEST_REL_PATH = Path("config") / "gdrive-manifest.json"
DEFAULT_SUBFOLDERS = {
    "root_folder_id": "1KBhe94OQWgJZLwnZ_alHvOvttzn46PQ2",
    "root_folder_name": ROOT_FOLDER_NAME,
    "root_web_view_link": "https://drive.google.com/drive/folders/1KBhe94OQWgJZLwnZ_alHvOvttzn46PQ2",
    "folders": {
        "textbooks": {
            "id": "1vBFfS9946V7_auS1I-qEYRAm3qM531Qc",
            "web_view_link": "https://drive.google.com/drive/folders/1vBFfS9946V7_auS1I-qEYRAm3qM531Qc",
        },
        "syllabi": {
            "id": "1EIqCWXWgYE_wcJ5uOx-IWatewPjaj8ZE",
            "web_view_link": "https://drive.google.com/drive/folders/1EIqCWXWgYE_wcJ5uOx-IWatewPjaj8ZE",
        },
        "papers": {
            "id": "1D2qgUTHTG_XeNxDwje72y9a9sVQA36j5",
            "web_view_link": "https://drive.google.com/drive/folders/1D2qgUTHTG_XeNxDwje72y9a9sVQA36j5",
        },
        "keys": {
            "id": "16-P17JWYlngEtvwk5FBvVX-_0YGdXoOc",
            "web_view_link": "https://drive.google.com/drive/folders/16-P17JWYlngEtvwk5FBvVX-_0YGdXoOc",
        },
        "backups": {
            "id": "17pbpSfVlc4kgtNLfb8oNlrp8eRNCGfM9",
            "web_view_link": "https://drive.google.com/drive/folders/17pbpSfVlc4kgtNLfb8oNlrp8eRNCGfM9",
        },
    },
}


def validate_object_key(key: str) -> tuple[str, str]:
    """Validate and split `folder/filename` object key safely."""
    clean = key.strip().lstrip("/")
    if not clean or ".." in clean.split("/") or "\\" in clean:
        raise ValueError(f"Unsafe object storage key: {key!r}")
    parts = clean.split("/")
    if len(parts) != 2 or parts[0] not in SUBFOLDER_KEYS or not parts[1]:
        raise ValueError(f"Object key must look like '<folder>/<name>' in {SUBFOLDER_KEYS}: {key!r}")
    return parts[0], parts[1]


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as fh:
        while chunk := fh.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def _gdrive_bin(explicit: str | None = None) -> str:
    bin_path = explicit or shutil.which("gdrive") or "gdrive"
    return bin_path


def _run_gdrive(args: list[str], gdrive_bin: str | None = None, *, max_retries: int = 4) -> str:
    cmd = [_gdrive_bin(gdrive_bin), *args]
    delay = 15.0
    for attempt in range(max_retries + 1):
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", check=False)
        if res.returncode == 0:
            return res.stdout.strip()
        detail = (res.stderr or res.stdout or "").strip()
        is_rate_limit = "RATE_LIMIT_EXCEEDED" in detail or "rateLimitExceeded" in detail or "Quota exceeded" in detail
        if is_rate_limit and attempt < max_retries:
            print(f"  [gdrive-retry] Rate limit hit on `{args[0]} {args[1]}`; waiting {int(delay)}s...", flush=True)
            time.sleep(delay)
            delay = min(65.0, delay * 2)
            continue
        raise RuntimeError(f"gdrive command failed ({' '.join(args)}): {detail}")
    raise RuntimeError(f"gdrive command failed after retries ({' '.join(args)})")


def _parse_created_id(output: str) -> str:
    stripped = output.strip()
    if stripped.startswith("{"):
        parsed = json.loads(stripped)
        if parsed.get("id"):
            return str(parsed["id"])
    m = re.search(r"\(ID:\s*([A-Za-z0-9_-]+)\)", stripped)
    if m:
        return m.group(1)
    raise RuntimeError(f"Unable to parse Drive ID from gdrive output: {stripped!r}")


def load_manifest(repo_root: Path) -> dict[str, object]:
    manifest_path = repo_root / MANIFEST_REL_PATH
    if manifest_path.exists():
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        data.setdefault("objects", {})
        data.setdefault("folders", DEFAULT_SUBFOLDERS["folders"])
        return data
    return {
        "schema_version": 1,
        "provider": "google_drive",
        "account": "configured-via-gdrive-cli",
        **DEFAULT_SUBFOLDERS,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "objects": {},
    }


def save_manifest(repo_root: Path, manifest: dict[str, object]) -> Path:
    manifest["updated_at"] = datetime.now(timezone.utc).isoformat()
    manifest_path = repo_root / MANIFEST_REL_PATH
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return manifest_path


def get_remote_info(file_id: str, gdrive_bin: str | None = None) -> dict[str, object]:
    raw = _run_gdrive(["readonly", "info", file_id, "--json"], gdrive_bin=gdrive_bin)
    return json.loads(raw)


def list_remote_folder(folder_id: str, gdrive_bin: str | None = None, *, limit: int = 1000) -> list[dict[str, object]]:
    raw = _run_gdrive(["readonly", "ls", folder_id, "--max", str(limit), "--json"], gdrive_bin=gdrive_bin)
    return json.loads(raw) if raw else []


def ensure_drive_folders(repo_root: Path, gdrive_bin: str | None = None) -> dict[str, object]:
    """Ensure KPSC-Self-Study root and its 5 subfolders exist and update config/gdrive-manifest.json."""
    manifest = load_manifest(repo_root)
    root_id = str(manifest.get("root_folder_id") or "")
    if root_id:
        try:
            info = get_remote_info(root_id, gdrive_bin=gdrive_bin)
            if info.get("trashed"):
                root_id = ""
        except Exception:
            root_id = ""

    if not root_id:
        matches_raw = _run_gdrive(["readonly", "search", "--name-contains", ROOT_FOLDER_NAME, "--json"], gdrive_bin=gdrive_bin)
        matches = json.loads(matches_raw) if matches_raw else []
        for item in matches:
            if item.get("name") == ROOT_FOLDER_NAME and item.get("mimeType") == "application/vnd.google-apps.folder":
                root_id = str(item["id"])
                break
        if not root_id:
            out = _run_gdrive(["mutate", "mkdir", ROOT_FOLDER_NAME], gdrive_bin=gdrive_bin)
            root_id = _parse_created_id(out)

    manifest["root_folder_id"] = root_id
    manifest["root_folder_name"] = ROOT_FOLDER_NAME
    manifest["root_web_view_link"] = f"https://drive.google.com/drive/folders/{root_id}"

    remote_children = {
        str(item["name"]): item
        for item in list_remote_folder(root_id, gdrive_bin=gdrive_bin)
        if item.get("mimeType") == "application/vnd.google-apps.folder"
    }
    folders_map: dict[str, dict[str, str]] = dict(manifest.get("folders") or {})  # type: ignore[arg-type]
    for sub in SUBFOLDER_KEYS:
        existing_id = str((folders_map.get(sub) or {}).get("id") or "")
        if existing_id and sub in remote_children and str(remote_children[sub]["id"]) == existing_id:
            sub_id = existing_id
        elif sub in remote_children:
            sub_id = str(remote_children[sub]["id"])
        else:
            out = _run_gdrive(["mutate", "mkdir", sub, "--parent", root_id], gdrive_bin=gdrive_bin)
            sub_id = _parse_created_id(out)
        folders_map[sub] = {
            "id": sub_id,
            "web_view_link": f"https://drive.google.com/drive/folders/{sub_id}",
        }
    manifest["folders"] = folders_map
    save_manifest(repo_root, manifest)
    return manifest


def upload_or_verify_object(
    repo_root: Path,
    key: str,
    local_path: Path,
    mime_type: str = "application/pdf",
    *,
    force_update: bool = False,
    gdrive_bin: str | None = None,
    remote_folder_cache: dict[str, list[dict[str, object]]] | None = None,
) -> dict[str, object]:
    """Upload a local/temp file to its mapped Drive subfolder, verify size & status, and update manifest."""
    folder_key, file_name = validate_object_key(key)
    if not local_path.exists() or not local_path.is_file():
        raise FileNotFoundError(f"Cannot upload missing file: {local_path}")

    size_bytes = local_path.stat().st_size
    sha256 = compute_sha256(local_path)
    manifest = load_manifest(repo_root)
    folders: dict[str, dict[str, str]] = manifest.get("folders") or {}  # type: ignore[assignment]
    if folder_key not in folders or not folders[folder_key].get("id"):
        manifest = ensure_drive_folders(repo_root, gdrive_bin=gdrive_bin)
        folders = manifest["folders"]  # type: ignore[assignment]

    parent_folder_id = str(folders[folder_key]["id"])
    objects: dict[str, dict[str, object]] = manifest.setdefault("objects", {})  # type: ignore[assignment]
    existing = objects.get(key)

    # 1) Reuse existing verified Drive object if hash + remote size match
    if existing and not force_update and str(existing.get("sha256") or "") == sha256:
        try:
            info = get_remote_info(str(existing["gdrive_file_id"]), gdrive_bin=gdrive_bin)
            remote_size = int(info.get("size") or -1)
            if not info.get("trashed") and remote_size == size_bytes:
                return existing
        except Exception:
            pass

    # 2) Check if a file with the same name is already in the target Drive subfolder
    target_id = str(existing["gdrive_file_id"]) if existing and existing.get("gdrive_file_id") else ""
    if not target_id:
        if remote_folder_cache is not None and parent_folder_id in remote_folder_cache:
            remote_items = remote_folder_cache[parent_folder_id]
        else:
            remote_items = list_remote_folder(parent_folder_id, gdrive_bin=gdrive_bin)
            if remote_folder_cache is not None:
                remote_folder_cache[parent_folder_id] = remote_items
        for item in remote_items:
            if item.get("name") == file_name:
                info = get_remote_info(str(item["id"]), gdrive_bin=gdrive_bin)
                if not info.get("trashed") and int(info.get("size") or -1) == size_bytes:
                    record = {
                        "key": key,
                        "name": file_name,
                        "folder_key": folder_key,
                        "parent_folder_id": parent_folder_id,
                        "gdrive_file_id": str(info["id"]),
                        "gdrive_url": str(
                            info.get("webViewLink") or f"https://drive.google.com/file/d/{info['id']}/view"
                        ),
                        "mime_type": str(info.get("mimeType") or mime_type),
                        "size_bytes": size_bytes,
                        "sha256": sha256,
                        "uploaded_at": str(info.get("modifiedTime") or datetime.now(timezone.utc).isoformat()),
                    }
                    objects[key] = record
                    save_manifest(repo_root, manifest)
                    return record
                target_id = str(item["id"])
                break

    # 3) Stage upload with exact canonical filename if local temp path has a different name
    with tempfile.TemporaryDirectory() as tmp_stage:
        upload_source = local_path
        if local_path.name != file_name:
            staged = Path(tmp_stage) / file_name
            shutil.copy2(local_path, staged)
            upload_source = staged

        if target_id:
            _run_gdrive(
                ["mutate", "update", target_id, str(upload_source), "--mime-type", mime_type],
                gdrive_bin=gdrive_bin,
            )
            file_id = target_id
        else:
            out = _run_gdrive(
                ["mutate", "upload", str(upload_source), "--parent", parent_folder_id, "--mime-type", mime_type],
                gdrive_bin=gdrive_bin,
            )
            file_id = _parse_created_id(out)

    # 4) Mandatory post-upload verification via `gdrive readonly info`
    verified = get_remote_info(file_id, gdrive_bin=gdrive_bin)
    remote_size = int(verified.get("size") or -1)
    if verified.get("trashed") or remote_size != size_bytes:
        raise RuntimeError(
            f"Drive upload verification failed for {key} ({file_id}): "
            f"trashed={verified.get('trashed')}, remote_size={remote_size}, expected={size_bytes}"
        )

    record = {
        "key": key,
        "name": str(verified.get("name") or file_name),
        "folder_key": folder_key,
        "parent_folder_id": parent_folder_id,
        "gdrive_file_id": file_id,
        "gdrive_url": str(verified.get("webViewLink") or f"https://drive.google.com/file/d/{file_id}/view"),
        "mime_type": str(verified.get("mimeType") or mime_type),
        "size_bytes": size_bytes,
        "sha256": sha256,
        "uploaded_at": str(verified.get("modifiedTime") or datetime.now(timezone.utc).isoformat()),
    }
    objects[key] = record
    save_manifest(repo_root, manifest)
    return record


@contextlib.contextmanager
def open_drive_object_temp(
    repo_root: Path,
    key: str,
    *,
    gdrive_bin: str | None = None,
) -> Iterator[Path]:
    """Stream an object from Google Drive into an ephemeral temp dir and delete it on exit."""
    _, file_name = validate_object_key(key)
    manifest = load_manifest(repo_root)
    objects: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]
    entry = objects.get(key)
    if not entry or not entry.get("gdrive_file_id"):
        raise KeyError(f"Object {key!r} is missing from {MANIFEST_REL_PATH.as_posix()}")

    file_id = str(entry["gdrive_file_id"])
    expected_sha = str(entry.get("sha256") or "")

    with tempfile.TemporaryDirectory(prefix="kpsc-gdrive-") as tmp_dir:
        out_path = Path(tmp_dir) / file_name
        _run_gdrive(["readonly", "download", file_id, "--out", str(out_path)], gdrive_bin=gdrive_bin)
        if not out_path.exists():
            raise FileNotFoundError(f"gdrive download completed without creating {out_path}")
        if expected_sha:
            actual_sha = compute_sha256(out_path)
            if actual_sha != expected_sha:
                raise RuntimeError(
                    f"SHA-256 mismatch downloading {key} ({file_id}): expected {expected_sha}, got {actual_sha}"
                )
        yield out_path


def verify_manifest_remote(
    repo_root: Path,
    *,
    check_each_info: bool = False,
    gdrive_bin: str | None = None,
) -> dict[str, object]:
    """Verify every recorded object in config/gdrive-manifest.json against live Google Drive state."""
    manifest = load_manifest(repo_root)
    folders: dict[str, dict[str, str]] = manifest.get("folders") or {}  # type: ignore[assignment]
    objects: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]

    remote_by_folder_id: dict[str, dict[str, dict[str, object]]] = {}
    for sub_key in SUBFOLDER_KEYS:
        folder_id = str((folders.get(sub_key) or {}).get("id") or "")
        if not folder_id:
            continue
        items = list_remote_folder(folder_id, gdrive_bin=gdrive_bin)
        remote_by_folder_id[sub_key] = {str(it["id"]): it for it in items}

    missing: list[str] = []
    mismatched: list[str] = []
    verified_count = 0

    for key, rec in sorted(objects.items()):
        folder_key = str(rec.get("folder_key") or "")
        file_id = str(rec.get("gdrive_file_id") or "")
        folder_items = remote_by_folder_id.get(folder_key, {})
        if not file_id or file_id not in folder_items:
            missing.append(key)
            continue
        if check_each_info:
            info = get_remote_info(file_id, gdrive_bin=gdrive_bin)
            if info.get("trashed") or int(info.get("size") or -1) != int(rec.get("size_bytes") or -2):
                mismatched.append(key)
                continue
        verified_count += 1

    return {
        "total_manifest_objects": len(objects),
        "verified_count": verified_count,
        "missing": missing,
        "mismatched": mismatched,
        "ok": len(missing) == 0 and len(mismatched) == 0,
    }
