"""Deterministically patch Batch 2 paper OCR gaps using visually verified PDF transcriptions."""

from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest_papers import (  # noqa: E402
    PAPER_SPECS,
    _emit_review_queues,
    _load_textbooks_map,
    _load_valid_topics,
    assign_canonical_groups,
    match_question_to_textbook,
    tag_question_topics,
)

BATCH2_CLEAN_TARGETS = (
    "degree-prelims-2026-054-m",
    "police-cpo-2026-058-m",
    "fire-rescue-officer-2026-063-m",
    "ldc-assistant-sergeant-2026-069-m",
    "technical-overseer-civil-2026-071-en",
    "sslc-prelims-ldc-2026-080-m",
)


def _ml_opts(a: str, b: str, c: str, d: str, *, lang: str = "ml") -> dict[str, dict[str, str]]:
    return {
        "A": {lang: a},
        "B": {lang: b},
        "C": {lang: c},
        "D": {lang: d},
    }


PATCHES: dict[str, dict[int, dict[str, object]]] = {
    "police-cpo-2026-058-m": {
        13: {
            "options_patch": {
                "C": {"ml": "i, ii മാത്രം"},
                "D": {"ml": "i, ii, iii, iv (മുകളിൽ തന്നതെല്ലാം)"},
            }
        },
        33: {
            "options_patch": {
                "A": {"en": "i & ii"},
                "C": {"en": "i & iii"},
            }
        },
        54: {
            "stem": {"ml": "താഴെ കൊടുത്തതിൽ ചെറിയ ഭിന്നസംഖ്യ ഏത് ?"},
            "options": _ml_opts("7/9", "7/15", "7/12", "7/8", lang="en"),
        },
        55: {
            "stem": {"ml": "20 ന്റെ 16 2/3% ="},
            "options": _ml_opts("10/3", "100/3", "50/3", "52/3", lang="en"),
        },
    },
    "fire-rescue-officer-2026-063-m": {
        7: {
            "stem": {
                "ml": (
                    "മിശ്രവേലിയേറ്റത്തെക്കുറിച്ച് താഴെ പറയുന്നവയിൽ ശരിയായ പ്രസ്താവന ഏത്?\n"
                    "(i) ഒരു ദിവസവും ഒരു ഉയർന്ന വേലിയേറ്റവും ഒരു താഴ്ന്ന വേലിയേറ്റവും മാത്രമേ ഉണ്ടാകൂ എന്നതിനെ മിശ്രവേലി എന്ന് വിളിക്കുന്നു.\n"
                    "(ii) ഉയരത്തിൽ വ്യത്യാസമുള്ള വേലിയേറ്റങ്ങളെ മിശ്ര വേലിയേറ്റം എന്ന് വിളിക്കുന്നു.\n"
                    "(iii) ഒരു ദിവസം രണ്ട് ഉയർന്ന വേലിയേറ്റവും രണ്ട് താഴ്ന്ന വേലിയേറ്റവും മാത്രമുള്ളതിനെ മിശ്രവേലി എന്ന് വിളിക്കുന്നു.\n"
                    "(iv) ഒരു ദിവസം മൂന്ന് ഉയർന്ന വേലിയേറ്റവും മൂന്ന് താഴ്ന്ന വേലിയേറ്റവും മാത്രമേ ഉള്ളൂ ഇതിനെ മിശ്രവേലി എന്ന് വിളിക്കുന്നു."
                )
            },
            "options": _ml_opts(
                "(i) & (iii) മാത്രമാണ് ശരി",
                "(iii) & (iv) മാത്രമാണ് ശരി",
                "(ii) മാത്രം ശരിയാണ്",
                "മുകളിൽ പറഞ്ഞതെല്ലാം ശരിയാണ്",
            ),
        },
        8: {
            "stem": {"ml": "അന്തരീക്ഷത്തിലെ ഹരിതഗൃഹവാതകങ്ങളിൽ ഏറ്റവുമധികമുള്ള വാതകം.... ആണ്"},
            "options": _ml_opts("മീഥെയ്ൻ", "നൈട്രസ് ഓക്സൈഡ്", "കാർബൺ ഡൈ ഓക്സൈഡ്", "കാർബൺ മോണോക്സൈഡ്"),
        },
        9: {
            "stem": {"ml": "താഴെ പറയുന്നവയിൽ ഖാരിഫ് വിള സീസണുമായി ബന്ധപ്പെട്ട മാസങ്ങൾ ഏതെല്ലാം?"},
            "options": _ml_opts("ഏപ്രിൽ-ജൂൺ", "ജൂൺ-സെപ്റ്റംബർ", "ഒക്ടോബർ-മാർച്ച്", "ഡിസംബർ-ഫെബ്രുവരി"),
        },
        10: {
            "stem": {
                "ml": (
                    "താഴെ നൽകിയിരിക്കുന്ന പ്രസ്താവനകളിൽ ശരിയായത് ഏത്?\n"
                    "(i) ഹിമാലയൻ പർവതനിരകളിൽ നിന്ന് ഒഴുകുന്ന അരുവികളും നദികളും അപ്രത്യക്ഷമാകുന്ന മേഖലയെ ബാബർ എന്ന് വിളിക്കുന്നു.\n"
                    "(ii) ഹിമാലയൻ പർവതനിരകളിൽ നിന്ന് ഒഴുകുന്ന അരുവികളും നദികളും അപ്രത്യക്ഷമാകുന്ന മേഖലയെ ഖാദർ എന്ന് വിളിക്കുന്നു.\n"
                    "(iii) ഹിമാലയൻ പർവതനിരകളിൽ നിന്ന് ഒഴുകുന്ന അരുവികളും നദികളും അപ്രത്യക്ഷമാകുന്ന മേഖലയെ ബാംഗർ എന്ന് വിളിക്കുന്നു.\n"
                    "(iv) പഴയ എക്കൽ നിക്ഷേപങ്ങൾ അടങ്ങിയ തറായ്ബെൽറ്റ്ഭംഗർ എന്നറിയപ്പെടുന്നു."
                )
            },
            "options": _ml_opts(
                "(i) & (iii) ശരിയാണ്",
                "(ii) മാത്രമാണ് ശരി",
                "(i) & (iv) ശരിയാണ്",
                "(iii) മാത്രമാണ് ശരി",
            ),
        },
        21: {
            "stem": {
                "ml": (
                    "ലിസ്റ്റ് - I, ലിസ്റ്റ് - II എന്നിവയുമായി യോജിപ്പിച്ച് നൽകിയിരിക്കുന്നവയിൽ നിന്നും ശരിയായ ഉത്തരം തിരഞ്ഞെടുക്കുക\n"
                    "ലിസ്റ്റ് - I (ഭരണഘടനയിലെ ലിസ്റ്റുകൾ) — ലിസ്റ്റ് - II (വിഷയങ്ങൾ)\n"
                    "a) കേന്ദ്ര ലിസ്റ്റ് — 1. തുറമുഖങ്ങൾ\n"
                    "b) സംസ്ഥാന ലിസ്റ്റ് — 2. മായം ചേർക്കൽ\n"
                    "c) സംയുക്ത ലിസ്റ്റ് — 3. കന്നുകാലി പരിപാലനം"
                )
            },
            "options": _ml_opts(
                "a – 2, b – 3, c – 1",
                "a – 1, b – 3, c – 2",
                "a – 3, b – 2, c – 1",
                "a – 2, b – 1, c – 3",
                lang="en",
            ),
        },
        22: {
            "stem": {
                "ml": (
                    "44-ാം ഭരണഘടനാ ഭേദഗതിയെക്കുറിച്ച് താഴെപറയുന്ന പ്രസ്താവനകൾ പരിശോധിച്ച് ശരിയല്ലാത്തവ കണ്ടെത്തുക?\n"
                    "(i) സ്വത്തവകാശത്തെ മൗലികാവകാശങ്ങളുടെ പട്ടികയിൽ നിന്ന് നീക്കം ചെയ്തത്\n"
                    "(ii) നിലവിൽ അനുച്ഛേദം 300(B) യിൽ ഉൾപ്പെടുന്നതാണ് സ്വത്തവകാശം\n"
                    "(iii) അനുച്ഛേദം 22(4) ന് മാറ്റങ്ങൾ വരുത്തി കരുതൽ തടങ്കൽ സാധ്യമാക്കുന്ന കൂടുതൽ ഉപാധികൾ ഉൾപ്പെടുത്തി\n"
                    "(iv) 352 - അനുച്ഛേദത്തിൽ ആഭ്യന്തരകലാപം എന്നതിനുപകരം സായുധവിപ്ലവം എന്നാക്കി മാറ്റിയത്"
                )
            },
            "options": _ml_opts("(i), (iii) എന്നിവ", "(ii) മാത്രം", "(ii), (iii), (iv) എന്നിവ", "(i), (iv) എന്നിവ"),
        },
        27: {
            "options": _ml_opts("(i), (iv) ഉം", "(ii) മാത്രം", "(iii) മാത്രം", "(i), (ii), (iii), (iv) ഉം"),
        },
    },
    "sslc-prelims-ldc-2026-080-m": {
        21: {
            "stem": {
                "ml": (
                    "ബ്രിട്ടീഷുകാർ നടപ്പിലാക്കിയ പ്രത്യേക നിയോജകമണ്ഡലം എന്ന ആശയത്തെ കുറിച്ചുള്ള ശരിയായ പ്രസ്താവന(കൾ) ഏത്?\n"
                    "(i) ഭിന്നിപ്പിച്ചു ഭരിക്കുക എന്ന ബ്രിട്ടീഷ് ശ്രമത്തിന്റെ ഭാഗമായാണ് പ്രത്യേക നിയോജകമണ്ഡലം എന്ന ആശയം നടപ്പിലാക്കിയത്\n"
                    "(ii) ബി.ആർ. അംബേദ്കർ പ്രത്യേക നിയോജകമണ്ഡലം എന്ന ആശയത്തെ എതിർത്തിരുന്നു\n"
                    "(iii) ഇന്ത്യൻ കൗൺസിൽ ആക്ട്, 1909-ലെ പ്രധാന വ്യവസ്ഥ ആയിരുന്നു മുസ്ലീങ്ങൾക്ക് പ്രത്യേക നിയോജകമണ്ഡലം എന്ന വ്യവസ്ഥ"
                )
            },
            "options": _ml_opts("(i) ഉം (ii) ഉം", "(ii) മാത്രം", "(i) ഉം (iii) ഉം", "(i) ഉം (ii) ഉം (iii) ഉം"),
        },
        22: {},
        23: {
            "stem": {
                "ml": (
                    "ഇന്ത്യയിൽ ജനാധിപത്യം സ്ഥാപിക്കുന്നതിന് വേണ്ടി നടത്തിയ ആദ്യ തെരഞ്ഞെടുപ്പുമായി ബന്ധപ്പെട്ട തെറ്റായ പ്രസ്താവന(കൾ) കണ്ടെത്തുക :\n"
                    "(i) സുകുമാർ സെൻ ആയിരുന്നു ആദ്യ തെരഞ്ഞെടുപ്പ് കമ്മീഷണർ\n"
                    "(ii) 17 കോടി വോട്ടർമാരായിരുന്നു ഉണ്ടായിരുന്നത്\n"
                    "(iii) ആനുപാതിക പ്രതിനിധ്യ സമ്പ്രദായത്തിന്റെ അടിസ്ഥാനത്തിലാണ് ലോകസഭയിലേക്കും സംസ്ഥാന നിയമനിർമ്മാണ സഭകളിലേക്കും തെരഞ്ഞെടുപ്പ് നടത്തിയത്"
                )
            },
            "options": _ml_opts("(i) ഉം (ii) ഉം", "(ii) മാത്രം", "(iii) മാത്രം", "(ii) ഉം (iii) ഉം"),
        },
        24: {
            "stem": {
                "ml": (
                    "ഇന്ത്യയിലെ സാമൂഹിക പരിഷ്കാര പ്രസ്ഥാനങ്ങളും സ്ഥാപകരും ചേരുംപടി ചേർക്കുക :\n"
                    "(i) തിയോസഫിക്കൽ സൊസൈറ്റി — (1) ആത്മാറാം പാണ്ഡുരംഗ്\n"
                    "(ii) സ്വാഭിമാന പ്രസ്ഥാനം — (2) വീരേശലിംഗം പന്തലു\n"
                    "(iii) ഹിതകാരിണി സമാജം — (3) കേണൽ ഓൽകോട്ട്\n"
                    "(iv) പ്രാർത്ഥന സമാജം — (4) ഇ.വി. രാമസ്വാമി നായ്ക്കർ"
                )
            },
            "options": _ml_opts(
                "(i)-(1), (ii)-(2), (iii)-(4), (iv)-(3)",
                "(i)-(3), (ii)-(4), (iii)-(2), (iv)-(1)",
                "(i)-(2), (ii)-(1), (iii)-(4), (iv)-(3)",
                "(i)-(4), (ii)-(3), (iii)-(1), (iv)-(2)",
                lang="en",
            ),
        },
        25: {},
        26: {
            "stem": {
                "ml": (
                    "ഭാഷ അടിസ്ഥാനത്തിൽ സംസ്ഥാന രൂപീകരണവുമായി ബന്ധപ്പെട്ട് രൂപീകരിച്ച സംസ്ഥാന പുനഃസംഘടന കമ്മീഷനിലെ അംഗങ്ങൾ :\n"
                    "(i) ഫസൽ അലി\n"
                    "(ii) സർദാർ കെ.എം. പണിക്കർ\n"
                    "(iii) എച്ച്.എൻ. കുൻസ്രു"
                )
            },
            "options": _ml_opts("(i) ഉം (ii) ഉം", "(i) മാത്രം", "(i) ഉം (iii) ഉം", "(i) ഉം (ii) ഉം (iii) ഉം"),
        },
        27: {
            "stem": {"ml": "പഞ്ചവത്സര പദ്ധതിയുമായി ബന്ധപ്പെട്ട തെറ്റായ പ്രസ്താവന കണ്ടെത്തുക :"},
            "options": _ml_opts(
                "വ്യവസായങ്ങൾക്ക് പ്രാധാന്യം നൽകുന്ന തന്ത്രമാണ് മഹാലാനോബിസ് സ്വീകരിച്ചത്",
                "അടിസ്ഥാന സൗകര്യ വികസനത്തിന് പൊതുമേഖല ഒരു പ്രധാന പങ്കു വഹിച്ചു",
                "സെമിന്താരി സമ്പ്രദായം നിർത്തലാക്കുക എന്നത് ഭൂപരിഷ്കരണത്തിന്റെ ഭാഗമായിരുന്നു",
                "സ്വാതന്ത്ര്യത്തിനുശേഷം ഇന്ത്യ മുതലാളിത്ത സമ്പത്ത് വ്യവസ്ഥയാണ് സ്വീകരിച്ചത്",
            ),
        },
        31: {
            "stem": {
                "ml": "2025-ലെ ഇന്ത്യയിലെ മികച്ച ബ്ലോക്ക് പഞ്ചായത്തിനുള്ള നാനാജി ദേശ്മുഖ് സർവോത്തം പഞ്ചായത്ത് സതത് വികാസ് പുരസ്കാരം നേടിയ ബ്ലോക്ക് പഞ്ചായത്ത് :"
            },
            "options": _ml_opts("പാമ്പാടി", "ബാലുശ്ശേരി", "ഹരിപ്പാട്", "പയ്യന്നൂർ"),
        },
        39: {
            "stem": {
                "ml": (
                    "അയ്യങ്കാളിയുമായി ബന്ധപ്പെട്ട പ്രസ്താവനകൾ അല്ലാത്തത് ഏത്?\n"
                    "(i) 1907-ലെ സാധുജനപരിപാലന സംഘം സ്ഥാപിച്ചു\n"
                    "(ii) “അയ്യാ വഴി” എന്ന ആത്മീയ പ്രസ്ഥാനം സ്ഥാപിച്ചു\n"
                    "(iii) വില്ലുവണ്ടി സമരത്തിന് നേതൃത്വം നൽകി\n"
                    "(iv) ദക്ഷിണേന്ത്യയിലെ ആദ്യത്തെ കണ്ണാടി പ്രതിഷ്ഠ നടത്തി"
                )
            },
            "options": _ml_opts("(i), (ii)", "(ii), (iv)", "(ii)", "(iv)", lang="en"),
        },
        42: {
            "stem": {
                "ml": (
                    "താഴെ കൊടുത്തിരിക്കുന്ന പ്രസ്താവനകളിൽ, കേരളത്തിലെ പറമ്പിക്കുളം വന്യജീവി സങ്കേതത്തെക്കുറിച്ച് ശരിയായ പ്രസ്താവനകൾ ഏതെല്ലാം?\n"
                    "(i) തമിഴ്നാട്ടിലൂടെ മാത്രമേ ഇവിടേയ്ക്ക് പ്രവേശന കവാടമുള്ളൂ\n"
                    "(ii) ഇടുക്കി ജില്ലയിലാണ് ഇത് സ്ഥിതിചെയ്യുന്നത്\n"
                    "(iii) കേരളത്തിലെ രണ്ടാമത്തെ കടുവ സംരക്ഷണ കേന്ദ്രമാണിത്\n"
                    "(iv) ഈ വന്യജീവി സങ്കേതത്തിലൂടെ ഒഴുകുന്ന നദിയാണ് പാമ്പാർ"
                )
            },
            "options": _ml_opts("(i), (ii) മാത്രം", "(iii), (iv) മാത്രം", "(ii), (iv) മാത്രം", "(i), (iii) മാത്രം"),
        },
        48: {
            "stem": {
                "ml": (
                    "താഴെപ്പറയുന്ന പ്രസ്താവനകളിൽ, കേരള സംസ്ഥാന അത്‌ലറ്റിക് അസോസിയേഷനുമായി ബന്ധപ്പെട്ട് തെറ്റായ പ്രസ്താവന ഏത്?\n"
                    "(i) 1952 ലാണ് അസോസിഷേയൻ സ്ഥാപിക്കപ്പെട്ടത്\n"
                    "(ii) അത്‌ലറ്റിക് ഫെഡറേഷൻ ഓഫ് ഇന്ത്യ (AFI) യുമായി അഫിലിയേറ്റ് ചെയ്താണ് ഇത് പ്രവർത്തിക്കുന്നത്\n"
                    "(iii) ശ്രീമതി മേഴ്സി കുട്ടൻ ആണ് നിലവിലെ അസോസിയേഷൻ പ്രസിഡന്റ്\n"
                    "(iv) കേണൽ ഗോവിന്ദവർമ്മ രാജയായിരുന്നു അസോസിയേഷന്റെ ആദ്യ പ്രസിഡന്റ്"
                )
            },
            "options": _ml_opts("(ii) മാത്രം", "(iv) മാത്രം", "(i) മാത്രം", "(iii) മാത്രം"),
        },
        49: {
            "stem": {
                "ml": (
                    "താഴെ കൊടുത്തിരിക്കുന്ന ജലസേചന പദ്ധതികൾ അവ സ്ഥിതിചെയ്യുന്ന ജില്ല എന്നിവ ശരിയായ രീതിയിൽ ക്രമീകരിക്കുക :\n"
                    "(i) കാരാപ്പുഴ    (1) തൃശ്ശൂർ\n"
                    "(ii) പോത്തുണ്ടി    (2) ഇടുക്കി\n"
                    "(iii) ചിമ്മിണി    (3) വയനാട്\n"
                    "(iv) പെരിയാർ    (4) പാലക്കാട്"
                )
            },
            "options": _ml_opts(
                "(i)-(2), (ii)-(4), (iii)-(1), (iv)-(3)",
                "(i)-(3), (ii)-(4), (iii)-(1), (iv)-(2)",
                "(i)-(3), (ii)-(1), (iii)-(2), (iv)-(4)",
                "(i)-(4), (ii)-(2), (iii)-(3), (iv)-(1)",
                lang="en",
            ),
        },
        50: {
            "stem": {
                "ml": (
                    "“പച്ചയാം വിരിപ്പിട്ട സഹ്യാദ്രിതൻ മടിയിൽ\n"
                    "തല വെച്ചും, വെൺമണൽ മെത്തമേൽ\n"
                    "കാൽനീട്ടിയും കിടക്കുന്ന കേരളമേ”\n"
                    "കേരളത്തിന്റെ പ്രകൃതിയെക്കുറിക്കുന്ന ഈ വരികൾ എഴുതിയതാര്?"
                )
            },
            "options": _ml_opts(
                "ഉള്ളൂർ എസ്. പരമേശ്വരയ്യർ",
                "ജി. ശങ്കരക്കുറുപ്പ്",
                "വള്ളത്തോൾ നാരായണ മേനോൻ",
                "ഒ.എൻ.വി. കുറുപ്പ്",
            ),
        },
        51: {
            "stem": {"ml": "‘മലബാർ ഗോഖലെ’ എന്ന പേരിൽ അറിയപ്പെട്ടത് ഇവരിൽ ആരാണ്?"},
            "options": _ml_opts("വി. കരുണാകരൻ നായർ", "മങ്കട കൃഷ്ണവർമ്മ രാജ", "മഞ്ചേരി രാമയ്യർ", "രാമകൃഷ്ണ പിള്ള"),
        },
        52: {
            "stem": {"ml": "ആധുനിക തിരുവിതാംകൂറിന്റെ സ്ഥാപകൻ :"},
            "options": _ml_opts("മാർത്താണ്ഡവർമ്മ", "ശക്തൻ തമ്പുരാൻ", "പഴശ്ശിരാജ", "സ്വാതി തിരുനാൾ"),
        },
        53: {
            "stem": {"ml": "വൈക്കം സത്യാഗ്രഹവുമായി ബന്ധപ്പെട്ട് സവർണ്ണജാഥ സംഘടിപ്പിച്ചത് ഇവരിൽ ആര്?"},
            "options": _ml_opts("എ.കെ. ഗോപാലൻ", "കെ. കേളപ്പൻ", "മന്നത്ത് പത്മനാഭൻ", "സി.പി. കുഞ്ഞിരാമൻ"),
        },
        54: {
            "stem": {"ml": "കേരളത്തിൽ ഉപ്പു സത്യാഗ്രഹത്തിന് നേതൃത്വം നൽകിയത് ഇവരിൽ ആരാണ്?"},
            "options": _ml_opts("ടി.കെ. മാധവൻ", "കെ.പി. കേശവമേനോൻ", "പി. കൃഷ്ണപിള്ള", "കെ. കേളപ്പൻ"),
        },
        56: {
            "stem": {
                "ml": (
                    "താഴെപ്പറയുന്നവയിൽ അയ്യങ്കാളിയുമായി ബന്ധപ്പെട്ട ശരിയായ പ്രസ്താവനകൾ ഏത്?\n"
                    "(i) കല്ലുമാല സമരത്തിന് നേതൃത്വം നൽകി\n"
                    "(ii) പിടിയരി സമ്പ്രദായം നടപ്പിലാക്കി\n"
                    "(iii) സഞ്ചാര സ്വാതന്ത്ര്യത്തിനും വിദ്യാഭ്യാസ സ്വാതന്ത്ര്യത്തിനും വേണ്ടി നില കൊണ്ടു\n"
                    "(iv) തിരുവിതാംകൂറിൽ ആദ്യത്തെ കർഷക തൊഴിലാളി സമരം 1913-ൽ സംഘടിപ്പിച്ചു"
                )
            },
            "options": _ml_opts("(i), (ii)", "(i), (iii), (iv)", "(iii), (iv)", "ഇവയെല്ലാം"),
        },
        63: {
            "stem": {"ml": "ചെറുകുടലിൽ നിന്ന് രക്തത്തിലേക്ക് ആഗിരണം ചെയ്യപ്പെടുന്ന പോഷക ഘടകങ്ങളെ കരളിൽ എത്തിക്കുന്ന സിര :"},
            "options": _ml_opts("ഹെപ്പാറ്റിക് പോർട്ടൽ സിര", "റീനൽ പോർട്ടൽ സിര", "അധോ മഹാസിര", "ഊർദ്ധ്വ മഹാസിര"),
        },
        77: {
            "options": _ml_opts("(i), (ii)", "(ii), (iii)", "(iii), (iv)", "(i), (iv)", lang="en"),
        },
        78: {
            "stem": {
                "ml": "ഹൈഡ്രജൻ ആറ്റത്തിന്റെ ഇലക്ട്രോണിന്റെ ഒന്നാമത്തെ ഉത്തേജകാവസ്ഥയിലെ ഊർജ്ജവും രണ്ടാമത്തെ ഉത്തേജകാവസ്ഥയിലെ ഊർജ്ജവും തമ്മിലുള്ള അനുപാതം എത്ര?"
            },
            "options": _ml_opts("1/4", "4/9", "9/4", "4", lang="en"),
        },
        80: {
            "options_patch": {
                "D": {
                    "ml": "സ്ഥിത ഘർഷണത്തിന്റെ പരമാവധി വില μN ആണ്; ഇവിടെ μ എന്നത് സ്ഥിത ഘർഷണ ഗുണാങ്കവും, N എന്നത് ലംബമായ പ്രതിപ്രവർത്തനവുമാണ്"
                }
            }
        },
        81: {
            "stem": {"ml": "(1 - 1/2) × (1 - 1/3) × (1 - 1/4) × ..... × (1 - 1/100) ="},
            "options": _ml_opts("1/100", "99/100", "1/50", "1/2", lang="en"),
        },
        85: {
            "stem": {"ml": "√0.09 + √0.81 + √1.44 എത്ര?"},
        },
        89: {
            "stem": {"ml": "1 - 1/(1 + 1/2) ന്റെ വ്യുൽക്രമം എത്ര?"},
            "options": _ml_opts("1/3", "2/3", "3/2", "3", lang="en"),
        },
        92: {
            "stem": {"ml": "അഭാജ്യസംഖ്യ അല്ലാത്തത് ഏത്?"},
            "options": _ml_opts("13", "17", "21", "19", lang="en"),
        },
        94: {
            "stem": {"ml": "തുടർച്ചയായ മൂന്ന് ഇരട്ടസംഖ്യകളുടെ തുക ആദ്യ സംഖ്യയേക്കാൾ 30 കൂടുതൽ ആണെങ്കിൽ മൂന്നാമത്തെ സംഖ്യ ഏത്?"},
            "options": _ml_opts("16", "12", "10", "14", lang="en"),
        },
        95: {
            "stem": {"ml": "2 ഉം 3 ഉം പരസ്പരം മാറ്റുക, 4 ഉം 6 ഉം പരസ്പരം മാറ്റുക ആണെങ്കിൽ\n3² + 4 ÷ 2 - 3 × 6 ="},
            "options": _ml_opts("18", "32", "48", "2", lang="en"),
        },
        99: {
            "stem": {
                "ml": (
                    "താഴെ നൽകിയിരിക്കുന്നവ ശരിയായ ക്രമത്തിൽ ക്രമീകരിക്കുക :\n"
                    "(i) രോഗമുക്തി\n"
                    "(ii) ചികിത്സ\n"
                    "(iii) രോഗം\n"
                    "(iv) പരിശോധന\n"
                    "(v) ഡോക്ടർ"
                )
            },
            "options": _ml_opts(
                "(v), (iii), (iv), (ii), (i)",
                "(iii), (iv), (v), (ii), (i)",
                "(iii), (v), (iv), (ii), (i)",
                "(iii), (v), (ii), (iv), (i)",
                lang="en",
            ),
        },
        100: {
            "stem": {"en": "(√784 × 4³) / (7 × 2³) ="},
            "options": _ml_opts("8", "32", "6", "24", lang="en"),
        },
    },
}


