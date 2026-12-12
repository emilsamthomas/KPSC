#!/usr/bin/env python3
"""
Subset Noto Sans Malayalam (Regular 400 & Bold 700) to the exact Malayalam
Unicode glyphs used across KPSC Self-Study content, config, and web templates.

Outputs compact WOFF2 files under apps/web/public/fonts/ while preserving
Malayalam OpenType shaping tables (GSUB/GPOS) for chillu letters & conjuncts.
"""

from __future__ import annotations

import json
import pathlib
import sys
import urllib.request
from fontTools import subset as ft_subset

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SCAN_DIRS = [
    REPO_ROOT / "content",
    REPO_ROOT / "config",
    REPO_ROOT / "apps" / "web" / "src",
]
SCAN_EXTS = {".json", ".astro", ".tsx", ".ts", ".css", ".md"}

CACHE_DIR = REPO_ROOT / "storage" / "cache" / "fonts"
OUT_DIR = REPO_ROOT / "apps" / "web" / "public" / "fonts"

FONT_SOURCES = {
    "400": (
        "NotoSansMalayalam-Regular.ttf",
        "https://fonts.gstatic.com/s/notosansmalayalam/v29/sJoi3K5XjsSdcnzn071rL37lpAOsUThnDZIfPdbeSNzVakglNM-Qw8EaeB8Nss-_RuD9BA.ttf",
        "noto-sans-malayalam-400.woff2",
    ),
    "700": (
        "NotoSansMalayalam-Bold.ttf",
        "https://fonts.gstatic.com/s/notosansmalayalam/v29/sJoi3K5XjsSdcnzn071rL37lpAOsUThnDZIfPdbeSNzVakglNM-Qw8EaeB8Nss-_oef9BA.ttf",
        "noto-sans-malayalam-700.woff2",
    ),
}


def collect_malayalam_codepoints() -> list[int]:
    codepoints: set[int] = {0x200C, 0x200D, 0x25CC}  # ZWNJ, ZWJ, dotted circle
    for base in SCAN_DIRS:
        if not base.exists():
            continue
        for p in base.rglob("*"):
            if not p.is_file() or p.suffix.lower() not in SCAN_EXTS:
                continue
            try:
                text = p.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            for ch in text:
                cp = ord(ch)
                if 0x0D00 <= cp <= 0x0D7F:
                    codepoints.add(cp)
    return sorted(codepoints)


def ensure_font(filename: str, url: str) -> pathlib.Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    dest = CACHE_DIR / filename
    if dest.exists() and dest.stat().st_size > 10_000:
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": "kpsc-self-study-font-builder/1.0"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        dest.write_bytes(resp.read())
    return dest


def main() -> int:
    codepoints = collect_malayalam_codepoints()
    unicodes_arg = ",".join(f"U+{cp:04X}" for cp in codepoints)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    summary = {
        "unique_codepoints": len(codepoints),
        "unicode_range": unicodes_arg,
        "fonts": {},
    }

    for weight, (src_name, url, out_name) in FONT_SOURCES.items():
        src_path = ensure_font(src_name, url)
        out_path = OUT_DIR / out_name
        args = [
            str(src_path),
            f"--output-file={out_path}",
            f"--unicodes={unicodes_arg}",
            "--flavor=woff2",
            "--layout-features=*",
            "--no-hinting",
            "--desubroutinize",
            "--drop-tables+=DSIG",
        ]
        ft_subset.main(args)
        src_bytes = src_path.stat().st_size
        out_bytes = out_path.stat().st_size
        reduction_pct = round((1 - out_bytes / src_bytes) * 100, 1)
        summary["fonts"][weight] = {
            "output": f"/fonts/{out_name}",
            "source_bytes": src_bytes,
            "subset_woff2_bytes": out_bytes,
            "reduction_pct": reduction_pct,
        }
        print(
            f"weight={weight}: {src_bytes:,} B -> {out_bytes:,} B "
            f"({reduction_pct}% smaller, {len(codepoints)} codepoints) -> {out_name}"
        )

    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
