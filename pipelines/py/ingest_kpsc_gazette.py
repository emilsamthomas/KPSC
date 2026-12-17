#!/usr/bin/env python3
"""
Automated Kerala PSC Extraordinary Gazette Notification & Equivalency Ingestor.

Scrapes:
  1. https://www.keralapsc.gov.in/notifications -> latest Extraordinary Gazette pages
  2. Every Gazette notification PDF (category_no, firm/department, post, age limit,
     last date, qualifications, quota type, Rule 10 a (ii))
  3. https://thulasi.psc.kerala.gov.in/thulasi/ViewEQ.php?arg=<CAT_NO> -> official
     KPSC Accepted Equivalent / Higher Qualifications PDF per category
  4. https://www.keralapsc.gov.in/qualifications -> standing KPSC equivalency orders

Merges parsed notifications into content/calendar/exam-calendar.json (preserving
curated Malayalam translations and notes on existing entries) and writes all
ingested equivalency orders to content/calendar/equivalency-orders.json.

Usage:
  python pipelines/py/ingest_kpsc_gazette.py --self-test
  python pipelines/py/ingest_kpsc_gazette.py --max-gazettes 2 --merge
"""
from __future__ import annotations

import argparse
import io
import json
import re
import subprocess
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None  # type: ignore[assignment]

REPO_ROOT = Path(__file__).resolve().parents[2]
CALENDAR_PATH = REPO_ROOT / "content" / "calendar" / "exam-calendar.json"
EQUIV_PATH = REPO_ROOT / "content" / "calendar" / "equivalency-orders.json"
NOTIFICATIONS_URL = "https://www.keralapsc.gov.in/notifications"
QUALIFICATIONS_URL = "https://www.keralapsc.gov.in/qualifications"
VIEW_EQ_TEMPLATE = "https://thulasi.psc.kerala.gov.in/thulasi/ViewEQ.php?arg={cat_no}"

BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.keralapsc.gov.in/notifications",
}


def fetch_bytes(url: str, timeout: int = 25) -> bytes:
    """Fetch URL bytes via urllib, falling back to curl when KPSC WAF blocks urllib."""
    https_url = re.sub(r"^http://www\.keralapsc\.gov\.in", "https://www.keralapsc.gov.in", url, flags=re.I)
    req = urllib.request.Request(https_url, headers=BROWSER_HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()
    except Exception:
        # Fallback to curl with browser UA
        cmd = [
            "curl",
            "-fsSL",
            "--max-time",
            str(timeout),
            "-A",
            BROWSER_HEADERS["User-Agent"],
            "-H",
            f"Referer: {BROWSER_HEADERS['Referer']}",
            https_url,
        ]
        res = subprocess.run(cmd, capture_output=True, check=True)
        return res.stdout


def parse_ddmmyyyy_to_iso(raw: str | None) -> str | None:
    if not raw:
        return None
    m = re.search(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})", raw)
    if not m:
        return None
    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        return date(y, mo, d).isoformat()
    except ValueError:
        return None


def extract_gazette_page_urls(html: str, max_gazettes: int = 2) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for m in re.finditer(r'<a[^>]+href=["\']([^"\']*extra-ordinary-gazette-date-(\d{8})[^"\']*)["\'][^>]*>([\s\S]*?)</a>', html, re.I):
        href = urljoin(NOTIFICATIONS_URL, m.group(1).strip())
        dstr = m.group(2)
        if href in seen:
            continue
        seen.add(href)
        iso_date = f"{dstr[4:8]}-{dstr[2:4]}-{dstr[0:2]}"
        label = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", m.group(3))).strip()
        out.append({"url": href, "gazette_date": iso_date, "label": label})
        if len(out) >= max_gazettes:
            break
    return out