def _loc_text(val: object) -> str:
    if not isinstance(val, dict):
        return ""
    return " ".join(str(v) for v in val.values() if isinstance(v, str)).strip()


def clean_all(repo_root: Path) -> dict[str, object]:
    papers_dir = repo_root / "content" / "papers"
    valid_topics = _load_valid_topics(repo_root)
    textbooks_by_id = _load_textbooks_map(repo_root)
    fts_path = repo_root / "storage" / "fts" / "kpsc_library.sqlite"
    fts_conn = sqlite3.connect(f"file:{fts_path.as_posix()}?mode=ro", uri=True) if fts_path.exists() else None

    all_papers: list[dict[str, object]] = []
    dirty_ids: set[str] = set()

    try:
        spec_order = [str(s["paper_id"]) for s in PAPER_SPECS]
        for pid in spec_order:
            p_path = papers_dir / f"{pid}.json"
            if not p_path.exists():
                continue
            doc = json.loads(p_path.read_text(encoding="utf-8"))
            all_papers.append(doc)
            if pid not in BATCH2_CLEAN_TARGETS:
                continue

            paper_patches = PATCHES.get(pid, {})
            patched_count = 0

            for q in doc["questions"]:
                qno = int(q["number_by_series"]["A"])
                changed = False

                if pid == "degree-prelims-2026-054-m" and qno in (91, 93, 95):
                    for box in [q["stem"], *q["options"].values()]:
                        if isinstance(box, dict) and box.get("ml") and box.get("en") in ("?", ", ,"):
                            box.pop("en", None)
                            changed = True

                if qno in paper_patches:
                    spec = paper_patches[qno]
                    if "stem" in spec:
                        q["stem"] = spec["stem"]
                    if "options" in spec:
                        q["options"] = spec["options"]
                    if "options_patch" in spec:
                        for lbl, opt_val in spec["options_patch"].items():  # type: ignore[union-attr]
                            q["options"][lbl] = opt_val
                    q["parse_confidence"] = round(max(float(q.get("parse_confidence") or 0.0), 0.94), 4)
                    q["review_status"] = "verified"
                    changed = True

                if changed:
                    patched_count += 1
                    stem_txt = _loc_text(q["stem"])
                    opts_txt = " ".join(_loc_text(v) for v in q["options"].values())
                    new_topics = tag_question_topics(f"{stem_txt} {opts_txt}", valid_topics)
                    if new_topics:
                        q["topic_ids"] = new_topics

                    ans_lbl = str(q.get("final_answer") or "")
                    ans_txt = _loc_text(q["options"].get(ans_lbl)) if ans_lbl in ("A", "B", "C", "D") else ""
                    tb_refs, direct_hit, tb_excerpt = match_question_to_textbook(
                        fts_conn, textbooks_by_id, stem_txt, ans_txt
                    )
                    q["direct_from_textbook"] = direct_hit
                    if tb_refs:
                        q["textbook_refs"] = tb_refs
                    else:
                        q.pop("textbook_refs", None)
                    if tb_excerpt:
                        q["textbook_match_excerpt"] = tb_excerpt
                    else:
                        q.pop("textbook_match_excerpt", None)

            if patched_count:
                dirty_ids.add(pid)
                print(f"[clean-batch2] Patched {patched_count} questions in {pid}.", flush=True)

        repeated_groups = assign_canonical_groups(all_papers)
        print(f"[clean-batch2] Assigned canonical groups across 8 papers ({repeated_groups} repeated).", flush=True)

        total_qs = 0
        placeholders = 0
        flagged = 0
        for doc in all_papers:
            pid = str(doc["paper_id"])
            for q in doc["questions"]:
                total_qs += 1
                blob = json.dumps({"stem": q["stem"], "options": q["options"]}, ensure_ascii=False)
                if "[OCR pending" in blob or "[Option " in blob:
                    placeholders += 1
                if q.get("review_status") == "flagged":
                    flagged += 1

            if pid in BATCH2_CLEAN_TARGETS:
                out_path = papers_dir / f"{pid}.json"
                out_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
                _emit_review_queues(repo_root, doc)

        assert placeholders == 0, f"Expected 0 placeholders across 800 Qs, found {placeholders}"
        assert flagged == 0, f"Expected 0 flagged Qs across 800 Qs, found {flagged}"
        summary = {
            "papers_total": len(all_papers),
            "questions_total": total_qs,
            "placeholders_remaining": placeholders,
            "flagged_remaining": flagged,
            "dirty_papers": sorted(dirty_ids),
            "repeated_canonical_groups": repeated_groups,
        }
        print(json.dumps(summary, indent=2), flush=True)
        return summary
    finally:
        if fts_conn is not None:
            fts_conn.close()


if __name__ == "__main__":
    clean_all(Path(__file__).resolve().parents[2])
