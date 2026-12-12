"""Malayalam Unicode normalization shared by PDF extractors, OCR spike, and FTS indexing."""

from __future__ import annotations

import re
import unicodedata

ZWJ_CHILLU_MAP: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile("\u0D23\u0D4D\u200D"), "\u0D7A"),  # ണ്‍ -> ൺ
    (re.compile("\u0D28\u0D4D\u200D"), "\u0D7B"),  # ന് -> ൻ
    (re.compile("\u0D30\u0D4D\u200D"), "\u0D7C"),  # ര് -> ർ
    (re.compile("\u0D31\u0D4D\u200D"), "\u0D7C"),  # റ് -> ർ
    (re.compile("\u0D32\u0D4D\u200D"), "\u0D7D"),  # ല് -> ൽ
    (re.compile("\u0D33\u0D4D\u200D"), "\u0D7E"),  # ള് -> ൾ
    (re.compile("\u0D15\u0D4D\u200D"), "\u0D7F"),  # ക് -> ൿ
)


def normalize_malayalam_text(text: str) -> str:
    """Apply Unicode NFC and convert legacy ZWJ chillu sequences to atomic Unicode chillus."""
    out = unicodedata.normalize("NFC", text)
    for pattern, atomic in ZWJ_CHILLU_MAP:
        out = pattern.sub(atomic, out)
    return out


def normalize_for_search_index(text: str) -> str:
    """Normalize extracted text for bilingual search indexing and matching."""
    out = normalize_malayalam_text(text)
    out = re.sub(r"[\u200C\u200D]", "", out)
    out = out.casefold()
    out = re.sub(r"\s+", " ", out).strip()
    return out