def extract_gazette_notification_links(html: str, base_url: str) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    seen: set[str] = set()
    for m in re.finditer(r'<a[^>]+href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>([\s\S]*?)</a>', html, re.I):
        raw_href = m.group(1).strip()
        if "authorised-signatory" in raw_href.lower():
            continue
        abs_url = re.sub(
            r"^http://www\.keralapsc\.gov\.in",
            "https://www.keralapsc.gov.in",
            urljoin(base_url, raw_href),
            flags=re.I,
        )
        label = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", m.group(2))).strip()
        cat_m = re.search(r"Cat\.?\s*No\.?\s*[:\-]?\s*(\d{1,4}\s*/\s*\d{4})", label, re.I)
        if not cat_m:
            # Also try filename noti-181-26.pdf -> 181/2026
            fn_m = re.search(r"noti[-_](\d{1,4})[-_](\d{2,4})\.pdf", abs_url, re.I)
            if not fn_m:
                continue
            yr = fn_m.group(2)
            cat_no = f"{fn_m.group(1)}/{'20' + yr if len(yr) == 2 else yr}"
        else:
            cat_no = re.sub(r"\s+", "", cat_m.group(1))
        if abs_url in seen:
            continue
        seen.add(abs_url)
        out.append({"pdf_url": abs_url, "label": label, "category_no": cat_no})
    return out


def extract_standing_equivalency_orders(html: str) -> list[dict[str, str]]:
    orders: list[dict[str, str]] = []
    seen: set[str] = set()
    for m in re.finditer(r'<a[^>]+href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>([\s\S]*?)</a>', html, re.I):
        raw_href = m.group(1).strip()
        if "authorised-signatory" in raw_href.lower():
            continue
        abs_url = re.sub(
            r"^http://www\.keralapsc\.gov\.in",
            "https://www.keralapsc.gov.in",
            urljoin(QUALIFICATIONS_URL, raw_href),
            flags=re.I,
        )
        if abs_url in seen:
            continue
        seen.add(abs_url)
        title = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", m.group(2))).strip()
        orders.append({"title": title or Path(abs_url).name, "pdf_url": abs_url, "source_page": QUALIFICATIONS_URL})
    return orders


def parse_view_eq_text(text: str) -> list[str]:
    """Parse accepted Equivalent/Higher Qualifications from a Thulasi ViewEQ.php PDF."""
    if not text or "Equivalent/Higher Qualifications" not in text:
        return []
    # Slice after the table header
    m = re.search(r"Equivalent/Higher Qualifications accepted in the previous selections of this Post\s*", text, re.I)
    body = text[m.end():] if m else text
    # Strip trailing page footer like "1Page 1 of" or "Page 1 of 2"
    body = re.sub(r"\b\d*\s*Page\s+\d+\s+of\s*\d*\b", "", body, flags=re.I)
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in body.splitlines()]
    items: list[str] = []
    buf = ""
    for ln in lines:
        if not ln:
            continue
        # Skip leading serial/code lines like "001113"
        if re.fullmatch(r"\d{4,8}", ln):
            continue
        # Strip leading primary qualification prefix before first numbered equivalent like "Certificate in Agriculture (null)1 Plus 2 (Science)1"
        lead_m = re.search(r"\)\s*1\s+(.+)$", ln)
        if lead_m and not items and not buf:
            ln = lead_m.group(1).strip()
        # If line is just an item number (e.g. "6") flush buffer
        if re.fullmatch(r"\d{1,3}", ln):
            if buf:
                items.append(buf.strip())
                buf = ""
            continue
        # Line ends with item index digit(s) like "Plus 2 (Science)1" or "BSc (Botany)10"
        end_m = re.match(r"^(.+?)\s*(\d{1,3})$", ln)
        if end_m and not re.search(r"\b(?:19|20)\d{2}$", ln):
            candidate = (f"{buf} {end_m.group(1)}" if buf else end_m.group(1)).strip()
            buf = ""
            if len(candidate) >= 3:
                items.append(candidate)
        else:
            buf = f"{buf} {ln}".strip() if buf else ln
    if buf and len(buf) >= 3:
        items.append(buf.strip())
    # Deduplicate while preserving order
    deduped: list[str] = []
    seen_low: set[str] = set()
    for it in items:
        clean = re.sub(r"\s+", " ", it).strip(" :-")
        low = clean.lower()
        if clean and low not in seen_low:
            seen_low.add(low)
            deduped.append(clean)
    return deduped


