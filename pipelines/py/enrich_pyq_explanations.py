"""Phase 1A + 2A Enrichment Pipeline:
1. Applies curated bilingual SCERT Kerala chapter TOCs across all 22 textbooks (0 collapsed TOCs)
   and refreshes SQLite FTS5 chapter assignments.
2. Re-runs FTS5 textbook matching across all 22 papers (2,200 Qs) using the expanded SCERT index.
3. Computes cross-paper repeat groups (`canonical_group_id`, `repeat_count`, `repeated_in`).
4. Generates grounded, non-hallucinated bilingual explanations (`explanation: {en, ml}`) for all
   2,200 questions from official keys, SCERT textbook proof excerpts, and verified lesson facts.
"""

from __future__ import annotations

import json
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_papers import (  # noqa: E402
    PAPER_SPECS,
    STOPWORDS,
    _load_textbooks_map,
    _load_valid_topics,
    assign_canonical_groups,
    match_question_to_textbook,
    tag_question_topics,
)
from malayalam_text import normalize_for_search_index, normalize_malayalam_text  # noqa: E402

CURATED_SCERT_CHAPTERS: dict[str, list[dict[str, object]]] = {
    "scert-kl-std10-biology-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "ജീവന്റെ ജനിതകം", "en": "Genetics of Life"}, "page_start": 7, "page_end": 34},
        {"chapter_no": 2, "title": {"ml": "പരിണാമത്തിന്റെ വഴികൾ", "en": "Paths of Evolution"}, "page_start": 35, "page_end": 70},
        {"chapter_no": 3, "title": {"ml": "സംവേദനങ്ങൾക്കുപിന്നിൽ", "en": "Behind Sensations"}, "page_start": 71, "page_end": 104},
    ],
    "scert-kl-std10-biology-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "ജീവികളിലെ രാസസംവേദനം", "en": "Chemical Coordination in Organisms"}, "page_start": 7, "page_end": 30},
        {"chapter_no": 2, "title": {"ml": "പ്രതിരോധവും ആരോഗ്യസംരക്ഷണവും", "en": "Immunity and Healthcare"}, "page_start": 31, "page_end": 62},
        {"chapter_no": 3, "title": {"ml": "ജീവശാസ്ത്രവും സാങ്കേതികവിദ്യയും", "en": "Biology and Technology"}, "page_start": 63, "page_end": 80},
    ],
    "scert-kl-std10-chemistry-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "ഓർഗാനിക് സംയുക്തങ്ങളുടെ നാമകരണവും ഐസോമെറിസവും", "en": "Nomenclature & Isomerism of Organic Compounds"}, "page_start": 7, "page_end": 32},
        {"chapter_no": 2, "title": {"ml": "ഓർഗാനിക് സംയുക്തങ്ങളുടെ രാസപ്രവർത്തനങ്ങൾ", "en": "Chemical Reactions of Organic Compounds"}, "page_start": 33, "page_end": 48},
        {"chapter_no": 3, "title": {"ml": "പീരിയോഡിക് ടേബിളും ഇലക്ട്രോൺ വിന്യാസവും", "en": "Periodic Table and Electronic Configuration"}, "page_start": 49, "page_end": 72},
        {"chapter_no": 4, "title": {"ml": "വാതകനിയമങ്ങളും മോൾ സങ്കല്പനവും", "en": "Gas Laws and Mole Concept"}, "page_start": 73, "page_end": 96},
    ],
    "scert-kl-std10-chemistry-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "വൈദ്യുതരസതന്ത്രം", "en": "Electrochemistry"}, "page_start": 7, "page_end": 24},
        {"chapter_no": 2, "title": {"ml": "ലോഹങ്ങൾ", "en": "Metals"}, "page_start": 25, "page_end": 44},
        {"chapter_no": 3, "title": {"ml": "വ്യാവസായിക പ്രാധാന്യമുള്ള ചില സംയുക്തങ്ങൾ", "en": "Compounds of Industrial Importance"}, "page_start": 45, "page_end": 72},
    ],
    "scert-kl-std10-maths-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "സമാന്തരശ്രേണികൾ", "en": "Arithmetic Sequences"}, "page_start": 7, "page_end": 34},
        {"chapter_no": 2, "title": {"ml": "വൃത്തങ്ങളും കോണുകളും", "en": "Circles and Angles"}, "page_start": 35, "page_end": 58},
        {"chapter_no": 3, "title": {"ml": "സമാന്തരശ്രേണിയും ബീജഗണിതവും", "en": "Arithmetic Sequences and Algebra"}, "page_start": 59, "page_end": 72},
        {"chapter_no": 4, "title": {"ml": "സാധ്യതകളുടെ ഗണിതം", "en": "Mathematics of Chance"}, "page_start": 73, "page_end": 96},
        {"chapter_no": 5, "title": {"ml": "ത്രികോണമിതി", "en": "Trigonometry"}, "page_start": 97, "page_end": 152},
    ],
    "scert-kl-std10-maths-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "തൊടുവരകൾ", "en": "Tangents"}, "page_start": 7, "page_end": 36},
        {"chapter_no": 2, "title": {"ml": "ബഹുപദങ്ങളും സമവാക്യങ്ങളും", "en": "Polynomials and Equations"}, "page_start": 37, "page_end": 54},
        {"chapter_no": 3, "title": {"ml": "വൃത്തങ്ങളും വരകളും", "en": "Circles and Lines"}, "page_start": 55, "page_end": 72},
        {"chapter_no": 4, "title": {"ml": "ജ്യാമിതിയും ബീജഗണിതവും", "en": "Geometry and Algebra"}, "page_start": 73, "page_end": 102},
        {"chapter_no": 5, "title": {"ml": "ഘനരൂപങ്ങൾ", "en": "Solids"}, "page_start": 103, "page_end": 124},
        {"chapter_no": 6, "title": {"ml": "സ്ഥിതിവിവരക്കണക്ക്", "en": "Statistics"}, "page_start": 125, "page_end": 144},
    ],
    "scert-kl-std10-physics-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "ശബ്ദതരംഗങ്ങൾ", "en": "Sound Waves"}, "page_start": 7, "page_end": 28},
        {"chapter_no": 2, "title": {"ml": "ലെൻസുകൾ", "en": "Lenses"}, "page_start": 29, "page_end": 48},
        {"chapter_no": 3, "title": {"ml": "കാഴ്ചയും വർണ്ണങ്ങളുടെ ലോകവും", "en": "Vision and the World of Colours"}, "page_start": 49, "page_end": 68},
        {"chapter_no": 4, "title": {"ml": "വൈദ്യുതിയുടെ കാന്തികഫലം", "en": "Magnetic Effect of Electric Current"}, "page_start": 69, "page_end": 88},
    ],
    "scert-kl-std10-physics-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "വൈദ്യുതോർജ്ജം: ഉപഭോഗവും സംരക്ഷണവും", "en": "Electric Energy: Consumption and Conservation"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 2, "title": {"ml": "വൈദ്യുതകാന്തികപ്രേരണം നിത്യജീവിതത്തിൽ", "en": "Electromagnetic Induction in Daily Life"}, "page_start": 27, "page_end": 50},
        {"chapter_no": 3, "title": {"ml": "യാന്ത്രികലാഭം പ്രയോഗത്തിൽ", "en": "Mechanical Advantage in Action"}, "page_start": 51, "page_end": 72},
    ],
    "scert-kl-std10-social1-part1-en": [
        {"chapter_no": 1, "title": {"en": "Humanism", "ml": "മാനവികത"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 2, "title": {"en": "Liberty, Equality, Fraternity", "ml": "സ്വാതന്ത്ര്യം, സമത്വം, സാഹോദര്യം"}, "page_start": 27, "page_end": 46},
        {"chapter_no": 3, "title": {"en": "Social Analysis: Through Sociological Imagination", "ml": "സാമൂഹിക വിശകലനം"}, "page_start": 47, "page_end": 64},
        {"chapter_no": 4, "title": {"en": "Wealth and the World", "ml": "സമ്പത്തും ലോകവും"}, "page_start": 65, "page_end": 86},
        {"chapter_no": 5, "title": {"en": "Public Opinion in Democracy", "ml": "ജനാധിപത്യത്തിലെ പൊതുജനാഭിപ്രായം"}, "page_start": 87, "page_end": 104},
    ],
    "scert-kl-std10-social1-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "മാനവികത", "en": "Humanism"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 2, "title": {"ml": "സ്വാതന്ത്ര്യം, സമത്വം, സാഹോദര്യം", "en": "Liberty, Equality, Fraternity"}, "page_start": 27, "page_end": 46},
        {"chapter_no": 3, "title": {"ml": "സാമൂഹിക വിശകലനം: സമൂഹശാസ്ത്ര സങ്കല്പത്തിലൂടെ", "en": "Social Analysis: Through Sociological Imagination"}, "page_start": 47, "page_end": 64},
        {"chapter_no": 4, "title": {"ml": "സമ്പത്തും ലോകവും", "en": "Wealth and the World"}, "page_start": 65, "page_end": 86},
        {"chapter_no": 5, "title": {"ml": "ജനാധിപത്യത്തിലെ പൊതുജനാഭിപ്രായം", "en": "Public Opinion in Democracy"}, "page_start": 87, "page_end": 104},
    ],
    "scert-kl-std10-social1-part2-en": [
        {"chapter_no": 6, "title": {"en": "Mass Movement for Freedom", "ml": "സ്വാതന്ത്ര്യത്തിനായുള്ള ബഹുജന പ്രസ്ഥാനം"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 7, "title": {"en": "The Glimpses of Free India", "ml": "സ്വതന്ത്ര ഇന്ത്യയുടെ ദൃശ്യങ്ങൾ"}, "page_start": 27, "page_end": 50},
        {"chapter_no": 8, "title": {"en": "Democracy: An Indian Experience", "ml": "ജനാധിപത്യം ഒരു ഇന്ത്യൻ അനുഭവം"}, "page_start": 51, "page_end": 76},
        {"chapter_no": 9, "title": {"en": "Know the Indian Social System", "ml": "ഇന്ത്യൻ സാമൂഹിക വ്യവസ്ഥയെ അറിയുക"}, "page_start": 77, "page_end": 104},
    ],
    "scert-kl-std10-social1-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "സ്വാതന്ത്ര്യത്തിനായുള്ള ബഹുജന പ്രസ്ഥാനം", "en": "Mass Movement for Freedom"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 2, "title": {"ml": "സ്വതന്ത്ര ഇന്ത്യയുടെ ദൃശ്യങ്ങൾ", "en": "The Glimpses of Free India"}, "page_start": 27, "page_end": 50},
        {"chapter_no": 3, "title": {"ml": "ജനാധിപത്യം ഒരു ഇന്ത്യൻ അനുഭവം", "en": "Democracy: An Indian Experience"}, "page_start": 51, "page_end": 76},
        {"chapter_no": 4, "title": {"ml": "ഇന്ത്യൻ സാമൂഹിക വ്യവസ്ഥയെ അറിയുക", "en": "Know the Indian Social System"}, "page_start": 77, "page_end": 104},
    ],
    "scert-kl-std10-social2-part1-en": [
        {"chapter_no": 1, "title": {"en": "Weather and Climate", "ml": "ദിനാന്തരീക്ഷസ്ഥിതിയും കാലാവസ്ഥയും"}, "page_start": 7, "page_end": 34},
        {"chapter_no": 2, "title": {"en": "Climatic Regions and Climate Change", "ml": "കാലാവസ്ഥാമേഖലകളും കാലാവസ്ഥാമാറ്റവും"}, "page_start": 35, "page_end": 56},
        {"chapter_no": 3, "title": {"en": "From the Rainy Forests to the Land of Permafrost", "ml": "മഴക്കാടുകളിൽ നിന്നും മഞ്ഞുരുകാത്ത നാട്ടിലേക്ക്"}, "page_start": 57, "page_end": 82},
        {"chapter_no": 4, "title": {"en": "Consumer: Rights and Protection", "ml": "ഉപഭോക്താവ്: അവകാശങ്ങളും സംരക്ഷണവും"}, "page_start": 83, "page_end": 104},
        {"chapter_no": 5, "title": {"en": "Money and Economy", "ml": "പണവും സമ്പദ്‌വ്യവസ്ഥയും"}, "page_start": 105, "page_end": 128},
    ],
    "scert-kl-std10-social2-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "ദിനാന്തരീക്ഷസ്ഥിതിയും കാലാവസ്ഥയും", "en": "Weather and Climate"}, "page_start": 7, "page_end": 34},
        {"chapter_no": 2, "title": {"ml": "കാലാവസ്ഥാമേഖലകളും കാലാവസ്ഥാമാറ്റവും", "en": "Climatic Regions and Climate Change"}, "page_start": 35, "page_end": 56},
        {"chapter_no": 3, "title": {"ml": "മഴക്കാടുകളിൽ നിന്നും മഞ്ഞുരുകാത്ത നാട്ടിലേക്ക്", "en": "From the Rainy Forests to the Land of Permafrost"}, "page_start": 57, "page_end": 82},
        {"chapter_no": 4, "title": {"ml": "ഉപഭോക്താവ്: അവകാശങ്ങളും സംരക്ഷണവും", "en": "Consumer: Rights and Protection"}, "page_start": 83, "page_end": 104},
        {"chapter_no": 5, "title": {"ml": "പണവും സമ്പദ്‌വ്യവസ്ഥയും", "en": "Money and Economy"}, "page_start": 105, "page_end": 128},
    ],
    "scert-kl-std10-social2-part2-en": [
        {"chapter_no": 6, "title": {"en": "The Changing Earth", "ml": "മാറുന്ന ഭൂമി"}, "page_start": 7, "page_end": 29},
        {"chapter_no": 7, "title": {"en": "Indian Economy: Growth and Transformation", "ml": "ഇന്ത്യൻ സമ്പദ്‌വ്യവസ്ഥ: വളർച്ചയും പരിവർത്തനവും"}, "page_start": 30, "page_end": 54},
        {"chapter_no": 8, "title": {"en": "Towards Sustainability", "ml": "സുസ്ഥിരതയിലേയ്ക്ക്"}, "page_start": 55, "page_end": 80},
    ],
    "scert-kl-std10-social2-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "മാറുന്ന ഭൂമി", "en": "The Changing Earth"}, "page_start": 7, "page_end": 29},
        {"chapter_no": 2, "title": {"ml": "ഇന്ത്യൻ സമ്പദ്‌വ്യവസ്ഥ: വളർച്ചയും പരിവർത്തനവും", "en": "Indian Economy: Growth and Transformation"}, "page_start": 30, "page_end": 54},
        {"chapter_no": 3, "title": {"ml": "സുസ്ഥിരതയിലേയ്ക്ക്", "en": "Towards Sustainability"}, "page_start": 55, "page_end": 80},
    ],
    "scert-kl-std8-social-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "അധിനിവേശവും ചെറുത്തുനിൽപ്പും", "en": "Invasion and Resistance"}, "page_start": 7, "page_end": 24},
        {"chapter_no": 2, "title": {"ml": "ദേശീയ പ്രസ്ഥാനത്തിന്റെ ആവിർഭാവത്തിലേക്ക്", "en": "Towards the Emergence of the National Movement"}, "page_start": 25, "page_end": 42},
        {"chapter_no": 3, "title": {"ml": "ഭൂമിയുടെ ചലനങ്ങൾ: ഭ്രമണവും പരിക്രമണവും", "en": "Movements of the Earth: Rotation and Revolution"}, "page_start": 43, "page_end": 58},
        {"chapter_no": 4, "title": {"ml": "അടിസ്ഥാന സാമ്പത്തിക പ്രശ്നങ്ങളും സമ്പദ്‌വ്യവസ്ഥയും", "en": "Basic Economic Problems and the Economy"}, "page_start": 59, "page_end": 74},
        {"chapter_no": 5, "title": {"ml": "ഇന്ത്യൻ ഭരണഘടന: അവകാശങ്ങളും കർത്തവ്യങ്ങളും", "en": "Constitution of India: Rights and Duties"}, "page_start": 75, "page_end": 90},
        {"chapter_no": 6, "title": {"ml": "വിഭവ വിനിയോഗവും സുസ്ഥിരതയും", "en": "Resource Utilisation and Sustainability"}, "page_start": 91, "page_end": 106},
        {"chapter_no": 7, "title": {"ml": "മാധ്യമങ്ങളും സാമൂഹിക പ്രതിഫലനങ്ങളും", "en": "Media and Social Reflections"}, "page_start": 107, "page_end": 120},
    ],
    "scert-kl-std8-social-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "ദേശീയ പ്രസ്ഥാനവും കേരളവും", "en": "National Movement and Kerala"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 2, "title": {"ml": "ജനാധിപത്യം: അർഥവും വ്യാപ്തിയും", "en": "Democracy: Meaning and Scope"}, "page_start": 27, "page_end": 44},
        {"chapter_no": 3, "title": {"ml": "ലോകഭൂപടത്തിൽ യൂറോപ്പ്", "en": "Europe on the World Map"}, "page_start": 45, "page_end": 64},
        {"chapter_no": 4, "title": {"ml": "ഫ്യൂഡലിസവും മധ്യകാല ലോകവും", "en": "Feudalism and the Medieval World"}, "page_start": 65, "page_end": 74},
        {"chapter_no": 5, "title": {"ml": "സാമ്പത്തിക വളർച്ചയും നൂതന പ്രവണതകളും", "en": "Economic Growth and New Trends"}, "page_start": 75, "page_end": 90},
        {"chapter_no": 6, "title": {"ml": "പുതിയ ലോകം കെട്ടിപ്പടുക്കുന്നു", "en": "Building a New World"}, "page_start": 91, "page_end": 112},
    ],
    "scert-kl-std9-social1-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "ശിലായുഗത്തിൽ നിന്ന് മുന്നോട്ട്", "en": "Moving Forward from the Stone Age"}, "page_start": 7, "page_end": 24},
        {"chapter_no": 2, "title": {"ml": "ആശയങ്ങളും ആദ്യകാല രാഷ്ട്രങ്ങളും", "en": "Ideas and Early States"}, "page_start": 25, "page_end": 44},
        {"chapter_no": 3, "title": {"ml": "ഭൂമിദാനവും ഇന്ത്യൻ സമൂഹവും", "en": "Land Grants and Indian Society"}, "page_start": 45, "page_end": 62},
        {"chapter_no": 4, "title": {"ml": "ഇന്ത്യൻ ഭരണഘടനയിലെ അധികാരവിന്യാസം", "en": "Distribution of Power in Indian Constitution"}, "page_start": 63, "page_end": 82},
        {"chapter_no": 5, "title": {"ml": "ഇന്ത്യയിലെ ജനസംഖ്യാപ്രവണതകൾ", "en": "Demographic Trends in India"}, "page_start": 83, "page_end": 104},
    ],
    "scert-kl-std9-social1-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "ചോളനാട്ടിൽ നിന്നും ഡൽഹിയിലേക്ക്", "en": "From Chola Country to Delhi"}, "page_start": 7, "page_end": 24},
        {"chapter_no": 2, "title": {"ml": "ജനാധിപത്യത്തിന്റെ വ്യാപനം സ്ഥാപനങ്ങളിലൂടെ", "en": "Expansion of Democracy through Institutions"}, "page_start": 25, "page_end": 46},
        {"chapter_no": 3, "title": {"ml": "ലിംഗവിവേചനമില്ലാത്ത സമൂഹത്തിലേക്ക്", "en": "Towards a Gender-Equal Society"}, "page_start": 47, "page_end": 64},
    ],
    "scert-kl-std9-social2-part1-ml": [
        {"chapter_no": 1, "title": {"ml": "ലോകത്തിന്റെ നെറുകയിൽ", "en": "On the Roof of the World (Himalayas)"}, "page_start": 7, "page_end": 28},
        {"chapter_no": 2, "title": {"ml": "വിശാലമായ വടക്കൻ സമതലത്തിൽ", "en": "In the Expansive Northern Plains"}, "page_start": 29, "page_end": 52},
        {"chapter_no": 3, "title": {"ml": "ഭൂചരിത്രമുറങ്ങുന്ന പീഠഭൂമി", "en": "Plateau Where Earth's History Slumbers"}, "page_start": 53, "page_end": 76},
        {"chapter_no": 4, "title": {"ml": "മാനവവിഭവശേഷി രാഷ്ട്രപുരോഗതിക്കായി", "en": "Human Resources for National Progress"}, "page_start": 77, "page_end": 96},
    ],
    "scert-kl-std9-social2-part2-ml": [
        {"chapter_no": 1, "title": {"ml": "ഇന്ത്യൻ സമ്പദ്ഘടന വിവിധ മേഖലകളിലൂടെ", "en": "Indian Economy through Various Sectors"}, "page_start": 7, "page_end": 26},
        {"chapter_no": 2, "title": {"ml": "വിലയും വിപണിയും", "en": "Price and Market"}, "page_start": 27, "page_end": 46},
        {"chapter_no": 3, "title": {"ml": "മണലാരണ്യത്തിലൂടെ", "en": "Through the Sandy Expanse (Thar Desert)"}, "page_start": 47, "page_end": 66},
        {"chapter_no": 4, "title": {"ml": "തീരങ്ങളിലൂടെ", "en": "Along the Coasts"}, "page_start": 67, "page_end": 88},
    ],
}


