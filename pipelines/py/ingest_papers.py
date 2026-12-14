"""M4 Past-Paper & Dual Answer-Key Ingestion Pipeline (Ephemeral Google Drive Streaming).

Reads official KPSC paper + provisional/final key triplets directly from Google Drive
via `open_drive_object_temp` (zero persistent local PDFs), reconciles provisional vs.
final keys, parses digital + OCR (Tesseract --psm 3) question pages per-page based on
font inspection, tags syllabus topics, matches against SCERT FTS5 textbook pages, groups
canonical repeated questions, and emits Human-Review Queue items (`key_mismatch` &
`low_confidence_parse`).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import date, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from gdrive_storage import load_manifest, open_drive_object_temp
from ingest_textbooks import reconstruct_text_and_confidence_from_tsv
from malayalam_text import normalize_for_search_index, normalize_malayalam_text
from ocr_spike import LEGACY_FONT_PATTERNS, detect_cmap_corruption, refresh_windows_path

KEY_ROW_RE = re.compile(
    r"(?<!\d)(\d{1,3})\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)\s+"
    r"([A-Da-dXx*]|Deleted|Cancelled)(?!\w)"
)

OPTION_SPLIT_RE = re.compile(
    r"(?:^|\s)\(?([A-Da-d])\)[\s.]+"
)

MONTH_MAP = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}

PAPER_SPECS = [
    {
        "paper_id": "university-board-assistant-2026-091-m",
        "exam_ids": ["university-board-assistant"],
        "drive_stem": "university-board-assistant_2026_091-2026-m",
        "paper_source_id": "kpsc-qp-university-board-assistant-2026-091-2026-m",
        "provisional_key_source_id": "kpsc-key-university-board-assistant-2026-091-2026-m-provisional",
        "final_key_source_id": "kpsc-key-university-board-assistant-2026-091-2026-m-final",
        "default_code": "91/26-M",
        "default_categories": ["454/2025"],
        "default_date": "2026-10-14",
        "medium": "bilingual",
        "first_question_page": 4,
        "last_question_page": 37,
    },
    {
        "paper_id": "sslc-lgs-2026-062-m",
        "exam_ids": ["sslc-lgs"],
        "drive_stem": "sslc-lgs_2026_062-2026-m",
        "paper_source_id": "kpsc-qp-sslc-lgs-2026-062-2026-m",
        "provisional_key_source_id": "kpsc-key-sslc-lgs-2026-062-2026-m-provisional",
        "final_key_source_id": "kpsc-key-sslc-lgs-2026-062-2026-m-final",
        "default_code": "062-2026-M",
        "default_categories": ["196/2025", "201/2025", "408/2025"],
        "default_date": "2026-07-01",
        "medium": "ml",
        "first_question_page": 3,
        "last_question_page": 23,
    },
    {
        "paper_id": "degree-prelims-2026-054-m",
        "exam_ids": ["degree-prelims", "secretariat-assistant-mains", "police-cpo-fire-excise"],
        "drive_stem": "degree-prelims_2026_054-2026-m",
        "paper_source_id": "kpsc-qp-degree-prelims-2026-054-2026-m",
        "provisional_key_source_id": "kpsc-key-degree-prelims-2026-054-2026-m-provisional",
        "final_key_source_id": "kpsc-key-degree-prelims-2026-054-2026-m-final",
        "default_code": "054-2026 M",
        "default_categories": ["017/2025", "187/2025", "188/2025"],
        "default_date": "2026-06-06",
        "medium": "bilingual",
        "first_question_page": 2,
        "last_question_page": 29,
        "layout": "bilingual_alternating",
        "en_pages": [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 27, 28],
        "ml_pages": [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 28, 29],
    },
    {
        "paper_id": "sslc-prelims-ldc-2026-080-m",
        "exam_ids": ["sslc-prelims-ldc", "sslc-lgs"],
        "drive_stem": "sslc-prelims-ldc_2026_080-2026-m",
        "paper_source_id": "kpsc-qp-sslc-prelims-ldc-2026-080-2026-m",
        "provisional_key_source_id": "kpsc-key-sslc-prelims-ldc-2026-080-2026-m-provisional",
        "final_key_source_id": "kpsc-key-sslc-prelims-ldc-2026-080-2026-m-final",
        "default_code": "080/2026/M",
        "default_categories": ["423/2025", "618/2025", "619/2025", "620/2025"],
        "default_date": "2026-08-22",
        "medium": "ml",
        "first_question_page": 3,
        "last_question_page": 18,
    },
    {
        "paper_id": "police-cpo-2026-058-m",
        "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"],
        "drive_stem": "police-cpo_2026_058-2026-m",
        "paper_source_id": "kpsc-qp-police-cpo-2026-058-2026-m",
        "provisional_key_source_id": "kpsc-key-police-cpo-2026-058-2026-m-provisional",
        "final_key_source_id": "kpsc-key-police-cpo-2026-058-2026-m-final",
        "default_code": "58/2026/M",
        "default_categories": ["034/2025", "339/2025", "419/2025"],
        "default_date": "2026-06-20",
        "medium": "ml",
        "first_question_page": 3,
        "last_question_page": 15,
    },
    {
        "paper_id": "fire-rescue-officer-2026-063-m",
        "exam_ids": ["police-cpo-fire-excise", "plus-two-prelims"],
        "drive_stem": "fire-rescue-officer_2026_063-2026-m",
        "paper_source_id": "kpsc-qp-fire-rescue-officer-2026-063-2026-m",
        "provisional_key_source_id": "kpsc-key-fire-rescue-officer-2026-063-2026-m-provisional",
        "final_key_source_id": "kpsc-key-fire-rescue-officer-2026-063-2026-m-final",
        "default_code": "063/2026 M",
        "default_categories": ["375/2025", "394/2025", "471/2025"],
        "default_date": "2026-07-04",
        "medium": "ml",
        "first_question_page": 3,
        "last_question_page": 22,
    },
    {
        "paper_id": "technical-overseer-civil-2026-071-en",
        "exam_ids": ["technical-overseer-civil"],
        "drive_stem": "technical-overseer-civil_2026_071-2026-en",
        "paper_source_id": "kpsc-qp-technical-overseer-civil-2026-071-2026-en",
        "provisional_key_source_id": "kpsc-key-technical-overseer-civil-2026-071-2026-en-provisional",
        "final_key_source_id": "kpsc-key-technical-overseer-civil-2026-071-2026-en-final",
        "default_code": "071/2026",
        "default_categories": ["222/2025", "567/2025", "882/2025"],
        "default_date": "2026-07-29",
        "medium": "en",
        "first_question_page": 3,
        "last_question_page": 18,
    },
    {
        "paper_id": "ldc-assistant-sergeant-2026-069-m",
        "exam_ids": ["sslc-prelims-ldc", "plus-two-prelims", "degree-prelims"],
        "drive_stem": "ldc-assistant-sergeant_2026_069-2026-m",
        "paper_source_id": "kpsc-qp-ldc-assistant-sergeant-2026-069-2026-m",
        "provisional_key_source_id": "kpsc-key-ldc-assistant-sergeant-2026-069-2026-m-provisional",
        "final_key_source_id": "kpsc-key-ldc-assistant-sergeant-2026-069-2026-m-final",
        "default_code": "069/2026 M",
        "default_categories": ["083/2025", "207/2025", "208/2025"],
        "default_date": "2026-07-25",
        "medium": "bilingual",
        "first_question_page": 2,
        "last_question_page": 37,
        "layout": "bilingual_alternating",
        "en_pages": [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36],
        "ml_pages": [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31, 33, 35, 37],
    },
]

STOPWORDS = {
    "which",
    "following",
    "statements",
    "statement",
    "regarding",
    "correct",
    "incorrect",
    "about",
    "below",
    "given",
    "choose",
    "select",
    "among",
    "these",
    "only",
    "option",
    "answer",
    "match",
    "list",
    "pairs",
    "between",
    "considered",
    "താഴെ",
    "പറയുന്നവയിൽ",
    "ശരിയായ",
    "അല്ലാത്തത്",
    "കണ്ടെത്തുക",
    "ഏതാണ്",
    "തിരഞ്ഞെടുക്കുക",
    "കൊടുത്തിരിക്കുന്നവയിൽ",
}

TOPIC_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("science-tech-ict-biotech", re.compile(r"\b(?:ms[- ]?word|ms[- ]?excel|excel|word\s+document|spreadsheet|worksheet|workbook|cell\s+reference|vlookup|hlookup|pivot\s+table|mail\s+merge|shortcut\s+key|ctrl\+|alt\+|shift\+|ribbon|tab\s+stop|header|footer|page\s+break|superscript|subscript|hyperlink|macro|formula\s+bar|autofill|chart\s+wizard|powerpoint|database|sql|html|http|url|browser|search\s+engine|phishing|malware|firewall|cpu|ram|rom|operating\s+system|linux|windows|keyboard|printer|scanner|modem|router|lan|wan|bluetooth|wifi|biotechnology|crispr|dna\s+fingerprinting|cloning|e-governance|akshaya|it@school|data\s+structure|algorithm|tcp/ip|osi\s+model|normali[sz]ation|rdbms|primary\s+key|foreign\s+key|object[- ]oriented|polymorphism|compiler|microprocessor|digital\s+electronics|logic\s+gate|boolean\s+algebra|cloud\s+computing|cyber\s+security|encryption)\b|കമ്പ്യൂട്ടർ|കീബോർഡ്|പ്രിന്റർ|ബ്രൗസർ|സെർച്ച് എഞ്ചിൻ|ഫിഷിംഗ്|സൈബർ|ഇമെയിൽ|ഇന്റർനെറ്റ്|സോഫ്റ്റ്‌വെയർ|ഹാർഡ്‌വെയർ", re.I)),
    ("english-grammar-tenses-voice", re.compile(r"\b(?:grammatically\s+correct|passive\s+voice|active\s+voice|reported\s+speech|indirect\s+speech|direct\s+speech|complex\s+sentence|compound\s+sentence|simple\s+sentence|correct\s+tense|suitable\s+form\s+of\s+the\s+verb|fill\s+in\s+the\s+blank|preposition|question\s+tag|tag\s+question|conditional|scarcely|hardly|neither\s+.*\s+nor|either\s+.*\s+or|relative\s+pronoun|conjunction|adjective|adverb|infinitive|gerund|participle|modal\s+verb|auxiliary|punctuation|convert\s+the\s+sentence|change\s+into|correct\s+article|definite\s+article|indefinite\s+article|subject[- ]verb|error\s+in\s+the\s+sentence|spot\s+the\s+error|degrees?\s+of\s+comparison|comparative|superlative|clause|interrogative|exclamatory|imperative|reframed\s+as|correct\s+form\s+of|choose\s+the\s+correct\s+(?:sentence|option|tense|verb|preposition|article|pronoun|word)|between\s+you\s+and|would\s+have\s+understood|if\s+you\s+had)\b", re.I)),
    ("english-vocabulary-idioms-comprehension", re.compile(r"\b(?:most\s+nearly\s+means|antonym|synonym|idiom|phrasal\s+verb|one[- ]word|correctly\s+spelt|misspelt|spelling|opposite\s+in\s+meaning|meaning\s+of\s+the\s+word|meaning\s+of\s+the\s+idiom|meaning\s+of\s+the\s+phrase|foreign\s+word|plural\s+form|feminine\s+gender|masculine\s+gender|young\s+one\s+of|collective\s+noun|proverb|prefix|suffix|homonym|homophone|root\s+word|etymology)\b", re.I)),
    ("malayalam-grammar-sandhi-samasam", re.compile(r"സന്ധി|സമാസം|വിഭക്തി|പിരിച്ചെഴുതുക|ചേർത്തെഴുത|ശരിയായ പദം|ശരിയായി എഴുതിയ|വാക്യശുദ്ധി|ശരിയായ വാക്യം|തെറ്റായ വാക്യം|പ്രത്യയം|വിഗ്രഹിക്കുക|കർത്തരി|കർമ്മണി|ഭൂതകാലം|വർത്തമാനകാലം|ഭാവികാലം|ക്രിയ|നാമം|വിശേഷണം|വചനം|സ്ത്രീലിംഗ|പുല്ലിംഗ|ലിംഗം|ഘടക\s*പദ", re.I)),
    ("malayalam-vocabulary-proverbs", re.compile(r"പഴഞ്ചൊല്ല്|പഴഞ്ചൊല്ല|ശൈലി|ഒറ്റപ്പദം|പര്യായ|വിപരീതപദ|വിപരീതം|നാനാർത്ഥം|സമാനപദ|അർത്ഥം|അർഥം|തർജ്ജമ|പരിഭാഷ|ഏത് ഭാഷയിൽ നിന്നാണ്|വിദേശപദം", re.I)),
    ("malayalam-literature-awards", re.compile(r"എഴുത്തച്ഛൻ|വള്ളത്തോൾ|കുമാരനാശാൻ|ഉള്ളൂർ|ബഷീർ|തകഴി|ജ്ഞാനപീഠം|വയലാർ|ഓടക്കുഴൽ|കൃതി|ആത്മകഥ|നോവൽ|കവിത|കഥാപാത്രം|സാഹിത്യ അക്കാദമി|ചങ്ങമ്പുഴ|ഒ\.എൻ\.വി|ജി\. ശങ്കരക്കുറുപ്പ്|എം\.ടി\.|മാധവിക്കുട്ടി|ബാലാമണിയമ്മ|സുഗതകുമാരി|തുള്ളൽ|ആട്ടക്കഥ|ചമ്പു", re.I)),
    ("kerala-renaissance-reformers", re.compile(r"\b(?:narayana\s+guru|daiva\s+dasakam|chattampi|ayyankali|vagbhatananda|mannathu|kelappan|sahodaran|vakkom\s+moulavi|poikayil|kumara\s+guru|vaikunda\s+swami|brahmananda\s+sivayogi|kuriakose\s+elias|chavara|pandit\s+karuppan|velukutty\s+arayan)\b|നാരായണ ഗുരു|അയ്യങ്കാളി|ചട്ടമ്പി|വാഗ്ഭടാനന്ദൻ|സഹോദരൻ|വക്കം മൗലവി|മന്നത്ത്|കേളപ്പൻ|വൈകുണ്ഠസ്വാമി|പണ്ഡിറ്റ് കറുപ്പൻ|ചാവറ|പൊയ്കയിൽ", re.I)),
    ("kerala-renaissance-organizations-agitations", re.compile(r"\b(?:sndp|nss|vaikom|guruvayur|temple\s+entry|paliam|malayali\s+memorial|ezhava\s+memorial|channar|kallumala|villuvandi|sadhujana|yogakshema|atmavidya|nivartana|abstention\s+movement|kerala\s+pulayar|samathwa\s+samajam)\b|വൈക്കം|ഗുരുവായൂർ|ക്ഷേത്രപ്രവേശന|മലയാളി മെമ്മോറിയൽ|ഈഴവ മെമ്മോറിയൽ|കല്ലുമാല|വില്ലുവണ്ടി|സാധുജന|ചാന്നാർ|നിവർത്തന|സവർണ്ണജാഥ|ഉപ്പു\s*സത്യാഗ്രഹ", re.I)),
    ("kerala-renaissance-press-literature", re.compile(r"\b(?:swadeshabhimani|mitavadi|kerala\s+kaumudi|athmopadesa|vivekodayam|rajyasamacharam|paschimodayam|deepika|malayala\s+manorama|mathrubhumi|al-ameen|prabhatham|deshabhimani|yuktivadi)\b|നവോത്ഥാന|സ്വദേശാഭിമാനി|മിതവാദി|രാജ്യസമാചാരം|വിവേകോദയം|അൽ-അമീൻ|സ്വദേശാഭിമാനി", re.I)),
    ("kerala-renaissance-overview", re.compile(r"\b(?:kerala\s+renaissance|misrabhojanam|aruvippuram|panthibhojanam|shanar)\b|അരുവിപ്പുറം|മിശ്രഭോജനം|പന്തിഭോജനം", re.I)),
    ("kerala-history-early-medieval", re.compile(r"\b(?:sangam|chera|perumal|kulasekhara|mamankam|zamorin|kollam\s+era|mushika|venad|ay\s+kingdom|ezhimala|kodungallur|muziris|tarisappalli|jewish\s+copper)\b|സംഘകാലം|പെരുമാൾ|കുലശേഖര|മാമാങ്കം|സാമൂതിരി|കൊല്ലവർഷം|വേണാട്|മുസിരിസ്", re.I)),
    ("kerala-history-european-formation", re.compile(r"\b(?:marthanda\s+varma|pazhassi|velu\s+thampi|kundara|aikya\s+kerala|travancore|cochin|colachel|sakthan\s+thampuran|swathi\s+thirunal|dharma\s+raja|attinkal|paliath\s+achan|vasco\s+da\s+gama|hortus\s+malabaricus|malabar\s+rebellion|wagon\s+tragedy|punnapra|vayalar|states?\s+reorgani[sz]ation)\b|തിരുവിതാംകൂർ|മാർത്താണ്ഡവർമ്മ|പഴശ്ശി|വേലുത്തമ്പി|ഐക്യകേരളം|കുളച്ചൽ|ശക്തൻ തമ്പുരാൻ|സ്വാതി തിരുനാൾ|കുണ്ടറ|വാഗൺ ട്രാജഡി|പുന്നപ്ര|മലബാർ കലാപം", re.I)),
    ("kerala-geography-physiography-rivers", re.compile(r"\b(?:periyar|bharathapuzha|pamba|chaliyar|kabini|vembanad|ashtamudi|sasthamkotta|anamudi|palakkad\s+gap|wayanad|idukki|kasaragod|thrissur|palakkad|malappuram|kozhikode|kannur|alappuzha|kottayam|kollam|pathanamthitta|ernakulam|thiruvananthapuram|kuttanad|munnar|nelliyampathy|agastyarkoodam|athirappilly|malampuzha|karapuzha|pothundi|chimmini)\b|ഇടുക്കി|വയനാട്|പെരിയാർ|ഭാരതപ്പുഴ|പമ്പ|വേമ്പനാട്|അഷ്ടമുടി|ശാസ്താംകോട്ട|ആനമുടി|കായൽ|ജില്ല|കുട്ടനാട്|കാരാപ്പുഴ|പോത്തുണ്ടി|ചിമ്മിണി", re.I)),
    ("kerala-schemes-welfare-missions", re.compile(r"\b(?:kudumbashree|life\s+mission|ardram|haritha\s+keralam|k-fone|k-smart|navakeralam|snehitha|karunya|vathilpadi|subhiksha\s+keralam|keraleeyam|extreme\s+poverty|snehapoorvam|vayo\s+amrutham|ashakiranam|m-sahajeevanam)\b|കുടുംബശ്രീ|ലൈഫ് മിഷൻ|ആർദ്രം|ഹരിതകേരളം|നവകേരളം|സ്നേഹിത|കാരുണ്യ|സഹജീവനം|ക്ഷേമ\s*പദ്ധതി", re.I)),
    ("kerala-governance-departments-bodies", re.compile(r"\b(?:kerala\s+psc|lok\s+ayukta|kerala\s+state\s+information\s+commission|kerala\s+women'?s\s+commission|kerala\s+human\s+rights|kerala\s+administrative\s+tribunal|kat\b|vigilance|state\s+election\s+commission\s+kerala|kerala\s+state\s+planning\s+board|spb|advocate\s+general\s+kerala)\b|വനിതാ കമ്മീഷൻ|പട്ടികജാതി|സംസ്ഥാന വിവരാവകാശ|ലോകായുക്ത|അഡ്മിനിസ്ട്രേറ്റീവ് ട്രൈബ്യൂണൽ|ആസൂത്രണ ബോർഡ്", re.I)),
    ("indian-history-freedom-movement", re.compile(r"\b(?:gandhi|rowlatt|swaraj|ghadar|subhas|azad\s+hind|ann(?:ie)?\s+besant|home\s+rule|forward\s+bloc|quit\s+india|non[- ]cooperation|civil\s+disobedience|indian\s+national\s+congress|tagore|anandamath|nil\s+darpan|dandi|kheda|champaran|khilafat|simon\s+commission|poon[ae]\s+pact|round\s+table|cabinet\s+mission|cripps|mountbatten|jallianwala|bhagat\s+singh|tilak|gokhale|lajpat\s+rai|dadabhai|theosophical|prarthana\s+samaj|brahmo\s+samaj|arya\s+samaj|satyashodhak|self[- ]respect\s+movement|veeresalingam|periyar\s+e\.?v)\b|ജാലിയൻവാലാബാഗ്|ഗാന്ധി|സ്വരാജ്|ഹോം റൂൾ|റൗലറ്റ്|ഗദ്ദർ|സുഭാഷ്|ദണ്ഡി|ഖേദ|ചമ്പാരൻ|ക്വിറ്റ് ഇന്ത്യ|സിവിൽ നിയമലംഘന|ക്രിപ്സ്|ക്യാബിനറ്റ് മിഷൻ|തിയോസഫിക്കൽ|പ്രാർത്ഥന സമാജം|സ്വാഭിമാന പ്രസ്ഥാനം", re.I)),
    ("indian-history-british-revolt-1857", re.compile(r"\b(?:1857|revolt|sepoy|mutiny|barrackpore|east\s+india\s+company|plassey|buxar|permanent\s+settlement|ryotwari|mahalwari|doctrine\s+of\s+lapse|subsidiary\s+alliance|dalhousie|curzon|cornwallis|wellesley|bentinck|canning|ripon|lytton|regulating\s+act|charter\s+act|pitt'?s\s+india|partition\s+of\s+bengal|morley[- ]minto|montagu[- ]chelmsford|government\s+of\s+india\s+act)\b|വൈസ്രോയി|ബംഗാൾ വിഭജനം|1857|പ്ലാസി|ബക്സർ|ഡൽഹൗസി|കർസൺ|കോൺവാലിസ്|നിയോജകമണ്ഡലം", re.I)),
    ("indian-history-ancient", re.compile(r"\b(?:harappa|mohenjo|indus\s+valley|maurya|ashoka|chandragupta|arthashastra|kautilya|gupta|samudragupta|vedic|rigveda|upanishad|buddh\w*|jain\w*|mahavira|sangam|satavahana|chola|pallava|chalukya|rashtrakuta|harsha|megasthenes|fa[- ]hien|hiuen\s+tsang|nalanda)\b|മോഹൻജൊദാരോ|ഹരപ്പ|മൗര്യ|അശോകൻ|ഗുപ്ത|വേദകാല|ബുദ്ധ|ജൈന", re.I)),
    ("indian-history-medieval", re.compile(r"\b(?:mughal|akbar|babur|humayun|jahangir|shah\s+jahan|aurangzeb|delhi\s+sultanate|qutb|iltutmish|balban|alauddin\s+khalji|tughlaq|lodi|maratha|shivaji|peshwa|vijayanagara|krishnadevaraya|bahmani|bhakti|sufi|kabir|nanak|sher\s+shah|mansabdari|panipat)\b|ഭക്തി|മുഗൾ|അക്ബർ|ശിവജി|വിജയനഗര|ഡൽഹി സുൽത്താനേറ്റ്|പാനിപ്പത്ത്", re.I)),
    ("constitution-preamble-salient-features", re.compile(r"\b(?:preamble|constituent\s+assembly|drafting\s+committee|objective\s+resolution|salient\s+features|borrowed\s+features|citizenship|single\s+citizenship|schedule\s+of\s+the\s+constitution|union\s+list|state\s+list|concurrent\s+list|seventh\s+schedule|eighth\s+schedule|tenth\s+schedule|anti[- ]defection|federalism|residuary\s+powers)\b|ആമുഖം|ഭരണഘടനാ നിർമ്മാണ സഭ|പൗരത്വം|കേന്ദ്ര ലിസ്റ്റ്|സംസ്ഥാന ലിസ്റ്റ്|സംയുക്ത ലിസ്റ്റ്|അവശിഷ്ടാധികാര", re.I)),
    ("constitution-fundamental-rights-dpsp-duties", re.compile(r"\b(?:fundamental\s+rights?|dpsp|directive\s+principles|fundamental\s+duties|writ\s+jurisdiction|habeas\s+corpus|mandamus|certiorari|quo\s+warranto|prohibition|right\s+to\s+equality|right\s+to\s+freedom|right\s+to\s+property|300a|cultural\s+and\s+educational\s+rights|article\s+(?:1[2-9]|2\d|3\d|4\d|5[01]))\b|മൗലികാവകാശ|മൗലിക കർത്തവ്യ|നിർദ്ദേശക തത്വ|രാഷ്ട്ര നിർദ്ദേശക|സ്വത്തവകാശ|റിട്ട്|സാംസ്കാരികവും വിദ്യാഭ്യാസപരവുമായ", re.I)),
    ("constitution-union-state-judiciary", re.compile(r"\b(?:parliament|lok\s+sabha|rajya\s+sabha|president\s+of\s+india|vice[- ]president|prime\s+minister|governor|chief\s+minister|supreme\s+court|high\s+court|election\s+commission|sukumar\s+sen|gyanesh\s+kumar|cag|comptroller\s+and\s+auditor|attorney\s+general|upsc|finance\s+commission|constitutional\s+amendment|42nd\s+amendment|44th\s+amendment|emergency\s+provisions|article\s+(?:5[2-9]|[6-9]\d|[123]\d\d)|money\s+bill|speaker|joint\s+sitting|impeachment|ordinance|judicial\s+review|public\s+interest\s+litigation|administrative\s+tribunal|article\s+323)\b|ഭരണഘടന|ഭേദഗതി|പാർലമെന്റ്|സുപ്രീം കോടതി|ഹൈക്കോടതി|ഗവർണർ|രാഷ്ട്രപതി|തിരഞ്ഞെടുപ്പ് കമ്മീഷൻ|തെരഞ്ഞെടുപ്പ് കമ്മീഷണർ|അനുച്ഛേദം|ലോകസഭ|രാജ്യസഭ", re.I)),
    ("constitution-key-acts-rti-rights-cyber", re.compile(r"\b(?:right\s+to\s+information|rti\s+act|consumer\s+protection|pocso|posh\s+act|sexual\s+harassment|domestic\s+violence|dowry\s+prohibition|human\s+rights\s+act|nhrc|lokpal|cyber\s+law|information\s+technology\s+act|it\s+act\s+2000|motor\s+vehicles\s+act|abkari\s+act|ndps\s+act|bharatiya\s+nyaya|bnss|bns\b|bsa\b|cpc\b|ipc|crpc|evidence\s+act|sc/st\s+atrocities|food\s+security\s+act|mgnrega|nrega|forest\s+rights\s+act|environmental\s+protection\s+act|wildlife\s+protection\s+act|juvenile\s+justice|senior\s+citizens\s+act|probation\s+of\s+offenders|correctional|social\s+work\w*|rehabilitation|contract\s+act|sale\s+of\s+goods|negotiable\s+instruments|transfer\s+of\s+property|specific\s+relief|limitation\s+act|arbitration|tort\b|jurisprudence|companies\s+act|partnership\s+act|factories\s+act|industrial\s+disputes|minimum\s+wages|payment\s+of\s+wages|gratuity|provident\s+fund|esi\s+act|labour\s+law|trade\s+union|co-?operative\s+societies\s+act|fssai|food\s+safety\s+and\s+standards|legal\s+metrology|weights\s+and\s+measures)\b|വിവരാവകാശ|ഉപഭോക്തൃ|മനുഷ്യാവകാശ|പോക്സോ|അബ്കാരി|ഗാർഹിക പീഡന|ലോകപാൽ", re.I)),
    ("lsg-constitutional-amendments", re.compile(r"\b(?:73rd\s+amendment|74th\s+amendment|eleventh\s+schedule|twelfth\s+schedule|balwant\s+rai|ashok\s+mehta|l\.?m\.?\s+singhvi|g\.?v\.?k\.?\s+rao|pes[aa]\s+act)\b|73-ാം|74-ാം|ബൽവന്ത് റായ്|അശോക് മേത്ത", re.I)),
    ("lsg-kerala-panchayati-raj-act", re.compile(r"\b(?:panchayat\w*|municipality|municipal\s+corporation|three[- ]tier|block\s+panchayat|district\s+panchayat|local\s+self|ombudsman\s+for\s+lsg|kerala\s+panchayat\s+raj|nanaji\s+deshmukh)\b|പഞ്ചായത്ത്|ത്രിതല പഞ്ചായത്ത്|ബ്ലോക്ക് പഞ്ചായത്ത്|ജില്ലാ പഞ്ചായത്ത്|മുനിസിപ്പാലിറ്റി|തദ്ദേശ", re.I)),
    ("lsg-grama-sabha-decentralization", re.compile(r"\b(?:grama\s+sabha|ward\s+sabha|people'?s\s+plan|janakeeyasoothranam|decentrali[sz]ation|kila\b|district\s+planning\s+committee)\b|ഗ്രാമസഭ|വാർഡ് സഭ|ജനകീയാസൂത്രണം|അധികാര വികേന്ദ്രീകരണം", re.I)),
    ("indian-geography-physiography", re.compile(r"\b(?:himalaya\w*|western\s+ghats|eastern\s+ghats|deccan\s+plateau|peninsular\s+block|aravalli|vindhya|satpura|nilgiri|cardamom\s+hills|thar\s+desert|indo[- ]gangetic|bhabar|terai|bhangar|khadar|coastal\s+plain\w*|mountain\s+pass|zojila|nathu\s+la|shipki\s+la|andaman|nicobar|lakshadweep|tectonic|landform|river\s+terrace|glacier|volcano|earthquake|plate\s+boundary|convergent|divergent|transform\s+boundary)\b|ഹിമാലയം|പശ്ചിമഘട്ടം|ഡെക്കാൻ|ബാബർ|ഖാദർ|ബാംഗർ|തരായ്|ഭൂരൂപ|വൻകര|സീമ|ലക്ഷദ്വീപ്|ആൻഡമാൻ|പഞ്ചപ്രയാഗ്", re.I)),
    ("indian-geography-rivers-climate", re.compile(r"\b(?:monsoon|itcz|el\s+nino|la\s+nina|jet\s+stream|ganga|brahmaputra|indus|godavari|krishna|kaveri|narmada|tapi|mahanadi|yamuna|sutlej|alluvial\s+soil|black\s+soil|regur|laterite|red\s+soil|mixed\s+tide|spring\s+tide|neap\s+tide|ocean\s+current|troposphere|stratosphere|atmosphere|rainfall|isobar|isotherm)\b|മൺസൂൺ|ഗംഗ|ബ്രഹ്മപുത്ര|ഗോദാവരി|കാവേരി|നർമ്മദ|വേലിയേറ്റം|മിശ്രവേലി|എൽ നിനോ|മണ്ണ്|അന്തരീക്ഷം", re.I)),
    ("indian-geography-agriculture-minerals", re.compile(r"\b(?:kharif|rabi|zaid|green\s+revolution|white\s+revolution|blue\s+revolution|golden\s+revolution|msp|minimum\s+support\s+price|iron\s+ore|bauxite|mica|coal|petroleum|digboi|mumbai\s+high|major\s+port|golden\s+quadrilateral|national\s+highway|indian\s+railways|waterway|census\s+2011|sex\s+ratio|literacy\s+rate|population\s+density|agronomy|horticulture|soil\s+science|soil\s+conservation|crop\s+rotation|fertili[sz]er|pesticide|irrigation\s+method|watershed|livestock|animal\s+husbandry|dairy\s+farming|poultry|veterinary|fodder|sericulture|apiculture|oil\s+palm|coconut\s+cultivation)\b|ഖാരിഫ്|റാബി|ഹരിതവിപ്ലവം|ധവളവിപ്ലവം|കൃഷി|തുറമുഖം|റെയിൽവേ|സെൻസസ്|സാക്ഷരത|കടുക്|നിലക്കടല", re.I)),
    ("economy-planning-niti-banking", re.compile(r"\b(?:rbi|reserve\s+bank|repo\s+rate|reverse\s+repo|crr|slr|bank\s+rate|monetary\s+policy|niti\s+aayog|planning\s+commission|five[- ]year\s+plan|mahalanobis|harrod[- ]domar|inflation|deflation|stagflation|gdp|gnp|nnp|national\s+income|commercial\s+bank|nabard|sidbi|sebi|world\s+bank|imf|wto|new\s+economic\s+policy|1991\s+reforms|lpg\s+reforms|mixed\s+economy|capitalist\s+economy|socialist\s+economy|unemployment|poverty\s+line|tendulkar|rangarajan|jry|jawahar\s+rozgar|co-?operative|credit\s+society|pacs\b|kscb|kerala\s+bank|microfinance|priority\s+sector|npa\b|basel\b|cheque|promissory\s+note|bill\s+of\s+exchange|letter\s+of\s+credit|demand\s+draft|overdraft|marketing\s+mix|supply\s+chain|human\s+resource|fayol|taylor\b|herzberg|span\s+of\s+control|entrepreneurship|msme\b|export|import|tariff)\b|നാണയപ്പെരുപ്പം|റിസർവ് ബാങ്ക്|നിതി ആയോഗ്|പഞ്ചവത്സര|മഹാലാനോബിസ്|സമ്പദ്‌വ്യവസ്ഥ|സമ്പദ്വ്യവസ്ഥ|സമ്പത്ത് വ്യവസ്ഥ|വാണിജ്യ ബാങ്ക്|നവസാമ്പത്തിക|പൊതുമേഖല|സ്വകാര്യമേഖല", re.I)),
    ("economy-public-finance-gst", re.compile(r"\b(?:gst|igst|cgst|sgst|gst\s+council|finance\s+commission|fiscal\s+deficit|revenue\s+deficit|primary\s+deficit|fiscal\s+policy|union\s+budget|frbm|direct\s+tax|indirect\s+tax|customs\s+duty|excise\s+duty|progressive\s+tax|disinvestment|balance\s+of\s+payments|current\s+account\s+deficit|subsidy)\b|ബജറ്റ്|ധനകാര്യ കമ്മീഷൻ|നികുതി|ജി\.എസ്\.ടി|ധനക്കമ്മി|റവന്യൂ കമ്മി", re.I)),
    ("economy-kerala-model-sectors", re.compile(r"\b(?:kerala\s+economy|kerala\s+model|remittance|gulf\s+migration|coir|cashew|rubber\s+board|spices\s+board|vizhinjam\s+port|k-rail|ksidc|kinfra|kerala\s+economic\s+review|human\s+development\s+index|hdi)\b|കേരള സമ്പദ്|കയർ|കശുവണ്ടി|റബ്ബർ|വിഴിഞ്ഞം|പ്രവാസി", re.I)),
    ("environment-biodiversity-kerala-parks", re.compile(r"\b(?:silent\s+valley|eravikulam|parambikulam|periyar\s+tiger|wayanad\s+wildlife|chinnar|thattekkad|kumarakom|agastyamala|nilgiri\s+biosphere|biosphere\s+reserve|national\s+park|tiger\s+reserve|wildlife\s+sanctuary|ramsar|wetland|mangrove|endemic|biodiversity|iucn|red\s+data\s+book|project\s+tiger|project\s+elephant|western\s+ghats\s+ecology|gadgil|kasturirangan)\b|സൈലന്റ് വാലി|ഇരവികുളം|പറമ്പിക്കുളം|റാംസർ|ജൈവവൈവിധ്യ|വന്യജീവി സങ്കേതം|കടുവ സംരക്ഷണ|ദേശീയോദ്യാനം|കണ്ടൽക്കാട്", re.I)),
    ("environment-climate-disaster-management", re.compile(r"\b(?:kyoto|paris\s+agreement|montreal\s+protocol|stockholm|rio\s+summit|unfccc|cop\d+|ozone\s+layer|greenhouse\s+gas|global\s+warming|albedo|arctic\s+sea\s+ice|carbon\s+footprint|acid\s+rain|eutrophication|biomagnification|ndma|sdma|disaster\s+management|landslide|cyclone|tsunami|drought|flood)\b|ഓസോൺ|ഹരിതഗൃഹ|ആഗോള താപനില|ദുരന്തനിവാരണ|വരൾച്ച|പ്രളയം|ഉരുൾപൊട്ടൽ|ഭൂചലനം", re.I)),
    ("science-tech-space-atomic-defence", re.compile(r"\b(?:isro|chandrayaan|aditya[- ]l1|gaganyaan|mangalyaan|pslv|gslv|lvm3|sslv|navic|vikram\s+sarabhai|vssc|satish\s+dhawan|drdo|agni\s+missile|brahmos|tejas|nuclear\s+reactor|atomic\s+energy|barc|kudankulam|tarapur|pokhran)\b|ചന്ദ്രയാൻ|ആദിത്യ|ഗഗൻയാൻ|ബഹിരാകാശ|ഐ\.എസ്\.ആർ\.ഒ|മിസൈൽ|ആണവ", re.I)),
    ("general-science-physics", re.compile(r"\b(?:newton|pascal|archimedes|bernoulli|ohm'?s\s+law|faraday|kirchhoff|coulomb|boyle|charles\s+law|refraction|reflection|diffraction|interference|total\s+internal\s+reflection|concave|convex|lens|mirror|wavelength|frequency|decibel|echo|ultrasonic|volt|ampere|watt|joule|tesla|magnet\w*|friction|kinetic\s+energy|potential\s+energy|momentum|inertia|hydraulic\s+brake|surface\s+tension|viscosity|buoyancy|temperature|celsius|fahrenheit|kelvin|bohr|hydrogen\s+atom|excited\s+state|radioactiv\w*|half[- ]life|density)\b|വേഗത|ബലം|പ്രകാശം|ശബ്ദം|പ്രതിധ്വനി|വൈദ്യുതി|ലെൻസ്|കണ്ണാടി|ഹൈഡ്രോളിക്|ഘർഷണ|ഗതികോർജ്ജം|പ്രവൃത്തി|ആറ്റം|ഉത്തേജകാവസ്ഥ|സാന്ദ്രത|താപനില|തരംഗദൈർഘ്യം", re.I)),
    ("general-science-chemistry", re.compile(r"\b(?:ph\s+value|acid|alkali|base|salt|alloy|polymer|bakelite|nylon|teflon|pvc|isotope|isobar|allotrope|periodic\s+table|atomic\s+number|mass\s+number|valency|noble\s+gas|halogen|lanthanide|brass|bronze|solder|stainless\s+steel|amalgam|ore|bauxite|hematite|galena|cinnabar|baking\s+soda|washing\s+soda|bleaching\s+powder|plaster\s+of\s+paris|gypsum|urea|methane|ethanol|methanol|chloroform|hydrocarbon|catalyst|electrolysis|galvanization)\b|ആസിഡ്|ആൽക്കലി|ലോഹം|ലോഹസങ്കരം|ആവർത്തനപ്പട്ടിക|രസതന്ത്രം|മൂലകം|മീഥെയ്ൻ|ഓക്സൈഡ്|കാർബൺ ഡൈ|ഐസോടോപ്പ്|പോളിമർ", re.I)),
    ("general-science-biology", re.compile(r"\b(?:vitamin|deficiency|scurvy|rickets|beriberi|pellagra|night\s+blindness|enzyme|hormone|insulin|adrenaline|thyroxine|pituitary|pancreas|liver|hepatic\s+portal|nephron|kidney|neuron|nerve\s+cell|synapse|brain|cerebellum|medulla|heart|hemoglobin|blood\s+group|plasma|platelet|photosynthesis|chlorophyll|xylem|phloem|mitochondria|ribosome|lysosome|chromosome|genetics|mendel|virus|bacteria|protozoa|fungus|malaria|quinine|dengue|leptospirosis|tuberculosis|cholera|typhoid|vaccine|antibiotic|myopia|hypermetropia|cataract|glaucoma|botany|zoology|fisheries|aquaculture|pisciculture|marine\s+fish|crustacean|mollusc|plankton|estuary|hatchery|broodstock|spawning|salinity|dissolved\s+oxygen|microorganism|pathogen|pasteuri[sz]ation|sterili[sz]ation|fermentation|mycotoxin|aflatoxin|preservative|adulteration|food\s+spoilage|haccp|carbohydrate|protein|lipid|fatty\s+acid|amino\s+acid|micronutrient|malnutrition|metabolism)\b|വിറ്റാമിൻ|ഹോർമോൺ|എൻസൈം|രക്തം|ഹൃദയം|കരൾ|ഹെപ്പാറ്റിക്|സിര|ധമനി|നാഡീ കോശം|കോശം|രോഗം|രോഗമുക്തി|ചികിത്സ|എലിപ്പനി|മലേറിയ|പ്രമേഹം|ഹ്രസ്വദൃഷ്ടി|ദീർഘദൃഷ്ടി|നേത്രരോഗ|പ്രകാശസംശ്ലേഷണം|സസ്യ|ജന്തു", re.I)),
    ("quant-percentage-profit-interest", re.compile(r"\b(?:percent\w*|%|profit|loss|cost\s+price|selling\s+price|marked\s+price|compound\s+interest|simple\s+interest|principal|rate\s+of\s+interest|discount|depreciation)\b|ശതമാനം|ലാഭം|നഷ്ടം|പലിശ|കൂട്ടുപലിശ|സാധാരണ പലിശ|വില്പനവില|വാങ്ങിയ വില", re.I)),
    ("quant-ratio-time-work-distance", re.compile(r"\b(?:ratio|proportion|average|mean|age\s+of|present\s+age|time\s+and\s+work|can\s+do\s+a\s+work|days?\s+to\s+complete|pipes?\s+and\s+cistern|speed|distance|train|boat\s+and\s+stream|upstream|downstream|km/h|m/s|partnership|mixture|alligation)\b|ശരാശരി|അംശബന്ധം|വയസ്സ്|വയസ്സുകളുടെ|ജോലി|ദിവസം കൊണ്ട്|വേഗത|ദൂരം|ട്രെയിൻ", re.I)),
    ("quant-mensuration-shortcuts", re.compile(r"\b(?:area\s+of|perimeter|circumference|volume\s+of|surface\s+area|cylinder|cone|sphere|hemisphere|cube|cuboid|triangle|equilateral|isosceles|pythagoras|circle|radius|diameter|rectangle|square\s+field|diagonal|trapezium|rhombus|parallelogram|polygon|trigonometry|sin\s|cos\s|tan\s)\b|വിസ്തീർണ്ണം|ചുറ്റളവ്|വ്യാപ്തം|ത്രികോണം|വൃത്തം|ചതുരം|സമചതുരം|വ്യാസം|ആരം|കോൺ|സിലിണ്ടർ|ഗോളം", re.I)),
    ("quant-number-system-simplification", re.compile(r"\b(?:hcf|lcm|gcd|square\s+root|cube\s+root|√|remainder|divisible\s+by|prime\s+number|composite\s+number|even\s+number|odd\s+number|natural\s+number|consecutive|fraction|reciprocal|decimal|simplify|evaluate|calculate|value\s+of\s+x|quadratic|arithmetic\s+progression|geometric\s+progression|logarithm|surds|indices|exponent)\b|ലാസാഗു|ഉസാഘ|ഭിന്നസംഖ്യ|വർഗ്ഗമൂലം|ഘനമൂലം|അഭാജ്യസംഖ്യ|ഇരട്ടസംഖ്യ|ഒറ്റസംഖ്യ|വ്യുൽക്രമം|തുടർച്ചയായ|വിലയെത്ര|പരസ്പരം മാറ്റുക", re.I)),
    ("reasoning-coding-blood-direction", re.compile(r"\b(?:coded\s+as|code\s+for|in\s+a\s+certain\s+code|blood\s+relation|father'?s|mother'?s|brother'?s|sister'?s|grandfather|maternal|paternal|facing\s+north|towards\s+east|towards\s+west|towards\s+south|turns?\s+right|turns?\s+left|direction\s+from\s+the\s+starting)\b|കോട്|കോഡ്|വടക്ക്|തെക്ക്|കിഴക്ക്|പടിഞ്ഞാറ്|രക്തബന്ധം|സഹോദരൻ|സഹോദരി|അമ്മാവൻ", re.I)),
    ("reasoning-clock-calendar-syllogism", re.compile(r"\b(?:calendar|leap\s+year|day\s+of\s+the\s+week|sunday|monday|tuesday|wednesday|thursday|friday|saturday|clock|angle\s+between|minute\s+hand|hour\s+hand|mirror\s+image\s+of\s+clock|syllogism|conclusions?\s+follow|venn\s+diagram|ranking|from\s+the\s+left|from\s+the\s+right|in\s+a\s+row|seating\s+arrangement)\b|കലണ്ടർ|ക്ലോക്ക്|മണിക്കൂർ സൂചി|മിനിറ്റ് സൂചി|കോണളവ്|അധിവർഷം|നിരയിൽ|ഇടത്തുനിന്ന്|വലത്തുനിന്ന്", re.I)),
    ("reasoning-series-analogy-odd-one", re.compile(r"\b(?:odd\s+one\s+out|next\s+number|missing\s+term|missing\s+number|number\s+series|letter\s+series|analogy|::|arrange\s+.*\s+logical\s+order|dictionary\s+order|water\s+image)\b|ഒറ്റയാൻ|ഒറ്റയാനെ|ശ്രേണി|സമാനബന്ധം|ശരിയായ ക്രമത്തിൽ", re.I)),
    ("general-gk-art-culture-sports", re.compile(r"\b(?:kathakali|mohiniyattam|koodiyattam|theyyam|ottanthullal|chakyar|bharatanatyam|kathak|odissi|kuchipudi|manipuri|sattriya|unesco\s+world\s+heritage|classical\s+language|classical\s+dance|carnatic|hindustani|olympic\w*|asian\s+games|commonwealth\s+games|fifa|world\s+cup|cricket|tennis|us\s+open|wimbledon|badminton|chess|athletic|arjuna\s+award|dronacharya|khel\s+ratna|sajan\s+prakash|sreeshankar|prannoy|eldhose|mercy\s+kuttan|library|catalogu?ing|dewey\s+decimal|colon\s+classification|ranganathan|issn|isbn|opac|bibliography|periodical|archive|museum|tourism|ecotourism|heritage\s+site|hospitality|journalism|press\s+council|mass\s+communication|public\s+relations|broadcasting|prasar\s+bharati)\b|കഥകളി|മോഹിനിയാട്ടം|കൂടിയാട്ടം|തെയ്യം|ഓട്ടൻതുള്ളൽ|അർജുന|ഒളിമ്പിക്|അത്‌ലറ്റിക്|അത്ലറ്റിക്|ടെന്നീസ്|ചെസ്സ്|ക്രിക്കറ്റ്|ഫുട്ബോൾ", re.I)),
    ("general-gk-world-history", re.compile(r"\b(?:french\s+revolution|russian\s+revolution|october\s+revolution|american\s+revolution|chinese\s+revolution|sun\s+yat[- ]sen|mao\s+zedong|industrial\s+revolution|renaissance\s+in\s+europe|humanism|united\s+nations|unesco|unicef|who\b|ilo\b|icj|security\s+council|world\s+war|league\s+of\s+nations|cold\s+war|magna\s+carta|treaty\s+of\s+versailles|nato|asean|saarc|eu\b|opec)\b|ഐക്യരാഷ്ട്രസഭ|ലോകമഹായുദ്ധം|ഫ്രഞ്ച് വിപ്ലവം|റഷ്യൻ വിപ്ലവം|ഒക്ടോബർ വിപ്ലവം|ചൈനീസ് വിപ്ലവം|സൺയാത്സെൻ|മാവോ", re.I)),
    ("current-affairs-kerala-monthly", re.compile(r"\b(?:kerala\s+jyothi|kerala\s+prabha|kerala\s+shri|kerala\s+state\s+film\s+award|kerala\s+budget\s+202[56]|keralam\s+act|wayanad\s+tunnel|silverline|vizhinjam\s+international)\b|കേരള ജ്യോതി|കേരള പ്രഭ|കേരള ശ്രീ|കേരള സംസ്ഥാന ചലച്ചിത്ര", re.I)),
    ("current-affairs-india-world-monthly", re.compile(r"(?<![-/])\b(?:2024|2025|2026)\b(?!\s*[-–/]\s*[mM])|\b(?:nobel\s+prize|padma\s+vibhushan|padma\s+bhushan|padma\s+shri|bharat\s+ratna|booker\s+prize|ramon\s+magsaysay|g20|g7|brics|sco\s+summit|quad\s+summit|pm\s+svanidhi|amrit\s+kaal|viksit\s+bharat|wmo\b|abiy\s+ahmed|rbi\s+mobile\s+app|rbidata)\b|നോബൽ|പത്മവിഭൂഷൺ|പത്മഭൂഷൺ|പത്മശ്രീ|ഭാരതരത്ന|ബ്രിക്സ്|ഉച്ചകോടി|പുരസ്കാരം", re.I)),
    ("tech-civil-surveying-materials", re.compile(r"\b(?:cement|portland|concrete|slump\s+test|water[- ]cement|brick|mortar|plastering|aggregate|timber|seasoning|bitumen|asphalt|surveying|chain\s+survey|compass\s+survey|theodolite|levelling|dumpy\s+level|benchmark|contour|plane\s+table|tacheometry|traversing|cantilever|simply\s+supported|bending\s+moment|shear\s+force|truss|footing|foundation|pile\s+foundation|retaining\s+wall|culvert|sewer|manhole|septic\s+tank|irrigation|canal|weir|spillway|hydrograph|darcy'?s\s+law|reynolds\s+number|venturimeter|pitot\s+tube|soil\s+mechanics|atterberg|permeability|compaction|proctor|autocad|is\s+456|is\s+800|rcc|prestressed|steel\s+section|town\s+planning|urban\s+planning|zoning|master\s+plan|floor\s+area\s+ratio|far\b|fsi\b|land\s+use|building\s+rules|kmbr|kpbr|setback|gis\b|remote\s+sensing|smart\s+city|housing\s+policy|traffic\s+engineering|highway|pavement|structural\s+analysis|reinforced\s+concrete)\b", re.I)),
    ("dept-kerala-service-rules", re.compile(r"\b(?:kerala\s+service\s+rules|ksr\b|earned\s+leave|half\s+pay\s+leave|commuted\s+leave|leave\s+not\s+due|maternity\s+leave|casual\s+leave|joining\s+time|subsistence\s+allowance|suspension|probation|lien\b|deputation|foreign\s+service|dcrg|family\s+pension|superannuation|travelling\s+allowance|daily\s+allowance|pay\s+fixation|increment)\b", re.I)),
    ("dept-kerala-treasury-financial-code", re.compile(r"\b(?:kerala\s+financial\s+code|kfc\b|kerala\s+treasury\s+code|ktc\b|kerala\s+budget\s+manual|kbm\b|treasury\s+bill|voucher|contingency\s+fund|consolidated\s+fund|public\s+account|re[- ]appropriation|lapsing\s+of\s+grant|drawing\s+and\s+disbursing|ddo\b|store\s+purchase|tender|emd\b|security\s+deposit|accounting|balance\s+sheet|trial\s+balance|ledger|journal\s+entry|double\s+entry|accrual|cost\s+accounting|working\s+capital|cash\s+flow|auditing|internal\s+audit|goodwill|amorti[sz]ation|dividend|debenture|share\s+capital|break[- ]even|marginal\s+cost|overhead|inventory\s+valuation|fifo|lifo|bank\s+reconciliation|petty\s+cash|book[- ]keeping|accounting\s+standard|ind\s+as|gaap|liquidity\s+ratio|solvency)\b", re.I)),
    ("teaching-educational-psychology", re.compile(r"\b(?:piaget|vygotsky|kohlberg|erikson|skinner|pavlov|thorndike|bandura|maslow|gardner|multiple\s+intelligences|cognitive\s+development|zone\s+of\s+proximal|operant\s+conditioning|classical\s+conditioning|constructivism|intelligence\s+quotient|adolescence|motivation|scaffolding|learning\s+disabilit\w*)\b|പിയാഷെ|വൈഗോട്ട്സ്കി|മനഃശാസ്ത്രം", re.I)),
    ("teaching-methods-evaluation", re.compile(r"\b(?:bloom'?s\s+taxonomy|formative\s+assessment|summative\s+assessment|cce\b|continuous\s+and\s+comprehensive|micro[- ]teaching|lesson\s+plan|pedagog\w*|heuristic\s+method|project\s+method|inductive\s+method|deductive\s+method|diagnostic\s+test|remedial\s+teaching|rubric|curriculum\w*|classroom|educational\s+technology|language\s+acquisition|phonetics|linguistics|literature\s+criticism|physical\s+education|kinesiology|sports\s+training|assessment|syllabus)\b|പാഠ്യപദ്ധതി|മൂല്യനിർണ്ണയം|ബോധനശാസ്ത്രം", re.I)),
    ("teaching-inclusive-education-policies", re.compile(r"\b(?:inclusive\s+education|rte\s+act|right\s+to\s+education|nep\s+2020|national\s+education\s+policy|kothari\s+commission|mudaliar|radhakrishnan|ncf\s+2005|kcf\b|sarva\s+shiksha|samagra\s+shiksha|dyslexia|dysgraphia|dyscalculia|autism|adhd|rpwd\s+act|braille)\b|ഉൾച്ചേർക്കൽ വിദ്യാഭ്യാസം|വിദ്യാഭ്യാസ അവകാശ", re.I)),
]


def _normalize_key_token(token: str) -> str:
    up = token.strip().upper()
    if up in {"X", "*", "DELETED", "CANCELLED"}:
        return "CANCELLED"
    if up in {"A", "B", "C", "D"}:
        return up
    raise ValueError(f"Unsupported key token: {token!r}")


def _parse_indian_date_to_iso(raw: str, fallback_iso: str) -> str:
    m = re.search(r"(\d{1,2})[-/]([A-Za-z]{3})[-/](\d{4})", raw)
    if not m:
        return fallback_iso
    day = int(m.group(1))
    mon = MONTH_MAP.get(m.group(2).lower())
    year = int(m.group(3))
    if not mon:
        return fallback_iso
    return date(year, mon, day).isoformat()


def parse_answer_key_text(text: str, default_date: str = "2026-01-01") -> dict[str, object]:
    """Parse KPSC provisional or final answer key layout table into metadata + 1..N series dict."""
    code_m = re.search(r"Question Paper Code:\s*([^\r\n]+)", text, re.I)
    cat_m = re.search(r"Category Code:\s*([^\r\n]+)", text, re.I)
    date_m = re.search(r"Date Of Test:\s*([^\r\n]+)", text, re.I)
    med_m = re.search(r"Question Paper Medium:\s*([^\r\n]+)", text, re.I)

    answers: dict[int, dict[str, str]] = {}
    for ln in text.splitlines():
        for m in KEY_ROW_RE.finditer(ln):
            qno = int(m.group(1))
            if 1 <= qno <= 200:
                answers[qno] = {
                    "A": _normalize_key_token(m.group(2)),
                    "B": _normalize_key_token(m.group(3)),
                    "C": _normalize_key_token(m.group(4)),
                    "D": _normalize_key_token(m.group(5)),
                }

    cats = re.findall(r"\d{1,4}/\d{4}", cat_m.group(1)) if cat_m else []
    exam_date = _parse_indian_date_to_iso(date_m.group(1), default_date) if date_m else default_date
    return {
        "question_paper_code": code_m.group(1).strip() if code_m else "",
        "category_numbers": list(dict.fromkeys(cats)),
        "exam_date": exam_date,
        "medium_label": med_m.group(1).strip() if med_m else "",
        "answers": answers,
    }


def reconcile_keys(
    provisional_answers: dict[int, dict[str, str]],
    final_answers: dict[int, dict[str, str]],
    series: str = "A",
) -> list[dict[str, object]]:
    """Reconcile provisional vs. final KPSC answer keys strictly on `final_answer` authority."""
    total = max(max(final_answers.keys(), default=0), max(provisional_answers.keys(), default=0))
    reconciled: list[dict[str, object]] = []
    for qno in range(1, total + 1):
        prov_row = provisional_answers.get(qno, {})
        fin_row = final_answers.get(qno, {})
        prov_raw = prov_row.get(series)
        prov_ans = None if prov_raw in (None, "CANCELLED") else prov_raw
        final_ans = fin_row.get(series)
        if not final_ans:
            raise ValueError(f"Missing final key for Q{qno} series {series}")

        if final_ans == "CANCELLED":
            key_status = "cancelled"
            note = (
                f"Cancelled in final KPSC key (provisional Series {series} was {prov_raw or 'N/A'})."
            )
        elif prov_ans is not None and prov_ans != final_ans:
            key_status = "changed"
            note = f"Revised in final KPSC key from provisional {prov_ans} to final {final_ans}."
        else:
            key_status = "unchanged"
            note = None

        reconciled.append(
            {
                "qno": qno,
                "provisional_answer": prov_ans,
                "final_answer": final_ans,
                "key_status": key_status,
                "key_change_note": note,
            }
        )
    return reconciled


def _page_has_legacy_font(pdffonts_bin: str, pdf_path: Path, page_no: int) -> bool:
    res = subprocess.run(
        [pdffonts_bin, "-f", str(page_no), "-l", str(page_no), str(pdf_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if res.returncode != 0:
        return True
    for line in res.stdout.splitlines()[2:]:
        cols = line.split()
        if not cols:
            continue
        raw_name = cols[0]
        clean_name = raw_name.split("+", 1)[1] if "+" in raw_name else raw_name
        if LEGACY_FONT_PATTERNS.search(clean_name):
            return True
    return False


def _ocr_single_page(args: tuple[int, str, str] | tuple[int, str, str, str]) -> tuple[int, str, float]:
    if len(args) == 4:
        page_no, png_path, tesseract_bin, psm = args
    else:
        page_no, png_path, tesseract_bin = args
        psm = "6"
    ocr_env = {**os.environ, "OMP_THREAD_LIMIT": "1"}
    res = subprocess.run(
        [tesseract_bin, png_path, "stdout", "-l", "mal+eng", "--psm", psm, "tsv"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=ocr_env,
        check=True,
    )
    txt, conf = reconstruct_text_and_confidence_from_tsv(res.stdout)
    return page_no, txt, conf


def _mean_alpha_word_len(text: str) -> float:
    words = re.findall(r"[A-Za-z]+", text)
    if len(words) < 6:
        return 4.0
    return sum(len(w) for w in words) / len(words)


def _page_needs_ocr(pdffonts_bin: str, pdf_path: Path, pno: int, raw_txt: str) -> bool:
    if _page_has_legacy_font(pdffonts_bin, pdf_path, pno):
        return True
    if detect_cmap_corruption(raw_txt)[2]:
        return True
    if re.search(r"[\uE000-\uF8FF]", raw_txt):
        return True
    clean = normalize_malayalam_text(raw_txt).strip()
    if len(re.sub(r"\s+", "", clean)) < 30:
        return True
    mal_chars = len(re.findall(r"[\u0D00-\u0D7F]", clean))
    if mal_chars == 0 and _mean_alpha_word_len(clean) < 3.1:
        return True
    return False


def extract_paper_pages_hybrid(
    pdf_path: Path,
    first_page: int,
    last_page: int,
    *,
    force_ocr_pages: set[int] | None = None,
    force_digital_pages: set[int] | None = None,
    target_pages: set[int] | None = None,
    dpi: int = 200,
    psm: str = "6",
) -> list[dict[str, object]]:
    """Extract question pages via digital pdftotext OR per-page Tesseract when legacy fonts/PUA are present."""
    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    pdftoppm_bin = shutil.which("pdftoppm")
    pdffonts_bin = shutil.which("pdffonts")
    tesseract_bin = shutil.which("tesseract")
    if not pdftotext_bin or not pdftoppm_bin or not pdffonts_bin or not tesseract_bin:
        raise RuntimeError("Poppler (pdftotext/pdftoppm/pdffonts) and Tesseract binaries must be on PATH.")

    digital_pages: dict[int, dict[str, object]] = {}
    ocr_needed_pages: list[int] = []
    scan_pages = sorted(target_pages) if target_pages is not None else list(range(first_page, last_page + 1))

    for pno in scan_pages:
        if force_ocr_pages and pno in force_ocr_pages:
            ocr_needed_pages.append(pno)
            continue
        raw_txt = subprocess.run(
            [pdftotext_bin, "-layout", "-enc", "UTF-8", "-f", str(pno), "-l", str(pno), str(pdf_path), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        ).stdout
        if force_digital_pages and pno in force_digital_pages:
            stripped = re.sub(r"[\uE000-\uF8FF]+", "", raw_txt)
            # Collapse wide alignment runs of spaces inserted by -layout to single spaces per line
            clean_lines = [re.sub(r"[ \t]{2,}", "  ", ln).rstrip() for ln in normalize_malayalam_text(stripped).splitlines()]
            clean = "\n".join(clean_lines).strip()
            digital_pages[pno] = {
                "page_no": pno,
                "text": clean,
                "method": "pdf_text",
                "confidence": 1.0,
            }
            continue
        if not _page_needs_ocr(pdffonts_bin, pdf_path, pno, raw_txt):
            clean_lines = [re.sub(r"[ \t]{2,}", "  ", ln).rstrip() for ln in normalize_malayalam_text(raw_txt).splitlines()]
            clean = "\n".join(clean_lines).strip()
            digital_pages[pno] = {
                "page_no": pno,
                "text": clean,
                "method": "pdf_text",
                "confidence": 1.0,
            }
        else:
            ocr_needed_pages.append(pno)

    if ocr_needed_pages:
        print(
            f"  OCR --psm {psm} ({dpi} DPI) on {len(ocr_needed_pages)} page(s) of {pdf_path.name} ({ocr_needed_pages[0]}..{ocr_needed_pages[-1]})...",
            flush=True,
        )
        with tempfile.TemporaryDirectory(prefix="kpsc-paper-ocr-") as tmp:
            tmp_dir = Path(tmp)
            tasks: list[tuple[int, str, str, str]] = []
            prefix = tmp_dir / "pg"
            subprocess.run(
                [
                    pdftoppm_bin,
                    "-png",
                    "-r",
                    str(dpi),
                    "-f",
                    str(ocr_needed_pages[0]),
                    "-l",
                    str(ocr_needed_pages[-1]),
                    str(pdf_path),
                    str(prefix),
                ],
                check=True,
                capture_output=True,
            )
            needed_set = set(ocr_needed_pages)
            for png in sorted(tmp_dir.glob("pg-*.png")):
                pnum = int(png.stem.split("-")[-1])
                if pnum in needed_set:
                    tasks.append((pnum, str(png), tesseract_bin, psm))
            workers = min(4, max(1, os.cpu_count() or 2))
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
                for pnum, txt, conf in pool.map(_ocr_single_page, tasks):
                    digital_pages[pnum] = {
                        "page_no": pnum,
                        "text": txt,
                        "method": "ocr_tesseract",
                        "confidence": conf,
                    }

    return [digital_pages[pno] for pno in scan_pages if pno in digital_pages]


STRICT_OPT_TOKEN_RE = re.compile(r"(?<!\S)(?:\(([A-Da-d])\)|([A-Da-d])\))(?=\s|$)")

OPT_TOKEN_RE = re.compile(
    r"(?<!\S)(?:\(([^()\s]{1,3})\)(?=\s|$|[\u0D00-\u0D7F0-9])|\(([0A-Da-dകമ])(?=\s)|([ABCDabcd8012349യമക൫൬ധ©@]|58|18|13|10|11|൯൫|൮൬|0൬)\)(?=\s|$|[\u0D00-\u0D7F0-9]))"
)
OPT_LINE_RE = re.compile(
    r"(?<!\S)(?:\([ABCDabcd0123489കമധ]\)|\(?[ABCDabcd8012349യമക൫൬ധ©@]|58|18|13|10|11|൯൫|൮൬|0൬)\)(?=\s|$|[\u0D00-\u0D7F0-9])"
)

ALLOWED_FOR = {
    "A": {"A", "2", "4", "ക", "മ", "a", "4.", "AA", "IA", "A.", "6", "൫"},
    "B": {"B", "8", "18", "58", "3", "b", "B.", "IB", "13", "RB", "൫", "൯൫", "1"},
    "C": {"C", "0", "൦", "©", "ല്‍", "ൽ", "ര", "യ", "c", "C.", "Cc", "CC", "O", "G", "e", "൬", "2", "9", "ധ"},
    "D": {"D", "0", "2", "9", "10", "11", "O", "d", "D.", "ID", "I)", "o", "യ", "൯൫", "൬", "൮൬", "0൬", "@", "ധ"},
}


def _clean_page_lines(raw_text: str, paper_code: str) -> list[str]:
    cleaned: list[str] = []
    code_prefix = re.split(r"[-/]", paper_code)[0].strip() if paper_code else ""
    for line in raw_text.splitlines():
        no_pua = re.sub(r"[\uE000-\uF8FF]+", "", line)
        s = normalize_malayalam_text(no_pua).strip()
        s = re.sub(r"^[»•*>~\-]+\s*", "", s).strip()
        if not s:
            continue
        low = s.lower()
        if "space for rough work" in low or "do not write" in low or "[p.t.o.]" in low:
            continue
        if s in {"A", "B", "C", "D"}:
            continue
        if re.fullmatch(r"-\s*\d{1,3}\s*-", s) or re.fullmatch(r"\d{1,3}", s):
            if int(re.sub(r"\D", "", s)) <= 45:
                continue
        if code_prefix and (low.startswith(code_prefix.lower()) and len(s) < 20):
            continue
        if re.fullmatch(r"(?:\d{1,2}\s*[|I]?\s*)?\d{1,3}[/-](?:20)?(?:1[4-9]|2[0-6])\s*[-–/]?\s*[A-Za-z]?(?:\s*[|I]?\s*\d{1,2})?", s):
            continue
        s = re.sub(r"\s+\d{1,2}\s*[|I]\s*\d{1,3}[/-](?:20)?(?:1[4-9]|2[0-6])[-A-Z]*\s*$", "", s)
        cleaned.append(s)
    return cleaned


def _split_stem_and_options(
    block_lines: list[str],
    *,
    strict_ascii: bool = False,
) -> tuple[str, dict[str, str]]:
    joined = "\n".join(block_lines)
    token_re = STRICT_OPT_TOKEN_RE if strict_ascii else OPT_TOKEN_RE
    raw_matches = list(token_re.finditer(joined))
    if not raw_matches:
        return " ".join(joined.split()).strip(), {}

    best_seq: list[tuple[str, re.Match[str]]] = []
    best_score = (-1, -1, -1, -1)

    def tok_of(m: re.Match[str]) -> str:
        if strict_ascii:
            return (m.group(1) or m.group(2) or "").upper()
        return m.group(1) or m.group(2) or m.group(3) or ""

    for expected in (["A", "B", "C", "D"], ["A", "C", "B", "D"]):
        for start_idx in range(len(raw_matches)):
            tok0 = tok_of(raw_matches[start_idx])
            if tok0 not in ({"A"} if strict_ascii else ALLOWED_FOR["A"]):
                continue
            seq: list[tuple[str, re.Match[str]]] = [("A", raw_matches[start_idx])]
            pos = 1
            for m in raw_matches[start_idx + 1 :]:
                if pos >= 4:
                    break
                tok = tok_of(m)
                allowed = {expected[pos]} if strict_ascii else ALLOWED_FOR[expected[pos]]
                if tok in allowed:
                    seq.append((expected[pos], m))
                    pos += 1
            if len(seq) >= 2:
                strict_cnt = sum(1 for lbl, m in seq if tok_of(m) == lbl)
                has_ocr_glyph = any(
                    tok_of(m) not in {"1", "2", "3", "4", "i", "ii"} for _, m in seq
                )
                is_alpha_start = tok0 in {"A", "a", "ക", "മ"}
                if (len(seq) == 4 and (strict_cnt >= 1 or has_ocr_glyph)) or (len(seq) < 4 and strict_cnt >= 2):
                    score = (len(seq), strict_cnt, 1 if is_alpha_start else 0, raw_matches[start_idx].start())
                    if score > best_score:
                        best_score = score
                        best_seq = seq

    if len(best_seq) < 2:
        strict_seq = [tok_of(m).upper() for m in raw_matches]
        if "A" in strict_seq and len(raw_matches) >= 2:
            best_seq = [
                (tok_of(m).upper(), m)
                for m in raw_matches[:4]
                if tok_of(m).upper() in {"A", "B", "C", "D"}
            ]
        if len(best_seq) < 2:
            return " ".join(joined.split()).strip(), {}

    stem = joined[: best_seq[0][1].start()].strip()
    options: dict[str, str] = {}
    for i, (key, m) in enumerate(best_seq):
        end = best_seq[i + 1][1].start() if i + 1 < len(best_seq) else len(joined)
        val = " ".join(joined[m.end() : end].split()).strip()
        if val and key not in options:
            options[key] = val

    if not strict_ascii:
        if "A" in options and "B" in options and "D" in options and "C" not in options:
            split_c = re.split(r"\s+(?:ര|©|0)\)?\s+", options["B"], maxsplit=1)
            if len(split_c) == 2 and split_c[0].strip() and split_c[1].strip():
                options["B"] = split_c[0].strip()
                options["C"] = split_c[1].strip()
        if "A" in options and "B" in options and "C" in options and "D" not in options:
            split_d = re.split(r"\s+(?:യ|൬|൮൬|0൬|@)\)?\s+", options["C"], maxsplit=1)
            if len(split_d) == 2 and split_d[0].strip() and split_d[1].strip():
                options["C"] = split_d[0].strip()
                options["D"] = split_d[1].strip()

    if "D" in options:
        options["D"] = re.sub(r"\s+\d{1,2}\s*-\s*A$", "", options["D"]).strip()

    return " ".join(stem.split()).strip(), options


def parse_numbered_questions(
    page_records: list[dict[str, object]],
    paper_code: str,
    expected_count: int = 100,
    *,
    strict_ascii: bool = False,
) -> dict[int, dict[str, object]]:
    """Parse numbered questions 1..expected_count monotonically, keeping sub-statements inside stems."""
    parsed: dict[int, dict[str, object]] = {}
    current_qno: int | None = None
    current_lines: list[str] = []
    current_confs: list[float] = []
    highest_seen = 0

    def flush_current() -> None:
        if current_qno is None:
            return
        stem, opts = _split_stem_and_options(current_lines, strict_ascii=strict_ascii)
        mean_conf = sum(current_confs) / len(current_confs) if current_confs else 0.5
        parsed[current_qno] = {
            "qno": current_qno,
            "stem_raw": stem,
            "options_raw": opts,
            "confidence": round(mean_conf, 4),
        }

    all_lines: list[tuple[str, float]] = []
    for rec in page_records:
        page_conf = float(rec.get("confidence") or 0.0)
        for ln in _clean_page_lines(str(rec.get("text") or ""), paper_code):
            all_lines.append((ln, page_conf))

    def next_reasonable_qno(start_idx: int, min_val: int, max_delta: int = 8) -> int | None:
        for future_ln, _ in all_lines[start_idx + 1 : start_idx + 60]:
            fm = re.match(r"^(\d{1,3})\s*[.,]\s*", future_ln)
            if fm:
                fc = int(fm.group(1))
                if min_val < fc <= expected_count and fc - min_val <= max_delta:
                    return fc
        return None

    for idx, (ln, page_conf) in enumerate(all_lines):
        # Question stems end their number with '.' or ',', whereas ')' marks OCR option bullets like '18)'
        m = re.match(r"^(\d{1,3})\s*[.,]\s*(.*)$", ln)
        if m:
            cand_no = int(m.group(1))
            rest = m.group(2).strip()
            already_has_options = current_qno is None or any(
                OPT_LINE_RE.search(prev_ln) for prev_ln in current_lines
            )
            # Standard KPSC bilingual booklets place Q81..Q90 in English-only, then resume Malayalam at Q91
            is_regional_jump = 70 <= highest_seen < cand_no <= expected_count and cand_no == 91
            if (
                not is_regional_jump
                and (cand_no > highest_seen + 3 or cand_no <= highest_seen or cand_no > expected_count)
                and already_has_options
                and highest_seen >= 1
            ):
                nxt = next_reasonable_qno(idx, highest_seen + 1, max_delta=8)
                same_ones = cand_no % 10 == (highest_seen + 1) % 10
                if (nxt is not None or same_ones) and (len(rest) >= 8 or re.search(r"[?։:ം്ന]|\u0D00", ln)):
                    cand_no = highest_seen + 1
            if (highest_seen < cand_no <= highest_seen + 3 or is_regional_jump) and cand_no <= expected_count:
                if already_has_options:
                    flush_current()
                    current_qno = cand_no
                    highest_seen = cand_no
                    current_lines = [rest] if rest else []
                    current_confs = [page_conf]
                    continue
        if current_qno is not None:
            current_lines.append(ln)
            current_confs.append(page_conf)

    flush_current()
    return parsed


def _to_optional_bilingual(text: str, fallback: str) -> dict[str, str]:
    clean = normalize_malayalam_text(" ".join(text.split())).strip()
    if not clean:
        return {"en": fallback}
    mal_chars = len(re.findall(r"[\u0D00-\u0D7F]", clean))
    lat_chars = len(re.findall(r"[A-Za-z]", clean))
    if mal_chars >= 2 and mal_chars >= lat_chars * 0.25:
        return {"ml": clean}
    return {"en": clean}


def tag_question_topics(text: str, valid_topic_ids: set[str], paper_id: str = "") -> list[str]:
    """Deterministically map a bilingual question stem+options to valid module topic_ids by match strength."""
    cleaned = re.sub(r"^\s*\[[^\]]{3,120}\]\s*", "", text)
    norm_txt = normalize_malayalam_text(cleaned)
    scored: list[tuple[int, int, str]] = []
    for idx, (topic_id, pattern) in enumerate(TOPIC_RULES):
        if topic_id not in valid_topic_ids:
            continue
        hits = {m.group(0).lower() for m in pattern.finditer(norm_txt)}
        if hits:
            scored.append((len(hits), -idx, topic_id))
    scored.sort(reverse=True)
    matched = [tid for _cnt, _ord, tid in scored[:2]]
    if not matched:
        low_pid = paper_id.lower()
        if len(re.findall(r"[\u0D00-\u0D7F]", norm_txt)) >= 12:
            fallback = "malayalam-vocabulary-proverbs"
        elif re.search(
            r"\b(?:fill\s+in|sentence|verb|noun|pronoun|tense|meaning|blank|choose\s+the\s+correct\s+(?:word|option|answer)|reframed|would\s+have|if\s+you)\b",
            norm_txt,
            re.I,
        ):
            fallback = "english-grammar-tenses-voice"
        elif any(k in low_pid for k in ("accountant", "cashier", "finance", "accounts")):
            fallback = "dept-kerala-treasury-financial-code"
        elif any(k in low_pid for k in ("cooperative", "kerala-bank", "kscb")):
            fallback = "economy-planning-niti-banking"
        elif any(k in low_pid for k in ("legal-", "probation-", "welfare-", "district-executive")):
            fallback = "constitution-key-acts-rti-rights-cyber"
        elif any(k in low_pid for k in ("civil", "overseer", "draftsman", "town-planner")):
            fallback = "tech-civil-surveying-materials"
        elif any(k in low_pid for k in ("fisheries", "food-safety")):
            fallback = "general-science-biology"
        elif any(k in low_pid for k in ("librarian", "tourist", "information-officer")):
            fallback = "general-gk-art-culture-sports"
        elif any(k in low_pid for k in ("hst-", "hsst-", "lp-school", "up-school", "pre-primary", "physical-education")):
            fallback = "teaching-methods-evaluation"
        elif any(k in low_pid for k in ("system-analyst", "computer-operator", "dba", "lecturer-it", "-ict-")):
            fallback = "science-tech-ict-biotech"
        elif any(k in low_pid for k in ("agri", "farm-", "field-assistant", "livestock", "soil-survey")):
            fallback = "indian-geography-agriculture-minerals"
        elif any(k in low_pid for k in ("health-inspector", "microbiologist", "biochemist", "scientific-officer", "lab-assistant", "laboratory-", "pharmacist")):
            fallback = "general-science-biology"
        elif "secretary-lsgi" in low_pid:
            fallback = "lsg-kerala-panchayati-raj-act"
        elif any(k in low_pid for k in ("supervisor-icds", "matron-")):
            fallback = "kerala-schemes-welfare-missions"
        elif any(k in low_pid for k in ("surveyor", "survey-", "geophysicist", "assistant-engineer")):
            fallback = "tech-civil-surveying-materials"
        elif any(k in low_pid for k in ("reporter-", "stenographer", "front-office", "superintendent-commercial")):
            fallback = "english-grammar-tenses-voice"
        elif "technical-" in low_pid:
            fallback = "technical-optional-index-overview"
        else:
            fallback = "general-gk-world-history"
        if fallback in valid_topic_ids:
            matched.append(fallback)
        else:
            matched.append(sorted(valid_topic_ids)[0])
    return matched


def _sanitize_fts_tokens(text: str) -> list[str]:
    norm = normalize_for_search_index(text)
    tokens: list[str] = []
    for tok in re.findall(r"[\w\u0D00-\u0D7F]+", norm):
        if len(tok) >= 4 and tok.lower() not in STOPWORDS and not tok.isdigit():
            tokens.append(tok)
    return list(dict.fromkeys(tokens))[:8]


def match_question_to_textbook(
    fts_conn: sqlite3.Connection | None,
    textbooks_by_id: dict[str, dict[str, object]],
    stem_text: str,
    answer_text: str,
) -> tuple[list[dict[str, object]], bool, str | None]:
    """Match a question + final answer against SCERT FTS5 pages and validate bounds."""
    if fts_conn is None:
        return [], False, None
    tokens = _sanitize_fts_tokens(f"{stem_text} {answer_text}")
    if len(tokens) < 3:
        return [], False, None

    fts_query = " OR ".join(f'"{t}"' for t in tokens[:6])
    try:
        rows = fts_conn.execute(
            """
            SELECT textbook_id, page_no, text_nfc, bm25(textbook_pages_fts) AS rank_score
            FROM textbook_pages_fts
            WHERE textbook_pages_fts MATCH ?
            ORDER BY rank_score
            LIMIT 3
            """,
            (fts_query,),
        ).fetchall()
    except sqlite3.Error:
        return [], False, None

    token_set = set(t.lower() for t in tokens)
    for tb_id, page_no, page_text, _rank in rows:
        tb_doc = textbooks_by_id.get(str(tb_id))
        if not tb_doc:
            continue
        pno = int(page_no)
        total_pages = int(tb_doc.get("total_pages") or 0)
        if pno < 1 or (total_pages and pno > total_pages):
            continue
        matched_ch = next(
            (ch for ch in tb_doc.get("chapters", []) if int(ch["page_start"]) <= pno <= int(ch["page_end"])),
            None,
        )
        if not matched_ch:
            continue

        page_norm = normalize_for_search_index(str(page_text))
        hits = sum(1 for tok in token_set if tok in page_norm)
        coverage = hits / max(1, len(token_set))
        if hits >= 3 and coverage >= 0.40:
            excerpt = " ".join(str(page_text).split())[:190]
            ref = {
                "textbook_id": str(tb_id),
                "chapter_no": int(matched_ch["chapter_no"]),
                "page_from": pno,
                "page_to": pno,
            }
            return [ref], True, excerpt
    return [], False, None


def _question_tokens_for_grouping(q: dict[str, object]) -> set[str]:
    stem_obj = q.get("stem") or {}
    raw_stem = str(stem_obj.get("ml") or stem_obj.get("en") or "")
    # Strip archive provenance prefix "[174/2025 · Kerala PSC Exam]" and stray leading qnos
    stem_txt = re.sub(r"^\s*\[[^\]]{3,120}\]\s*", "", raw_stem)
    stem_txt = re.sub(r"^\s*(?:questions?\s+)?\d{1,3}[.):]?\s*", "", stem_txt, flags=re.I)
    opts = q.get("options") or {}
    opt_txts = " ".join(str(v.get("ml") or v.get("en") or "") for v in opts.values() if isinstance(v, dict))
    norm = normalize_for_search_index(f"{stem_txt} {opt_txts}")
    return {
        tok
        for tok in re.findall(r"[\w\u0D00-\u0D7F]+", norm)
        if len(tok) >= 3 and tok.lower() not in STOPWORDS
    }


def assign_canonical_groups(papers: list[dict[str, object]], threshold: float = 0.65) -> int:
    """Assign deterministic `canonical_group_id` (`cg-...`) linking repeated questions across papers."""
    entries: list[tuple[dict[str, object], set[str]]] = []
    for paper in papers:
        for q in paper.get("questions", []):  # type: ignore[union-attr]
            entries.append((q, _question_tokens_for_grouping(q)))

    assigned_groups: list[tuple[str, set[str]]] = []
    token_to_groups: dict[str, set[int]] = {}
    repeated_group_ids: set[str] = set()

    for q, toks in entries:
        stem_obj = q.get("stem") or {}
        stem_txt = str(stem_obj.get("ml") or stem_obj.get("en") or "")
        is_placeholder = "[OCR pending" in stem_txt or len(toks) < 4
        best_gid: str | None = None
        best_sim = 0.0
        if not is_placeholder:
            cand_hits: dict[int, int] = {}
            for tok in toks:
                for g_idx in token_to_groups.get(tok, ()):
                    cand_hits[g_idx] = cand_hits.get(g_idx, 0) + 1
            for g_idx, hit_cnt in cand_hits.items():
                if hit_cnt < 2:
                    continue
                gid, g_toks = assigned_groups[g_idx]
                union = len(toks) + len(g_toks) - hit_cnt
                sim = hit_cnt / union if union else 0.0
                if sim >= threshold and sim > best_sim:
                    best_sim = sim
                    best_gid = gid

        if best_gid is not None:
            q["canonical_group_id"] = best_gid
            repeated_group_ids.add(best_gid)
        else:
            raw_sig = f"{q.get('question_id')}:{stem_txt}"
            digest = hashlib.sha256(raw_sig.encode("utf-8")).hexdigest()[:10]
            gid = f"cg-{digest}"
            q["canonical_group_id"] = gid
            if not is_placeholder:
                g_idx = len(assigned_groups)
                assigned_groups.append((gid, toks))
                for tok in toks:
                    token_to_groups.setdefault(tok, set()).add(g_idx)

    return len(repeated_group_ids)


def _load_valid_topics(repo_root: Path) -> set[str]:
    topic_ids: set[str] = set()
    for mod_file in (repo_root / "content" / "modules").rglob("*.json"):
        mod = json.loads(mod_file.read_text(encoding="utf-8"))
        for topic in mod.get("topics", []):
            if topic.get("topic_id"):
                topic_ids.add(str(topic["topic_id"]))
    return topic_ids


def _load_textbooks_map(repo_root: Path) -> dict[str, dict[str, object]]:
    tb_map: dict[str, dict[str, object]] = {}
    for tb_file in (repo_root / "content" / "textbooks").glob("*.json"):
        doc = json.loads(tb_file.read_text(encoding="utf-8"))
        tb_map[str(doc["textbook_id"])] = doc
    return tb_map


def _emit_review_queues(repo_root: Path, paper: dict[str, object]) -> dict[str, int]:
    review_dir = repo_root / "content" / "queues" / "review"
    review_dir.mkdir(parents=True, exist_ok=True)
    paper_id = str(paper["paper_id"])
    questions: list[dict[str, object]] = list(paper["questions"])  # type: ignore[arg-type]

    key_diffs = [
        {
            "question_id": q["question_id"],
            "qno_series_a": (q["number_by_series"] or {}).get("A"),  # type: ignore[index]
            "provisional_answer": q.get("provisional_answer"),
            "final_answer": q["final_answer"],
            "key_status": q["key_status"],
            "note": q.get("key_change_note") or "",
        }
        for q in questions
        if q["key_status"] in {"changed", "cancelled"}
    ]
    kd_path = review_dir / f"paper-keydiff-{paper_id}.json"
    if key_diffs:
        item = {
            "item_id": f"rev-keydiff-{paper_id}",
            "queue_type": "key_mismatch",
            "entity_type": "question",
            "entity_id": paper_id,
            "status": "open",
            "reason": (
                f"{len(key_diffs)} provisional vs. final answer-key difference(s) "
                f"detected in {paper['question_paper_code']} ({paper_id})."
            ),
            "details": {"paper_id": paper_id, "diffs": key_diffs},
            "created_at": f"{date.today().isoformat()}T00:00:00Z",
        }
        kd_path.write_text(json.dumps(item, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    flagged = [
        {
            "question_id": q["question_id"],
            "qno_series_a": (q["number_by_series"] or {}).get("A"),  # type: ignore[index]
            "parse_confidence": q["parse_confidence"],
            "stem_preview": str((q["stem"] or {}).get("ml") or (q["stem"] or {}).get("en") or "")[:90],
        }
        for q in questions
        if q["review_status"] == "flagged" or float(q["parse_confidence"]) < 0.80
    ]
    parse_path = review_dir / f"paper-parse-{paper_id}.json"
    if flagged:
        item = {
            "item_id": f"rev-parse-{paper_id}",
            "queue_type": "low_confidence_parse",
            "entity_type": "question",
            "entity_id": paper_id,
            "status": "open",
            "reason": (
                f"{len(flagged)} parsed question(s) in {paper_id} have parse_confidence < 0.80 "
                f"or incomplete option boundaries requiring reviewer verification."
            ),
            "details": {
                "paper_id": paper_id,
                "flagged_count": len(flagged),
                "flagged_sample": flagged[:25],
            },
            "created_at": f"{date.today().isoformat()}T00:00:00Z",
        }
        parse_path.write_text(json.dumps(item, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    elif parse_path.exists():
        parse_path.unlink()

    return {"key_diffs": len(key_diffs), "flagged_parse": len(flagged)}


def _merge_bilingual_field(en_text: str, ml_text: str, fallback: str) -> dict[str, str]:
    out: dict[str, str] = {}
    en_clean = normalize_malayalam_text(" ".join(en_text.split())).strip()
    ml_clean = normalize_malayalam_text(" ".join(ml_text.split())).strip()
    if en_clean:
        out["en"] = en_clean
    if ml_clean and (len(re.findall(r"[\u0D00-\u0D7F]", ml_clean)) >= 2 or not en_clean):
        if len(re.findall(r"[\u0D00-\u0D7F]", ml_clean)) >= 2:
            out["ml"] = ml_clean
        elif "en" not in out:
            out["en"] = ml_clean
    if not out:
        return {"en": fallback}
    return out


def ingest_papers(
    repo_root: Path,
    *,
    skip_existing: bool = False,
    only_ids: set[str] | None = None,
) -> dict[str, object]:
    refresh_windows_path()
    pdftotext_bin = shutil.which("pdftotext")
    if not pdftotext_bin:
        raise RuntimeError("Poppler pdftotext must be installed on PATH.")

    manifest = load_manifest(repo_root)
    manifest_objs: dict[str, dict[str, object]] = manifest.get("objects") or {}  # type: ignore[assignment]
    valid_topic_ids = _load_valid_topics(repo_root)
    textbooks_by_id = _load_textbooks_map(repo_root)

    fts_path = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    fts_conn = sqlite3.connect(str(fts_path)) if fts_path.exists() else None

    papers_dir = repo_root / "content" / "papers"
    papers_dir.mkdir(parents=True, exist_ok=True)
    built_papers: list[dict[str, object]] = []
    newly_ingested_ids: set[str] = set()
    summaries: list[dict[str, object]] = []

    try:
        for spec in PAPER_SPECS:
            paper_id = str(spec["paper_id"])
            existing_path = papers_dir / f"{paper_id}.json"
            if (skip_existing and existing_path.exists()) or (only_ids is not None and paper_id not in only_ids):
                if existing_path.exists():
                    existing_doc = json.loads(existing_path.read_text(encoding="utf-8"))
                    built_papers.append(existing_doc)
                    qs = list(existing_doc.get("questions") or [])
                    summaries.append(
                        {
                            "paper_id": paper_id,
                            "skipped_existing": True,
                            "total_questions": len(qs),
                            "changed_count": existing_doc["summary"]["changed_count"],
                            "cancelled_count": existing_doc["summary"]["cancelled_count"],
                            "direct_from_textbook": sum(1 for q in qs if q.get("direct_from_textbook")),
                            "flagged_count": sum(1 for q in qs if q.get("review_status") == "flagged"),
                        }
                    )
                    print(f"[ingest-papers] Loaded existing {paper_id} ({len(qs)} Qs).", flush=True)
                continue

            stem = str(spec["drive_stem"])
            paper_key = f"papers/{stem}.pdf"
            prov_key = f"keys/{stem}_provisional.pdf"
            final_key = f"keys/{stem}_final.pdf"
            for req_key in (paper_key, prov_key, final_key):
                if req_key not in manifest_objs:
                    raise KeyError(f"Required Drive object {req_key!r} missing from config/gdrive-manifest.json")

            print(f"[ingest-papers] Streaming {paper_id} from Google Drive...", flush=True)
            with open_drive_object_temp(repo_root, prov_key) as prov_pdf:
                prov_txt = subprocess.run(
                    [pdftotext_bin, "-layout", "-enc", "UTF-8", str(prov_pdf), "-"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout
            with open_drive_object_temp(repo_root, final_key) as fin_pdf:
                fin_txt = subprocess.run(
                    [pdftotext_bin, "-layout", "-enc", "UTF-8", str(fin_pdf), "-"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    check=True,
                ).stdout

            prov_parsed = parse_answer_key_text(prov_txt, str(spec["default_date"]))
            fin_parsed = parse_answer_key_text(fin_txt, str(spec["default_date"]))
            reconciled = reconcile_keys(
                prov_parsed["answers"],  # type: ignore[arg-type]
                fin_parsed["answers"],  # type: ignore[arg-type]
                series="A",
            )
            qp_code = str(fin_parsed.get("question_paper_code") or spec["default_code"]).strip()

            is_alternating = spec.get("layout") == "bilingual_alternating"
            with open_drive_object_temp(repo_root, paper_key) as qp_pdf:
                if is_alternating:
                    en_set = set(spec["en_pages"])  # type: ignore[arg-type]
                    ml_set = set(spec["ml_pages"])  # type: ignore[arg-type]
                    en_records = extract_paper_pages_hybrid(
                        qp_pdf,
                        int(spec["first_question_page"]),
                        int(spec["last_question_page"]),
                        force_digital_pages=en_set,
                        target_pages=en_set,
                    )
                    ml_records = extract_paper_pages_hybrid(
                        qp_pdf,
                        int(spec["first_question_page"]),
                        int(spec["last_question_page"]),
                        force_ocr_pages=ml_set,
                        target_pages=ml_set,
                    )
                    en_parsed = parse_numbered_questions(
                        en_records, qp_code, expected_count=len(reconciled), strict_ascii=True
                    )
                    ml_parsed = parse_numbered_questions(ml_records, qp_code, expected_count=len(reconciled))
                else:
                    page_records = extract_paper_pages_hybrid(
                        qp_pdf,
                        int(spec["first_question_page"]),
                        int(spec["last_question_page"]),
                    )
                    parsed_questions = parse_numbered_questions(
                        page_records,
                        qp_code,
                        expected_count=len(reconciled),
                        strict_ascii=(spec.get("medium") == "en"),
                    )

            questions_out: list[dict[str, object]] = []
            direct_tb_hits = 0
            for key_rec in reconciled:
                qno = int(key_rec["qno"])
                if is_alternating:
                    q_en = en_parsed.get(qno)
                    q_ml = ml_parsed.get(qno)
                    en_stem = str(q_en["stem_raw"]) if q_en and q_en.get("stem_raw") else ""
                    ml_stem = str(q_ml["stem_raw"]) if q_ml and q_ml.get("stem_raw") else ""
                    en_opts: dict[str, str] = dict(q_en.get("options_raw") or {}) if q_en else {}
                    ml_opts: dict[str, str] = dict(q_ml.get("options_raw") or {}) if q_ml else {}
                    if en_stem or ml_stem:
                        base_conf = max(
                            float(q_en.get("confidence") or 0.0) if q_en else 0.0,
                            float(q_ml.get("confidence") or 0.0) if q_ml else 0.0,
                        )
                    else:
                        base_conf = 0.0
                    stem_obj = _merge_bilingual_field(
                        en_stem, ml_stem, f"[OCR pending human review: Question {qno} of {qp_code}]"
                    )
                    options_obj: dict[str, dict[str, str]] = {}
                    missing_opts = 0
                    for lbl in ("A", "B", "C", "D"):
                        ev = en_opts.get(lbl, "")
                        mv = ml_opts.get(lbl, "")
                        if not ev and not mv:
                            missing_opts += 1
                        options_obj[lbl] = _merge_bilingual_field(ev, mv, f"[Option {lbl} pending verification]")
                    stem_for_match = f"{en_stem} {ml_stem}".strip()
                    opts_for_match = {lbl: (en_opts.get(lbl) or ml_opts.get(lbl) or "") for lbl in ("A", "B", "C", "D")}
                else:
                    q_raw = parsed_questions.get(qno)
                    if q_raw and q_raw.get("stem_raw"):
                        stem_raw = str(q_raw["stem_raw"])
                        opts_raw: dict[str, str] = dict(q_raw.get("options_raw") or {})
                        base_conf = float(q_raw.get("confidence") or 0.75)
                    else:
                        stem_raw = f"[OCR pending human review: Question {qno} of {qp_code}]"
                        opts_raw = {}
                        base_conf = 0.0
                    missing_opts = sum(1 for lbl in ("A", "B", "C", "D") if not opts_raw.get(lbl))
                    stem_obj = _to_optional_bilingual(stem_raw, f"Question {qno}")
                    options_obj = {}
                    for lbl in ("A", "B", "C", "D"):
                        raw_opt = opts_raw.get(lbl, "")
                        options_obj[lbl] = _to_optional_bilingual(raw_opt, f"[Option {lbl} pending verification]")
                    stem_for_match = stem_raw
                    opts_for_match = opts_raw

                has_placeholder = (
                    "[OCR pending" in str(stem_obj.get("en") or "")
                    or any("[Option " in str(v.get("en") or "") for v in options_obj.values())
                )
                parse_conf = round(max(0.0, min(1.0, base_conf - 0.12 * missing_opts)), 4)
                review_status = "flagged" if (has_placeholder or parse_conf < 0.80 or missing_opts > 0) else "pending"

                combined_txt = f"{stem_for_match} " + " ".join(opts_for_match.values())
                topic_ids = tag_question_topics(combined_txt, valid_topic_ids)

                ans_lbl = str(key_rec["final_answer"])
                ans_text = opts_for_match.get(ans_lbl, "") if ans_lbl in ("A", "B", "C", "D") else ""
                tb_refs, direct_hit, tb_excerpt = match_question_to_textbook(
                    fts_conn, textbooks_by_id, stem_for_match, ans_text
                )
                if direct_hit:
                    direct_tb_hits += 1

                q_entry: dict[str, object] = {
                    "question_id": f"{paper_id}-q{qno:03d}",
                    "number_by_series": {"A": qno},
                    "stem": stem_obj,
                    "options": options_obj,
                    "provisional_answer": key_rec["provisional_answer"],
                    "final_answer": key_rec["final_answer"],
                    "key_status": key_rec["key_status"],
                    "topic_ids": topic_ids,
                    "direct_from_textbook": direct_hit,
                    "parse_confidence": parse_conf,
                    "review_status": review_status,
                }
                if key_rec.get("key_change_note"):
                    q_entry["key_change_note"] = str(key_rec["key_change_note"])
                if tb_refs:
                    q_entry["textbook_refs"] = tb_refs
                if tb_excerpt:
                    q_entry["textbook_match_excerpt"] = tb_excerpt
                questions_out.append(q_entry)

            changed_cnt = sum(1 for q in questions_out if q["key_status"] == "changed")
            cancelled_cnt = sum(1 for q in questions_out if q["key_status"] == "cancelled")
            cats = fin_parsed.get("category_numbers") or spec["default_categories"]
            exam_date = str(fin_parsed.get("exam_date") or spec["default_date"])
            exam_year = int(exam_date.split("-")[0])

            paper_doc: dict[str, object] = {
                "paper_id": paper_id,
                "exam_ids": spec["exam_ids"],
                "category_numbers": cats,
                "year": exam_year,
                "exam_date": exam_date,
                "question_paper_code": qp_code,
                "series_variants": ["A", "B", "C", "D"],
                "medium": spec["medium"],
                "sources": {
                    "paper_source_id": spec["paper_source_id"],
                    "provisional_key_source_id": spec["provisional_key_source_id"],
                    "final_key_source_id": spec["final_key_source_id"],
                },
                "summary": {
                    "total_questions": len(questions_out),
                    "changed_count": changed_cnt,
                    "cancelled_count": cancelled_cnt,
                },
                "questions": questions_out,
            }
            built_papers.append(paper_doc)
            newly_ingested_ids.add(paper_id)
            summaries.append(
                {
                    "paper_id": paper_id,
                    "skipped_existing": False,
                    "total_questions": len(questions_out),
                    "changed_count": changed_cnt,
                    "cancelled_count": cancelled_cnt,
                    "direct_from_textbook": direct_tb_hits,
                    "flagged_count": sum(1 for q in questions_out if q["review_status"] == "flagged"),
                }
            )

        repeated_groups = assign_canonical_groups(built_papers)
        for paper_doc in built_papers:
            pid = str(paper_doc["paper_id"])
            out_path = papers_dir / f"{pid}.json"
            out_path.write_text(json.dumps(paper_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            if pid in newly_ingested_ids:
                _emit_review_queues(repo_root, paper_doc)

        result = {
            "ingested_at": datetime.now().isoformat(),
            "papers_ingested": len(built_papers),
            "repeated_canonical_groups": repeated_groups,
            "papers": summaries,
        }
        print(json.dumps(result, indent=2, ensure_ascii=False), flush=True)
        return result
    finally:
        if fts_conn is not None:
            fts_conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-existing", action="store_true")
    parser.add_argument("--only", nargs="*", default=None)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    ingest_papers(
        root,
        skip_existing=bool(args.skip_existing),
        only_ids=set(args.only) if args.only else None,
    )