def classify_quota(title: str, method_text: str) -> tuple[str, str, bool]:
    combo = f"{title} {method_text}".lower()
    if re.search(r"\bnca\b", combo) or "no candidate available" in combo:
        return ("nca", "NCA Reserved Recruitment", False)
    if (
        "by transfer" in combo
        or "in-service" in combo
        or "in service" in combo
        or re.search(r"\bpart\s*[-–]?\s*ii\b(?!\s*ks\s*&?\s*ssr)", combo)
    ):
        return ("by_transfer", "By Transfer / In-Service Quota", False)
    if "special recruitment" in combo or ("differently abled" in combo and "special" in combo):
        return ("special", "Special Recruitment", False)
    return ("general", "General / Direct Recruitment", True)


def infer_level_and_exam(title: str, qual_text: str) -> tuple[str, str]:
    combo = f"{title} {qual_text}".lower()
    if re.search(r"\b(?:m\.?sc|m\.?a|m\.?com|mba|mca|m\.?tech|post\s*grad|master(?:'s)?)\b", combo):
        return ("degree", "degree-prelims")
    if re.search(r"\b(?:b\.?sc|b\.?tech|b\.?com|b\.?a|llb|degree|graduation|graduate|b\.?ed)\b", combo):
        return ("degree", "degree-prelims")
    if re.search(r"\b(?:plus\s*two|plus\s*2|hse|vhse|12th|higher\s*secondary)\b", combo):
        return ("plus_two", "plus-two-prelims")
    if re.search(r"\b(?:diploma|iti|ntc|kgte|survey|technician|overseer|draftsman|electrician|mechanic|pharmacist|nurse|nursing|agriculture)\b", combo):
        return ("technical", "technical-overseer-civil")
    if re.search(r"\b(?:sslc|s\.s\.l\.c|s\.sl\.c|10th|vii|7th)\b", combo):
        return ("sslc", "sslc-prelims-ldc")
    return ("other", "degree-prelims")