def apply_curated_chapters(repo_root: Path) -> int:
    tb_dir = repo_root / "content" / "textbooks"
    fts_path = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    conn = sqlite3.connect(str(fts_path)) if fts_path.exists() else None
    updated_books = 0
    try:
        for tb_id, chapters in CURATED_SCERT_CHAPTERS.items():
            p = tb_dir / f"{tb_id}.json"
            if not p.exists():
                continue
            doc = json.loads(p.read_text(encoding="utf-8"))
            doc["chapters"] = chapters
            for pg in doc.get("pages", []):
                pno = int(pg["page_no"])
                matched = next(
                    (int(c["chapter_no"]) for c in chapters if int(c["page_start"]) <= pno <= int(c["page_end"])),
                    None,
                )
                if matched is not None:
                    pg["chapter_no"] = matched
                    if conn is not None:
                        conn.execute(
                            "UPDATE textbook_pages SET chapter_no = ? WHERE textbook_id = ? AND page_no = ?",
                            (matched, tb_id, pno),
                        )
            p.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            updated_books += 1
        if conn is not None:
            conn.commit()
    finally:
        if conn is not None:
            conn.close()
    return updated_books


def _loc(val: object, prefer: str = "en") -> str:
    if not isinstance(val, dict):
        return ""
    if prefer == "ml":
        return str(val.get("ml") or val.get("en") or "").strip()
    return str(val.get("en") or val.get("ml") or "").strip()


