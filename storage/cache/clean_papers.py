import concurrent.futures
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from pipelines.py.malayalam_text import normalize_malayalam_text
from pipelines.py.ingest_papers import tag_question_topics, _load_valid_topics

REPO = Path(__file__).resolve().parents[2]
CACHE = REPO / "storage" / "cache"


def run_psm6_ocr(pdf_path: Path, first_page: int, last_page: int, out_json: Path) -> list[dict]:
    if out_json.exists():
        return json.loads(out_json.read_text(encoding="utf-8"))
    t0 = time.time()
    td = tempfile.mkdtemp()
    subprocess.run(
        ["pdftoppm", "-png", "-r", "300", "-f", str(first_page), "-l", str(last_page), str(pdf_path), os.path.join(td, "p")],
        check=True,
    )
    imgs = sorted(os.path.join(td, f) for f in os.listdir(td) if f.endswith(".png"))

    def ocr_one(img: str) -> dict:
        pno = int(os.path.basename(img).split("-")[1].split(".")[0])
        out = subprocess.check_output(
            ["tesseract", img, "stdout", "-l", "mal+eng", "--psm", "6"],
            text=True,
            encoding="utf-8",
        )
        return {"page": pno, "text": out}

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        pages = list(ex.map(ocr_one, imgs))
    out_json.write_text(json.dumps(pages, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"OCR {pdf_path.name} ({len(pages)} pages) done in {time.time()-t0:.1f}s")
    return pages


def clean_lines(raw_text: str) -> list[str]:
    out = []
    for line in raw_text.splitlines():
        s = normalize_malayalam_text(line).strip()
        s = re.sub(r"^[»•*>~\-]+\s*", "", s).strip()
        if not s:
            continue
        low = s.lower()
        if "space for rough work" in low:
            continue
        if re.fullmatch(r"(?:\d{1,2}\s*[|I]?\s*)?(?:0?62|91)[/-]20?26\s*[-–]?\s*[A-Za-z]?(?:\s*[|I]?\s*\d{1,2})?", s):
            continue
        if re.fullmatch(r"-\s*\d{1,3}\s*-", s) or s in {"A", "B", "C", "D"}:
            continue
        s = re.sub(r"\s+\d{1,2}\s*[|I]\s*0?62/2026-M\s*$", "", s)
        s = re.sub(r"\s+0?62/2026-M\s*$", "", s)
        if s:
            out.append(s)
    return out


# Broad parenthesized or right-paren option token matcher
OPT_TOKEN_RE = re.compile(
    r"(?:^|\s)(?:\(([^()\s]{1,3})\)|([ABCD80])\))\s*"
)

ALLOWED_FOR = {
    "A": {"A", "2", "4", "ക", "a", "4.", "AA", "IA", "A."},
    "B": {"B", "8", "18", "3", "b", "B.", "IB", "13", "RB"},
    "C": {"C", "0", "൦", "©", "ല്‍", "ൽ", "ര", "യ", "c", "C.", "Cc", "O", "G", "e"},
    "D": {"D", "0", "2", "9", "10", "11", "O", "d", "D.", "ID", "I)", "o"},
}
STRICT_UPPER = {"A", "B", "C", "D"}


def split_stem_and_options(lines: list[str]) -> tuple[str, dict[str, str]]:
    joined = "\n".join(lines)
    raw_matches = list(OPT_TOKEN_RE.finditer(joined))
    if not raw_matches:
        return " ".join(joined.split()).strip(), {}

    # Find best 4-tuple (A, B, C, D) preferring the LAST valid 4-tuple with maximum strict uppercase matches
    expected = ["A", "B", "C", "D"]
    best_seq: list[tuple[str, re.Match]] = []
    best_score = (-1, -1, -1)  # (len, strict_count, start_pos)

    for start_idx in range(len(raw_matches)):
        tok0 = raw_matches[start_idx].group(1) or raw_matches[start_idx].group(2)
        if tok0 not in ALLOWED_FOR["A"]:
            continue
        seq: list[tuple[str, re.Match]] = [("A", raw_matches[start_idx])]
        pos = 1
        for m in raw_matches[start_idx + 1 :]:
            if pos >= 4:
                break
            tok = m.group(1) or m.group(2)
            if tok in ALLOWED_FOR[expected[pos]]:
                seq.append((expected[pos], m))
                pos += 1
        if len(seq) >= 2:
            strict_cnt = sum(1 for lbl, m in seq if (m.group(1) or m.group(2)) == lbl)
            # Require at least 1 strict uppercase letter if len==4, or 2 if len<4
            if (len(seq) == 4 and strict_cnt >= 1) or (len(seq) < 4 and strict_cnt >= 2):
                score = (len(seq), strict_cnt, raw_matches[start_idx].start())
                if score > best_score:
                    best_score = score
                    best_seq = seq

    if len(best_seq) < 2:
        return " ".join(joined.split()).strip(), {}

    stem = " ".join(joined[: best_seq[0][1].start()].split()).strip()
    opts: dict[str, str] = {}
    for i, (letter, m) in enumerate(best_seq):
        end = best_seq[i + 1][1].start() if i + 1 < len(best_seq) else len(joined)
        val = " ".join(joined[m.end() : end].split()).strip()
        if val:
            opts[letter] = val
    return stem, opts


def parse_lgs(pages: list[dict]) -> dict[int, dict]:
    parsed: dict[int, dict] = {}
    cur_no: int | None = None
    cur_lines: list[str] = []
    highest = 0

    def flush():
        if cur_no is None:
            return
        stem, opts = split_stem_and_options(cur_lines)
        parsed[cur_no] = {"qno": cur_no, "stem": stem, "opts": opts}

    for p in pages:
        for ln in clean_lines(p["text"]):
            m = re.match(r"^(\d{1,3})\s*[.)]\s*(.*)$", ln)
            if m:
                cand = int(m.group(1))
                rest = m.group(2).strip()
                if highest < cand <= 100:
                    has_opts = cur_no is None or any(
                        re.search(r"\([ABCD80]\)|[ABCD80]\)", x) for x in cur_lines
                    )
                    if has_opts or cand == highest + 1 or cand > highest + 2:
                        flush()
                        cur_no = cand
                        highest = cand
                        cur_lines = [rest] if rest else []
                        continue
            if cur_no is not None:
                cur_lines.append(ln)
    flush()
    return parsed


def main():
    pages = run_psm6_ocr(CACHE / "62-2026-M.pdf", 3, 23, CACHE / "lgs_ocr_psm6.json")
    parsed = parse_lgs(pages)
    missing = [n for n in range(1, 101) if n not in parsed]
    incomplete = [n for n, d in sorted(parsed.items()) if len(d["opts"]) < 4 or not d["stem"]]
    print(f"LGS parsed: {len(parsed)}/100 | missing: {len(missing)} {missing}")
    print(f"LGS incomplete (<4 opts): {len(incomplete)} {incomplete}")
    for n in incomplete:
        print("  INCOMPLETE Q", n, parsed[n])


if __name__ == "__main__":
    main()