def parse_notification_pdf_text(
    text: str,
    *,
    category_no: str,
    pdf_url: str,
    fallback_label: str = "",
    fallback_gazette_date: str | None = None,
    embedded_links: list[str] | None = None,
) -> dict[str, Any]:
    norm = re.sub(r"\r\n?", "\n", text or "")
    gaz_m = re.search(r"GAZETTE\s+DATE\s*[:\-]\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})", norm, re.I)
    last_m = re.search(r"LAST\s+DATE\s*[:\-]\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})", norm, re.I)
    if not last_m:
        last_m = re.search(
            r"Last\s+date\s+(?:for|of)\s+(?:receipt|submission)\s+of\s+applications?\s*[:\-–\s]{0,25}(\d{1,2}[./-]\d{1,2}[./-]\d{4})",
            norm,
            re.I,
        )

    dept_m = re.search(r"(?:1\.?\s*(?:Department|Firm|Name\s+of\s+Firm|Name\s+of\s+the\s+Firm))\s*[:\-]+\s*([^\n]+)", norm, re.I)
    post_m = re.search(r"(?:2\.?\s*Name\s+of\s+(?:the\s+)?Post)\s*[:\-]+\s*([^\n]+)", norm, re.I)
    pay_m = re.search(r"(?:3\.?\s*Scale\s+of\s+pay)\s*[:\-]+\s*([^\n]+)", norm, re.I)
    vac_m = re.search(r"(?:4\.?\s*Number\s+of\s+vacanc(?:y|ies))\s*[:\-]+\s*([^\n]+)", norm, re.I)
    meth_m = re.search(r"(?:5\.?\s*Method\s+of\s+appointment)\s*[:\-]+\s*([^\n]+)", norm, re.I)
    age_m = re.search(r"(?:6\.?\s*Age\s+limit)\s*[:\-]+\s*(\d{2}\s*[–-]\s*\d{2})", norm, re.I)
    qual_m = re.search(r"7\.?\s*Qualifications?\s*[:\-]+\s*([\s\S]{10,600}?)(?:\n\s*(?:Note\s*[:\-]|8\.?\s*Probation|8\.?\s*Mode|Equivalent/Higher))", norm, re.I)

    # Fallback post/department from Gazette anchor label "Post - Dept (Cat.No.181/2026)"
    clean_label = re.sub(r"\s*\(Cat\.?\s*No\.?[^)]+\)\s*", "", fallback_label, flags=re.I).strip()
    parts = [p.strip() for p in re.split(r"\s+-\s+", clean_label, maxsplit=1)]
    post_name = re.sub(r"\s+", " ", post_m.group(1)).strip(" .:-") if post_m else (parts[0] if parts else f"KPSC Post {category_no}")
    dept_name = re.sub(r"\s+", " ", dept_m.group(1)).strip(" .:-") if dept_m else (parts[1] if len(parts) > 1 else "Kerala Government / PSU")

    # Title-case ALL CAPS strings from PDFs cleanly
    if post_name.isupper():
        post_name = post_name.title()
    if dept_name.isupper():
        dept_name = dept_name.title()

    method_text = meth_m.group(1).strip() if meth_m else ""
    intro_snippet = norm[:900]
    quota_type, quota_label, is_general_direct = classify_quota(f"{post_name} {clean_label} {intro_snippet}", method_text)

    qual_en = re.sub(r"\s+", " ", qual_m.group(1)).strip() if qual_m else "Check official notification PDF for prescribed qualifications."
    qual_en = re.sub(r"^1\.\s*", "", qual_en)[:280]
    level, exam_id = infer_level_and_exam(post_name, qual_en)

    age_limit = f"{age_m.group(1).replace('-', '–').replace(' ', '')} (General)" if age_m else "18–36 (Check PDF)"
    pay_str = re.sub(r"\s+", " ", pay_m.group(1)).strip() if pay_m else ""
    vac_str = re.sub(r"\s+", " ", vac_m.group(1)).strip() if vac_m else ""
    extra_bits = [b for b in [f"Scale of pay {pay_str}" if pay_str else "", f"Vacancies: {vac_str}" if vac_str else ""] if b]

    rule_10a_ii = bool(re.search(r"Rule\s+10\s*a\s*\(ii\)", norm, re.I))
    view_eq_url = None
    for link in embedded_links or []:
        if "vieweq.php" in link.lower():
            view_eq_url = link
            break
    if not view_eq_url and (rule_10a_ii or re.search(r"Equivalent/Higher\s+Qualifications", norm, re.I)):
        view_eq_url = VIEW_EQ_TEMPLATE.format(cat_no=category_no)

    notif_date = parse_ddmmyyyy_to_iso(gaz_m.group(1) if gaz_m else None) or fallback_gazette_date or date.today().isoformat()
    last_date = parse_ddmmyyyy_to_iso(last_m.group(1) if last_m else None)
    if not last_date and notif_date:
        try:
            last_date = (date.fromisoformat(notif_date) + timedelta(days=30)).isoformat()
        except ValueError:
            last_date = None

    slug = re.sub(r"[^a-z0-9]+", "-", f"kpsc-{category_no.replace('/', '-')}-{post_name.lower()}").strip("-")[:64]

    return {
        "entry_id": slug,
        "exam_id": exam_id,
        "category_no": category_no,
        "title": {
            "en": f"{post_name} — {dept_name}",
            "ml": f"{post_name} — {dept_name} (Cat.No. {category_no})",
        },
        "department": dept_name,
        "quota_type": quota_type,
        "quota_label": quota_label,
        "is_general_direct": is_general_direct,
        "qualifications": {
            "level": level,
            "education": {
                "en": qual_en,
                "ml": f"ഔദ്യോഗിക വിജ്ഞാപനത്തിലെ യോഗ്യത: {qual_en[:160]}",
            },
            "age_limit": age_limit,
            "extra_requirements": "; ".join(extra_bits) if extra_bits else None,
            "rule_10a_ii": rule_10a_ii,
            "equivalency_pdf_url": view_eq_url,
            "equivalent_qualifications": [],
        },
        "notification_date": notif_date,
        "application_start": notif_date,
        "last_date": last_date,
        "exam_date": None,
        "window_type": "application",
        "notification_pdf_url": pdf_url,
        "source_url": pdf_url,
        "verify_url": NOTIFICATIONS_URL,
        "notes": f"Auto-ingested from KPSC Extraordinary Gazette dated {notif_date}."
        + (f" Online applications close on {last_date}." if last_date else ""),
    }