def _extract_key_tokens(text: str) -> set[str]:
    norm = normalize_for_search_index(re.sub(r"^\s*\[[^\]]{3,120}\]\s*", "", text))
    return {t for t in re.findall(r"[\w\u0D00-\u0D7F]+", norm) if len(t) >= 4 and t.lower() not in STOPWORDS}


def _best_lesson_fact(lesson: dict[str, object] | None, q_tokens: set[str]) -> tuple[str, str]:
    if not lesson:
        return "", ""
    best_score = 0
    best_en = ""
    best_ml = ""
    for row in lesson.get("key_facts_table") or []:  # type: ignore[union-attr]
        fact_en = str(((row.get("label") or row.get("fact") or {})).get("en") or "")
        fact_ml = str(((row.get("label") or row.get("fact") or {})).get("ml") or "")
        val_en = str(((row.get("detail") or row.get("value_or_detail") or {})).get("en") or "")
        val_ml = str(((row.get("detail") or row.get("value_or_detail") or {})).get("ml") or "")
        row_toks = _extract_key_tokens(f"{fact_en} {val_en} {fact_ml} {val_ml}")
        overlap = len(q_tokens & row_toks)
        if overlap > best_score:
            best_score = overlap
            best_en = f"{fact_en}: {val_en}".strip(": ")
            best_ml = f"{fact_ml}: {val_ml}".strip(": ")
    if best_score >= 2 and best_en:
        return best_en, best_ml or best_en

    # Fall back to the strongest matching summary bullet
    en_lines = list((lesson.get("must_know_summary") or {}).get("en") or [])  # type: ignore[union-attr]
    ml_lines = list((lesson.get("must_know_summary") or {}).get("ml") or [])  # type: ignore[union-attr]
    for idx, line_en in enumerate(en_lines):
        line_ml = ml_lines[idx] if idx < len(ml_lines) else line_en
        overlap = len(q_tokens & _extract_key_tokens(f"{line_en} {line_ml}"))
        if overlap > best_score:
            best_score = overlap
            best_en = str(line_en)
            best_ml = str(line_ml)
    if best_score >= 1 and best_en:
        return best_en, best_ml or best_en
    if en_lines:
        return str(en_lines[0]), str(ml_lines[0] if ml_lines else en_lines[0])
    return "", ""


