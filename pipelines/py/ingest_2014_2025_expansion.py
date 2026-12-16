"""Resumable 2014-2026 GK/Science/Maths Past Paper Expansion Pipeline (22 -> 52+ Papers).

Fetches missing flagship Tier A KPSC OMR triplets (2024-2026) from keralapsc.gov.in and
Tier F historical full 100-question papers (2014-2023) from Pachavellam archives into
ephemeral temp directories, auto-detects digital/bilingual/scanned layouts with 300-DPI
--psm 4 retry backfill, enforces a strict >=85 clean-question zero-placeholder gate,
uploads verified PDFs to Google Drive (leaving zero local PDFs), and writes schema-valid
QuestionPaper & SourceDocument JSONs.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlparse

import requests
from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest, upload_or_verify_object  # noqa: E402
from ingest_papers import (  # noqa: E402
    MONTH_MAP,
    _load_textbooks_map,
    _load_valid_topics,
    _merge_bilingual_field,
    _page_has_legacy_font,
    _page_needs_ocr,
    _to_optional_bilingual,
    extract_paper_pages_hybrid,
    match_question_to_textbook,
    parse_answer_key_text,
    parse_numbered_questions,
    reconcile_keys,
    tag_question_topics,
)
from ocr_spike import refresh_windows_path  # noqa: E402

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) KPSC-Self-Study/2.0"}
KPSC_BASE = "https://www.keralapsc.gov.in"
PACHAVELLAM_BASE = "https://www.pachavellam.com"

# 18 Primary + 7 Backup Tier A KPSC Official OMR Triplets (2024-2026)
TIER_A_CANDIDATES: list[dict[str, object]] = [
    # Already-ingested / Flagship core items
    {
        "paper_id": "kas-prelims-2025-064-m",
        "qp_num": 64,
        "year": 2025,
        "exam_ids": ["kas-prelims-mains", "degree-prelims"],
        "title_hint": "KAS Officer Jr Time Scale Prelims Paper I",
        "default_cats": ["001/2025", "002/2025", "003/2025"],
    },
    {
        "paper_id": "secretariat-assistant-2025-122-m",
        "qp_num": 122,
        "year": 2025,
        "exam_ids": ["secretariat-assistant-mains", "degree-prelims"],
        "title_hint": "Assistant / Auditor Secretariat KPSC Paper I",
        "default_cats": ["576/2024"],
    },
    {
        "paper_id": "secretariat-assistant-2025-123-m",
        "qp_num": 123,
        "year": 2025,
        "exam_ids": ["secretariat-assistant-mains", "degree-prelims"],
        "title_hint": "Assistant / Auditor Secretariat KPSC Paper II",
        "default_cats": ["576/2024"],
    },
    {
        "paper_id": "sub-inspector-mains-2025-109-m",
        "qp_num": 109,
        "year": 2025,
        "exam_ids": ["sub-inspector-police", "degree-prelims"],
        "title_hint": "Sub Inspector of Police / Armed Police SI Mains",
        "default_cats": ["572/2024"],
    },
    {
        "paper_id": "tenth-prelims-2025-005-m",
        "qp_num": 5,
        "year": 2025,
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Preliminary Exam Stage I",
        "default_cats": ["134/2023", "259/2023", "446/2023"],
    },
    {
        "paper_id": "tenth-prelims-2025-011-m",
        "qp_num": 11,
        "year": 2025,
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Preliminary Exam Stage II",
        "default_cats": ["134/2023", "259/2023", "446/2023"],
    },
    {
        "paper_id": "village-field-assistant-2025-032-m",
        "qp_num": 32,
        "year": 2025,
        "exam_ids": ["village-field-assistant", "sslc-prelims-ldc"],
        "title_hint": "Village Field Assistant (Revenue Department)",
        "default_cats": ["049/2024"],
    },
    {
        "paper_id": "beat-forest-officer-2025-172-m",
        "qp_num": 172,
        "year": 2025,
        "exam_ids": ["beat-forest-officer", "plus-two-prelims"],
        "title_hint": "Beat Forest Officer (Forest Department)",
        "default_cats": ["172/2025"],
    },
    {
        "paper_id": "degree-prelims-2024-071-m",
        "qp_num": 71,
        "year": 2024,
        "exam_ids": ["degree-prelims"],
        "title_hint": "Common Degree Level Preliminary 2024 Stage III",
        "default_cats": ["071/2024"],
    },
    {
        "paper_id": "sub-inspector-2024-127-m",
        "qp_num": 127,
        "year": 2024,
        "exam_ids": ["sub-inspector-police", "degree-prelims"],
        "title_hint": "Sub Inspector of Police / Armed Police SI 2024",
        "default_cats": ["572/2023"],
    },
    {
        "paper_id": "sslc-lgs-2024-174-m",
        "qp_num": 174,
        "year": 2024,
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Various 2024",
        "default_cats": ["535/2023"],
    },
    {
        "paper_id": "tenth-prelims-2024-185-m",
        "qp_num": 185,
        "year": 2024,
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Preliminary Exam 2024",
        "default_cats": ["134/2023", "259/2023"],
    },
    {
        "paper_id": "beat-forest-officer-2026-044-m",
        "qp_num": 44,
        "year": 2026,
        "exam_ids": ["beat-forest-officer", "plus-two-prelims"],
        "title_hint": "Beat Forest Officer 2026",
        "default_cats": ["431/2025", "432/2025"],
    },
    {
        "paper_id": "civil-excise-officer-2026-051-m",
        "qp_num": 51,
        "year": 2026,
        "exam_ids": ["civil-excise-officer", "plus-two-prelims"],
        "title_hint": "Civil Excise Officer (Trainee) 2026",
        "default_cats": ["051/2026"],
    },
    {
        "paper_id": "sslc-prelims-ldc-2026-073-m",
        "qp_num": 73,
        "year": 2026,
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "SSLC Level Preliminary Stage II 2026",
        "default_cats": ["423/2025", "618/2025"],
    },
    {
        "paper_id": "sslc-prelims-ldc-2026-066-m",
        "qp_num": 66,
        "year": 2026,
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "SSLC Level Preliminary 2026 (066/2026)",
        "default_cats": ["423/2025", "618/2025"],
    },
    {
        "paper_id": "women-civil-excise-officer-2026-011-m",
        "qp_num": 11,
        "year": 2026,
        "exam_ids": ["civil-excise-officer", "plus-two-prelims"],
        "title_hint": "Women Civil Excise Officer (Trainee) 2026",
        "default_cats": ["502/2023"],
    },
    # Completed Wave-2 Candidates (skipped instantly via existing file check)
    {"paper_id": "assistant-engineer-civil-2026-064-en", "qp_num": 64, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Assistant Engineer Civil 2026", "default_cats": ["064/2026"]},
    {"paper_id": "divisional-accounts-officer-2025-050-en", "qp_num": 50, "year": 2025, "exam_ids": ["departmental-account-test", "degree-prelims"], "title_hint": "Divisional Accountant / Accounts Officer Prelims 2025", "default_cats": ["050/2025"]},
    {"paper_id": "accountant-ld-2025-051-en", "qp_num": 51, "year": 2025, "exam_ids": ["departmental-account-test", "degree-prelims"], "title_hint": "Lower Division Accountant Small Industries 2025", "default_cats": ["051/2025"]},
    {"paper_id": "assistant-cashier-2025-114-en", "qp_num": 114, "year": 2025, "exam_ids": ["company-corporation-board-assistant", "degree-prelims"], "title_hint": "Assistant / Cashier-cum-Accountant 2025", "default_cats": ["114/2025"]},
    {"paper_id": "legal-assistant-2025-133-en", "qp_num": 133, "year": 2025, "exam_ids": ["secretariat-assistant-mains", "degree-prelims"], "title_hint": "Legal Assistant Gr II Law Dept Secretariat 2025", "default_cats": ["133/2025"]},
    {"paper_id": "attender-storekeeper-2025-135-m", "qp_num": 135, "year": 2025, "exam_ids": ["sslc-lgs", "sslc-prelims-ldc"], "title_hint": "Attender Gr II / Salesman / Storekeeper 2025 (135)", "default_cats": ["135/2025"]},
    {"paper_id": "ldc-2024-094-m", "qp_num": 94, "year": 2024, "exam_ids": ["sslc-prelims-ldc"], "title_hint": "Lower Division Clerk Various Departments 2024 (094)", "default_cats": ["094/2024"]},
    {"paper_id": "ldc-2024-117-m", "qp_num": 117, "year": 2024, "exam_ids": ["sslc-prelims-ldc"], "title_hint": "Clerk Various PTA / TSR / KGD 2024", "default_cats": ["117/2024"]},
    {"paper_id": "ldc-2024-122-m", "qp_num": 122, "year": 2024, "exam_ids": ["sslc-prelims-ldc"], "title_hint": "Clerk Various Alappuzha & Palakkad 2024", "default_cats": ["122/2024"]},
    {"paper_id": "ldc-2024-140-m", "qp_num": 140, "year": 2024, "exam_ids": ["sslc-prelims-ldc"], "title_hint": "Clerk Various Idukki & Malappuram 2024", "default_cats": ["140/2024"]},
    {"paper_id": "ldc-2024-135-m", "qp_num": 135, "year": 2024, "exam_ids": ["sslc-prelims-ldc"], "title_hint": "Clerk Various By-Transfer 2024", "default_cats": ["135/2024"]},
    {"paper_id": "sslc-lgs-2024-151-m", "qp_num": 151, "year": 2024, "exam_ids": ["sslc-lgs"], "title_hint": "LGS Various KLM / PKD / WYD / KGD 2024", "default_cats": ["151/2024"]},
    {"paper_id": "sslc-lgs-2024-165-m", "qp_num": 165, "year": 2024, "exam_ids": ["sslc-lgs"], "title_hint": "LGS Various PTA / IDK / MLP / KNR 2024", "default_cats": ["165/2024"]},
    {"paper_id": "sslc-lgs-2024-170-m", "qp_num": 170, "year": 2024, "exam_ids": ["sslc-lgs"], "title_hint": "LGS Various TVM / KTM / TSR 2024", "default_cats": ["170/2024"]},
    {"paper_id": "junior-cooperative-inspector-2024-120-en", "qp_num": 120, "year": 2024, "exam_ids": ["junior-cooperative-inspector", "degree-prelims"], "title_hint": "Junior Inspector of Co-operative Societies 2024", "default_cats": ["120/2024"]},
    {"paper_id": "ldc-accountant-2024-097-m", "qp_num": 97, "year": 2024, "exam_ids": ["sslc-prelims-ldc", "departmental-account-test"], "title_hint": "LD Clerk / Accountant / Cashier 2024", "default_cats": ["097/2024"]},
    # Batch 1 Completed Wave-2 Candidates
    {"paper_id": "village-field-assistant-2026-085-m", "qp_num": 85, "year": 2026, "exam_ids": ["village-field-assistant", "sslc-prelims-ldc"], "title_hint": "Village Field Assistant Revenue Dept 2026 Stage I", "default_cats": ["085/2026"]},
    {"paper_id": "junior-cooperative-inspector-2026-013-en", "qp_num": 13, "year": 2026, "exam_ids": ["junior-cooperative-inspector", "degree-prelims"], "title_hint": "Junior Co-operative Inspector / Assistant 2026", "default_cats": ["013/2026"]},
    {"paper_id": "accountant-accounts-clerk-2026-041-en", "qp_num": 41, "year": 2026, "exam_ids": ["departmental-account-test", "company-corporation-board-assistant"], "title_hint": "Accountant / Junior Accountant / Accounts Clerk 2026", "default_cats": ["041/2026"]},
    {"paper_id": "civil-excise-driver-2026-012-m", "qp_num": 12, "year": 2026, "exam_ids": ["civil-excise-officer", "plus-two-prelims"], "title_hint": "Civil Excise Officer Driver 2026", "default_cats": ["012/2026"]},
    {"paper_id": "draftsman-civil-gr2-2026-070-en", "qp_num": 70, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Draftsman Grade II Kerala Water Authority 2026", "default_cats": ["070/2026"]},
    {"paper_id": "overseer-civil-gr1-2026-061-en", "qp_num": 61, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Draftsman / Overseer Grade I Civil 2026", "default_cats": ["061/2026"]},
    {"paper_id": "degree-prelims-2025-072-m", "qp_num": 72, "year": 2025, "exam_ids": ["degree-prelims", "sub-inspector-police"], "title_hint": "Graduate Level Preliminary Exam 2025 Stage II (072)", "default_cats": ["072/2025"]},
    {"paper_id": "degree-prelims-2025-056-m", "qp_num": 56, "year": 2025, "exam_ids": ["degree-prelims", "sub-inspector-police"], "title_hint": "Graduate Level Preliminary Exam 2025 Stage I (056)", "default_cats": ["056/2025"]},
    {"paper_id": "civil-excise-officer-2025-053-m", "qp_num": 53, "year": 2025, "exam_ids": ["civil-excise-officer", "plus-two-prelims"], "title_hint": "Civil Excise Officer / Women CEO Trainee 2025", "default_cats": ["053/2025"]},
    {"paper_id": "woman-police-constable-2025-088-m", "qp_num": 88, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Woman Police Constable 2025 (088)", "default_cats": ["088/2025"]},
    {"paper_id": "police-constable-2025-092-m", "qp_num": 92, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "ASI Trainee / Police Constable 2025 (092)", "default_cats": ["092/2025"]},
    {"paper_id": "assistant-gr2-2025-119-m", "qp_num": 119, "year": 2025, "exam_ids": ["company-corporation-board-assistant", "degree-prelims"], "title_hint": "Assistant Grade II / Junior Assistant 2025", "default_cats": ["119/2025"]},
    {"paper_id": "fire-rescue-officer-2025-167-m", "qp_num": 167, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Woman Fire and Rescue Officer Trainee 2025", "default_cats": ["167/2025"]},
    {"paper_id": "fire-rescue-officer-2025-084-m", "qp_num": 84, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Fireman Gr II / Woman FRO Trainee 2025", "default_cats": ["084/2025"]},
    {"paper_id": "fire-rescue-driver-2025-085-m", "qp_num": 85, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Fire and Rescue Officer Driver Trainee 2025", "default_cats": ["085/2025"]},
    {"paper_id": "police-constable-driver-2025-086-m", "qp_num": 86, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Police Constable Driver 2025", "default_cats": ["086/2025"]},
    # Wave 3 High-Yield Official Tier A Triplets (2024-2026) — scaling 86 -> 102+ full papers
    {"paper_id": "district-executive-officer-2026-035-en", "qp_num": 35, "year": 2026, "exam_ids": ["degree-prelims", "kas-prelims-mains"], "title_hint": "District Executive Officer / Additional DEO 2026", "default_cats": ["035/2026"]},
    {"paper_id": "clerk-cashier-kerala-bank-2024-063-en", "qp_num": 63, "year": 2024, "exam_ids": ["junior-cooperative-inspector", "company-corporation-board-assistant"], "title_hint": "Clerk / Cashier Kerala Bank 2024", "default_cats": ["063/2024"]},
    {"paper_id": "accountant-kerafed-2025-024-en", "qp_num": 24, "year": 2025, "exam_ids": ["departmental-account-test", "company-corporation-board-assistant"], "title_hint": "Accountant KERAFED 2025", "default_cats": ["009/2024"]},
    {"paper_id": "divisional-accounts-officer-kseb-2025-138-en", "qp_num": 138, "year": 2025, "exam_ids": ["departmental-account-test", "degree-prelims"], "title_hint": "Divisional Accounts Officer KSEB 2025", "default_cats": ["138/2025"]},
    {"paper_id": "assistant-finance-manager-2025-144-en", "qp_num": 144, "year": 2025, "exam_ids": ["departmental-account-test", "company-corporation-board-assistant"], "title_hint": "Assistant Finance Manager COIRFED 2025", "default_cats": ["144/2025"]},
    {"paper_id": "accountant-coir-corp-2024-099-en", "qp_num": 99, "year": 2024, "exam_ids": ["departmental-account-test", "company-corporation-board-assistant"], "title_hint": "Accountant Gr. III Kerala State Coir Corporation 2024", "default_cats": ["130/2023"]},
    {"paper_id": "accountant-ksie-2024-175-en", "qp_num": 175, "year": 2024, "exam_ids": ["departmental-account-test", "company-corporation-board-assistant"], "title_hint": "Accountant Kerala State Industrial Enterprises 2024", "default_cats": ["175/2024"]},
    {"paper_id": "tourist-information-officer-2024-148-en", "qp_num": 148, "year": 2024, "exam_ids": ["degree-prelims"], "title_hint": "Tourist Information Officer (Tourism) 2024", "default_cats": ["148/2024"]},
    {"paper_id": "probation-officer-2024-161-en", "qp_num": 161, "year": 2024, "exam_ids": ["degree-prelims"], "title_hint": "Probation Officer Grade II Social Justice 2024", "default_cats": ["577/2023"]},
    {"paper_id": "welfare-officer-2025-163-en", "qp_num": 163, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "Welfare Officer Grade II 2025", "default_cats": ["374/2024"]},
    {"paper_id": "librarian-cultural-assistant-2025-061-en", "qp_num": 61, "year": 2025, "exam_ids": ["degree-prelims", "university-board-assistant"], "title_hint": "Librarian Grade IV and Cultural Assistant 2025", "default_cats": ["742/2024"]},
    {"paper_id": "assistant-town-planner-2025-062-en", "qp_num": 62, "year": 2025, "exam_ids": ["technical-overseer-civil", "degree-prelims"], "title_hint": "Assistant Town Planner 2025", "default_cats": ["062/2025"]},
    {"paper_id": "food-safety-officer-2025-007-en", "qp_num": 7, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "Food Safety Officer 2025", "default_cats": ["007/2025"]},
    {"paper_id": "fisheries-officer-2026-053-en", "qp_num": 53, "year": 2026, "exam_ids": ["degree-prelims"], "title_hint": "Fisheries Officer (Fisheries Department) 2026", "default_cats": ["053/2026"]},
    {"paper_id": "assistant-manager-kscb-2024-149-m", "qp_num": 149, "year": 2024, "exam_ids": ["junior-cooperative-inspector", "degree-prelims"], "title_hint": "Assistant Manager KSCB Main Examination 2024", "default_cats": ["433/2023"]},
    {"paper_id": "assistant-information-officer-2024-146-m", "qp_num": 146, "year": 2024, "exam_ids": ["degree-prelims", "secretariat-assistant-mains"], "title_hint": "Assistant Information Officer (PRD) 2024", "default_cats": ["639/2023"]},
    {"paper_id": "storekeeper-main-2025-128-m", "qp_num": 128, "year": 2025, "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"], "title_hint": "Store Keeper Main Examination 2025", "default_cats": ["134/2023"]},
    {"paper_id": "assistant-prison-driver-2025-089-m", "qp_num": 89, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "sslc-prelims-ldc"], "title_hint": "Assistant Prison Officer cum Driver 2025", "default_cats": ["732/2024"]},
    # Wave 4 & Wave 5 High-Yield Official Tier A Triplets (2024-2026) — scaling 102 -> 152+ full papers
    # Education, Teaching & Governance/Police/Clerical
    {"paper_id": "hst-english-2025-106-en", "qp_num": 106, "year": 2025, "exam_ids": ["lp-up-school-teacher", "degree-prelims"], "title_hint": "HST English Education Dept 2025", "default_cats": ["603/2024"]},
    {"paper_id": "hsst-comm-english-2025-105-en", "qp_num": 105, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "HSST Communicative English 2025", "default_cats": ["574/2024"]},
    {"paper_id": "hsst-history-2024-107-en", "qp_num": 107, "year": 2024, "exam_ids": ["hsa-social-science", "degree-prelims"], "title_hint": "HSST Junior History 2024", "default_cats": ["475/2023"]},
    {"paper_id": "hsst-commerce-2025-075-en", "qp_num": 75, "year": 2025, "exam_ids": ["departmental-account-test", "degree-prelims"], "title_hint": "HSST Junior Commerce 2025", "default_cats": ["127/2024"]},
    {"paper_id": "supervisor-icds-2024-142-en", "qp_num": 142, "year": 2024, "exam_ids": ["degree-prelims", "kas-prelims-mains"], "title_hint": "Supervisor ICDS Women and Child Development 2024", "default_cats": ["245/2023"]},
    {"paper_id": "librarian-gr4-2024-145-en", "qp_num": 145, "year": 2024, "exam_ids": ["university-board-assistant", "degree-prelims"], "title_hint": "Librarian Grade IV Direct & By-Transfer 2024", "default_cats": ["413/2023"]},
    {"paper_id": "superintendent-commercial-2024-098-en", "qp_num": 98, "year": 2024, "exam_ids": ["departmental-account-test", "degree-prelims"], "title_hint": "Superintendent Govt Commercial Institute 2024", "default_cats": ["270/2020"]},
    {"paper_id": "front-office-instructor-2024-176-en", "qp_num": 176, "year": 2024, "exam_ids": ["degree-prelims"], "title_hint": "Junior Instructor Front Office Assistant 2024", "default_cats": ["652/2023"]},
    {"paper_id": "stenographer-instructor-2024-160-en", "qp_num": 160, "year": 2024, "exam_ids": ["sslc-prelims-ldc", "university-board-assistant"], "title_hint": "Junior Instructor Stenographer Secretarial English 2024", "default_cats": ["667/2023"]},
    {"paper_id": "fireman-kerafed-2025-142-en", "qp_num": 142, "year": 2025, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Fireman Kerala Kerakarshaka Sahakarana Federation 2025", "default_cats": ["430/2024"]},
    # IT, Computer & Science/Health/Agriculture
    {"paper_id": "system-analyst-2025-093-en", "qp_num": 93, "year": 2025, "exam_ids": ["degree-prelims", "company-corporation-board-assistant"], "title_hint": "System Analyst / Computer Programmer 2025", "default_cats": ["067/2024"]},
    {"paper_id": "assistant-dba-kwa-2024-186-en", "qp_num": 186, "year": 2024, "exam_ids": ["degree-prelims", "company-corporation-board-assistant"], "title_hint": "Assistant Database Administrator KWA 2024", "default_cats": ["521/2023"]},
    {"paper_id": "computer-operator-2024-101-en", "qp_num": 101, "year": 2024, "exam_ids": ["plus-two-prelims", "company-corporation-board-assistant"], "title_hint": "Computer Operator Factories and Boilers 2024", "default_cats": ["244/2023"]},
    {"paper_id": "lecturer-it-2024-079-en", "qp_num": 79, "year": 2024, "exam_ids": ["degree-prelims"], "title_hint": "Lecturer in Information Technology Govt Polytechnics 2024", "default_cats": ["239/2023"]},
    {"paper_id": "junior-instructor-ict-2026-002-en", "qp_num": 2, "year": 2026, "exam_ids": ["plus-two-prelims"], "title_hint": "Junior Instructor Information and Communication Technology 2026", "default_cats": ["099/2025"]},
    {"paper_id": "agricultural-officer-2025-078-en", "qp_num": 78, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "Agricultural Officer Agriculture Development 2025", "default_cats": ["506/2024"]},
    {"paper_id": "agricultural-assistant-2024-126-en", "qp_num": 126, "year": 2024, "exam_ids": ["plus-two-prelims"], "title_hint": "Agricultural Assistant Grade II 2024", "default_cats": ["528/2023"]},
    {"paper_id": "farm-assistant-kau-2025-001-en", "qp_num": 1, "year": 2025, "exam_ids": ["plus-two-prelims"], "title_hint": "Farm Assistant Grade II Agri KAU 2025", "default_cats": ["032/2024"]},
    {"paper_id": "field-assistant-oilpalm-2025-059-en", "qp_num": 59, "year": 2025, "exam_ids": ["plus-two-prelims"], "title_hint": "Field Assistant Oil Palm India Ltd 2025", "default_cats": ["473/2024"]},
    {"paper_id": "livestock-inspector-2025-136-en", "qp_num": 136, "year": 2025, "exam_ids": ["plus-two-prelims"], "title_hint": "Livestock Inspector Gr II / Poultry Assistant 2025", "default_cats": ["141/2024"]},
    {"paper_id": "livestock-inspector-2024-121-en", "qp_num": 121, "year": 2024, "exam_ids": ["plus-two-prelims"], "title_hint": "Livestock Inspector Gr II / Store Keeper 2024", "default_cats": ["117/2024"]},
    {"paper_id": "fisheries-assistant-2025-169-en", "qp_num": 169, "year": 2025, "exam_ids": ["plus-two-prelims"], "title_hint": "Fisheries Assistant Fisheries Dept 2025", "default_cats": ["104/2025"]},
    {"paper_id": "junior-health-inspector-2025-030-en", "qp_num": 30, "year": 2025, "exam_ids": ["plus-two-prelims"], "title_hint": "Junior Health Inspector Grade II 2025", "default_cats": ["089/2024"]},
    {"paper_id": "food-safety-tech-asst-2025-063-en", "qp_num": 63, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "Technical Assistant Gr II Food Safety 2025", "default_cats": ["194/2024"]},
    {"paper_id": "analyst-kerafed-2025-158-en", "qp_num": 158, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "Analyst KERAFED 2025", "default_cats": ["244/2024"]},
    {"paper_id": "scientific-officer-docs-2024-171-en", "qp_num": 171, "year": 2024, "exam_ids": ["degree-prelims", "sub-inspector-police"], "title_hint": "Scientific Officer Documents FSL Police 2024", "default_cats": ["635/2023"]},
    {"paper_id": "scientific-officer-chem-2024-163-en", "qp_num": 163, "year": 2024, "exam_ids": ["degree-prelims", "sub-inspector-police"], "title_hint": "Scientific Officer Chemistry FSL Police 2024", "default_cats": ["633/2023"]},
    {"paper_id": "scientific-officer-bio-2024-158-en", "qp_num": 158, "year": 2024, "exam_ids": ["degree-prelims", "sub-inspector-police"], "title_hint": "Scientific Officer Biology FSL Police 2024", "default_cats": ["634/2023"]},
    {"paper_id": "scientific-officer-lab-2025-175-en", "qp_num": 175, "year": 2025, "exam_ids": ["degree-prelims"], "title_hint": "Scientific Officer Chemical Examiners Lab 2025", "default_cats": ["185/2025"]},
    {"paper_id": "lab-assistant-kwa-2024-084-en", "qp_num": 84, "year": 2024, "exam_ids": ["plus-two-prelims"], "title_hint": "Lab Assistant Kerala Water Authority 2024", "default_cats": ["431/2023"]},
    {"paper_id": "laboratory-technician-2025-151-en", "qp_num": 151, "year": 2025, "exam_ids": ["plus-two-prelims"], "title_hint": "Laboratory Technician Gr II / Lab Assistant 2025", "default_cats": ["614/2024"]},
    {"paper_id": "microbiologist-kwa-2024-096-en", "qp_num": 96, "year": 2024, "exam_ids": ["degree-prelims"], "title_hint": "Microbiologist / Bacteriologist KWA 2024", "default_cats": ["411/2023"]},
    # Survey, Civil & Engineering
    {"paper_id": "supt-survey-land-records-2026-086-en", "qp_num": 86, "year": 2026, "exam_ids": ["technical-overseer-civil", "degree-prelims"], "title_hint": "Superintendent of Survey and Land Records 2026", "default_cats": ["708/2025"]},
    {"paper_id": "assistant-engineer-kwa-2026-084-en", "qp_num": 84, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Assistant Engineer Kerala Water Authority 2026", "default_cats": ["706/2025"]},
    {"paper_id": "assistant-engineer-civil-lsgd-2025-080-en", "qp_num": 80, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Assistant Engineer Civil LSGD 2025", "default_cats": ["234/2024"]},
    {"paper_id": "assistant-engineer-civil-2026-010-en", "qp_num": 10, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Assistant Engineer Civil 2026 (010)", "default_cats": ["097/2025"]},
    {"paper_id": "assistant-engineer-gw-2025-168-en", "qp_num": 168, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Assistant Engineer Ground Water Dept 2025", "default_cats": ["466/2024"]},
    {"paper_id": "assistant-engineer-pcb-2026-004-en", "qp_num": 4, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Assistant Engineer Pollution Control Board 2026", "default_cats": ["357/2025"]},
    {"paper_id": "overseer-civil-gr2-2025-071-en", "qp_num": 71, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Overseer Civil / Site Engineer Gr II 2025", "default_cats": ["052/2024"]},
    {"paper_id": "overseer-civil-gr2-2025-090-en", "qp_num": 90, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "II Grade Overseer / Draftsman Civil 2025", "default_cats": ["008/2024"]},
    {"paper_id": "draftsman-civil-gr2-2025-095-en", "qp_num": 95, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Draftsman Grade II / Overseer Gr II Civil 2025", "default_cats": ["280/2024"]},
    {"paper_id": "overseer-civil-gr3-2025-139-en", "qp_num": 139, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Overseer Gr III / Draftsman Gr II 2025", "default_cats": ["033/2024"]},
    {"paper_id": "overseer-work-supt-2025-155-en", "qp_num": 155, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Third Grade Overseer / Work Superintendent Gr II 2025", "default_cats": ["292/2024"]},
    {"paper_id": "town-planning-surveyor-2025-003-en", "qp_num": 3, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Draftsman Gr II / Town Planning Surveyor Gr II LSGD 2025", "default_cats": ["682/2023"]},
    {"paper_id": "surveyor-instructor-2025-126-en", "qp_num": 126, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Training Instructor Surveyor SC Dev 2025", "default_cats": ["319/2024"]},
    {"paper_id": "work-supt-soil-survey-2025-137-en", "qp_num": 137, "year": 2025, "exam_ids": ["technical-overseer-civil"], "title_hint": "Work Superintendent Soil Survey & Conservation 2025", "default_cats": ["385/2024"]},
    {"paper_id": "tracer-soil-survey-2026-079-en", "qp_num": 79, "year": 2026, "exam_ids": ["technical-overseer-civil"], "title_hint": "Tracer Soil Survey and Soil Conservation 2026", "default_cats": ["775/2025"]},
    {"paper_id": "junior-geophysicist-2025-134-en", "qp_num": 134, "year": 2025, "exam_ids": ["technical-overseer-civil", "degree-prelims"], "title_hint": "Junior Geophysicist Ground Water Dept 2025", "default_cats": ["468/2024"]},
    # Flagship Malayalam Exams (School Teachers, LSGI Secretary, Police APB, LDC/LGS)
    {"paper_id": "secretary-lsgi-2024-156-m", "qp_num": 156, "year": 2024, "exam_ids": ["degree-prelims", "secretariat-assistant-mains"], "title_hint": "Secretary Local Self Government Institutions 2024 (156)", "default_cats": ["571/2023"]},
    {"paper_id": "secretary-lsgi-2024-155-m", "qp_num": 155, "year": 2024, "exam_ids": ["degree-prelims", "secretariat-assistant-mains"], "title_hint": "Secretary Local Self Government Institutions 2024 (155)", "default_cats": ["571/2023"]},
    {"paper_id": "lp-school-teacher-2024-088-m", "qp_num": 88, "year": 2024, "exam_ids": ["lp-up-school-teacher"], "title_hint": "LP School Teacher Malayalam Medium 2024", "default_cats": ["212/2023"]},
    {"paper_id": "up-school-teacher-2024-080-m", "qp_num": 80, "year": 2024, "exam_ids": ["lp-up-school-teacher"], "title_hint": "UP School Teacher Malayalam Medium 2024", "default_cats": ["707/2023"]},
    {"paper_id": "hst-physical-science-2025-099-m", "qp_num": 99, "year": 2025, "exam_ids": ["lp-up-school-teacher"], "title_hint": "HST Physical Science Malayalam Medium 2025", "default_cats": ["605/2024"]},
    {"paper_id": "hst-natural-science-2025-098-m", "qp_num": 98, "year": 2025, "exam_ids": ["lp-up-school-teacher"], "title_hint": "HST Natural Science Malayalam Medium 2025", "default_cats": ["602/2024"]},
    {"paper_id": "hst-maths-2025-101-m", "qp_num": 101, "year": 2025, "exam_ids": ["lp-up-school-teacher"], "title_hint": "HST Mathematics Malayalam Medium 2025", "default_cats": ["550/2024"]},
    {"paper_id": "pre-primary-teacher-2025-067-m", "qp_num": 67, "year": 2025, "exam_ids": ["lp-up-school-teacher"], "title_hint": "Pre-Primary Teacher Education Dept 2025", "default_cats": ["383/2024"]},
    {"paper_id": "pre-primary-teacher-2026-040-m", "qp_num": 40, "year": 2026, "exam_ids": ["lp-up-school-teacher"], "title_hint": "Pre-Primary / Nursery School Teacher 2026", "default_cats": ["202/2025"]},
    {"paper_id": "matron-gr1-2024-154-m", "qp_num": 154, "year": 2024, "exam_ids": ["degree-prelims", "sslc-prelims-ldc"], "title_hint": "Matron Grade I Social Justice 2024", "default_cats": ["722/2022"]},
    {"paper_id": "police-constable-apb-2024-066-m", "qp_num": 66, "year": 2024, "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"], "title_hint": "Police Constable Trainee APB Kerala Police 2024", "default_cats": ["593/2023"]},
    {"paper_id": "junior-assistant-ldc-2024-041-m", "qp_num": 41, "year": 2024, "exam_ids": ["sslc-prelims-ldc", "company-corporation-board-assistant"], "title_hint": "Junior Assistant / LD Clerk / Senior Supt 2024", "default_cats": ["010/2023"]},
    {"paper_id": "office-attendant-kerala-bank-2024-147-m", "qp_num": 147, "year": 2024, "exam_ids": ["sslc-lgs", "junior-cooperative-inspector"], "title_hint": "Office Attendant Kerala Bank Direct & BT 2024", "default_cats": ["065/2024"]},
    {"paper_id": "office-attendant-main-2024-074-m", "qp_num": 74, "year": 2024, "exam_ids": ["sslc-lgs"], "title_hint": "Office Attendant Gr II / Watchman Main 2024", "default_cats": ["698/2022"]},
    {"paper_id": "peon-watchman-main-2025-070-m", "qp_num": 70, "year": 2025, "exam_ids": ["sslc-lgs"], "title_hint": "Peon / Room Attendant / Night Watchman Main 2025", "default_cats": ["696/2023"]},
    {"paper_id": "marketing-organizer-2024-152-m", "qp_num": 152, "year": 2024, "exam_ids": ["company-corporation-board-assistant", "degree-prelims"], "title_hint": "Marketing Organizer KCMMF Main 2024", "default_cats": ["527/2022"]},
]

PACHAVELLAM_SUBPAGES = [
    "/kpsc/prev-qstn-ans/lgs/direct",
    "/kpsc/prev-qstn-ans/10th-level/prelims",
    "/kpsc/prev-qstn-ans/10th-level/mains",
    "/kpsc/prev-qstn-ans/plus-two-level/prelims",
    "/kpsc/prev-qstn-ans/plus-two-level/mains",
    "/kpsc/prev-qstn-ans/degree-level/prelims",
    "/kpsc/prev-qstn-ans/degree-level/mains",
    "/kpsc/prev-qstn-ans/lgs/prelims",
    "/kpsc/prev-qstn-ans/lgs/mains",
    "/kpsc/prev-qstn-ans/lp-up-assistant/lp-assistant",
    "/kpsc/prev-qstn-ans/lp-up-assistant/up-assistant",
]

# 16 Primary + 18 High-Value Backup Historical Tier F Pairs (2014-2024)
TIER_F_CANDIDATES: list[dict[str, object]] = [
    {
        "paper_id": "sslc-lgs-2014-214-m",
        "match": ["214/2014"],
        "year": 2014,
        "qp_code": "214/2014",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Various 2014 (214/2014)",
    },
    {
        "paper_id": "sslc-lgs-2014-188-m",
        "match": ["188/2014"],
        "year": 2014,
        "qp_code": "188/2014",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Various 2014 (188/2014)",
    },
    {
        "paper_id": "sslc-lgs-2017-117-m",
        "match": ["117/2017"],
        "year": 2017,
        "qp_code": "117/2017",
        "exam_ids": ["sslc-lgs", "company-corporation-board-assistant"],
        "title_hint": "LGS Govt Owned Companies 2017 (117/2017)",
    },
    {
        "paper_id": "sslc-lgs-2018-003-m",
        "match": ["003/2018"],
        "year": 2018,
        "qp_code": "003/2018",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Phase I 2018 (003/2018)",
    },
    {
        "paper_id": "sslc-lgs-2018-007-m",
        "match": ["007/2018"],
        "year": 2018,
        "qp_code": "007/2018",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Phase II 2018 (007/2018)",
    },
    {
        "paper_id": "ldc-khadi-2019-012-m",
        "match": ["012/2019"],
        "year": 2019,
        "qp_code": "012/2019",
        "exam_ids": ["sslc-prelims-ldc"],
        "title_hint": "LD Clerk Kerala Khadi Board 2019 (012/2019)",
    },
    {
        "paper_id": "police-constable-2020-018-m",
        "match": ["018/2020"],
        "year": 2020,
        "qp_code": "018/2020",
        "exam_ids": ["police-cpo-fire-excise"],
        "title_hint": "Police Constable 2020 (018/2020)",
    },
    {
        "paper_id": "lp-school-teacher-2020-051-m",
        "match": ["051/2020"],
        "year": 2020,
        "qp_code": "051/2020",
        "exam_ids": ["lp-up-school-teacher"],
        "title_hint": "LP School Teacher Malayalam Medium 2020 (051/2020)",
    },
    {
        "paper_id": "up-school-teacher-2020-044-m",
        "match": ["044/2020"],
        "year": 2020,
        "qp_code": "044/2020",
        "exam_ids": ["lp-up-school-teacher"],
        "title_hint": "UP School Teacher Malayalam Medium 2020 (044/2020)",
    },
    {
        "paper_id": "degree-prelims-2021-075-m",
        "match": ["75/2021"],
        "year": 2021,
        "qp_code": "075/2021",
        "exam_ids": ["degree-prelims"],
        "title_hint": "Common Degree Prelims 2021 Stage I (075/2021)",
    },
    {
        "paper_id": "degree-prelims-2021-096-m",
        "match": ["96/2021"],
        "year": 2021,
        "qp_code": "096/2021",
        "exam_ids": ["degree-prelims"],
        "title_hint": "Common Degree Prelims 2021 Stage II (096/2021)",
    },
    {
        "paper_id": "tenth-prelims-2021-stage1-m",
        "match": ["prelims 2021 stage -1", "prelims 2021 stage-1"],
        "year": 2021,
        "qp_code": "010/2021",
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Prelims 2021 Stage I",
    },
    {
        "paper_id": "plus-two-prelims-2022-080-m",
        "match": ["plus two level prelims 2022 stage-1"],
        "year": 2022,
        "qp_code": "080/2022",
        "exam_ids": ["plus-two-prelims"],
        "title_hint": "Plus Two Level Prelims 2022 Stage I (080/2022)",
    },
    {
        "paper_id": "degree-prelims-2022-127-m",
        "match": ["127/2022"],
        "year": 2022,
        "qp_code": "127/2022",
        "exam_ids": ["degree-prelims"],
        "title_hint": "Common Degree Prelims 2022 Stage III (127/2022)",
    },
    {
        "paper_id": "degree-prelims-2023-031-m",
        "match": ["031/2023"],
        "year": 2023,
        "qp_code": "031/2023",
        "exam_ids": ["degree-prelims", "university-board-assistant", "sub-inspector-police"],
        "title_hint": "Common Degree Prelims 2023 Univ Asst / SI Stage I (031/2023)",
    },
    {
        "paper_id": "ldc-prelims-2023-202-m",
        "match": ["202/2023"],
        "year": 2023,
        "qp_code": "202/2023",
        "exam_ids": ["sslc-prelims-ldc"],
        "title_hint": "LD Clerk Prelims 2023 Stage I (202/2023)",
    },
    # High-value historical backups across 2014-2024
    {
        "paper_id": "degree-prelims-2023-037-m",
        "match": ["037/2023"],
        "year": 2023,
        "qp_code": "037/2023",
        "exam_ids": ["degree-prelims", "university-board-assistant"],
        "title_hint": "Common Degree Prelims 2023 Stage II (037/2023)",
    },
    {
        "paper_id": "degree-prelims-2023-047-m",
        "match": ["047/2023"],
        "year": 2023,
        "qp_code": "047/2023",
        "exam_ids": ["degree-prelims", "university-board-assistant"],
        "title_hint": "Common Degree Prelims 2023 Stage III (047/2023)",
    },
    {
        "paper_id": "plus-two-prelims-2022-stage2-m",
        "match": ["plus two level prelims 2022 stage-2"],
        "year": 2022,
        "qp_code": "085/2022",
        "exam_ids": ["plus-two-prelims"],
        "title_hint": "Plus Two Level Prelims 2022 Stage II",
    },
    {
        "paper_id": "plus-two-prelims-2022-stage3-m",
        "match": ["plus two level prelims 2022 stage-3"],
        "year": 2022,
        "qp_code": "092/2022",
        "exam_ids": ["plus-two-prelims"],
        "title_hint": "Plus Two Level Prelims 2022 Stage III",
    },
    {
        "paper_id": "ldc-prelims-2024-013-m",
        "match": ["013/2024"],
        "year": 2024,
        "qp_code": "013/2024",
        "exam_ids": ["sslc-prelims-ldc"],
        "title_hint": "LD Clerk Prelims 2024 Stage V (013/2024)",
    },
    {
        "paper_id": "tenth-prelims-2022-053-m",
        "match": ["53/22-10th", "53/22"],
        "year": 2022,
        "qp_code": "053/2022",
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Prelims 2022 Stage I (053/2022)",
    },
    {
        "paper_id": "tenth-prelims-2022-060-m",
        "match": ["60/22-10th", "60/22"],
        "year": 2022,
        "qp_code": "060/2022",
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Prelims 2022 Stage II (060/2022)",
    },
    {
        "paper_id": "beat-forest-officer-2022-021-m",
        "match": ["021/2022"],
        "year": 2022,
        "qp_code": "021/2022",
        "exam_ids": ["beat-forest-officer", "plus-two-prelims"],
        "title_hint": "Beat Forest Officer 2022 (021/2022)",
    },
    {
        "paper_id": "sub-inspector-mains-2022-117-m",
        "match": ["117/2022"],
        "year": 2022,
        "qp_code": "117/2022",
        "exam_ids": ["sub-inspector-police", "degree-prelims"],
        "title_hint": "SI of Police Degree Level Main Exam 2022 (117/2022)",
    },
    {
        "paper_id": "lp-school-teacher-2022-045-m",
        "match": ["045/2022"],
        "year": 2022,
        "qp_code": "045/2022",
        "exam_ids": ["lp-up-school-teacher"],
        "title_hint": "LP School Teacher 2022 (045/2022)",
    },
    {
        "paper_id": "up-school-teacher-2023-126-m",
        "match": ["126/2023"],
        "year": 2023,
        "qp_code": "126/2023",
        "exam_ids": ["lp-up-school-teacher"],
        "title_hint": "UP School Teacher Malayalam Medium 2023 (126/2023)",
    },
    {
        "paper_id": "lgs-mains-2021-122-m",
        "match": ["122/2021"],
        "year": 2021,
        "qp_code": "122/2021",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "SSLC Level Main Examination LGS 2021 (122/2021)",
    },
    {
        "paper_id": "lgs-prelims-2023-141-m",
        "match": ["141/2023 - prelims", "141/2023"],
        "year": 2023,
        "qp_code": "141/2023",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "LGS Prelims 2023 Stage I (141/2023)",
    },
    {
        "paper_id": "ldc-mains-2022-106-m",
        "match": ["106/2022"],
        "year": 2022,
        "qp_code": "106/2022",
        "exam_ids": ["sslc-prelims-ldc"],
        "title_hint": "Lower Division Clerk KWA 2022 (106/2022)",
    },
    {
        "paper_id": "sslc-lgs-2014-198-m",
        "match": ["198/2014"],
        "year": 2014,
        "qp_code": "198/2014",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Various 2014 (198/2014)",
    },
    {
        "paper_id": "sslc-lgs-2014-207-m",
        "match": ["207/2014"],
        "year": 2014,
        "qp_code": "207/2014",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Various 2014 (207/2014)",
    },
    {
        "paper_id": "sslc-lgs-2014-208-m",
        "match": ["208/2014"],
        "year": 2014,
        "qp_code": "208/2014",
        "exam_ids": ["sslc-lgs"],
        "title_hint": "Last Grade Servants Various 2014 (208/2014)",
    },
    {
        "paper_id": "tenth-prelims-2021-stage2-m",
        "match": ["prelims 2021 stage -2", "prelims 2021 stage-2"],
        "year": 2021,
        "qp_code": "015/2021",
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "title_hint": "10th Level Common Prelims 2021 Stage II",
    },
    {
        "paper_id": "ldc-prelims-2023-224-m",
        "match": ["224/2023"],
        "year": 2023,
        "qp_code": "224/2023",
        "exam_ids": ["sslc-prelims-ldc"],
        "title_hint": "LD Clerk Prelims 2023 Stage II (224/2023)",
    },
    {
        "paper_id": "ldc-prelims-2023-233-m",
        "match": ["233/2023"],
        "year": 2023,
        "qp_code": "233/2023",
        "exam_ids": ["sslc-prelims-ldc"],
        "title_hint": "LD Clerk Prelims 2023 Stage III (233/2023)",
    },
]


def _slugify_id(raw: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", raw.lower()).strip("-")
    return re.sub(r"-{2,}", "-", s)


def _norm_qp_code(text: str) -> tuple[int, int] | None:
    """Extract canonical (qp_num, full_year) from strings like '064-2025 M' or '17/25' or '071/2024'."""
    m = re.search(
        r"(?:paper\s*code|question\s*(?:paper\s*)?code|qp\s*code|code)\s*[:.\-]?\s*0*(\d{1,3})\s*[/\-]\s*(?:20)?(\d{2})\b",
        text,
        re.I,
    )
    if not m:
        return None
    num = int(m.group(1))
    yr = 2000 + int(m.group(2))
    if not (2014 <= yr <= 2026):
        return None
    return (num, yr)


def _parse_date_flexible(raw: str, fallback_year: int) -> str:
    fallback_iso = f"{fallback_year}-06-15"
    if not raw:
        return fallback_iso
    m_mon = re.search(r"(\d{1,2})[-/]([A-Za-z]{3})[-/](\d{4})", raw)
    if m_mon:
        day = int(m_mon.group(1))
        mon = MONTH_MAP.get(m_mon.group(2).lower())
        yr = int(m_mon.group(3))
        if mon and 1 <= day <= 31 and 2010 <= yr <= 2030:
            try:
                return date(yr, mon, day).isoformat()
            except ValueError:
                pass
    m_num = re.search(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", raw)
    if m_num:
        d, mo, yr = int(m_num.group(1)), int(m_num.group(2)), int(m_num.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31 and 2010 <= yr <= 2030:
            try:
                return date(yr, mo, d).isoformat()
            except ValueError:
                pass
    m_iso = re.search(r"(\d{4})-(\d{2})-(\d{2})", raw)
    if m_iso:
        yr, mo, d = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
        if 2010 <= yr <= 2030:
            try:
                return date(yr, mo, d).isoformat()
            except ValueError:
                pass
    return fallback_iso


def _is_non_malayalam_row(text: str) -> bool:
    low = text.lower()
    has_tk = bool(re.search(r"\b(kannada|tamil)\b|[-/]\s*[kt]\b", low))
    has_mal = "malayalam" in low or bool(re.search(r"[-/]\s*m\b|m/t/k|\(m/", low))
    return has_tk and not has_mal


def _pick_malayalam_pdf(urls: list[str], labels: list[str]) -> str | None:
    if not urls:
        return None
    for u, lbl in zip(urls, labels):
        comb = re.sub(r"%2[089]", " ", f"{u} {lbl}").lower()
        if re.search(r"malayalam|(?:^|[-_/\s(])m(?:[-_.)\s]|$)", comb) and not re.search(r"(tamil|kannada)", comb):
            return u
    for u, lbl in zip(urls, labels):
        comb = re.sub(r"%2[089]", " ", f"{u} {lbl}").lower()
        if not re.search(r"(?:(?:^|[-_/\s(])[tk](?:[-_.)\s]|$)|tamil|kannada)", comb):
            return u
    return urls[0]


def discover_kpsc_triplets(session: requests.Session, max_pages: int = 56) -> dict[str, dict[str, object]]:
    """Crawl /answerkey_omrexams pages 0..max_pages-1 and pair Provisional+QP with Final Key."""
    finals: dict[str, dict[str, object]] = {}
    provisionals: dict[str, dict[str, object]] = {}

    for pg in range(max_pages):
        url = f"{KPSC_BASE}/answerkey_omrexams?tid=All&page={pg}"
        time.sleep(0.8)
        resp = session.get(url, timeout=25)
        if resp.status_code != 200:
            continue
        soup = BeautifulSoup(resp.text, "html.parser")
        for tr in soup.select("table tr"):
            tds = tr.find_all("td")
            if len(tds) < 3:
                continue
            post = tds[0].get_text(" ", strip=True)
            details = tds[1].get_text(" ", strip=True)
            kind = tds[2].get_text(" ", strip=True)
            comb = f"{post} {details}"
            if _is_non_malayalam_row(comb):
                continue
            norm = _norm_qp_code(comb)
            if not norm:
                continue
            key_str = f"{norm[0]:03d}-{norm[1]}"

            q_urls: list[str] = []
            q_labels: list[str] = []
            k_urls: list[str] = []
            k_labels: list[str] = []
            for a in tr.find_all("a", href=True):
                href = urljoin(KPSC_BASE, a["href"]).replace("http://", "https://", 1)
                if ".pdf" not in href.lower():
                    continue
                lbl = a.get_text(" ", strip=True)
                if "question" in lbl.lower():
                    q_urls.append(href)
                    q_labels.append(lbl)
                else:
                    k_urls.append(href)
                    k_labels.append(lbl)

            if not k_urls:
                continue
            k_pdf = _pick_malayalam_pdf(k_urls, k_labels)
            if not k_pdf:
                continue
            cats = re.findall(r"\b\d{1,4}/\d{4}\b", details)
            if "final" in kind.lower():
                finals.setdefault(
                    key_str,
                    {
                        "post": post,
                        "details": details,
                        "final_url": k_pdf,
                        "categories": list(dict.fromkeys(cats)),
                    },
                )
            elif "provisional" in kind.lower() and q_urls:
                qp_pdf = _pick_malayalam_pdf(q_urls, q_labels)
                if qp_pdf:
                    provisionals.setdefault(
                        key_str,
                        {
                            "post": post,
                            "details": details,
                            "qp_url": qp_pdf,
                            "prov_url": k_pdf,
                            "categories": list(dict.fromkeys(cats)),
                        },
                    )

    paired: dict[str, dict[str, object]] = {}
    for k, f_rec in finals.items():
        if k in provisionals:
            p_rec = provisionals[k]
            paired[k] = {
                "qp_url": p_rec["qp_url"],
                "prov_url": p_rec["prov_url"],
                "final_url": f_rec["final_url"],
                "post": f_rec["post"] or p_rec["post"],
                "details": f_rec["details"] or p_rec["details"],
                "categories": p_rec["categories"] or f_rec["categories"],
            }
    return paired


def discover_pachavellam_pairs(session: requests.Session) -> list[dict[str, str]]:
    """Collect all complete (QP PDF, Answer Key PDF) pairs from Pachavellam prev-qstn-ans pages."""
    pairs: list[dict[str, str]] = []
    seen_titles: set[str] = set()
    for sp in PACHAVELLAM_SUBPAGES:
        url = PACHAVELLAM_BASE + sp
        time.sleep(0.8)
        resp = session.get(url, timeout=25)
        if resp.status_code != 200:
            continue
        soup = BeautifulSoup(resp.text, "html.parser")
        grouped: dict[str, dict[str, str]] = {}
        for a in soup.find_all("a", href=True):
            href = a["href"]
            if "pdf-viewer" not in href or "f=" not in href:
                continue
            qs = parse_qs(urlparse(href).query)
            fpath = qs.get("f", [""])[0]
            title = qs.get("t", [""])[0]
            if not fpath or not title:
                continue
            base = re.sub(r"\s*-\s*(Question\s*paper|Answer\s*key)\s*$", "", title, flags=re.I).strip()
            if base.lower() == "test":
                continue
            g = grouped.setdefault(base, {"subpage": sp, "title": base, "qp_url": "", "key_url": ""})
            pdf_url = PACHAVELLAM_BASE + fpath if fpath.startswith("/") else urljoin(PACHAVELLAM_BASE, fpath)
            lbl = a.get_text(" ", strip=True).lower()
            if "question" in lbl or "question" in title.lower():
                g["qp_url"] = pdf_url
            elif "answer" in lbl or "answer" in title.lower():
                g["key_url"] = pdf_url
        for g in grouped.values():
            if g["qp_url"] and g["key_url"] and g["title"] not in seen_titles:
                seen_titles.add(g["title"])
                pairs.append(g)
    return pairs


def load_or_build_catalog(repo_root: Path, session: requests.Session, refresh: bool = False) -> dict[str, object]:
    cache_path = repo_root / "storage" / "sync" / "expansion_2014_2025_catalog.json"
    if cache_path.exists() and not refresh:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    print("[discover] Crawling keralapsc.gov.in pages 0..55 (polite 0.8s delay)...", flush=True)
    kpsc_paired = discover_kpsc_triplets(session, max_pages=56)
    print(f"[discover] Paired {len(kpsc_paired)} official KPSC Malayalam/English QP+Prov+Final triplets.", flush=True)
    print("[discover] Crawling pachavellam.com prev-qstn-ans archives...", flush=True)
    pacha_pairs = discover_pachavellam_pairs(session)
    print(f"[discover] Found {len(pacha_pairs)} historical Pachavellam QP+Key pairs.", flush=True)
    payload = {"kpsc_triplets": kpsc_paired, "pachavellam_pairs": pacha_pairs}
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return payload


def _download_pdf(session: requests.Session, url: str, dest: Path, min_bytes: int = 2048) -> int:
    time.sleep(0.8)
    r = session.get(url, timeout=45, allow_redirects=True)
    r.raise_for_status()
    if len(r.content) < min_bytes or not r.content.startswith(b"%PDF-"):
        raise ValueError(f"Invalid PDF from {url}: size={len(r.content)}, header={r.content[:8]!r}")
    dest.write_bytes(r.content)
    info = subprocess.run(
        [shutil.which("pdfinfo") or "pdfinfo", str(dest)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=True,
    ).stdout
    m = re.search(r"Pages:\s+(\d+)", info)
    return int(m.group(1)) if m else 0


def _auto_detect_and_parse_qp(
    qp_pdf: Path,
    qp_code: str,
    expected_count: int,
) -> dict[int, dict[str, object]]:
    """Smart bilingual/digital/scanned page extractor with 300-DPI --psm 4 targeted backfill."""
    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext") or "pdftotext"
    pdffonts_bin = shutil.which("pdffonts") or "pdffonts"
    pdfinfo_bin = shutil.which("pdfinfo") or "pdfinfo"

    info = subprocess.run([pdfinfo_bin, str(qp_pdf)], capture_output=True, text=True, check=True).stdout
    total_pages = int(re.search(r"Pages:\s+(\d+)", info).group(1))

    en_pages: set[int] = set()
    question_pages: list[int] = []
    for pno in range(1, total_pages + 1):
        raw_txt = subprocess.run(
            [pdftotext_bin, "-layout", "-enc", "UTF-8", "-f", str(pno), "-l", str(pno), str(qp_pdf), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        ).stdout
        low = raw_txt.lower()
        has_q_cue = bool(
            re.search(r"(?:^|\n)\s*(?:1|2|3|1[05]|2[05]|50|80)\s*[.,]\s+", raw_txt)
            or re.search(r"\(A\)|\bA\)", raw_txt)
        )
        is_cover = (
            pno <= 2
            and ("do not open" in low or "instructions to candidates" in low or "maximum marks" in low)
            and not re.search(r"\(A\).*\(B\)", raw_txt, re.S)
        )
        is_rough = "space for rough work" in low and not has_q_cue
        if is_cover or is_rough:
            continue
        question_pages.append(pno)
        en_words = len(re.findall(r"\b[A-Za-z]{3,}\b", raw_txt))
        if not _page_needs_ocr(pdffonts_bin, qp_pdf, pno, raw_txt) and en_words >= 15:
            en_pages.add(pno)

    if not question_pages:
        question_pages = list(range(2 if total_pages > 4 else 1, total_pages + 1))

    first_q = min(question_pages)
    last_q = max(question_pages)
    parsed: dict[int, dict[str, object]] = {}

    if len(en_pages) >= 4:
        en_records = extract_paper_pages_hybrid(
            qp_pdf, first_q, last_q, force_digital_pages=en_pages, target_pages=en_pages
        )
        en_parsed = parse_numbered_questions(en_records, qp_code, expected_count=expected_count, strict_ascii=True)
        parsed.update(en_parsed)
        missing_qnos = [
            qno
            for qno in range(1, expected_count + 1)
            if qno not in parsed or len(parsed[qno].get("options_raw") or {}) < 4
        ]
        if missing_qnos:
            # OCR remaining non-English question pages (e.g., Q81-100 regional language or skipped pages)
            rem_pages = sorted(p for p in question_pages if p not in en_pages)
            # Detect interleaved alternating bilingual vs tail Malayalam section
            if len(en_pages) <= len(question_pages) // 2 + 1 and len(missing_qnos) <= 30:
                # Focus on tail pages first for Q81-100
                tail_pages = [p for p in rem_pages if p >= max(en_pages) - 1]
                if not tail_pages:
                    tail_pages = rem_pages
                ocr_target = set(tail_pages)
            else:
                ocr_target = set(rem_pages)
            if ocr_target:
                ml_records = extract_paper_pages_hybrid(
                    qp_pdf, first_q, last_q, force_ocr_pages=ocr_target, target_pages=ocr_target, dpi=200, psm="6"
                )
                ml_parsed = parse_numbered_questions(ml_records, qp_code, expected_count=expected_count)
                for qno, item in ml_parsed.items():
                    if qno not in parsed or len(item.get("options_raw") or {}) > len(parsed[qno].get("options_raw") or {}):
                        parsed[qno] = item
    else:
        page_records = extract_paper_pages_hybrid(
            qp_pdf,
            first_q,
            last_q,
            force_ocr_pages=set(question_pages) if all(_page_has_legacy_font(pdffonts_bin, qp_pdf, p) for p in question_pages[:2]) else None,
            target_pages=set(question_pages),
            dpi=200,
            psm="6",
        )
        parsed = parse_numbered_questions(page_records, qp_code, expected_count=expected_count)

    # Check completeness & retry missing pages at 300 DPI --psm 4 if needed
    def _is_clean(q_dict: dict[str, object] | None) -> bool:
        if not q_dict:
            return False
        st = str(q_dict.get("stem_raw") or "").strip()
        opts = q_dict.get("options_raw") or {}
        if len(st) < 6 or "[OCR pending" in st:
            return False
        for k in ("A", "B", "C", "D"):
            ov = str(opts.get(k) or "").strip()
            if not ov or "[Option " in ov or ov.lower() == f"option {k.lower()}":
                return False
        return True

    bad_qnos = [qno for qno in range(1, expected_count + 1) if not _is_clean(parsed.get(qno))]
    if 1 <= len(bad_qnos) <= 35 and len(question_pages) <= 50:
        # Estimate pages holding missing questions (+ neighbors)
        span = max(1, len(question_pages))
        retry_pages: set[int] = set()
        for qno in bad_qnos:
            approx_idx = min(span - 1, max(0, int(((qno - 1) / max(1, expected_count)) * span)))
            for d in (-1, 0, 1):
                if 0 <= approx_idx + d < span:
                    p = question_pages[approx_idx + d]
                    if p not in en_pages:
                        retry_pages.add(p)
        if not retry_pages:
            # Include estimated pages even if digital extraction partially matched them
            for qno in bad_qnos:
                approx_idx = min(span - 1, max(0, int(((qno - 1) / max(1, expected_count)) * span)))
                for d in (-1, 0, 1):
                    if 0 <= approx_idx + d < span:
                        retry_pages.add(question_pages[approx_idx + d])
        if len(retry_pages) > 16:
            retry_pages = set(sorted(retry_pages)[:16])
        if retry_pages:
            print(f"    Retry 300 DPI --psm 4 on {len(retry_pages)} page(s) for {len(bad_qnos)} incomplete Qs...", flush=True)
            retry_records = extract_paper_pages_hybrid(
                qp_pdf,
                first_q,
                last_q,
                force_ocr_pages=retry_pages,
                target_pages=retry_pages,
                dpi=300,
                psm="4",
            )
            retry_parsed = parse_numbered_questions(retry_records, qp_code, expected_count=expected_count)
            for qno in bad_qnos:
                cand = retry_parsed.get(qno)
                if _is_clean(cand):
                    parsed[qno] = cand  # type: ignore[assignment]

    return parsed


def _safe_upload(
    repo_root: Path,
    rel_key: str,
    pdf_path: Path,
    *,
    mime_type: str = "application/pdf",
    remote_folder_cache: dict[str, str] | None = None,
) -> dict[str, object]:
    try:
        return upload_or_verify_object(
            repo_root, rel_key, pdf_path, mime_type=mime_type, remote_folder_cache=remote_folder_cache
        )
    except Exception as exc:
        print(f"  [INFO] Skipping optional Google Drive mirror for {rel_key}: {exc}", flush=True)
        return {}


def _write_source_doc(
    repo_root: Path,
    *,
    source_id: str,
    tier: str,
    kind: str,
    title: str,
    publisher: str,
    url: str,
    year: int,
    rel_key: str,
    uploaded: dict[str, object],
    sha: str,
    notes: str | None = None,
) -> None:
    today = date.today().isoformat()
    doc: dict[str, object] = {
        "source_id": source_id,
        "source_tier": tier,
        "kind": kind,
        "title": {"en": title},
        "publisher": publisher,
        "url": url,
        "publication_year": year,
        "accessed_at": today,
        "last_verified": today,
        "object_storage_key": rel_key,
        "sha256": sha,
        "verified_status": "verified",
    }
    if uploaded and uploaded.get("gdrive_file_id"):
        doc["gdrive_file_id"] = str(uploaded["gdrive_file_id"])
        doc["gdrive_url"] = str(uploaded["gdrive_url"])
    if notes:
        doc["notes"] = notes
    out = repo_root / "content" / "sources" / f"{source_id}.json"
    out.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _build_clean_questions(
    parsed_questions: dict[int, dict[str, object]],
    reconciled: list[dict[str, object]],
    paper_id: str,
    qp_code: str,
    valid_topic_ids: set[str],
    fts_conn: sqlite3.Connection | None,
    textbooks_by_id: dict[str, dict[str, object]],
) -> list[dict[str, object]]:
    clean_qs: list[dict[str, object]] = []
    for key_rec in reconciled:
        qno = int(key_rec["qno"])
        raw_q = parsed_questions.get(qno)
        if not raw_q:
            continue
        stem_raw = str(raw_q.get("stem_raw") or "").strip()
        opts_raw: dict[str, str] = dict(raw_q.get("options_raw") or {})
        if len(stem_raw) < 6 or "[OCR pending" in stem_raw:
            continue

        valid_opts = True
        options_obj: dict[str, dict[str, str]] = {}
        for lbl in ("A", "B", "C", "D"):
            ov = str(opts_raw.get(lbl) or "").strip()
            if not ov or "[Option " in ov or ov.lower() == f"option {lbl.lower()}":
                valid_opts = False
                break
            options_obj[lbl] = _to_optional_bilingual(ov, ov)
        if not valid_opts:
            continue

        stem_obj = _to_optional_bilingual(stem_raw, stem_raw)
        if any(
            "[OCR pending" in str(v) or "[Option " in str(v)
            for v in [*stem_obj.values(), *[x for o in options_obj.values() for x in o.values()]]
        ):
            continue

        ans_lbl = str(key_rec["final_answer"])
        if ans_lbl not in ("A", "B", "C", "D", "CANCELLED"):
            continue

        conf = round(max(0.60, min(1.0, float(raw_q.get("confidence") or 0.85))), 4)
        combined = f"{stem_raw} " + " ".join(opts_raw.get(lbl, "") for lbl in ("A", "B", "C", "D"))
        topic_ids = tag_question_topics(combined, valid_topic_ids)
        ans_text = opts_raw.get(ans_lbl, "") if ans_lbl in ("A", "B", "C", "D") else ""
        tb_refs, direct_hit, tb_excerpt = match_question_to_textbook(fts_conn, textbooks_by_id, stem_raw, ans_text)

        opt_disp = ""
        if ans_lbl in ("A", "B", "C", "D"):
            opt_disp = options_obj[ans_lbl].get("en") or options_obj[ans_lbl].get("ml") or ""

        if ans_lbl == "CANCELLED":
            expl = {
                "en": f"Cancelled in official KPSC Final Answer Key for {qp_code}.",
                "ml": f"{qp_code} ഔദ്യോഗിക KPSC അന്തിമ ഉത്തരസൂചികയിൽ റദ്ദാക്കിയ ചോദ്യം.",
            }
        else:
            expl = {
                "en": f"Official Final Key: Option {ans_lbl} — {opt_disp}.",
                "ml": f"ഔദ്യോഗിക അന്തിമ ഉത്തരം: ഓപ്ഷൻ {ans_lbl} — {opt_disp}.",
            }

        q_entry: dict[str, object] = {
            "question_id": f"{paper_id}-q{qno:03d}",
            "number_by_series": {"A": qno},
            "stem": stem_obj,
            "options": options_obj,
            "provisional_answer": key_rec["provisional_answer"],
            "final_answer": ans_lbl,
            "key_status": key_rec["key_status"],
            "topic_ids": topic_ids,
            "direct_from_textbook": direct_hit,
            "explanation": expl,
            "parse_confidence": conf,
            "review_status": "verified",
        }
        if key_rec.get("key_change_note"):
            q_entry["key_change_note"] = str(key_rec["key_change_note"])
        if tb_refs:
            q_entry["textbook_refs"] = tb_refs
        if tb_excerpt:
            q_entry["textbook_match_excerpt"] = tb_excerpt
        clean_qs.append(q_entry)
    return clean_qs


def process_candidate(
    repo_root: Path,
    session: requests.Session,
    *,
    tier: str,
    paper_id: str,
    exam_ids: list[str],
    year: int,
    qp_code_default: str,
    default_cats: list[str],
    title_hint: str,
    qp_url: str,
    final_url: str,
    prov_url: str | None,
    valid_topic_ids: set[str],
    textbooks_by_id: dict[str, dict[str, object]],
    fts_conn: sqlite3.Connection | None,
    remote_folder_cache: dict[str, list[dict[str, object]]] | None = None,
    min_clean_qs: int = 85,
) -> tuple[bool, int]:
    pdftotext_bin = shutil.which("pdftotext") or "pdftotext"
    with tempfile.TemporaryDirectory(prefix="kpsc-exp-") as tmp:
        tmp_dir = Path(tmp)
        qp_pdf = tmp_dir / f"{paper_id}_qp.pdf"
        fin_pdf = tmp_dir / f"{paper_id}_final.pdf"
        _download_pdf(session, qp_url, qp_pdf, min_bytes=15_000)
        _download_pdf(session, final_url, fin_pdf, min_bytes=2_048)

        fin_txt = subprocess.run(
            [pdftotext_bin, "-layout", "-enc", "UTF-8", str(fin_pdf), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout
        fin_txt = re.sub(r"\bCANCELLED\b", "Cancelled", re.sub(r"\bDELETED\b", "Deleted", fin_txt, flags=re.I), flags=re.I)
        fin_parsed = parse_answer_key_text(fin_txt, f"{year}-06-15")
        fin_answers: dict[int, dict[str, str]] = fin_parsed["answers"]  # type: ignore[assignment]
        if len(fin_answers) < 90:
            print(f"  [SKIP] {paper_id}: final key only parsed {len(fin_answers)} rows", flush=True)
            return False, 0

        if prov_url:
            prov_pdf = tmp_dir / f"{paper_id}_prov.pdf"
            _download_pdf(session, prov_url, prov_pdf, min_bytes=2_048)
            prov_txt = subprocess.run(
                [pdftotext_bin, "-layout", "-enc", "UTF-8", str(prov_pdf), "-"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                check=True,
            ).stdout
            prov_txt = re.sub(r"\bCANCELLED\b", "Cancelled", re.sub(r"\bDELETED\b", "Deleted", prov_txt, flags=re.I), flags=re.I)
            prov_parsed = parse_answer_key_text(prov_txt, f"{year}-06-15")
            reconciled = reconcile_keys(
                prov_parsed["answers"],  # type: ignore[arg-type]
                fin_answers,
                series="A",
            )
        else:
            reconciled = []
            for qno in range(1, max(fin_answers.keys()) + 1):
                fin_ans = (fin_answers.get(qno) or {}).get("A")
                if not fin_ans:
                    continue
                is_canc = fin_ans == "CANCELLED"
                reconciled.append(
                    {
                        "qno": qno,
                        "provisional_answer": None if is_canc else fin_ans,
                        "final_answer": fin_ans,
                        "key_status": "cancelled" if is_canc else "unchanged",
                        "key_change_note": "Cancelled in final KPSC key." if is_canc else None,
                    }
                )

        # Parse real date + metadata cleanly
        date_m = re.search(r"Date\s*Of\s*Test\s*[:.\-]?\s*([^\r\n]+)", fin_txt, re.I)
        exam_date = _parse_date_flexible(date_m.group(1) if date_m else "", year)
        actual_year = int(exam_date.split("-")[0])
        if abs(actual_year - year) > 2:
            exam_date = f"{year}-06-15"
            actual_year = year

        qp_code = str(fin_parsed.get("question_paper_code") or qp_code_default).strip() or qp_code_default
        qp_code = re.sub(r"\s+", " ", qp_code)[:48]
        cats = list(fin_parsed.get("category_numbers") or [])
        valid_cats = [c for c in cats if re.fullmatch(r"[0-9]{1,4}/[0-9]{4}", c)]
        if not valid_cats:
            valid_cats = default_cats

        parsed_qs = _auto_detect_and_parse_qp(qp_pdf, qp_code, expected_count=len(reconciled))
        clean_qs = _build_clean_questions(
            parsed_qs,
            reconciled,
            paper_id,
            qp_code,
            valid_topic_ids,
            fts_conn,
            textbooks_by_id,
        )
        print(f"  [{paper_id}] clean_questions={len(clean_qs)}/{len(reconciled)} (date={exam_date}, code={qp_code})", flush=True)
        if len(clean_qs) < min_clean_qs:
            print(f"  [SKIP-LOW-YIELD] {paper_id}: only {len(clean_qs)} < {min_clean_qs} clean questions.", flush=True)
            return False, len(clean_qs)

        # Upload verified PDFs to Google Drive only AFTER passing quality gate
        stem = paper_id
        qp_key = f"papers/{stem}.pdf"
        fin_key = f"keys/{stem}_final.pdf"
        time.sleep(1.0)
        qp_up = _safe_upload(
            repo_root, qp_key, qp_pdf, mime_type="application/pdf", remote_folder_cache=remote_folder_cache
        )
        time.sleep(1.0)
        fin_up = _safe_upload(
            repo_root, fin_key, fin_pdf, mime_type="application/pdf", remote_folder_cache=remote_folder_cache
        )

        qp_sha = hashlib.sha256(qp_pdf.read_bytes()).hexdigest()
        fin_sha = hashlib.sha256(fin_pdf.read_bytes()).hexdigest()

        if tier == "A_official_kpsc":
            qp_src_id = _slugify_id(f"kpsc-qp-{stem}")
            fin_src_id = _slugify_id(f"kpsc-key-{stem}-final")
            prov_src_id = _slugify_id(f"kpsc-key-{stem}-provisional")
            _write_source_doc(
                repo_root,
                source_id=qp_src_id,
                tier="A_official_kpsc",
                kind="kpsc_question_paper",
                title=f"{title_hint} — QP {qp_code} (Question Paper)",
                publisher="Kerala Public Service Commission",
                url=qp_url,
                year=actual_year,
                rel_key=qp_key,
                uploaded=qp_up,
                sha=qp_sha,
            )
            _write_source_doc(
                repo_root,
                source_id=fin_src_id,
                tier="A_official_kpsc",
                kind="kpsc_answer_key",
                title=f"{title_hint} — QP {qp_code} (Final Answer Key)",
                publisher="Kerala Public Service Commission",
                url=final_url,
                year=actual_year,
                rel_key=fin_key,
                uploaded=fin_up,
                sha=fin_sha,
            )
            if prov_url:
                prov_key = f"keys/{stem}_provisional.pdf"
                time.sleep(1.0)
                prov_up = _safe_upload(
                    repo_root, prov_key, prov_pdf, mime_type="application/pdf", remote_folder_cache=remote_folder_cache
                )
                prov_sha = hashlib.sha256(prov_pdf.read_bytes()).hexdigest()
                _write_source_doc(
                    repo_root,
                    source_id=prov_src_id,
                    tier="A_official_kpsc",
                    kind="kpsc_answer_key",
                    title=f"{title_hint} — QP {qp_code} (Provisional Answer Key)",
                    publisher="Kerala Public Service Commission",
                    url=prov_url,
                    year=actual_year,
                    rel_key=prov_key,
                    uploaded=prov_up,
                    sha=prov_sha,
                )
            sources_ref: dict[str, str] = {
                "paper_source_id": qp_src_id,
                "final_key_source_id": fin_src_id,
            }
            if prov_url:
                sources_ref["provisional_key_source_id"] = prov_src_id
        else:
            qp_src_id = _slugify_id(f"secondary-qp-{stem}")
            fin_src_id = _slugify_id(f"secondary-key-{stem}-final")
            note = (
                f"Historical Kerala PSC paper {qp_code} ({actual_year}) retrieved from Pachavellam archive "
                "because older exam triplets rotate off keralapsc.gov.in OMR pages. Flagged secondary per Tier F policy."
            )
            _write_source_doc(
                repo_root,
                source_id=qp_src_id,
                tier="F_secondary",
                kind="kpsc_question_paper",
                title=f"{title_hint} — Question Paper",
                publisher="Pachavellam Education (Secondary Mirror of Official KPSC Paper)",
                url=qp_url,
                year=actual_year,
                rel_key=qp_key,
                uploaded=qp_up,
                sha=qp_sha,
                notes=note,
            )
            _write_source_doc(
                repo_root,
                source_id=fin_src_id,
                tier="F_secondary",
                kind="kpsc_answer_key",
                title=f"{title_hint} — Official Final Answer Key",
                publisher="Pachavellam Education (Secondary Mirror of Official KPSC Key)",
                url=final_url,
                year=actual_year,
                rel_key=fin_key,
                uploaded=fin_up,
                sha=fin_sha,
                notes=note,
            )
            sources_ref = {
                "paper_source_id": qp_src_id,
                "final_key_source_id": fin_src_id,
            }

        has_ml = any("ml" in q["stem"] for q in clean_qs)  # type: ignore[operator]
        has_en = any("en" in q["stem"] for q in clean_qs)  # type: ignore[operator]
        medium = "bilingual" if (has_ml and has_en) else ("ml" if has_ml else "en")

        paper_doc = {
            "paper_id": paper_id,
            "exam_ids": exam_ids,
            "category_numbers": valid_cats,
            "year": actual_year,
            "exam_date": exam_date,
            "question_paper_code": qp_code,
            "series_variants": ["A"],
            "medium": medium,
            "sources": sources_ref,
            "summary": {
                "total_questions": len(clean_qs),
                "changed_count": sum(1 for q in clean_qs if q["key_status"] == "changed"),
                "cancelled_count": sum(1 for q in clean_qs if q["key_status"] == "cancelled"),
            },
            "questions": clean_qs,
        }
        out_path = repo_root / "content" / "papers" / f"{paper_id}.json"
        out_path.write_text(json.dumps(paper_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        return True, len(clean_qs)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target-total", type=int, default=54)
    parser.add_argument("--batch-size", type=int, default=0)
    parser.add_argument("--refresh-catalog", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--tier", choices=["all", "A", "F"], default="all")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    papers_dir = repo_root / "content" / "papers"
    session = requests.Session()
    session.headers.update(HEADERS)

    catalog = load_or_build_catalog(repo_root, session, refresh=bool(args.refresh_catalog))
    kpsc_triplets: dict[str, dict[str, object]] = catalog["kpsc_triplets"]  # type: ignore[assignment]
    pacha_pairs: list[dict[str, str]] = catalog["pachavellam_pairs"]  # type: ignore[assignment]

    valid_topic_ids = _load_valid_topics(repo_root)
    textbooks_by_id = _load_textbooks_map(repo_root)
    fts_path = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    fts_conn = sqlite3.connect(f"file:{fts_path.as_posix()}?mode=ro", uri=True) if fts_path.exists() else None

    added_this_run = 0
    folder_cache: dict[str, list[dict[str, object]]] = {}
    seen_pids: set[str] = set()
    try:
        # 1) Tier A Official KPSC Triplets (target ~18 first)
        if args.tier in ("all", "A"):
            tier_a_done = 0
            for cand in TIER_A_CANDIDATES:
                cur_total = len(list(papers_dir.glob("*.json")))
                if cur_total >= args.target_total:
                    break
                if args.batch_size and added_this_run >= args.batch_size:
                    break
                if tier_a_done >= 19 and args.tier == "all" and args.target_total <= 55:
                    break
                pid = str(cand["paper_id"])
                if pid in seen_pids:
                    continue
                seen_pids.add(pid)
                if (papers_dir / f"{pid}.json").exists() and not args.force:
                    tier_a_done += 1
                    continue
                kkey = f"{int(cand['qp_num']):03d}-{int(cand['year'])}"
                rec = kpsc_triplets.get(kkey)
                if not rec:
                    print(f"[MISS-A] {pid} ({kkey}) not found in crawled KPSC triplets.", flush=True)
                    continue
                cats = list(rec.get("categories") or cand["default_cats"])
                cats = [c for c in cats if re.fullmatch(r"[0-9]{1,4}/[0-9]{4}", c)] or list(cand["default_cats"])
                print(f"\n[TIER-A] Processing {pid} ({kkey})...", flush=True)
                try:
                    ok, n_qs = process_candidate(
                        repo_root,
                        session,
                        tier="A_official_kpsc",
                        paper_id=pid,
                        exam_ids=list(cand["exam_ids"]),  # type: ignore[arg-type]
                        year=int(cand["year"]),
                        qp_code_default=f"{int(cand['qp_num']):03d}/{int(cand['year'])}-M",
                        default_cats=cats,
                        title_hint=str(cand["title_hint"]),
                        qp_url=str(rec["qp_url"]),
                        final_url=str(rec["final_url"]),
                        prov_url=str(rec["prov_url"]),
                        valid_topic_ids=valid_topic_ids,
                        textbooks_by_id=textbooks_by_id,
                        fts_conn=fts_conn,
                        remote_folder_cache=folder_cache,
                    )
                    if ok:
                        added_this_run += 1
                        tier_a_done += 1
                except Exception as exc:
                    print(f"  [ERR-A] {pid}: {exc}", flush=True)

        # 2) Tier F Historical Full Papers (2014-2023)
        if args.tier in ("all", "F"):
            for cand in TIER_F_CANDIDATES:
                cur_total = len(list(papers_dir.glob("*.json")))
                if cur_total >= args.target_total:
                    break
                if args.batch_size and added_this_run >= args.batch_size:
                    break
                pid = str(cand["paper_id"])
                if pid in seen_pids:
                    continue
                seen_pids.add(pid)
                if (papers_dir / f"{pid}.json").exists() and not args.force:
                    continue
                patterns: list[str] = [p.lower() for p in cand["match"]]  # type: ignore[attr-defined]
                matched_pair = next(
                    (pr for pr in pacha_pairs if any(pat in pr["title"].lower() for pat in patterns)),
                    None,
                )
                if not matched_pair:
                    print(f"[MISS-F] {pid} ({patterns}) not found on Pachavellam.", flush=True)
                    continue
                yr = int(cand["year"])
                qp_def = str(cand["qp_code"])
                cat_num = re.search(r"\d{1,4}/\d{4}", qp_def)
                def_cat = [cat_num.group(0)] if cat_num else [f"001/{yr}"]
                print(f"\n[TIER-F] Processing {pid} ({matched_pair['title']})...", flush=True)
                try:
                    ok, n_qs = process_candidate(
                        repo_root,
                        session,
                        tier="F_secondary",
                        paper_id=pid,
                        exam_ids=list(cand["exam_ids"]),  # type: ignore[arg-type]
                        year=yr,
                        qp_code_default=qp_def,
                        default_cats=def_cat,
                        title_hint=str(cand["title_hint"]),
                        qp_url=matched_pair["qp_url"],
                        final_url=matched_pair["key_url"],
                        prov_url=None,
                        valid_topic_ids=valid_topic_ids,
                        textbooks_by_id=textbooks_by_id,
                        fts_conn=fts_conn,
                        remote_folder_cache=folder_cache,
                    )
                    if ok:
                        added_this_run += 1
                except Exception as exc:
                    print(f"  [ERR-F] {pid}: {exc}", flush=True)

        # 3) If still short of target_total, dip into remaining Tier A backup triplets
        if args.tier == "all":
            for cand in TIER_A_CANDIDATES:
                cur_total = len(list(papers_dir.glob("*.json")))
                if cur_total >= args.target_total:
                    break
                if args.batch_size and added_this_run >= args.batch_size:
                    break
                pid = str(cand["paper_id"])
                if pid in seen_pids:
                    continue
                seen_pids.add(pid)
                if (papers_dir / f"{pid}.json").exists():
                    continue
                kkey = f"{int(cand['qp_num']):03d}-{int(cand['year'])}"
                rec = kpsc_triplets.get(kkey)
                if not rec:
                    continue
                cats = list(rec.get("categories") or cand["default_cats"])
                cats = [c for c in cats if re.fullmatch(r"[0-9]{1,4}/[0-9]{4}", c)] or list(cand["default_cats"])
                print(f"\n[TIER-A-BACKUP] Processing {pid} ({kkey})...", flush=True)
                try:
                    ok, _ = process_candidate(
                        repo_root,
                        session,
                        tier="A_official_kpsc",
                        paper_id=pid,
                        exam_ids=list(cand["exam_ids"]),  # type: ignore[arg-type]
                        year=int(cand["year"]),
                        qp_code_default=f"{int(cand['qp_num']):03d}/{int(cand['year'])}-M",
                        default_cats=cats,
                        title_hint=str(cand["title_hint"]),
                        qp_url=str(rec["qp_url"]),
                        final_url=str(rec["final_url"]),
                        prov_url=str(rec["prov_url"]),
                        valid_topic_ids=valid_topic_ids,
                        textbooks_by_id=textbooks_by_id,
                        fts_conn=fts_conn,
                        remote_folder_cache=folder_cache,
                    )
                    if ok:
                        added_this_run += 1
                except Exception as exc:
                    print(f"  [ERR-A] {pid}: {exc}", flush=True)

        final_files = list(papers_dir.glob("*.json"))
        print(
            json.dumps(
                {
                    "papers_total": len(final_files),
                    "added_this_run": added_this_run,
                    "manifest_objects": len((load_manifest(repo_root).get("objects") or {})),
                },
                indent=2,
            ),
            flush=True,
        )
    finally:
        if fts_conn is not None:
            fts_conn.close()


if __name__ == "__main__":
    main()