def extract_pdf_text_and_links(pdf_bytes: bytes) -> tuple[str, list[str]]:
    if PdfReader is None:
        raise RuntimeError("pypdf is required to parse KPSC PDFs")
    reader = PdfReader(io.BytesIO(pdf_bytes))
    text_parts: list[str] = []
    links: list[str] = []
    for page in reader.pages:
        text_parts.append(page.extract_text() or "")
        annots = page.get("/Annots") or []
        for a in annots:
            try:
                obj = a.get_object()
                act = obj.get("/A")
                if act and "/URI" in act:
                    links.append(str(act["/URI"]))
            except Exception:
                continue
    return ("\n".join(text_parts), links)


def fetch_view_eq_for_category(cat_no: str, explicit_url: str | None = None) -> tuple[str | None, list[str]]:
    url = explicit_url or VIEW_EQ_TEMPLATE.format(cat_no=cat_no)
    try:
        raw = fetch_bytes(url, timeout=15)
        if not raw.startswith(b"%PDF"):
            return (None, [])
        txt, _ = extract_pdf_text_and_links(raw)
        items = parse_view_eq_text(txt)
        return (url if items else None, items)
    except Exception:
        return (None, [])


def find_highest_category_number(entries: list[dict[str, Any]], year: int) -> int:
    """Return the highest numeric KPSC category number seen for `year` (handles ranges like 215/2026–220/2026)."""
    highest = 0
    for entry in entries:
        raw = str(entry.get("category_no", ""))
        for m in re.finditer(r"(\d{1,4})\s*/\s*(\d{4})", raw):
            num, yr = int(m.group(1)), int(m.group(2))
            if yr == year and num > highest:
                highest = num
    return highest


def probe_unindexed_notifications(
    start_cat: int,
    year: int,
    month: int,
    max_probe: int = 40,
    max_consecutive_misses: int = 5,
) -> list[dict[str, Any]]:
    """
    KPSC frequently uploads individual Extraordinary Gazette PDFs to
    /sites/default/files/YYYY-MM/noti-{N}-{YY}.pdf hours or days before updating
    the /notifications Drupal index page. Probe sequentially past `start_cat`
    so students see new notifications (e.g. CPO 227/2026) immediately.
    """
    yy = str(year)[-2:]
    ym_candidates = [f"{year:04d}-{month:02d}"]
    if date.today().day <= 3:
        prev_month = date(year, month, 1) - timedelta(days=1)
        ym_candidates.append(f"{prev_month.year:04d}-{prev_month.month:02d}")

    discovered: list[dict[str, Any]] = []
    misses = 0
    for n in range(start_cat + 1, start_cat + 1 + max_probe):
        found_pdf: tuple[str, bytes] | None = None
        num_forms = [str(n)] if n >= 100 else [f"{n:02d}", str(n), f"{n:03d}"]
        for ym in ym_candidates:
            for nf in num_forms:
                url = f"https://www.keralapsc.gov.in/sites/default/files/{ym}/noti-{nf}-{yy}.pdf"
                try:
                    raw = fetch_bytes(url, timeout=12)
                    if raw.startswith(b"%PDF"):
                        found_pdf = (url, raw)
                        break
                except Exception:
                    continue
            if found_pdf:
                break
        if found_pdf:
            misses = 0
            discovered.append({
                "category_no": f"{n}/{year}",
                "pdf_url": found_pdf[0],
                "pdf_bytes": found_pdf[1],
            })
        else:
            misses += 1
            if misses >= max_consecutive_misses:
                break
    return discovered