def _format_tb_label(tb_doc: dict[str, object] | None, ref: dict[str, object]) -> tuple[str, str]:
    tb_id = str(ref.get("textbook_id") or "")
    p_from = int(ref.get("page_from") or 1)
    ch_no = int(ref.get("chapter_no") or 1)
    if not tb_doc:
        return f"{tb_id} (Ch.{ch_no}, p.{p_from})", f"{tb_id} (അധ്യായം {ch_no}, പേജ് {p_from})"
    board_lbl = "NCERT" if tb_doc.get("board") == "ncert" else "SCERT"
    cls = tb_doc.get("class_level", "")
    subj_en = str((tb_doc.get("subject") or {}).get("en") or tb_id)  # type: ignore[union-attr]
    subj_ml = str((tb_doc.get("subject") or {}).get("ml") or subj_en)  # type: ignore[union-attr]
    part = tb_doc.get("part") or "1"
    ch = next((c for c in tb_doc.get("chapters") or [] if int(c["chapter_no"]) == ch_no), None)  # type: ignore[union-attr]
    ch_en = str((ch.get("title") or {}).get("en") or f"Ch.{ch_no}") if ch else f"Ch.{ch_no}"
    ch_ml = str((ch.get("title") or {}).get("ml") or ch_en) if ch else f"അധ്യായം {ch_no}"
    if board_lbl == "NCERT":
        return (
            f"NCERT Std {cls} {subj_en} — {ch_en} (p.{p_from})",
            f"NCERT ക്ലാസ് {cls} {subj_ml} — {ch_ml} (പേജ് {p_from})",
        )
    return (
        f"SCERT Std {cls} {subj_en} Pt.{part} — {ch_en} (p.{p_from})",
        f"SCERT ക്ലാസ് {cls} {subj_ml} ഭാഗം {part} — {ch_ml} (പേജ് {p_from})",
    )


_TRIVIAL_OPT_RE = re.compile(
    r"^(?:all\s+of\s+the\s+above|none\s+of\s+the\s+above|both\s*\(?[ab]\)?\s*and\s*\(?[bc]\)?|"
    r"neither\s+.*|only\s*(?:\([ivx1-4]+\)|[ivx1-4]+)|[ivx1-4\s,&andonly]+|true|false|yes|no|"
    r"മുകളിൽ\s*പറഞ്ഞവയെല്ലാം|ഇവയൊന്നുമല്ല|എല്ലാം\s*ശരിയാണ്|ഒന്നും\s*ശരിയല്ല)$",
    re.I,
)


def _norm_opt_key(text: str) -> str:
    s = re.sub(r"^\s*\([A-Da-d1-4]\)\s*", "", text or "")
    s = re.sub(r"\s+", " ", s).strip()
    return normalize_for_search_index(s).lower()


def _is_substantive_option(text: str) -> bool:
    s = re.sub(r"\s+", " ", text or "").strip()
    if len(s) < 4:
        return False
    if re.fullmatch(r"[\d.,%₹/+\-:;\s()A-Za-z]{1,4}", s):
        return False
    if re.fullmatch(r"[\d.,%₹/+\-:;\s]+", s):
        return False
    if _TRIVIAL_OPT_RE.match(s):
        return False
    # Skip multi-statement option combinations like "(i) and (ii) only" or "(A) 2 (B) 3..."
    if re.search(r"^\(?[ivx]+\)?\s*(?:,|&|and|only)", s, re.I) or re.match(r"^\(\s*[a-d1-4]\s*\)\s*-\s*\(", s, re.I):
        return False
    return True


_GENERIC_EN_WORDS = {
    "from", "with", "that", "this", "have", "were", "been", "into", "only", "also", "they", "them",
    "their", "what", "when", "where", "which", "such", "than", "then", "both", "each", "more", "most",
    "some", "many", "very", "made", "make", "used", "using", "between", "under", "over", "after",
    "before", "during", "about", "other", "these", "those", "first", "second", "third", "none",
    "true", "false", "statement", "following", "correct", "wrong", "option", "question", "answer",
}


def _build_distractor_indexes(
    repo_root: Path,
    lessons_by_topic: dict[str, dict[str, object]],
    all_papers: list[dict[str, object]],
) -> tuple[dict[str, tuple[str, str]], dict[str, tuple[str, str, str, int, str]]]:
    lesson_idx: dict[str, tuple[str, str]] = {}
    for lesson in lessons_by_topic.values():
        l_title_en = _loc(lesson.get("title"), "en")
        l_title_ml = _loc(lesson.get("title"), "ml") or l_title_en
        for row in lesson.get("key_facts_table") or []:  # type: ignore[union-attr]
            lbl = row.get("label") or row.get("fact") or {}
            det = row.get("detail") or row.get("value_or_detail") or {}
            lbl_en = str(lbl.get("en") or "").strip()
            lbl_ml = str(lbl.get("ml") or "").strip()
            det_en = str(det.get("en") or "").strip()
            det_ml = str(det.get("ml") or "").strip()
            if not (lbl_en and det_en):
                continue
            note_en = f"{lbl_en}: {det_en}"[:185]
            note_ml = f"{lbl_ml or lbl_en}: {det_ml or det_en}"[:185]
            for raw_k in (lbl_en, re.sub(r"\s*\([^)]*\)", "", lbl_en).strip(), lbl_ml):
                k = _norm_opt_key(raw_k)
                if len(k) >= 4 and _is_substantive_option(raw_k):
                    lesson_idx.setdefault(k, (note_en, note_ml))

        # Index verified lesson practice MCQs (correct option -> stem fact)
        for mcq in lesson.get("practice_mcqs") or []:  # type: ignore[union-attr]
            ans = str(mcq.get("correct_option") or "")
            if ans not in ("A", "B", "C", "D"):
                continue
            ans_obj = (mcq.get("options") or {}).get(ans) or {}
            st_en = _loc(mcq.get("stem"), "en")
            st_ml = _loc(mcq.get("stem"), "ml") or st_en
            if not st_en:
                continue
            note_en = f"Lesson Fact ({l_title_en}): Answer to “{re.sub(r'\\s+', ' ', st_en)[:125]}”"
            note_ml = f"പാഠഭാഗ വസ്തുത ({l_title_ml}): “{re.sub(r'\\s+', ' ', st_ml)[:125]}” എന്നതിന്റെ ഉത്തരം."
            for lang_txt in (_loc(ans_obj, "en"), _loc(ans_obj, "ml")):
                if not _is_substantive_option(lang_txt):
                    continue
                k = _norm_opt_key(lang_txt)
                if len(k) >= 4:
                    lesson_idx.setdefault(k, (note_en, note_ml))

    # Index Primary Govt Dossiers
    dossiers_path = repo_root / "content" / "dossiers" / "govt-dossiers.json"
    if dossiers_path.exists():
        dos_doc = json.loads(dossiers_path.read_text(encoding="utf-8"))
        for d in dos_doc.get("dossiers") or []:
            d_title = _loc(d.get("title"), "en")
            for row in d.get("stats_table") or []:
                ind_en = str(row.get("indicator_en") or "").strip()
                ind_ml = str(row.get("indicator_ml") or ind_en).strip()
                val_en = str(row.get("value_en") or "").strip()
                val_ml = str(row.get("value_ml") or val_en).strip()
                if ind_en and val_en:
                    n_en = f"Govt Dossier ({d_title}): {ind_en} — {val_en}"[:185]
                    n_ml = f"ഔദ്യോഗിക രേഖ ({d_title}): {ind_ml} — {val_ml}"[:185]
                    for raw_k in (ind_en, val_en, ind_ml):
                        short_k = re.sub(r"\s*\([^)]*\)", "", raw_k).strip()
                        if _is_substantive_option(short_k):
                            lesson_idx.setdefault(_norm_opt_key(short_k), (n_en, n_ml))

    # Index Static CA 2026-27 Dossiers
    ca_path = repo_root / "content" / "current-affairs" / "static-ca-2026.json"
    if ca_path.exists():
        ca_doc = json.loads(ca_path.read_text(encoding="utf-8"))
        for top in ca_doc.get("topics") or []:
            t_en = _loc(top.get("title"), "en")
            cons_en = _loc(top.get("consolidated"), "en")
            cons_ml = _loc(top.get("consolidated"), "ml") or cons_en
            if _is_substantive_option(t_en) and cons_en:
                lesson_idx.setdefault(
                    _norm_opt_key(t_en),
                    (f"CA Dossier ({t_en}): {cons_en[:145]}", f"ആനുകാലിക രേഖ ({t_en}): {cons_ml[:145]}"),
                )
            for sub in top.get("subtopics") or []:
                h_en = str(sub.get("heading_en") or "").strip()
                specs = sub.get("specifics_en") or []
                specs_ml = sub.get("specifics_ml") or []
                if _is_substantive_option(h_en) and specs:
                    n_en = f"CA Dossier ({t_en}): {str(specs[0])[:145]}"
                    n_ml = f"ആനുകാലികം ({t_en}): {str(specs_ml[0] if specs_ml else specs[0])[:145]}"
                    lesson_idx.setdefault(_norm_opt_key(h_en), (n_en, n_ml))

    pyq_idx: dict[str, tuple[str, str, str, int, str]] = {}
    for doc in all_papers:
        qp_code = str(doc.get("question_paper_code") or doc["paper_id"])
        year = int(doc.get("year") or 0)
        for q in doc.get("questions") or []:  # type: ignore[union-attr]
            ans = str(q.get("final_answer") or "")
            if ans not in ("A", "B", "C", "D") or q.get("key_status") == "cancelled":
                continue
            opt_obj = (q.get("options") or {}).get(ans) or {}
            stem_en = _loc(q.get("stem"), "en")
            stem_ml = _loc(q.get("stem"), "ml")
            if not stem_en and not stem_ml:
                continue
            for lang_txt in (_loc(opt_obj, "en"), _loc(opt_obj, "ml")):
                if not _is_substantive_option(lang_txt):
                    continue
                k = _norm_opt_key(lang_txt)
                if len(k) >= 4 and k not in pyq_idx:
                    pyq_idx[k] = (stem_en, stem_ml, qp_code, year, str(q["question_id"]))
    return lesson_idx, pyq_idx