def ingest_live(max_gazettes: int = 2, merge: bool = False) -> dict[str, Any]:
    notif_html = fetch_bytes(NOTIFICATIONS_URL).decode("utf-8", errors="ignore")
    gazettes = extract_gazette_page_urls(notif_html, max_gazettes=max_gazettes)

    qual_html = fetch_bytes(QUALIFICATIONS_URL).decode("utf-8", errors="ignore")
    standing_orders = extract_standing_equivalency_orders(qual_html)

    parsed_entries: list[dict[str, Any]] = []
    seen_cats: set[str] = set()
    cat_equivalencies: dict[str, dict[str, Any]] = {}

    def process_pdf(
        cat_no: str,
        pdf_url: str,
        pdf_bytes: bytes,
        fallback_label: str,
        fallback_gazette_date: str | None,
    ) -> None:
        if cat_no in seen_cats:
            return
        txt, emb_links = extract_pdf_text_and_links(pdf_bytes)
        entry = parse_notification_pdf_text(
            txt,
            category_no=cat_no,
            pdf_url=pdf_url,
            fallback_label=fallback_label,
            fallback_gazette_date=fallback_gazette_date,
            embedded_links=emb_links,
        )
        eq_url, eq_items = fetch_view_eq_for_category(
            cat_no,
            entry["qualifications"].get("equivalency_pdf_url"),
        )
        if eq_items:
            entry["qualifications"]["equivalent_qualifications"] = eq_items
            entry["qualifications"]["equivalency_pdf_url"] = eq_url
            cat_equivalencies[cat_no] = {
                "category_no": cat_no,
                "post_title": entry["title"]["en"],
                "equivalency_pdf_url": eq_url,
                "accepted_qualifications": eq_items,
            }
        seen_cats.add(cat_no)
        parsed_entries.append(entry)

    for gz in gazettes:
        gz_html = fetch_bytes(gz["url"]).decode("utf-8", errors="ignore")
        links = extract_gazette_notification_links(gz_html, gz["url"])
        for item in links:
            cat_no = item["category_no"]
            pdf_url = item["pdf_url"]
            try:
                pdf_bytes = fetch_bytes(pdf_url, timeout=20)
                if not pdf_bytes.startswith(b"%PDF"):
                    continue
                process_pdf(cat_no, pdf_url, pdf_bytes, item["label"], gz["gazette_date"])
            except Exception as exc:
                print(f"[warn] skipped {cat_no} ({pdf_url}): {exc}", file=sys.stderr)

    # Probe for freshly uploaded Gazette PDFs not yet linked on /notifications
    today = date.today()
    existing_cal_entries: list[dict[str, Any]] = []
    if CALENDAR_PATH.exists():
        try:
            existing_cal_entries = json.loads(CALENDAR_PATH.read_text(encoding="utf-8")).get("entries", [])
        except Exception:
            existing_cal_entries = []
    highest_cat = max(
        find_highest_category_number(parsed_entries, today.year),
        find_highest_category_number(existing_cal_entries, today.year),
    )
    unindexed = probe_unindexed_notifications(highest_cat, today.year, today.month)
    for item in unindexed:
        try:
            process_pdf(
                item["category_no"],
                item["pdf_url"],
                item["pdf_bytes"],
                fallback_label=f"Category No. {item['category_no']}",
                fallback_gazette_date=today.isoformat(),
            )
        except Exception as exc:
            print(f"[warn] skipped unindexed {item['category_no']} ({item['pdf_url']}): {exc}", file=sys.stderr)

    if merge and CALENDAR_PATH.exists():
        cal = json.loads(CALENDAR_PATH.read_text(encoding="utf-8"))
        existing: list[dict[str, Any]] = cal.get("entries", [])
        by_cat: dict[str, dict[str, Any]] = {}
        for ex in existing:
            c = str(ex.get("category_no", "")).strip()
            if c:
                by_cat[c] = ex

        added = 0
        enriched = 0
        for pe in parsed_entries:
            c = pe["category_no"]
            if c in by_cat:
                # Enrich curated/existing entry with official ViewEQ equivalencies, Rule 10 a (ii), and missing last_date
                q = by_cat[c].setdefault("qualifications", {})
                if not by_cat[c].get("last_date") and not by_cat[c].get("exam_date") and pe.get("last_date"):
                    by_cat[c]["last_date"] = pe["last_date"]
                if pe["qualifications"].get("equivalent_qualifications"):
                    q["equivalent_qualifications"] = pe["qualifications"]["equivalent_qualifications"]
                    q["equivalency_pdf_url"] = pe["qualifications"]["equivalency_pdf_url"]
                    enriched += 1
                if pe["qualifications"].get("rule_10a_ii"):
                    q["rule_10a_ii"] = True
            else:
                existing.append(pe)
                by_cat[c] = pe
                added += 1

        # Sort: active/upcoming last_date descending, then curated entries without last_date
        existing.sort(key=lambda e: (e.get("last_date") or "0000-00-00", e.get("notification_date") or ""), reverse=True)
        cal["curated_at"] = date.today().isoformat()
        cal["entries"] = existing
        CALENDAR_PATH.write_text(json.dumps(cal, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        equiv_doc = {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "official_qualifications_url": QUALIFICATIONS_URL,
            "standing_orders": standing_orders,
            "category_equivalencies": sorted(cat_equivalencies.values(), key=lambda x: x["category_no"]),
        }
        EQUIV_PATH.write_text(json.dumps(equiv_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return {
            "gazettes_checked": len(gazettes),
            "notifications_parsed": len(parsed_entries),
            "added_to_calendar": added,
            "enriched_existing": enriched,
            "equivalency_orders_captured": len(cat_equivalencies),
            "standing_orders_captured": len(standing_orders),
        }

    return {
        "gazettes_checked": len(gazettes),
        "notifications_parsed": len(parsed_entries),
        "equivalency_orders_captured": len(cat_equivalencies),
        "standing_orders_captured": len(standing_orders),
    }


def run_self_test() -> None:
    sample_notif = """
    GAZETTE DATE : 16/11/2026
    LAST DATE : 16/12/2026
    CATEGORY NO: 181/2026
    1. Firm : STATE FARMING CORPORATION OF KERALA LIMITED.
    2. Name of Post : FIELD SUPERVISOR GR II
    3. Scale of pay : ₹ 25,100 - 57,900/-
    4. Number of vacancy : 05 (FIVE)
    5. Method of appointment : Direct Recruitment
    6. Age limit : 18-40. Only candidates born between 02.01.1986 and 01.01.2008.
    7. Qualifications : 1. S.SL.C or equivalent with Certificate in Agriculture from a Government recognized Institution or equivalent qualification.
    Equivalent/Higher Qualifications
    Note:- (i) Rule 10 a (ii) of Part II KS & SSR is applicable.
    """
    parsed = parse_notification_pdf_text(
        sample_notif,
        category_no="181/2026",
        pdf_url="https://www.keralapsc.gov.in/sites/default/files/2026-11/noti-181-26.pdf",
        embedded_links=["https://thulasi.psc.kerala.gov.in/thulasi/ViewEQ.php?arg=181/2026"],
    )
    assert parsed["category_no"] == "181/2026"
    assert parsed["last_date"] == "2026-12-16"
    assert parsed["notification_date"] == "2026-11-16"
    assert parsed["is_general_direct"] is True
    assert parsed["qualifications"]["rule_10a_ii"] is True
    assert "ViewEQ.php?arg=181/2026" in parsed["qualifications"]["equivalency_pdf_url"]

    sample_eq = """
    Sl. # Qualification (as per Special Rule) Equivalent/Higher Qualifications accepted in the previous selections of this Post
    001113
    Certificate in Agriculture (null)1 Plus 2 (Science)1
    CBSE 12th (Science)2
    VHSE (Agriculture)3
    BSc (Botany)10
    BSc (Agriculture )13
    1Page 1 of
    """
    eqs = parse_view_eq_text(sample_eq)
    assert "Plus 2 (Science)" in eqs, f"Expected Plus 2 (Science) in {eqs}"
    assert "BSc (Botany)" in eqs, f"Expected BSc (Botany) in {eqs}"
    assert "BSc (Agriculture )" in eqs or "BSc (Agriculture)" in eqs
    print("ingest_kpsc_gazette self-test PASSED:", {"parsed_entry_id": parsed["entry_id"], "equiv_count": len(eqs)})


def main() -> int:
    ap = argparse.ArgumentParser(description="Ingest KPSC Extraordinary Gazette notifications & ViewEQ equivalencies")
    ap.add_argument("--self-test", action="store_true", help="Run offline parser self-tests")
    ap.add_argument("--max-gazettes", type=int, default=2, help="Number of latest Extraordinary Gazettes to ingest")
    ap.add_argument("--merge", action="store_true", help="Merge parsed notifications & equivalencies into content/calendar/")
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return 0

    summary = ingest_live(max_gazettes=args.max_gazettes, merge=args.merge)
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