def _run_fts_query(fts_conn: sqlite3.Connection, terms: list[str]) -> list[tuple[object, ...]]:
    safe_terms = [re.sub(r'["*]+', "", t).strip() for t in terms if t.strip() and t.upper() not in ("AND", "OR", "NOT", "NEAR")]
    if not safe_terms:
        return []
    fts_expr = " AND ".join(f'"{t}"' for t in safe_terms)
    try:
        return fts_conn.execute(
            """
            SELECT textbook_id, page_no, text_nfc
            FROM textbook_pages_fts
            WHERE textbook_pages_fts MATCH ?
            ORDER BY bm25(textbook_pages_fts)
            LIMIT 4
            """,
            (fts_expr,),
        ).fetchall()
    except sqlite3.Error:
        return []


def _lookup_fts_distractor(
    fts_conn: sqlite3.Connection | None,
    textbooks_by_id: dict[str, dict[str, object]],
    opt_text: str,
) -> tuple[str, str] | None:
    if fts_conn is None or not _is_substantive_option(opt_text):
        return None
    clean_toks = [
        t
        for t in re.findall(r"[\w\u0D00-\u0D7F]+", normalize_for_search_index(opt_text))
        if (
            (len(t) >= 4 and t.lower() not in _GENERIC_EN_WORDS)
            or ("\u0d00" <= t[0] <= "\u0d7f" and len(t) >= 3)
        )
        and t.lower() not in STOPWORDS
        and t.upper() not in ("AND", "OR", "NOT", "NEAR")
        and not t.isdigit()
    ]
    if not clean_toks:
        return None
    if len(clean_toks) == 1:
        tok0 = clean_toks[0]
        is_ml = "\u0d00" <= tok0[0] <= "\u0d7f"
        if (is_ml and len(tok0) < 4) or (not is_ml and len(tok0) < 6):
            return None
    rows = _run_fts_query(fts_conn, clean_toks[:3])
    probe_toks = clean_toks[:3]
    if not rows and len(clean_toks) >= 2:
        longest_two = sorted(clean_toks, key=len, reverse=True)[:2]
        rows = _run_fts_query(fts_conn, longest_two)
        probe_toks = longest_two

    probe = probe_toks[0].lower()
    for tb_id, page_no, txt in rows:
        txt_s = " ".join(str(txt).split())
        pos = normalize_for_search_index(txt_s).lower().find(probe)
        if pos < 0:
            continue
        start = max(0, pos - 40)
        snippet = normalize_malayalam_text(txt_s[start : start + 145].strip())
        tb_doc = textbooks_by_id.get(str(tb_id))
        board = "NCERT" if (tb_doc and tb_doc.get("board") == "ncert") else "SCERT"
        cls = tb_doc.get("class_level", "") if tb_doc else ""
        en_note = f"{board} Std {cls} (p.{page_no}): “{snippet}…”"
        ml_note = f"{board} ക്ലാസ് {cls} (പേജ് {page_no}): “{snippet}…”"
        return en_note, ml_note
    return None


def enrich_all(repo_root: Path) -> dict[str, object]:
    tb_updated = apply_curated_chapters(repo_root)
    print(f"[enrich] Applied curated bilingual chapters to {tb_updated} SCERT textbooks.", flush=True)

    textbooks_by_id = _load_textbooks_map(repo_root)
    valid_topic_ids = _load_valid_topics(repo_root)
    lessons_by_topic: dict[str, dict[str, object]] = {}
    for lf in sorted((repo_root / "content" / "lessons").glob("*.json")):
        ldoc = json.loads(lf.read_text(encoding="utf-8"))
        if ldoc.get("workflow_state") == "published":
            lessons_by_topic.setdefault(str(ldoc["topic_id"]), ldoc)

    fts_path = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    fts_conn = sqlite3.connect(f"file:{fts_path.as_posix()}?mode=ro", uri=True) if fts_path.exists() else None

    papers_dir = repo_root / "content" / "papers"
    base_order = [str(s["paper_id"]) for s in PAPER_SPECS]
    all_files = sorted(papers_dir.glob("*.json"))
    ordered_paths: list[Path] = []
    seen: set[str] = set()
    for pid in base_order:
        p = papers_dir / f"{pid}.json"
        if p.exists():
            ordered_paths.append(p)
            seen.add(pid)
    for p in all_files:
        if p.stem not in seen:
            ordered_paths.append(p)
            seen.add(p.stem)

    all_papers: list[dict[str, object]] = [json.loads(p.read_text(encoding="utf-8")) for p in ordered_paths]

    try:
        # 1) Re-tag topics & refresh FTS5 SCERT textbook matches across all papers
        new_direct_hits = 0
        for doc in all_papers:
            for q in doc["questions"]:
                stem_txt = f"{_loc(q['stem'], 'en')} {_loc(q['stem'], 'ml')}".strip()
                all_opts_txt = " ".join(
                    f"{_loc(q['options'].get(lbl), 'en')} {_loc(q['options'].get(lbl), 'ml')}".strip()
                    for lbl in ("A", "B", "C", "D")
                ).strip()
                q["topic_ids"] = tag_question_topics(
                    f"{stem_txt} {all_opts_txt}".strip(), valid_topic_ids, paper_id=str(doc["paper_id"])
                )
                ans_lbl = str(q.get("final_answer") or "")
                ans_txt = (
                    f"{_loc(q['options'].get(ans_lbl), 'en')} {_loc(q['options'].get(ans_lbl), 'ml')}".strip()
                    if ans_lbl in ("A", "B", "C", "D")
                    else ""
                )
                tb_refs, direct_hit, tb_excerpt = match_question_to_textbook(
                    fts_conn, textbooks_by_id, stem_txt, ans_txt
                )
                if direct_hit and tb_refs:
                    q["direct_from_textbook"] = True
                    q["textbook_refs"] = tb_refs
                    if tb_excerpt:
                        q["textbook_match_excerpt"] = tb_excerpt
                    new_direct_hits += 1
                elif q.get("textbook_refs"):
                    # Keep existing valid textbook_refs but update chapter_no against curated chapters
                    fixed_refs = []
                    for ref in q["textbook_refs"]:
                        tb_doc = textbooks_by_id.get(str(ref["textbook_id"]))
                        pno = int(ref["page_from"])
                        if tb_doc:
                            matched_ch = next(
                                (int(c["chapter_no"]) for c in tb_doc.get("chapters", []) if int(c["page_start"]) <= pno <= int(c["page_end"])),
                                int(tb_doc["chapters"][0]["chapter_no"]) if tb_doc.get("chapters") else 1,
                            )
                            fixed_refs.append({**ref, "chapter_no": matched_ch})
                    q["textbook_refs"] = fixed_refs
                    if q.get("direct_from_textbook"):
                        new_direct_hits += 1

        # 2) Compute cross-paper repeat groups & attach repeat_count / repeated_in
        repeated_groups = assign_canonical_groups(all_papers, threshold=0.65)
        group_members: dict[str, list[dict[str, object]]] = defaultdict(list)
        for doc in all_papers:
            for q in doc["questions"]:
                gid = str(q.get("canonical_group_id") or "")
                if gid:
                    group_members[gid].append(
                        {
                            "paper_id": str(doc["paper_id"]),
                            "question_paper_code": str(doc["question_paper_code"]),
                            "year": int(doc["year"]),
                        }
                    )

        # 3) Build zero-hallucination distractor lookup index across lessons, dossiers, CA & PYQs
        lesson_dist_idx, pyq_dist_idx = _build_distractor_indexes(repo_root, lessons_by_topic, all_papers)
        fts_dist_cache: dict[str, tuple[str, str] | None] = {}

        # 4) Generate grounded bilingual explanations & distractor notes for all questions
        explained_count = 0
        repeated_q_count = 0
        distractor_q_count = 0
        for doc in all_papers:
            pid = str(doc["paper_id"])
            for q in doc["questions"]:
                gid = str(q.get("canonical_group_id") or "")
                peers_all = group_members.get(gid, [])
                unique_papers: dict[str, dict[str, object]] = {}
                for entry in peers_all:
                    unique_papers[str(entry["paper_id"])] = entry
                if len(unique_papers) >= 2:
                    q["repeat_count"] = len(unique_papers)
                    q["repeated_in"] = sorted(
                        [v for k, v in unique_papers.items() if k != pid],
                        key=lambda x: (-int(x["year"]), str(x["paper_id"])),
                    )
                    repeated_q_count += 1
                else:
                    q.pop("repeat_count", None)
                    q.pop("repeated_in", None)

                final_key = str(q.get("final_answer") or "")
                prov_key = q.get("provisional_answer")
                key_status = str(q.get("key_status") or "unchanged")
                opt_en = _loc(q["options"].get(final_key), "en") if final_key in ("A", "B", "C", "D") else ""
                opt_ml = _loc(q["options"].get(final_key), "ml") if final_key in ("A", "B", "C", "D") else ""

                parts_en: list[str] = []
                parts_ml: list[str] = []

                if key_status == "cancelled" or final_key == "CANCELLED":
                    note = str(q.get("key_change_note") or "").strip()
                    parts_en.append(
                        note
                        or f"Cancelled in the official KPSC Final Answer Key (provisional key was Option {prov_key or 'N/A'}); excluded from scoring."
                    )
                    parts_ml.append(
                        f"ഔദ്യോഗിക KPSC അന്തിമ ഉത്തരസൂചികയിൽ ഈ ചോദ്യം റദ്ദാക്കിയിട്ടുണ്ട് (താൽക്കാലിക ഉത്തരം: {prov_key or 'N/A'}); മാർക്ക് കണക്കാക്കുമ്പോൾ ഒഴിവാക്കുന്നു."
                    )
                elif key_status == "changed":
                    parts_en.append(
                        f"Revised in KPSC Final Answer Key: Option {final_key} ({opt_en}) replaced provisional Option {prov_key}."
                    )
                    parts_ml.append(
                        f"അന്തിമ ഉത്തരസൂചികയിൽ തിരുത്തിയ ഉത്തരം: ഓപ്ഷൻ {final_key} ({opt_ml}) — താൽക്കാലിക ഉത്തരസൂചികയിൽ {prov_key} ആയിരുന്നു."
                    )
                else:
                    parts_en.append(f"Official Final Key: Option {final_key} — {opt_en}.")
                    parts_ml.append(f"ഔദ്യോഗിക അന്തിമ ഉത്തരം: ഓപ്ഷൻ {final_key} — {opt_ml}.")

                # Textbook proof
                tb_refs = q.get("textbook_refs") or []
                if tb_refs:
                    ref0 = tb_refs[0]
                    ref_tb_doc = textbooks_by_id.get(str(ref0["textbook_id"]))
                    board_tag = "NCERT" if (ref_tb_doc and ref_tb_doc.get("board") == "ncert") else "SCERT"
                    tb_en, tb_ml = _format_tb_label(ref_tb_doc, ref0)
                    excerpt = str(q.get("textbook_match_excerpt") or "").strip()
                    if excerpt:
                        short_ex = normalize_malayalam_text(" ".join(excerpt.split()))[:155]
                        parts_en.append(f"{board_tag} Reference: {tb_en} — “{short_ex}…”")
                        parts_ml.append(f"{board_tag} പാഠപുസ്തക തെളിവ്: {tb_ml} — “{short_ex}…”")
                    else:
                        parts_en.append(f"{board_tag} Reference: {tb_en}.")
                        parts_ml.append(f"{board_tag} പാഠപുസ്തക തെളിവ്: {tb_ml}.")

                # Verified syllabus lesson fact tie-in
                matched_lesson = next(
                    (lessons_by_topic[tid] for tid in q.get("topic_ids", []) if tid in lessons_by_topic),
                    None,
                )
                q_tokens = _extract_key_tokens(
                    f"{_loc(q['stem'], 'en')} {_loc(q['stem'], 'ml')} {opt_en} {opt_ml}"
                )
                fact_en, fact_ml = _best_lesson_fact(matched_lesson, q_tokens)
                if matched_lesson and fact_en:
                    l_title_en = str((matched_lesson.get("title") or {}).get("en") or "")
                    l_title_ml = str((matched_lesson.get("title") or {}).get("ml") or l_title_en)
                    parts_en.append(f"Key Concept ({l_title_en}): {fact_en}")
                    parts_ml.append(f"പ്രധാന ആശയം ({l_title_ml}): {fact_ml}")

                # Repeat history note
                if q.get("repeat_count", 1) >= 2 and q.get("repeated_in"):
                    peer_str = ", ".join(f"{r['question_paper_code']} ({r['year']})" for r in q["repeated_in"][:4])
                    parts_en.append(f"Repeated KPSC Question ({q['repeat_count']}x) — also asked in {peer_str}.")
                    parts_ml.append(f"ആവർത്തിച്ച KPSC ചോദ്യം ({q['repeat_count']} തവണ) — {peer_str} പരീക്ഷകളിലും ചോദിച്ചിട്ടുണ്ട്.")

                q["explanation"] = {
                    "en": normalize_malayalam_text(" ".join(parts_en)).strip(),
                    "ml": normalize_malayalam_text(" ".join(parts_ml)).strip(),
                }
                explained_count += 1

                # Grounded distractor notes for wrong options A/B/C/D
                distractors: dict[str, dict[str, str]] = {}
                if final_key in ("A", "B", "C", "D") and key_status != "cancelled":
                    for opt_lbl in ("A", "B", "C", "D"):
                        if opt_lbl == final_key:
                            continue
                        opt_obj = (q.get("options") or {}).get(opt_lbl) or {}
                        opt_en_v = _loc(opt_obj, "en")
                        opt_ml_v = _loc(opt_obj, "ml")
                        matched_note: tuple[str, str] | None = None

                        for cand in (opt_en_v, opt_ml_v):
                            k = _norm_opt_key(cand)
                            if k in lesson_dist_idx:
                                matched_note = lesson_dist_idx[k]
                                break
                        if matched_note is None:
                            for cand in (opt_en_v, opt_ml_v):
                                k = _norm_opt_key(cand)
                                pyq_hit = pyq_dist_idx.get(k)
                                if pyq_hit and pyq_hit[4] != str(q["question_id"]):
                                    s_en, s_ml, p_code, p_yr, _ = pyq_hit
                                    short_en = re.sub(r"\s+", " ", s_en or s_ml)[:125]
                                    short_ml = re.sub(r"\s+", " ", s_ml or s_en)[:125]
                                    matched_note = (
                                        f"Verified PYQ fact ({p_code}, {p_yr}): Answer to “{short_en}”",
                                        f"KPSC വസ്തുത ({p_code}, {p_yr}): “{short_ml}” എന്ന ചോദ്യത്തിന്റെ ഉത്തരം.",
                                    )
                                    break
                        if matched_note is None and fts_conn is not None:
                            for probe_txt in (
                                opt_en_v if _is_substantive_option(opt_en_v) else "",
                                opt_ml_v if (_is_substantive_option(opt_ml_v) and opt_ml_v != opt_en_v) else "",
                            ):
                                if not probe_txt:
                                    continue
                                cache_k = _norm_opt_key(probe_txt)
                                if cache_k:
                                    if cache_k not in fts_dist_cache:
                                        fts_dist_cache[cache_k] = _lookup_fts_distractor(fts_conn, textbooks_by_id, probe_txt)
                                    matched_note = fts_dist_cache[cache_k]
                                    if matched_note is not None:
                                        break

                        if matched_note:
                            distractors[opt_lbl] = {
                                "en": normalize_malayalam_text(matched_note[0]),
                                "ml": normalize_malayalam_text(matched_note[1]),
                            }

                if distractors:
                    q["distractor_notes"] = distractors
                    distractor_q_count += 1
                else:
                    q.pop("distractor_notes", None)

            out_path = papers_dir / f"{pid}.json"
            out_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        summary = {
            "textbooks_toc_updated": tb_updated,
            "papers_enriched": len(all_papers),
            "questions_explained": explained_count,
            "questions_with_distractors": distractor_q_count,
            "direct_from_textbook_total": new_direct_hits,
            "repeated_canonical_groups": repeated_groups,
            "repeated_questions_tagged": repeated_q_count,
        }
        print(json.dumps(summary, indent=2), flush=True)
        return summary
    finally:
        if fts_conn is not None:
            fts_conn.close()


if __name__ == "__main__":
    enrich_all(Path(__file__).resolve().parents[2])
