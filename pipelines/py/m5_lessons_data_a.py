"""Lesson builder utilities & Batch A (13 lessons: 4 Core + 3 Kerala Renaissance + 3 Constitution + 3 Quantitative Aptitude)."""

from __future__ import annotations


def cit_tb(cid: str, source_id: str, url: str, tb_id: str, ch: int, p_from: int, p_to: int, quote: str) -> dict[str, object]:
    return {
        "citation_id": cid,
        "source_id": source_id,
        "source_tier": "B_textbook",
        "url": url,
        "accessed_at": "2026-12-06",
        "last_verified": "2026-12-06",
        "quote_snippet": quote,
        "location": {
            "textbook_id": tb_id,
            "chapter_no": ch,
            "page_from": p_from,
            "page_to": p_to,
        },
    }


def cit_doc(
    cid: str,
    source_id: str,
    tier: str,
    url: str,
    section: str,
    quote: str,
    *,
    is_statute: bool = False,
    expiry: dict[str, object] | None = None,
) -> dict[str, object]:
    loc_key = "article_or_clause" if is_statute else "document_section"
    out: dict[str, object] = {
        "citation_id": cid,
        "source_id": source_id,
        "source_tier": tier,
        "url": url,
        "accessed_at": "2026-12-06",
        "last_verified": "2026-12-06",
        "quote_snippet": quote,
        "location": {loc_key: section},
    }
    if expiry:
        out["expiry"] = expiry
    return out


def mcq(
    idx: int,
    prefix: str,
    stem_en: str,
    stem_ml: str,
    a: tuple[str, str],
    b: tuple[str, str],
    c: tuple[str, str],
    d: tuple[str, str],
    ans: str,
    exp_en: str,
    exp_ml: str,
    cid: str,
) -> dict[str, object]:
    return {
        "mcq_id": f"mcq-{prefix}-{idx:02d}",
        "stem": {"en": stem_en, "ml": stem_ml},
        "options": {
            "A": {"en": a[0], "ml": a[1]},
            "B": {"en": b[0], "ml": b[1]},
            "C": {"en": c[0], "ml": c[1]},
            "D": {"en": d[0], "ml": d[1]},
        },
        "correct_option": ans,
        "explanation": {"en": exp_en, "ml": exp_ml},
        "citation_ids": [cid],
    }


def make_10_mcqs(prefix: str, specs: list[tuple[str, str, tuple[str, str], tuple[str, str], tuple[str, str], tuple[str, str], str, str, str, str]]) -> list[dict[str, object]]:
    return [mcq(i + 1, prefix, *sp) for i, sp in enumerate(specs)]


LESSONS_BATCH_A: list[dict[str, object]] = [
    # 1. Core: general-gk-civics
    {
        "lesson_id": "lesson-world-history-humanism-revolutions",
        "module_id": "general-gk-civics",
        "topic_id": "general-gk-world-history",
        "title": {
            "en": "Renaissance Humanism & World Revolutions",
            "ml": "നവോത്ഥാന മാനവികതയും ലോക വിപ്ലവങ്ങളും",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "European Renaissance began in 14th-century Italian cities led by Florence and Venice.",
                "Humanism shifted focus from theological dogma to human reason, civic dignity, and vernacular literature.",
                "The 1776 American Declaration drafted by Thomas Jefferson established republican self-government.",
                "The 1789 French Revolution dismantled Estates privileges under the motto Liberty, Equality, Fraternity.",
                "The 1917 Russian Revolution replaced Tsarist autocracy under Bolshevik leadership.",
            ],
            "ml": [
                "14-ാം നൂറ്റാണ്ടിൽ ഫ്ലോറൻസ്, വെനീസ് തുടങ്ങിയ ഇറ്റാലിയൻ നഗരങ്ങളിലാണ് യൂറോപ്യൻ നവോത്ഥാനം ആരംഭിച്ചത്.",
                "മതകേന്ദ്രീകൃത ചിന്തയിൽ നിന്ന് മനുഷ്യയുക്തിയിലേക്കും പ്രാദേശിക ഭാഷാസാഹിത്യത്തിലേക്കും മാനവികത വഴിമാറി.",
                "1776-ലെ അമേരിക്കൻ സ്വാതന്ത്ര്യ പ്രഖ്യാപനം (തോമസ് ജെഫേഴ്സൺ) റിപ്പബ്ലിക്കൻ ഭരണം സ്ഥാപിച്ചു.",
                "1789-ലെ ഫ്രഞ്ച് വിപ്ലവം സ്വാതന്ത്ര്യം, സമത്വം, സാഹോദര്യം എന്നീ ആശയങ്ങൾ ഉയർത്തി ഫ്യൂഡൽ ആനുകൂല്യങ്ങൾ അവസാനിപ്പിച്ചു.",
                "1917-ലെ റഷ്യൻ വിപ്ലവം ബോൾഷെവിക് നേതൃത്വത്തിൽ സാർ ഏകാധിപത്യത്തെ അട്ടിമറിച്ചു.",
            ],
        },
        "citations": [
            cit_tb("cit-wh-scert1", "scert-kl-std10-social1-part1-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part1-en", 1, 7, 26, "Humanism and Italian Renaissance cities"),
            cit_tb("cit-wh-scert2", "scert-kl-std10-social1-part1-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part1-en", 2, 27, 46, "Liberty, Equality, Fraternity & French/American Revolutions"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-wh-1", "label": {"en": "Cradle of Renaissance", "ml": "നവോത്ഥാനത്തിന്റെ ഈറ്റില്ലം"}, "detail": {"en": "Florence (Italy), patronized by the Medici family", "ml": "ഫ്ലോറൻസ് (ഇറ്റലി), മെഡിചി കുടുംബത്തിന്റെ പ്രോത്സാഹനം"}, "citation_ids": ["cit-wh-scert1"]},
            {"fact_id": "fact-wh-2", "label": {"en": "Father of Humanism", "ml": "മാനവികതയുടെ പിതാവ്"}, "detail": {"en": "Petrarch (Francis Petrarch)", "ml": "പെട്രാർക്ക്"}, "citation_ids": ["cit-wh-scert1"]},
            {"fact_id": "fact-wh-3", "label": {"en": "Printing Press (1439)", "ml": "അച്ചടിയന്ത്രം (1439)"}, "detail": {"en": "Johannes Gutenberg invented movable metal type in Germany", "ml": "ജോഹന്നാസ് ഗുട്ടൻബർഗ് ജർമ്മനിയിൽ വികസിപ്പിച്ചു"}, "citation_ids": ["cit-wh-scert1"]},
            {"fact_id": "fact-wh-4", "label": {"en": "French Revolution (1789)", "ml": "ഫ്രഞ്ച് വിപ്ലവം (1789)"}, "detail": {"en": "Fall of Bastille on 14 July 1789; Estates General convened under Louis XVI", "ml": "1789 ജൂലൈ 14-ന് ബാസ്റ്റിൽ കോട്ട തകർക്കൽ; ലൂയി പതിനാറാമൻ"}, "citation_ids": ["cit-wh-scert2"]},
            {"fact_id": "fact-wh-5", "label": {"en": "United Nations Founded", "ml": "ഐക്യരാഷ്ട്രസഭ സ്ഥാപിതമായത്"}, "detail": {"en": "24 October 1945 (San Francisco Charter)", "ml": "1945 ഒക്ടോബർ 24"}, "citation_ids": ["cit-wh-scert2"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Renaissance Masters", "ml": "നവോത്ഥാന പ്രതിഭകൾ"}, "hook": {"en": "D-V-M-R: Da Vinci (Mona Lisa), Michelangelo (David), Raphael (School of Athens)", "ml": "ഡാ-മി-റാ: ഡാവിഞ്ചി (മൊണാലിസ), മൈക്കലാഞ്ചലോ (ഡേവിഡ്), റാഫേൽ (സ്കൂൾ ഓഫ് ഏഥൻസ്)"}},
            {"target_concept": {"en": "Three Estates of France", "ml": "ഫ്രാൻസിലെ മൂന്ന് എസ്റ്റേറ്റുകൾ"}, "hook": {"en": "Clergy (First) + Nobility (Second) taxed ZERO -> Peasants/Bourgeoisie (Third) paid ALL", "ml": "പുരോഹിതർ (1) + പ്രഭുക്കന്മാർ (2) നികുതി മുക്തർ -> സാധാരണക്കാർ (3) മുഴുവൻ നികുതി ഭാരം വഹിച്ചു"}},
        ],
        "mcq_specs": [
            ("Which Italian family famously patronized arts and humanism in Florence?", "ഫ്ലോറൻസിൽ കലയെയും മാനവികതയെയും പ്രോത്സാഹിപ്പിച്ച ഇറ്റാലിയൻ കുടുംബം?", ("Habsburg", "ഹാബ്സ്ബർഗ്"), ("Medici", "മെഡിചി"), ("Bourbon", "ബോർബൺ"), ("Tudor", "ട്യൂഡർ"), "B", "The Medici rulers funded scholars and artists in Florence.", "ഫ്ലോറൻസിലെ മെഡിചി ഭരണാധികാരികൾ പണ്ഡിതരെയും കലാകാരന്മാരെയും പ്രോത്സാഹിപ്പിച്ചു.", "cit-wh-scert1"),
            ("Who wrote 'Divine Comedy' in the Tuscan vernacular?", "പ്രാദേശിക ടസ്കൻ ഭാഷയിൽ 'ഡിവൈൻ കോമഡി' രചിച്ചതാര്?", ("Dante Alighieri", "ദാന്തെ അലിഘിയേരി"), ("Boccaccio", "ബൊക്കാച്ചിയോ"), ("Machiavelli", "മാക്യവെല്ലി"), ("Erasmus", "ഇറാസ്മസ്"), "A", "Dante composed Divine Comedy in the regional language.", "പ്രാദേശിക ഭാഷയിൽ ഡിവൈൻ കോമഡി രചിച്ചത് ദാന്തെയാണ്.", "cit-wh-scert1"),
            ("Who is known as the 'Father of Humanism'?", "'മാനവികതയുടെ പിതാവ്' എന്നറിയപ്പെടുന്നതാര്?", ("Galileo", "ഗലീലിയോ"), ("Petrarch", "പെട്രാർക്ക്"), ("Copernicus", "കോപ്പർനിക്കസ്"), ("Martin Luther", "മാർട്ടിൻ ലൂഥർ"), "B", "Francesco Petrarch pioneered Renaissance humanism.", "ഫ്രാൻസിസ് പെട്രാർക്കാണ് മാനവികതയ്ക്ക് തുടക്കം കുറിച്ചത്.", "cit-wh-scert1"),
            ("Machiavelli's treatise on statecraft is titled:", "ഭരണതന്ത്രത്തെക്കുറിച്ചുള്ള മാക്യവെല്ലിയുടെ കൃതി ഏതാണ്?", ("Utopia", "യുട്ടോപ്പിയ"), ("The Prince", "ദ പ്രിൻസ്"), ("Social Contract", "സോഷ്യൽ കോൺട്രാക്ട്"), ("Leviathan", "ലെവിയാത്തൻ"), "B", "'The Prince' was authored by Niccolo Machiavelli.", "നിക്കോളോ മാക്യവെല്ലിയുടെ കൃതിയാണ് 'ദ പ്രിൻസ്'.", "cit-wh-scert1"),
            ("In which year did the storming of the Bastille spark the French Revolution?", "ബാസ്റ്റിൽ കോട്ടയുടെ പതനത്തോടെ ഫ്രഞ്ച് വിപ്ലവം ആരംഭിച്ച വർഷം?", ("1776", "1776"), ("1789", "1789"), ("1815", "1815"), ("1917", "1917"), "B", "Bastille fell on 14 July 1789.", "1789 ജൂലൈ 14-നാണ് ബാസ്റ്റിൽ കോട്ട തകർക്കപ്പെട്ടത്.", "cit-wh-scert2"),
            ("Who coined 'No taxation without representation' contextually via the American Stamp Act protests?", "അമേരിക്കൻ സ്വാതന്ത്ര്യ സമരത്തിൽ പ്രധാന പങ്കുവഹിച്ച മുദ്രാവാക്യം ഏതു നിയമത്തിനെതിരെ ഉയർന്നു?", ("Sugar & Stamp Acts", "ഷുഗർ & സ്റ്റാമ്പ് നിയമങ്ങൾ"), ("Corn Laws", "കോൺ നിയമങ്ങൾ"), ("Rowlatt Act", "റൗലറ്റ് നിയമം"), ("Reform Act", "പരിഷ്കരണ നിയമം"), "A", "Colonial taxation acts led to American resistance.", "ബ്രിട്ടീഷ് നികുതി നിയമങ്ങൾക്കെതിരെ 'പ്രാതിനിധ്യമില്ലാതെ നികുതിയില്ല' എന്ന മുദ്രാവാക്യം ഉയർന്നു.", "cit-wh-scert2"),
            ("Which French philosopher authored 'The Social Contract'?", "'സോഷ്യൽ കോൺട്രാക്ട്' എന്ന കൃതിയുടെ കർത്താവ്?", ("Voltaire", "വോൾട്ടയർ"), ("Montesquieu", "മൊണ്ടെസ്ക്യൂ"), ("Rousseau", "റൂസ്സോ"), ("Diderot", "ഡിദറോ"), "C", "Jean-Jacques Rousseau wrote The Social Contract.", "ജീൻ ജാക്വസ് റൂസ്സോയാണ് സോഷ്യൽ കോൺട്രാക്ട് രചിച്ചത്.", "cit-wh-scert2"),
            ("Thomas Paine's pamphlet urging American independence was:", "അമേരിക്കൻ സ്വാതന്ത്ര്യത്തിന് പ്രചോദനമായ തോമസ് പെയ്നിന്റെ ലഘുലേഖ?", ("Common Sense", "കോമൺ സെൻസ്"), ("Spirit of Laws", "സ്പിരിറ്റ് ഓഫ് ലോസ്"), ("Praise of Folly", "പ്രെയ്സ് ഓഫ് ഫോളി"), ("Rights of Man", "റൈറ്റ്സ് ഓഫ് മാൻ"), "A", "Common Sense (1776) rallied colonists.", "1776-ൽ തോമസ് പെയ്ൻ പ്രസിദ്ധീകരിച്ച 'കോമൺ സെൻസ്' വലിയ സ്വാധീനം ചെലുത്തി.", "cit-wh-scert2"),
            ("Who developed the heliocentric model stating Earth revolves around the Sun?", "സൂര്യകേന്ദ്ര സിദ്ധാന്തം ആവിഷ്കരിച്ച ശാസ്ത്രജ്ഞൻ?", ("Ptolemy", "ടോളമി"), ("Copernicus", "കോപ്പർനിക്കസ്"), ("Kepler", "കെപ്ലർ"), ("Newton", "ന്യൂട്ടൺ"), "B", "Nicolaus Copernicus challenged geocentric astronomy.", "നിക്കോളാസ് കോപ്പർനിക്കസാണ് സൂര്യകേന്ദ്ര സിദ്ധാന്തം അവതരിപ്പിച്ചത്.", "cit-wh-scert1"),
            ("When is United Nations Day observed annually?", "ഐക്യരാഷ്ട്രസഭാ ദിനമായി ആചരിക്കുന്നത് എന്ന്?", ("10 December", "ഡിസംബർ 10"), ("24 October", "ഒക്ടോബർ 24"), ("14 July", "ജൂലൈ 14"), ("4 July", "ജൂലൈ 4"), "B", "The UN Charter took effect on 24 October 1945.", "1945 ഒക്ടോബർ 24-ന് യു.എൻ ചാർട്ടർ പ്രാബല്യത്തിൽ വന്നു.", "cit-wh-scert2"),
        ],
    },

    # 2. Core: general-science
    {
        "lesson_id": "lesson-general-science-optics-electricity",
        "module_id": "general-science",
        "topic_id": "general-science-physics",
        "title": {
            "en": "Light, Optics & Everyday Electricity",
            "ml": "പ്രകാശം, പ്രകാശശാസ്ത്രം, നിത്യജീവിതത്തിലെ വൈദ്യുതി",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "Concave mirrors form real or magnified erect images and are used in headlights and shaving mirrors.",
                "Convex mirrors always form diminished, virtual erect images offering a wide field of view for rear-view mirrors.",
                "Snell's law governs refraction; total internal reflection powers optical fibers and causes mirages.",
                "Ohm's law states V = I x R at constant temperature; SI unit of resistance is ohm.",
                "Household AC supply in India is 230 V, 50 Hz connected in parallel so devices draw independent current.",
            ],
            "ml": [
                "കോൺകേവ് ദർപ്പണങ്ങൾ വലുതാക്കിയതോ യഥാർത്ഥമായതോ ആയ പ്രതിബിംബം നൽകുന്നതിനാൽ ഹെഡ്‌ലൈറ്റുകളിലും ഷേവിംഗ് കണ്ണാടികളിലും ഉപയോഗിക്കുന്നു.",
                "കോൺവെക്സ് ദർപ്പണം എപ്പോഴും ചെറുതും നിവർന്നതുമായ മിഥ്യാ പ്രതിബിംബം നൽകുന്നതിനാൽ വാഹനങ്ങളിൽ റിയർ-വ്യൂ മിററായി ഉപയോഗിക്കുന്നു.",
                "പൂർണ്ണ ആന്തരിക പ്രതിഫലനം ഒപ്റ്റിക്കൽ ഫൈബറുകളിലും മരീചികയിലും പ്രവർത്തിക്കുന്നു.",
                "സ്ഥിരമായ താപനിലയിൽ V = I x R എന്നതാണ് ഓം നിയമം; പ്രതിരോധത്തിന്റെ SI യൂണിറ്റ് ഓം ആണ്.",
                "ഇന്ത്യയിലെ ഗാർഹിക എ.സി വൈദ്യുതി 230 V, 50 Hz ആണ്; ഉപകരണങ്ങൾ സമാന്തരമായി (parallel) ഘടിപ്പിക്കുന്നു.",
            ],
        },
        "citations": [
            cit_tb("cit-phy-scert1", "scert-kl-std10-physics-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-physics-part1-ml", 1, 1, 88, "Refraction, lenses, vision, and domestic circuits"),
            cit_tb("cit-phy-scert2", "scert-kl-std10-physics-part2-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-physics-part2-ml", 1, 27, 72, "Electromagnetism and electric power transmission"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-phy-1", "label": {"en": "Lens Power Formula", "ml": "ലെൻസിന്റെ പവർ"}, "detail": {"en": "P = 1 / f (metres), SI unit: Dioptre (D)", "ml": "P = 1 / f (മീറ്ററിൽ), SI യൂണിറ്റ്: ഡയോപ്റ്റർ (D)"}, "citation_ids": ["cit-phy-scert1"]},
            {"fact_id": "fact-phy-2", "label": {"en": "Myopia Correction", "ml": "ഹ്രസ്വദൃഷ്ടി പരിഹാരം"}, "detail": {"en": "Corrected using a concave lens (diverging)", "ml": "കോൺകേവ് ലെൻസ് ഉപയോഗിക്കുന്നു"}, "citation_ids": ["cit-phy-scert1"]},
            {"fact_id": "fact-phy-3", "label": {"en": "Blue Colour of Sky", "ml": "ആകാശത്തിന്റെ നീലനിറം"}, "detail": {"en": "Rayleigh scattering of shorter blue wavelengths", "ml": "തരംഗദൈർഘ്യം കുറഞ്ഞ നീല നിറത്തിന്റെ വിസരണം (Scattering)"}, "citation_ids": ["cit-phy-scert1"]},
            {"fact_id": "fact-phy-4", "label": {"en": "Joule Heating Law", "ml": "ജൂൾ നിയമം"}, "detail": {"en": "H = I^2 R t (heating element: Nichrome)", "ml": "H = I^2 R t (താപന കോയിൽ: നിക്രോം)"}, "citation_ids": ["cit-phy-scert2"]},
            {"fact_id": "fact-phy-5", "label": {"en": "Indian Household Supply", "ml": "ഇന്ത്യയിലെ ഗാർഹിക വൈദ്യുതി"}, "detail": {"en": "230 V, 50 Hz alternating current (AC)", "ml": "230 V, 50 Hz പ്രത്യാവർത്തി ധാരാ വൈദ്യുതി"}, "citation_ids": ["cit-phy-scert2"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Myopia vs Hypermetropia", "ml": "ഹ്രസ്വദൃഷ്ടിയും ദീർഘദൃഷ്ടിയും"}, "hook": {"en": "My-CAVE (Myopia -> Concave lens); Hyper-VEX (Hypermetropia -> Convex lens)", "ml": "ഹ്ര-കേവ് (ഹ്രസ്വദൃഷ്ടി -> കോൺകേവ്); ദീ-വെക്സ് (ദീർഘദൃഷ്ടി -> കോൺവെക്സ്)"}},
            {"target_concept": {"en": "Rainbow Order", "ml": "മഴവില്ലിലെ നിറങ്ങൾ"}, "hook": {"en": "VIBGYOR: Violet bends most (short wavelength), Red bends least (long wavelength)", "ml": "VIBGYOR: വയലറ്റ് ഏറ്റവും കൂടുതൽ വ്യതിചലിക്കുന്നു, ചുവപ്പ് ഏറ്റവും കുറവ്"}},
        ],
        "mcq_specs": [
            ("Which mirror is used as a rear-view mirror in vehicles?", "വാഹനങ്ങളിൽ റിയർ-വ്യൂ മിററായി ഉപയോഗിക്കുന്ന ദർപ്പണം?", ("Plane mirror", "സമതല ദർപ്പണം"), ("Convex mirror", "കോൺവെക്സ് ദർപ്പണം"), ("Concave mirror", "കോൺകേവ് ദർപ്പണം"), ("Parabolic mirror", "പരാബോളിക് ദർപ്പണം"), "B", "Convex mirrors provide a wider field of view and always give erect images.", "കോൺവെക്സ് ദർപ്പണം കൂടുതൽ വീക്ഷണപരിധിയും നിവർന്ന പ്രതിബിംബവും നൽകുന്നു.", "cit-phy-scert1"),
            ("What is the SI unit of electric power?", "വൈദ്യുത പവറിന്റെ SI യൂണിറ്റ് എന്താണ്?", ("Joule", "ജൂൾ"), ("Volt", "വോൾട്ട്"), ("Watt", "വാട്ട്"), ("Ampere", "ആമ്പിയർ"), "C", "Electric power is measured in Watts (Joule/second).", "വൈദ്യുത പവറിന്റെ യൂണിറ്റ് വാട്ട് (Watt) ആണ്.", "cit-phy-scert2"),
            ("Optical fibres work on the principle of:", "ഒപ്റ്റിക്കൽ ഫൈബറുകൾ പ്രവർത്തിക്കുന്ന തത്വം:", ("Diffraction", "വിഭംഗനം"), ("Dispersion", "പ്രകീർണ്ണനം"), ("Total Internal Reflection", "പൂർണ്ണ ആന്തരിക പ്രതിഫലനം"), ("Polarization", "ധ്രുവീകരണം"), "C", "Signals bounce inside core cladding via total internal reflection.", "പൂർണ്ണ ആന്തരിക പ്രതിഫലനത്തിലൂടെയാണ് പ്രകാശതരംഗങ്ങൾ സഞ്ചരിക്കുന്നത്.", "cit-phy-scert1"),
            ("What lens corrects short-sightedness (myopia)?", "ഹ്രസ്വദൃഷ്ടി പരിഹരിക്കാൻ ഉപയോഗിക്കുന്ന ലെൻസ്?", ("Convex lens", "കോൺവെക്സ് ലെൻസ്"), ("Concave lens", "കോൺകേവ് ലെൻസ്"), ("Bifocal only", "ബൈഫോക്കൽ മാത്രം"), ("Cylindrical lens", "സിലിണ്ട്രിക്കൽ ലെൻസ്"), "B", "A concave lens diverges incoming rays onto the retina.", "കോൺകേവ് ലെൻസ് ഉപയോഗിച്ച് പ്രതിബിംബം റെറ്റിനയിൽ വീഴ്ത്തുന്നു.", "cit-phy-scert1"),
            ("What is the focal length of a lens of power +2 D?", "+2 D പവറുള്ള ലെൻസിന്റെ ഫോക്കസ് ദൂരം എത്ര?", ("+0.5 m", "+0.5 മീ"), ("-0.5 m", "-0.5 മീ"), ("+2 m", "+2 മീ"), ("+5 m", "+5 മീ"), "A", "f = 1/P = 1/2 = +0.5 m.", "f = 1/P = 1/2 = +0.5 മീറ്റർ.", "cit-phy-scert1"),
            ("Which alloy is commonly used as the heating element in electric irons?", "ഇസ്തിരിപ്പെട്ടിയിൽ താപന കോയിലായി ഉപയോഗിക്കുന്ന ലോഹസങ്കരം?", ("Solder", "സോൾഡർ"), ("Nichrome", "നിക്രോം"), ("Brass", "പിച്ചള"), ("Invar", "ഇൻവാർ"), "B", "Nichrome has high resistivity and high melting point.", "ഉയർന്ന പ്രതിരോധകതയും ദ്രവണാങ്കവുമുള്ള നിക്രോം ആണ് ഉപയോഗിക്കുന്നത്.", "cit-phy-scert2"),
            ("A fuse wire is always connected in which manner to the live wire?", "ഫ്യൂസ് വയർ ലൈവ് വയറുമായി എങ്ങനെ ഘടിപ്പിക്കുന്നു?", ("Series", "ശ്രേണിയിൽ"), ("Parallel", "സമാന്തരമായി"), ("To neutral only", "ന്യൂട്രലിൽ മാത്രം"), ("Earth pin", "എർത്ത് പിൻ"), "A", "Connecting fuse in series with live wire breaks overload current.", "ഓവർലോഡ് ഉണ്ടാകുമ്പോൾ വൈദ്യുതി വിച്ഛേദിക്കാൻ ശ്രേണിയിൽ (Series) ഘടിപ്പിക്കുന്നു.", "cit-phy-scert2"),
            ("The blue colour of a clear daytime sky is caused by:", "ആകാശത്തിന്റെ നീലനിറത്തിന് കാരണമായ പ്രതിഭാസം:", ("Refraction", "അപവർത്തനം"), ("Rayleigh scattering", "വിസരണം"), ("Interference", "വ്യതികരണം"), ("Reflection", "പ്രതിഫലനം"), "B", "Short blue wavelengths scatter more intensely in air.", "തരംഗദൈർഘ്യം കുറഞ്ഞ നീല നിറത്തിന് വിസരണം കൂടുതൽ നടക്കുന്നു.", "cit-phy-scert1"),
            ("Which instrument measures electric current?", "വൈദ്യുത പ്രവാഹതീവ്രത അളക്കാനുള്ള ഉപകരണം?", ("Voltmeter", "വോൾട്ട്‌മീറ്റർ"), ("Ammeter", "അമ്മീറ്റർ"), ("Barometer", "ബാരോമീറ്റർ"), ("Ohmmeter", "ഓംമീറ്റർ"), "B", "Ammeter connected in series measures amperes.", "ശ്രേണിയിൽ ഘടിപ്പിക്കുന്ന അമ്മീറ്റർ കറന്റ് അളക്കുന്നു.", "cit-phy-scert2"),
            ("What is the frequency of domestic AC electricity in India?", "ഇന്ത്യയിലെ ഗാർഹിക എ.സി വൈദ്യുതിയുടെ ആവൃത്തി എത്രയാണ്?", ("60 Hz", "60 Hz"), ("100 Hz", "100 Hz"), ("50 Hz", "50 Hz"), ("25 Hz", "25 Hz"), "C", "Standard Indian AC frequency is 50 cycles per second.", "ഇന്ത്യയിലെ സ്റ്റാൻഡേർഡ് എ.സി ആവൃത്തി 50 Hz ആണ്.", "cit-phy-scert2"),
        ],
    },

    # 3. Core: indian-geography
    {
        "lesson_id": "lesson-indian-geography-physiography-monsoon",
        "module_id": "indian-geography",
        "topic_id": "indian-geography-physiography",
        "title": {
            "en": "Physiography of India, Himalayas & Monsoon Dynamics",
            "ml": "ഇന്ത്യയുടെ ഭൂപ്രകൃതി, ഹിമാലയം, മൺസൂൺ",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "India spans five physiographic divisions: Northern Mountains, Great Plains, Peninsular Plateau, Coastal Plains, and Islands.",
                "The Himalayas comprise three parallel ranges: Himadri (Greater), Himachal (Lesser), and Siwaliks (Outer).",
                "Peninsular Plateau is the oldest landmass, bordered by the Western Ghats (Sahyadri) and Eastern Ghats.",
                "Southwest Monsoon hits the Kerala coast around June 1 as the Arabian Sea and Bay of Bengal branches.",
                "Northeast Monsoon (Retreating Monsoon) brings primary winter rainfall to Tamil Nadu and Coromandel Coast.",
            ],
            "ml": [
                "ഇന്ത്യയെ അഞ്ച് ഭൂപ്രകൃതി വിഭാഗങ്ങളായി തിരിക്കുന്നു: ഉത്തരപർവ്വത മേഖല, ഉത്തരമഹാസമതലം, ഉപദ്വീപീയ പീഠഭൂമി, തീരസമതലങ്ങൾ, ദ്വീപുകൾ.",
                "ഹിമാലയത്തിന് ഹിമാദ്രി, ഹിമാചൽ, സിവാലിക് എന്നിങ്ങനെ മൂന്ന് സമാന്തര നിരകളുണ്ട്.",
                "ഇന്ത്യയിലെ ഏറ്റവും പഴക്കമേറിയ ഭൂഭാഗമാണ് ഉപദ്വീപീയ പീഠഭൂമി; ഇതിനെ പശ്ചിമഘട്ടവും പൂർവ്വഘട്ടവും അതിർത്തി തിരിക്കുന്നു.",
                "തെക്കുപടിഞ്ഞാറൻ മൺസൂൺ ജൂൺ ആദ്യവാരം കേരളത്തിൽ പ്രവേശിച്ച് അറബിക്കടൽ, ബംഗാൾ ഉൾക്കടൽ ശാഖകളായി തിരിയുന്നു.",
                "വടക്കുകിഴക്കൻ മൺസൂൺ തമിഴ്‌നാട്ടിലും കോറമണ്ഡൽ തീരത്തും പ്രധാന ശൈത്യകാല മഴ നൽകുന്നു.",
            ],
        },
        "citations": [
            cit_tb("cit-ig-scert", "scert-kl-std10-social2-part1-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social2-part1-en", 1, 7, 128, "Himalayan ranges, peninsular rivers, and monsoon winds"),
            cit_tb("cit-ig-ncert", "ncert-official-textbooks", "https://ncert.nic.in/", "ncert-official-textbooks", 2, 7, 25, "NCERT Class XI India Physical Environment — Physiography"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-ig-1", "label": {"en": "Highest Peak in Peninsular India", "ml": "ഉപദ്വീപീയ ഇന്ത്യയിലെ ഏറ്റവും ഉയർന്ന കൊടുമുടി"}, "detail": {"en": "Anamudi (2,695 m) in Idukki district, Kerala", "ml": "ആനമുടി (2,695 മീ), ഇടുക്കി ജില്ല"}, "citation_ids": ["cit-ig-scert"]},
            {"fact_id": "fact-ig-2", "label": {"en": "Longest River of Peninsular India", "ml": "ദക്ഷിണേന്ത്യയിലെ ഏറ്റവും നീളം കൂടിയ നദി"}, "detail": {"en": "Godavari (Dakshin Ganga / Vridha Ganga)", "ml": "ഗോദാവരി (ദക്ഷിണ ഗംഗ)"}, "citation_ids": ["cit-ig-scert"]},
            {"fact_id": "fact-ig-3", "label": {"en": "Western & Eastern Ghats Junction", "ml": "പശ്ചിമ-പൂർവ്വ ഘട്ടങ്ങൾ സംഗമിക്കുന്നത്"}, "detail": {"en": "Nilgiri Hills", "ml": "നീലഗിരി കുന്നുകൾ"}, "citation_ids": ["cit-ig-scert"]},
            {"fact_id": "fact-ig-4", "label": {"en": "Black Cotton Soil (Regur)", "ml": "കറുത്ത മണ്ണ് (റിഗൂർ)"}, "detail": {"en": "Formed from basaltic lava rocks in the Deccan Trap", "ml": "ഡെക്കാൻ പീഠഭൂമിയിലെ ബസാൾട്ട് ശിലകളിൽ നിന്ന് രൂപപ്പെട്ടത്"}, "citation_ids": ["cit-ig-scert"]},
            {"fact_id": "fact-ig-5", "label": {"en": "Active Volcano in India", "ml": "ഇന്ത്യയിലെ സജീവ അഗ്നിപർവ്വതം"}, "detail": {"en": "Barren Island (Andaman Sea)", "ml": "ബാരൻ ദ്വീപ് (ആൻഡമാൻ കടൽ)"}, "citation_ids": ["cit-ig-ncert"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Himalayas North to South", "ml": "ഹിമാലയ നിരകൾ വടക്ക് നിന്ന് തെക്കോട്ട്"}, "hook": {"en": "Hi-Hi-Si: Himadri (highest snow) -> Himachal (valleys) -> Siwalik (outer foothills)", "ml": "ഹി-ഹി-സി: ഹിമാദ്രി (ഏറ്റവും ഉയർന്നത്) -> ഹിമാചൽ (മധ്യം) -> സിവാലിക് (അടിവാരം)"}},
            {"target_concept": {"en": "West-Flowing Peninsular Rivers", "ml": "പടിഞ്ഞാറോട്ടൊഴുകുന്ന നദികൾ"}, "hook": {"en": "Na-Ta-Ma-Sa: Narmada, Tapi, Mahi, Sabarmati drain into Arabian Sea via estuaries", "ml": "ന-ത-മ-സ: നർമ്മദ, താപ്തി, മാഹി, സബർമതി എന്നിവ അറബിക്കടലിൽ പതിക്കുന്നു"}},
        ],
        "mcq_specs": [
            ("Which is the highest peak in South / Peninsular India?", "ദക്ഷിണേന്ത്യയിലെ ഏറ്റവും ഉയർന്ന കൊടുമുടി ഏതാണ്?", ("Doddabetta", "ദൊഡ്ഡബെട്ട"), ("Anamudi", "ആനമുടി"), ("Mahendragiri", "മഹേന്ദ്രഗിരി"), ("Guru Shikhar", "ഗുരുശിഖർ"), "B", "Anamudi in Idukki rises to 2,695 metres.", "ഇടുക്കി ജില്ലയിലെ ആനമുടിക്ക് 2,695 മീറ്റർ ഉയരമുണ്ട്.", "cit-ig-scert"),
            ("Where do the Western Ghats and Eastern Ghats meet?", "പശ്ചിമഘട്ടവും പൂർവ്വഘട്ടവും സന്ധിക്കുന്ന മേഖല?", ("Cardamom Hills", "ഏലമല"), ("Nilgiri Hills", "നീലഗിരി കുന്നുകൾ"), ("Vindhya Range", "വിന്ധ്യാപർവ്വതം"), ("Satpura Range", "സത്പുര നിരകൾ"), "B", "The Nilgiris form the tri-junction plateau.", "നീലഗിരി കുന്നുകളിലാണ് ഇവ സംഗമിക്കുന്നത്.", "cit-ig-scert"),
            ("Which outermost Himalayan range is famous for longitudinal valleys called 'Duns'?", "'ഡൂണുകൾ' കാണപ്പെടുന്ന ഹിമാലയത്തിന്റെ ഏറ്റവും തെക്കേ നിര?", ("Himadri", "ഹിമാദ്രി"), ("Himachal", "ഹിമാചൽ"), ("Siwaliks", "സിവാലിക്"), ("Karakoram", "കാരക്കോറം"), "C", "Siwaliks border the northern plains with duns like Dehradun.", "സിവാലിക് നിരകളിലാണ് ഡെറാഡൂൺ പോലെയുള്ള ഡൂണുകൾ കാണപ്പെടുന്നത്.", "cit-ig-scert"),
            ("Which two major Peninsular rivers flow westward into the Arabian Sea through rift valleys?", "ഭ്രംശതാഴ്വരയിലൂടെ പടിഞ്ഞാറോട്ടൊഴുകി അറബിക്കടലിൽ പതിക്കുന്ന പ്രധാന നദികൾ?", ("Krishna & Kaveri", "കൃഷ്ണയും കാവേരിയും"), ("Narmada & Tapi", "നർമ്മദയും താപ്തിയും"), ("Mahanadi & Godavari", "മഹാനദിയും ഗോദാവരിയും"), ("Chambal & Betwa", "ചമ്പലും ബേത്‌വയും"), "B", "Narmada and Tapi form estuaries rather than deltas.", "നർമ്മദയും താപ്തിയും ഭ്രംശതാഴ്വരകളിലൂടെ പടിഞ്ഞാറോട്ടൊഴുകുന്നു.", "cit-ig-scert"),
            ("Which soil type is known as 'Regur' and is ideal for cotton cultivation?", "പരുത്തി കൃഷിക്ക് ഏറ്റവും അനുയോജ്യമായ 'റിഗൂർ' എന്നറിയപ്പെടുന്ന മണ്ണ്?", ("Alluvial soil", "എക്കൽ മണ്ണ്"), ("Laterite soil", "ലാറ്ററൈറ്റ് മണ്ണ്"), ("Black soil", "കറുത്ത മണ്ണ്"), ("Red soil", "ചെമ്മണ്ണ്"), "C", "Deccan black soil retains moisture cleanly for cotton.", "കറുത്ത മണ്ണ് അഥവാ റിഗൂർ മണ്ണാണ് പരുത്തി കൃഷിക്ക് ഉത്തമം.", "cit-ig-scert"),
            ("Which state receives major rainfall from the Northeast (Retreating) Monsoon?", "വടക്കുകിഴക്കൻ മൺസൂണിൽ നിന്ന് ഏറ്റവുമധികം മഴ ലഭിക്കുന്ന സംസ്ഥാനം?", ("Gujarat", "ഗുജറാത്ത്"), ("Tamil Nadu", "തമിഴ്‌നാട്"), ("Punjab", "പഞ്ചാബ്"), ("Rajasthan", "രാജസ്ഥാൻ"), "B", "Tamil Nadu's Coromandel coast receives Oct-Dec rain.", "ഒക്ടോബർ-ഡിസംബർ മാസങ്ങളിൽ തമിഴ്‌നാടിന് വടക്കുകിഴക്കൻ മൺസൂൺ മഴ നൽകുന്നു.", "cit-ig-scert"),
            ("India's only active volcano is situated on:", "ഇന്ത്യയിലെ ഏക സജീവ അഗ്നിപർവ്വതം സ്ഥിതി ചെയ്യുന്നതെവിടെ?", ("Lakshadweep", "ലക്ഷദ്വീപ്"), ("Barren Island", "ബാരൻ ദ്വീപ്"), ("Minicoy", "മിനിക്കോയ്"), ("Majuli", "മജുലി"), "B", "Barren Island lies in the Andaman archipelago.", "ആൻഡമാൻ കടലിലെ ബാരൻ ദ്വീപിലാണ് സ്ഥിതി ചെയ്യുന്നത്.", "cit-ig-ncert"),
            ("Pre-monsoon thunder showers helping mango ripening in Kerala/Karnataka are called:", "കേരളത്തിലും കർണാടകയിലും വേനൽമഴയായി ലഭിക്കുന്ന കാറ്റും മഴയും:", ("Loo", "ലൂ"), ("Kalbaisakhi", "കൽബൈശാഖി"), ("Mango Showers", "മാങ്ങാ മഴ"), ("Blossom Showers only", "ബ്ലോസം മാത്രം"), "C", "Mango showers aid pre-monsoon ripening across Kerala coastal belt.", "മാമ്പഴം പഴുക്കാൻ സഹായിക്കുന്നതിനാൽ ഇവയെ മാങ്ങാ മഴ (Mango Showers) എന്ന് വിളിക്കുന്നു.", "cit-ig-scert"),
            ("Alluvial soil deposited along river plains comprises newer fertile alluvium named:", "നദീതടങ്ങളിൽ പുതിയതായി നിക്ഷേപിക്കപ്പെടുന്ന ഫലഭൂയിഷ്ഠമായ എക്കൽ മണ്ണ്:", ("Bhangar", "ഭംഗർ"), ("Khadar", "ഖാദർ"), ("Kankar", "കങ്കർ"), ("Bhabar", "ഭാബർ"), "B", "Khadar is renewed annually by floods; Bhangar is older.", "എല്ലാ വർഷവും പുതുക്കപ്പെടുന്ന പുതിയ എക്കൽ മണ്ണാണ് ഖാദർ.", "cit-ig-scert"),
            ("Which pass connects Sikkim with the Chumbi Valley in Tibet?", "സിക്കിമിനെ ടിബറ്റുമായി ബന്ധിപ്പിക്കുന്ന ചുരം?", ("Zoji La", "സോജി ലാ"), ("Shipki La", "ഷിപ്കി ലാ"), ("Nathu La", "നാഥു ലാ"), ("Banihal", "ബനിഹാൽ"), "C", "Nathu La and Jelep La lie in Sikkim.", "നാഥു ലാ ചുരം സിക്കിമിലാണ് സ്ഥിതി ചെയ്യുന്നത്.", "cit-ig-scert"),
        ],
    },

    # 4. Core: indian-history
    {
        "lesson_id": "lesson-indian-history-national-movement",
        "module_id": "indian-history",
        "topic_id": "indian-history-freedom-movement",
        "title": {
            "en": "Indian National Movement: Gandhian Era to Independence",
            "ml": "ഇന്ത്യൻ സ്വാതന്ത്ര്യ സമരം: ഗാന്ധിയൻ യുഗം മുതൽ സ്വാതന്ത്ര്യം വരെ",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Mahatma Gandhi returned to India on 9 January 1915 and led early satyagrahas at Champaran, Ahmedabad, and Kheda.",
                "Rowlatt Act protests culminated in the Jallianwala Bagh massacre on 13 April 1919.",
                "Non-Cooperation (1920) united Khilafat and Swaraj demands before suspension after Chauri Chaura (1922).",
                "Lahore Congress (1929) declared Poorna Swaraj, followed by Dandi Salt March (12 March 1930).",
                "Quit India (8 August 1942) and INA under Subhas Chandra Bose accelerated India's freedom in 1947.",
            ],
            "ml": [
                "1915 ജനുവരി 9-ന് മഹാത്മാഗാന്ധി ഇന്ത്യയിൽ തിരിച്ചെത്തി; ചമ്പാരൻ, അഹമ്മദാബാദ്, ഖേദ സമരങ്ങൾക്ക് നേതൃത്വം നൽകി.",
                "റൗലറ്റ് നിയമത്തിനെതിരായ പ്രതിഷേധങ്ങൾക്കിടെ 1919 ഏപ്രിൽ 13-ന് ജാലിയൻവാലാബാഗ് കൂട്ടക്കൊല നടന്നു.",
                "1920-ലെ നിസ്സഹകരണ പ്രസ്ഥാനം 1922-ലെ ചൗരി ചൗരാ സംഭവത്തെത്തുടർന്ന് പിൻവലിച്ചു.",
                "1929-ലെ ലാഹോർ സമ്മേളനം പൂർണ്ണ സ്വരാജ് പ്രഖ്യാപിക്കുകയും 1930 മാർച്ച് 12-ന് ദണ്ഡിയാത്ര ആരംഭിക്കുകയും ചെയ്തു.",
                "1942 ആഗസ്റ്റ് 8-ലെ ക്വിറ്റ് ഇന്ത്യാ പ്രക്ഷോഭവും സുഭാഷ് ചന്ദ്രബോസിന്റെ ഐ.എൻ.എ പോരാട്ടവും 1947-ൽ സ്വാതന്ത്ര്യത്തിലേക്ക് നയിച്ചു.",
            ],
        },
        "citations": [
            cit_tb("cit-ih-scert1", "scert-kl-std10-social1-part1-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part1-en", 4, 65, 86, "Gandhian struggles, Salt Satyagraha, and Quit India"),
            cit_tb("cit-ih-scert2", "scert-kl-std10-social1-part2-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part2-en", 6, 7, 26, "Mass Movement for Freedom & Subhas Chandra Bose"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-ih-1", "label": {"en": "First Gandhian Satyagraha in India", "ml": "ഇന്ത്യയിലെ ഗാന്ധിജിയുടെ ആദ്യ സത്യാഗ്രഹം"}, "detail": {"en": "Champaran (1917, Bihar) against Indigo planters (Tinkathia)", "ml": "ചമ്പാരൻ സമരം (1917) — നീലം കർഷകർക്കായി"}, "citation_ids": ["cit-ih-scert1"]},
            {"fact_id": "fact-ih-2", "label": {"en": "Poorna Swaraj Resolution (1929)", "ml": "പൂർണ്ണ സ്വരാജ് പ്രമേയം (1929)"}, "detail": {"en": "Passed at Lahore Session presided by Jawaharlal Nehru", "ml": "ജവഹർലാൽ നെഹ്റു അധ്യക്ഷനായ ലാഹോർ സമ്മേളനം"}, "citation_ids": ["cit-ih-scert1"]},
            {"fact_id": "fact-ih-3", "label": {"en": "Swaraj Party (1923)", "ml": "സ്വരാജ് പാർട്ടി (1923)"}, "detail": {"en": "Founded by C.R. Das and Motilal Nehru", "ml": "സി.ആർ. ദാസും മോത്തിലാൽ നെഹ്റുവും ചേർന്ന് രൂപീകരിച്ചു"}, "citation_ids": ["cit-ih-scert2"]},
            {"fact_id": "fact-ih-4", "label": {"en": "Forward Bloc (1939)", "ml": "ഫോർവേഡ് ബ്ലോക്ക് (1939)"}, "detail": {"en": "Founded by Subhas Chandra Bose", "ml": "സുഭാഷ് ചന്ദ്രബോസ് രൂപീകരിച്ചു"}, "citation_ids": ["cit-ih-scert2"]},
            {"fact_id": "fact-ih-5", "label": {"en": "Payyanur Salt Satyagraha (1930)", "ml": "പയ്യന്നൂർ ഉപ്പുസത്യാഗ്രഹം (1930)"}, "detail": {"en": "Led by K. Kelappan ('Kerala Gandhi')", "ml": "കെ. കേളപ്പൻ ('കേരള ഗാന്ധി') നേതൃത്വം നൽകി"}, "citation_ids": ["cit-ih-scert2"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Early Gandhi Trio (1917-18)", "ml": "ഗാന്ധിജിയുടെ ആദ്യകാല സമരങ്ങൾ (CAK)"}, "hook": {"en": "CAK: Champaran (1917, Indigo) -> Ahmedabad (1918, Mill strike) -> Kheda (1918, Crop failure)", "ml": "ച-അ-ഖേ: ചമ്പാരൻ (1917) -> അഹമ്മദാബാദ് (1918) -> ഖേദ (1918)"}},
            {"target_concept": {"en": "1942 Quit India Call", "ml": "1942 ക്വിറ്റ് ഇന്ത്യാ ആഹ്വാനം"}, "hook": {"en": "8 August 1942 at Gowalia Tank, Bombay: 'Do or Die'", "ml": "1942 ആഗസ്റ്റ് 8, ബോംബെ ഗോവാലിയ ടാങ്ക് മൈതാനം: 'പ്രവർത്തിക്കുക അല്ലെങ്കിൽ മരിക്കുക'"}},
        ],
        "mcq_specs": [
            ("Pravasi Bharatiya Divas (Jan 9) commemorates which 1915 event?", "പ്രവാസി ഭാരതീയ ദിവസ് (ജനുവരി 9) ഏത് 1915 സംഭവത്തിന്റെ സ്മരണാർത്ഥമാണ്?", ("Swadeshi start", "സ്വദേശി ആരംഭം"), ("Gandhi's return from South Africa", "ഗാന്ധിജി ദക്ഷിണാഫ്രിക്കയിൽ നിന്ന് മടങ്ങിയത്"), ("Lucknow Pact", "ലക്നൗ കരാർ"), ("Ghadar foundation", "ഗദ്ദർ രൂപീകരണം"), "B", "Gandhi landed at Bombay on 9 January 1915.", "1915 ജനുവരി 9-നാണ് ഗാന്ധിജി ദക്ഷിണാഫ്രിക്കയിൽ നിന്ന് മടങ്ങിയെത്തിയത്.", "cit-ih-scert1"),
            ("Who founded the All India Forward Bloc in 1939?", "1939-ൽ ഓൾ ഇന്ത്യ ഫോർവേഡ് ബ്ലോക്ക് സ്ഥാപിച്ചതാര്?", ("Bhagat Singh", "ഭഗത് സിംഗ്"), ("Subhas Chandra Bose", "സുഭാഷ് ചന്ദ്രബോസ്"), ("Jawaharlal Nehru", "ജവഹർലാൽ നെഹ്റു"), ("C.R. Das", "സി.ആർ. ദാസ്"), "B", "Bose formed Forward Bloc after stepping down as Congress President.", "കോൺഗ്രസ് അധ്യക്ഷസ്ഥാനം രാജിവെച്ച ശേഷം സുഭാഷ് ചന്ദ്രബോസ് രൂപീകരിച്ചു.", "cit-ih-scert2"),
            ("Which play by Dinabandhu Mitra exposed indigo planter oppression?", "നീലം കർഷകരുടെ ചൂഷണം തുറന്നുകാട്ടിയ ദീനബന്ധു മിത്രയുടെ നാടകം?", ("Anandamath", "ആനന്ദമഠം"), ("Nil Darpan", "നീൽ ദർപ്പൺ"), ("Gora", "ഗോര"), ("Pather Panchali", "പഥേർ പാഞ്ചാലി"), "B", "Nil Darpan vividly depicted indigo farmers' plight.", "നീൽ ദർപ്പൺ ബംഗാളിലെ നീലം കർഷകരുടെ ദുരിതം വരച്ചുകാട്ടി.", "cit-ih-scert1"),
            ("Who founded the Home Rule League alongside Annie Besant in 1916?", "1916-ൽ ആനി ബസന്റിനൊപ്പം ഹോം റൂൾ പ്രസ്ഥാനത്തിന് നേതൃത്വം നൽകിയതാര്?", ("Gokhale", "ഗോഖലെ"), ("Bal Gangadhar Tilak", "ബാലഗംഗാധര തിലക്"), ("Lala Lajpat Rai", "ലാലാ ലജ്പത് റായ്"), ("Aurobindo", "അരബിന്ദോ"), "B", "Tilak (Pune) and Besant (Madras) led the two leagues.", "തിലകനും ആനി ബസന്റുമാണ് ഹോം റൂൾ പ്രസ്ഥാനം നയിച്ചത്.", "cit-ih-scert1"),
            ("On which date did Mahatma Gandhi begin the Dandi Salt March?", "മഹാത്മാഗാന്ധി ദണ്ഡിയാത്ര ആരംഭിച്ച തീയതി ഏത്?", ("26 January 1930", "1930 ജനുവരി 26"), ("12 March 1930", "1930 മാർച്ച് 12"), ("6 April 1930", "1930 ഏപ്രിൽ 6"), ("8 August 1942", "1942 ആഗസ്റ്റ് 8"), "B", "The march began on 12 March 1930 from Sabarmati Ashram.", "1930 മാർച്ച് 12-ന് സബർമതി ആശ്രമത്തിൽ നിന്ന് ആരംഭിച്ചു.", "cit-ih-scert1"),
            ("Who led the Salt Satyagraha march from Kozhikode to Payyanur?", "കോഴിക്കോട്ടുനിന്ന് പയ്യന്നൂരിലേക്ക് ഉപ്പുസത്യാഗ്രഹ ജാഥ നയിച്ചതാര്?", ("A.K. Gopalan", "എ.കെ. ഗോപാലൻ"), ("K. Kelappan", "കെ. കേളപ്പൻ"), ("T.K. Madhavan", "ടി.കെ. മാധവൻ"), ("Mannathu Padmanabhan", "മന്നത്ത് പത്മനാഭൻ"), "B", "K. Kelappan led Kerala's Payyanur Salt Satyagraha in April 1930.", "1930 ഏപ്രിലിൽ കെ. കേളപ്പനാണ് പയ്യന്നൂർ ഉപ്പുസത്യാഗ്രഹം നയിച്ചത്.", "cit-ih-scert2"),
            ("Which incident prompted Gandhi to suspend the Non-Cooperation Movement in 1922?", "1922-ൽ നിസ്സഹകരണ പ്രസ്ഥാനം പിൻവലിക്കാൻ ഗാന്ധിജിയെ പ്രേരിപ്പിച്ച സംഭവം?", ("Kakori Conspiracy", "കാക്കോരി കേസ്"), ("Chauri Chaura incident", "ചൗരി ചൗരാ സംഭവം"), ("Lahore Conspiracy", "ലാഹോർ കേസ്"), ("Wagon Tragedy", "വാഗൺ ട്രാജഡി"), "B", "Police station arson at Chauri Chaura led to suspension.", "ചൗരി ചൗരാ സംഭവത്തെത്തുടർന്ന് അഹിംസ ലംഘിക്കപ്പെട്ടതിനാൽ സമരം നിർത്തിവച്ചു.", "cit-ih-scert1"),
            ("The Swaraj Party was formed in 1923 by Motilal Nehru and:", "1923-ൽ മോത്തിലാൽ നെഹ്റുവിനൊപ്പം സ്വരാജ് പാർട്ടി സ്ഥാപിച്ചതാര്?", ("C.R. Das", "സി.ആർ. ദാസ്"), ("Sardar Patel", "സർദാർ പട്ടേൽ"), ("Rajagopalachari", "രാജഗോപാലാചാരി"), ("B.R. Ambedkar", "ബി.ആർ. അംബേദ്കർ"), "A", "C.R. Das was President and Motilal Nehru Secretary.", "സി.ആർ. ദാസ് അധ്യക്ഷനും മോത്തിലാൽ നെഹ്റു സെക്രട്ടറിയുമായിരുന്നു.", "cit-ih-scert2"),
            ("Where did Mahatma Gandhi give the slogan 'Do or Die' in 1942?", "1942-ൽ 'പ്രവർത്തിക്കുക അല്ലെങ്കിൽ മരിക്കുക' എന്ന ആഹ്വാനം ഗാന്ധിജി നൽകിയതെവിടെ?", ("Sabarmati", "സബർമതി"), ("Bombay (Gowalia Tank)", "ബോംബെ (ഗോവാലിയ ടാങ്ക്)"), ("Calcutta", "കൽക്കട്ട"), ("Wardha", "വാർധ"), "B", "The Quit India call was issued in Bombay on 8 August 1942.", "ബോംബെയിലെ ഗോവാലിയ ടാങ്ക് മൈതാനത്താണ് ഈ ആഹ്വാനം നൽകിയത്.", "cit-ih-scert2"),
            ("Which Indian freedom fighter founded the Ghadar Party in San Francisco (1913)?", "1913-ൽ സാൻ ഫ്രാൻസിസ്കോയിൽ ഗദ്ദർ പാർട്ടി സ്ഥാപിച്ച നേതാവ്?", ("Rash Behari Bose", "റാഷ് ബിഹാരി ബോസ്"), ("Lala Hardayal", "ലാലാ ഹർദയാൽ"), ("Madam Cama", "മാഡം കാമ"), ("Ajit Singh", "അജിത് സിംഗ്"), "B", "Lala Hardayal and Sohan Singh Bhakna established Ghadar.", "ലാലാ ഹർദയാലാണ് സാൻ ഫ്രാൻസിസ്കോയിൽ ഗദ്ദർ പാർട്ടിക്ക് നേതൃത്വം നൽകിയത്.", "cit-ih-scert2"),
        ],
    },

    # 5. Kerala Renaissance 1/3
    {
        "lesson_id": "lesson-kerala-renaissance-foundations",
        "module_id": "kerala-renaissance",
        "topic_id": "kerala-renaissance-overview",
        "title": {
            "en": "Foundations of Kerala Renaissance & Early Awakening",
            "ml": "കേരള നവോത്ഥാനത്തിന്റെ അടിത്തറയും പ്രാരംഭ മുന്നേറ്റങ്ങളും",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "19th-century Kerala suffered rigid caste hierarchy, untouchability, unapproachability, and marumakkathayam inequities.",
                "Channar Revolt (upper-cloth agitation, 1813–1859) marked one of Kerala's earliest organized human-rights struggles.",
                "Vaikunda Swamikal (Ayya Vaikundar) founded Samatva Samajam (1836) and pioneered mirror worship (Kannadi Prathishta).",
                "Thycaud Ayya Guru preached 'Intha Ulakathile Ore Oru Jaathi' (only one caste in this world) across disciples like Narayana Guru and Chattampi Swamikal.",
                "Printing press expansion, missionary education, and vernacular journalism catalyzed modern social consciousness.",
            ],
            "ml": [
                "19-ാം നൂറ്റാണ്ടിലെ കേരളം കടുത്ത ജാതിവ്യവസ്ഥ, തൊട്ടുകൂടായ്മ, തീണ്ടിക്കൂടായ്മ എന്നീ അനാചാരങ്ങളാൽ ബന്ധിതമായിരുന്നു.",
                "ചാന്നാർ ലഹള (മേൽമുണ്ട് സമരം, 1813–1859) കേരളത്തിലെ ആദ്യകാല സംഘടിത പൗരാവകാശ സമരങ്ങളിലൊന്നാണ്.",
                "വൈകുണ്ഠ സ്വാമികൾ 1836-ൽ സമത്വ സമാജം സ്ഥാപിക്കുകയും കണ്ണാടി പ്രതിഷ്ഠ നടത്തുകയും ചെയ്തു.",
                "തൈക്കാട് അയ്യാ ഗുരു 'ഇന്ത ഉലകത്തിലേ ഒരേ ഒരു ജാതി' എന്ന് ഉദ്ബോധിപ്പിച്ചു; നാരായണ ഗുരുവും ചട്ടമ്പിസ്വാമികളും അദ്ദേഹത്തിന്റെ ശിഷ്യരായിരുന്നു.",
                "അച്ചടിയുടെ വളർച്ചയും പ്രാദേശിക പത്രപ്രവർത്തനവും ആധുനിക സാമൂഹിക ബോധത്തിന് വഴിതെളിച്ചു.",
            ],
        },
        "citations": [
            cit_tb("cit-kr1-scert", "scert-kl-std8-social-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std8-social-part1-ml", 1, 1, 120, "Social reform movements and Renaissance awakening in Kerala"),
            cit_doc("cit-kr1-prd", "kerala-prd-handbook", "C_kerala_govt", "https://prd.kerala.gov.in/", "Kerala Renaissance & Social Reformers Chapter", "I&PRD Kerala official history of early reform movements"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-kr1-1", "label": {"en": "Samatva Samajam (1836)", "ml": "സമത്വ സമാജം (1836)"}, "detail": {"en": "Founded by Vaikunda Swamikal at Swamithoppe", "ml": "വൈകുണ്ഠ സ്വാമികൾ സ്വാമിത്തോപ്പിൽ സ്ഥാപിച്ചു"}, "citation_ids": ["cit-kr1-prd"]},
            {"fact_id": "fact-kr1-2", "label": {"en": "Channar Revolt Proclamation", "ml": "ചാന്നാർ സമര വിളംബരം"}, "detail": {"en": "26 July 1859 Royal Proclamation by Uthram Thirunal Maharaja", "ml": "1859 ജൂലൈ 26-ന് ഉത്രം തിരുനാൾ മാർത്താണ്ഡവർമ്മയുടെ വിളംബരം"}, "citation_ids": ["cit-kr1-prd"]},
            {"fact_id": "fact-kr1-3", "label": {"en": "First Printing Press in Kerala", "ml": "കേരളത്തിലെ ആദ്യ പ്രിന്റിംഗ് പ്രസ്സ്"}, "detail": {"en": "CMS Press, Kottayam (1821) by Benjamin Bailey", "ml": "ബെഞ്ചമിൻ ബെയ്‌ലി കോട്ടയത്ത് സ്ഥാപിച്ച സി.എം.എസ് പ്രസ്സ് (1821)"}, "citation_ids": ["cit-kr1-scert"]},
            {"fact_id": "fact-kr1-4", "label": {"en": "Thycaud Ayya's Panthi Bhojanam", "ml": "തൈക്കാട് അയ്യാവിന്റെ പന്തിഭോജനം"}, "detail": {"en": "Precursor inter-dining movement against caste dining taboos", "ml": "ജാതിവ്യത്യാസമില്ലാതെ സഹഭോജനത്തിന് തുടക്കമിട്ടു"}, "citation_ids": ["cit-kr1-prd"]},
            {"fact_id": "fact-kr1-5", "label": {"en": "Aruvippuram Consecration (1888)", "ml": "അരുവിപ്പുറം പ്രതിഷ്ഠ (1888)"}, "detail": {"en": "Turning point transforming silent awakening into mass reform", "ml": "ശിവരാത്രി നാളിൽ ശ്രീനാരായണ ഗുരു നടത്തിയ ചരിത്രപ്രതിഷ്ഠ"}, "citation_ids": ["cit-kr1-scert"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Vaikundar Works", "ml": "വൈകുണ്ഠ സ്വാമികളുടെ ആശയങ്ങൾ"}, "hook": {"en": "S-A-K: Samatva Samajam (1836), Akilathirattu Ammanai (text), Kannadi (mirror idol)", "ml": "സ-അ-ക: സമത്വ സമാജം (1836), അഖിലത്തിരട്ട് അമ്മാനൈ, കണ്ണാടി പ്രതിഷ്ഠ"}},
            {"target_concept": {"en": "Channar Proclamation", "ml": "മേൽമുണ്ട് വിളംബരം (1859)"}, "hook": {"en": "1859 Uthram Thirunal allowed Nadar/Channar women upper garments", "ml": "1859 ജൂലൈ 26 — ഉത്രം തിരുനാൾ മഹാരാജാവ്"}},
        ],
        "mcq_specs": [
            ("Who founded Samatva Samajam in 1836, the first organized reform body in South Kerala?", "1836-ൽ സമത്വ സമാജം സ്ഥാപിച്ച നവോത്ഥാന നായകൻ?", ("Thycaud Ayya", "തൈക്കാട് അയ്യാ"), ("Vaikunda Swamikal", "വൈകുണ്ഠ സ്വാമികൾ"), ("Chattampi Swamikal", "ചട്ടമ്പിസ്വാമികൾ"), ("Ayyankali", "അയ്യങ്കാളി"), "B", "Vaikunda Swamikal established Samatva Samajam at Swamithoppe.", "വൈകുണ്ഠ സ്വാമികളാണ് 1836-ൽ സമത്വ സമാജം സ്ഥാപിച്ചത്.", "cit-kr1-prd"),
            ("Who first introduced mirror worship (Kannadi Prathishta) in South India?", "കണ്ണാടി പ്രതിഷ്ഠയ്ക്ക് തുടക്കം കുറിച്ച നവോത്ഥാന നായകൻ?", ("Sree Narayana Guru", "ശ്രീനാരായണ ഗുരു"), ("Vaikunda Swamikal", "വൈകുണ്ഠ സ്വാമികൾ"), ("Brahmananda Sivayogi", "ബ്രഹ്മാനന്ദ ശിവയോഗി"), ("Vagbhatananda", "വാഗ്ഭടാനന്ദൻ"), "B", "Vaikunda Swamikal pioneered mirror consecration before later reforms.", "വൈകുണ്ഠ സ്വാമികളാണ് ആദ്യമായി കണ്ണാടി പ്രതിഷ്ഠ നടത്തിയത്.", "cit-kr1-prd"),
            ("Who issued the 1859 proclamation ending the Channar upper-cloth restrictions?", "1859-ലെ ചാന്നാർ ലഹളയുമായി ബന്ധപ്പെട്ട വിളംബരം പുറപ്പെടുവിച്ച തിരുവിതാംകൂർ രാജാവ്?", ("Swathi Thirunal", "സ്വാതി തിരുനാൾ"), ("Uthram Thirunal", "ഉത്രം തിരുനാൾ"), ("Sree Moolam Thirunal", "ശ്രീമൂലം തിരുനാൾ"), ("Gauri Parvathi Bayi", "ഗൗരി പാർവ്വതി ബായി"), "B", "Uthram Thirunal Marthanda Varma issued the proclamation on 26 July 1859.", "1859 ജൂലൈ 26-ന് ഉത്രം തിരുനാൾ മാർത്താണ്ഡവർമ്മ വിളംബരം പുറപ്പെടുവിച്ചു.", "cit-kr1-prd"),
            ("Where did Benjamin Bailey establish Kerala's CMS Press in 1821?", "1821-ൽ ബെഞ്ചമിൻ ബെയ്‌ലി സി.എം.എസ് പ്രസ്സ് സ്ഥാപിച്ചത് എവിടെ?", ("Kochi", "കൊച്ചി"), ("Kottayam", "കോട്ടയം"), ("Kozhikode", "കോഴിക്കോട്"), ("Thalassery", "തലശ്ശേരി"), "B", "CMS Press was started at Kottayam in 1821.", "1821-ൽ കോട്ടയത്താണ് സി.എം.എസ് പ്രസ്സ് സ്ഥാപിച്ചത്.", "cit-kr1-scert"),
            ("Who among these was the spiritual mentor of both Sree Narayana Guru and Chattampi Swamikal?", "ശ്രീനാരായണ ഗുരുവിന്റെയും ചട്ടമ്പിസ്വാമികളുടെയും ആത്മീയ ഗുരു ആരായിരുന്നു?", ("Thycaud Ayya Guru", "തൈക്കാട് അയ്യാ ഗുരു"), ("Vagbhatananda", "വാഗ്ഭടാനന്ദൻ"), ("Poikayil Yohannan", "പൊയ്കയിൽ യോഹന്നാൻ"), ("Agamananda", "ആഗമാനന്ദൻ"), "A", "Thycaud Ayya Guru inspired both reformers in Thiruvananthapuram.", "തൈക്കാട് അയ്യാ ഗുരുവായിരുന്നു ഇരുവരുടെയും പ്രധാന ഗുരു.", "cit-kr1-prd"),
            ("Which work compiled the teachings of Ayya Vaikundar?", "വൈകുണ്ഠ സ്വാമികളുടെ ആശയങ്ങൾ ക്രോഡീകരിച്ച പ്രധാന കൃതി ഏതാണ്?", ("Vedadhikara Nirupanam", "വേദാധികാര നിരൂപണം"), ("Akilathirattu Ammanai", "അഖിലത്തിരട്ട് അമ്മാനൈ"), ("Mokshapradeepam", "മോക്ഷപ്രദീപം"), ("Daiva Dasakam", "ദൈവദശകം"), "B", "Akilathirattu Ammanai records Ayya Vaikundar's philosophy.", "അഖിലത്തിരട്ട് അമ്മാനൈ ആണ് അദ്ദേഹത്തിന്റെ പ്രധാന കൃതി.", "cit-kr1-prd"),
            ("What was the central slogan associated with Thycaud Ayya Guru?", "തൈക്കാട് അയ്യാ ഗുരുവിന്റെ പ്രശസ്തമായ സന്ദേശം ഏതാണ്?", ("One Caste, One Religion", "ഒരു ജാതി ഒരു മതം"), ("Intha Ulakathile Ore Oru Jaathi", "ഇന്ത ഉലകത്തിലേ ഒരേ ഒരു ജാതി"), ("No Caste, No Religion", "ജാതി വേണ്ട മതം വേണ്ട"), ("Swaraj is birthright", "സ്വരാജ് ജന്മാവകാശം"), "B", "He taught 'Only one caste, one religion, one God in this world'.", "'ഇന്ത ഉലകത്തിലേ ഒരേ ഒരു ജാതി, ഒരേ ഒരു മതം, ഒരേ ഒരു കടവുൾ' എന്ന് അദ്ദേഹം പഠിപ്പിച്ചു.", "cit-kr1-prd"),
            ("In which year did the Aruvippuram Siva Prathishta take place?", "അരുവിപ്പുറം പ്രതിഷ്ഠ നടന്ന വർഷം ഏതാണ്?", ("1882", "1882"), ("1888", "1888"), ("1903", "1903"), ("1907", "1907"), "B", "Sree Narayana Guru consecrated the idol on Shivaratri 1888.", "1888-ലെ ശിവരാത്രി നാളിലാണ് അരുവിപ്പുറം പ്രതിഷ്ഠ നടന്നത്.", "cit-kr1-scert"),
            ("Which missionary established the first Malayalam-English dictionary in 1846?", "1846-ൽ ആദ്യ മലയാളം-ഇംഗ്ലീഷ് നിഘണ്ടു പ്രസിദ്ധീകരിച്ചതാര്?", ("Hermann Gundert", "ഹെർമ്മൻ ഗുണ്ടർട്ട്"), ("Benjamin Bailey", "ബെഞ്ചമിൻ ബെയ്‌ലി"), ("Arnos Pathiri", "അർണോസ് പാതിരി"), ("Clement Piyani", "ക്ലെമന്റ് പിയാനിയസ്"), "B", "Benjamin Bailey published the Malayalam-English Dictionary in 1846.", "ബെഞ്ചമിൻ ബെയ്‌ലിയാണ് 1846-ൽ മലയാളം-ഇംഗ്ലീഷ് നിഘണ്ടു പുറത്തിറക്കിയത്.", "cit-kr1-scert"),
            ("Which town was the headquarters of Vaikunda Swamikal's reform mission?", "വൈകുണ്ഠ സ്വാമികളുടെ പ്രവർത്തന കേന്ദ്രമായിരുന്ന സ്ഥലം?", ("Aruvippuram", "അരുവിപ്പുറം"), ("Swamithoppe", "സ്വാമിത്തോപ്പ്"), ("Venganoor", "വെങ്ങാനൂർ"), ("Aluva", "ആലുവ"), "B", "Swamithoppe near Nagercoil served as his headquarters.", "നാഗർകോവിലിനടുത്തുള്ള സ്വാമിത്തോപ്പായിരുന്നു അദ്ദേഹത്തിന്റെ കേന്ദ്രം.", "cit-kr1-prd"),
        ],
    },

    # 6. Kerala Renaissance 2/3
    {
        "lesson_id": "lesson-kerala-renaissance-major-reformers",
        "module_id": "kerala-renaissance",
        "topic_id": "kerala-renaissance-reformers",
        "title": {
            "en": "Major Social Reformers of Kerala: Guru, Ayyankali & Chattampi Swamikal",
            "ml": "കേരളത്തിലെ പ്രമുഖ നവോത്ഥാന നായകർ: ഗുരു, അയ്യങ്കാളി, ചട്ടമ്പിസ്വാമികൾ",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Sree Narayana Guru founded SNDP Yogam (1903), consecrated Aruvippuram (1888), and penned Daiva Dasakam and Atmopadesa Satakam.",
                "Chattampi Swamikal authored Pracheena Malayalam and Vedadhikara Nirupanam challenging priestly scriptural monopoly.",
                "Ayyankali staged the Villuvandi Strike (1893) and founded Sadhu Jana Paripalana Sangham (SJPS, 1907) for land and schooling rights.",
                "Vagbhatananda founded Atmavidya Sangham (1917) and edited Abhinava Keralam condemning superstition and caste.",
                "Sahodaran Ayyappan led the Cherai Misrabhojanam (1917) giving the call 'No Caste, No Religion, No God for Man'.",
            ],
            "ml": [
                "ശ്രീനാരായണ ഗുരു 1903-ൽ എസ്.എൻ.ഡി.പി യോഗം സ്ഥാപിക്കുകയും ദൈവദശകം, ആത്മോപദേശ ശതകം എന്നിവ രചിക്കുകയും ചെയ്തു.",
                "ചട്ടമ്പിസ്വാമികൾ 'പ്രാചീന മലയാളം', 'വേദാധികാര നിരൂപണം' എന്നീ കൃതികളിലൂടെ ജാതീയതയെ ചോദ്യം ചെയ്തു.",
                "അയ്യങ്കാളി 1893-ൽ വില്ലുവണ്ടി സമരം നടത്തുകയും 1907-ൽ സാധുജന പരിപാലന സംഘം (SJPS) സ്ഥാപിക്കുകയും ചെയ്തു.",
                "വാഗ്ഭടാനന്ദൻ 1917-ൽ ആത്മവിദ്യാസംഘം സ്ഥാപിച്ച് അന്ധവിശ്വാസങ്ങൾക്കെതിരെ പോരാടി.",
                "സഹോദരൻ അയ്യപ്പൻ 1917-ൽ ചെറായിയിൽ മിശ്രഭോജനം നടത്തി 'ജാതി വേണ്ട, മതം വേണ്ട, ദൈവം വേണ്ട മനുഷ്യന്' എന്ന് ആഹ്വാനം ചെയ്തു.",
            ],
        },
        "citations": [
            cit_tb("cit-kr2-scert1", "scert-kl-std10-social1-part1-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part1-en", 5, 87, 104, "Kerala Renaissance leaders and organizations"),
            cit_tb("cit-kr2-scert2", "scert-kl-std10-social1-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part1-ml", 1, 1, 104, "നവോത്ഥാന നായകർ: ഗുരു, ചട്ടമ്പിസ്വാമികൾ, അയ്യങ്കാളി"),
            cit_doc("cit-kr2-prd", "kerala-prd-handbook", "C_kerala_govt", "https://prd.kerala.gov.in/", "Kerala Social Reformers Reference", "Official Kerala Government profiles of social reformers"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-kr2-1", "label": {"en": "Daiva Dasakam (1914)", "ml": "ദൈവദശകം (1914)"}, "detail": {"en": "Universal prayer of 10 verses composed by Sree Narayana Guru", "ml": "ശ്രീനാരായണ ഗുരു രചിച്ച 10 ശ്ലോകങ്ങളുള്ള വിശ്വപ്രാർത്ഥന"}, "citation_ids": ["cit-kr2-prd"]},
            {"fact_id": "fact-kr2-2", "label": {"en": "Villuvandi Strike (1893)", "ml": "വില്ലുവണ്ടി സമരം (1893)"}, "detail": {"en": "Led by Ayyankali at Venganoor asserting public road freedom", "ml": "സഞ്ചാരസ്വാതന്ത്ര്യത്തിനായി അയ്യങ്കാളി വെങ്ങാനൂരിൽ നടത്തിയ സമരം"}, "citation_ids": ["cit-kr2-scert1"]},
            {"fact_id": "fact-kr2-3", "label": {"en": "Sadhu Jana Paripalana Sangham", "ml": "സാധുജന പരിപാലന സംഘം"}, "detail": {"en": "Founded by Ayyankali in 1907 (also led Kallumala Agitation 1915)", "ml": "1907-ൽ അയ്യങ്കാളി സ്ഥാപിച്ചു; 1915-ൽ കല്ലുമാല സമരത്തിനും നേതൃത്വം നൽകി"}, "citation_ids": ["cit-kr2-scert1"]},
            {"fact_id": "fact-kr2-4", "label": {"en": "Chattampi Swamikal Works", "ml": "ചട്ടമ്പിസ്വാമികളുടെ കൃതികൾ"}, "detail": {"en": "Vedadhikara Nirupanam, Pracheena Malayalam, Christumatha Chedanam", "ml": "വേദാധികാര നിരൂപണം, പ്രാചീന മലയാളം, ക്രിസ്തുമത ഛേദനം"}, "citation_ids": ["cit-kr2-prd"]},
            {"fact_id": "fact-kr2-5", "label": {"en": "All-Religions Conference (Aluva)", "ml": "സർവ്വമത സമ്മേളനം (ആലുവ)"}, "detail": {"en": "1924 at Aluva Advaita Ashram ('Not to argue and win, but to know and let know')", "ml": "1924-ൽ ആലുവ അദ്വൈതാശ്രമത്തിൽ ഗുരു സംഘടിപ്പിച്ചു"}, "citation_ids": ["cit-kr2-scert2"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Sree Narayana Guru Years", "ml": "ഗുരുവിന്റെ പ്രധാന വർഷങ്ങൾ"}, "hook": {"en": "1888 Aruvippuram -> 1903 SNDP -> 1914 Daiva Dasakam -> 1924 Aluva Conference", "ml": "1888 അരുവിപ്പുറം -> 1903 എസ്.എൻ.ഡി.പി -> 1914 ദൈവദശകം -> 1924 സർവ്വമത സമ്മേളനം"}},
            {"target_concept": {"en": "Ayyankali Milestones", "ml": "അയ്യങ്കാളിയുടെ ചരിത്രരേഖകൾ"}, "hook": {"en": "1893 Villuvandi -> 1907 SJPS -> 1912 Sreemoolam Praja Sabha Member -> 1915 Kallumala", "ml": "1893 വില്ലുവണ്ടി -> 1907 SJPS -> 1912 പ്രജാസഭാംഗം -> 1915 കല്ലുമാല സമരം"}},
        ],
        "mcq_specs": [
            ("Sree Narayana Guru's 'Daiva Dasakam' is primarily characterized by:", "ശ്രീനാരായണ ഗുരുവിന്റെ 'ദൈവദശകം' പ്രധാനമായും എന്താണ്?", ("A critique of idol worship", "വിഗ്രഹാരാധനയ്ക്കെതിരായ വിമർശനം"), ("A universal prayer expressing devotion beyond caste and creed", "ജാതിമതഭേദമില്ലാതെ സർവ്വലോകത്തിനുമുള്ള പ്രാർത്ഥന"), ("A polemic against missionaries", "മിഷനറിമാർക്കെതിരായ കൃതി"), ("A hymn exclusively to Siva", "ശിവനു മാത്രമുള്ള സ്തോത്രം"), "B", "Daiva Dasakam is a universal Malayalam prayer across castes.", "ജാതിമതഭേദമന്യേ സർവ്വലോകത്തിനും വേണ്ടിയുള്ള പ്രാർത്ഥനയാണ് ദൈവദശകം.", "cit-kr2-prd"),
            ("Who started the Villuvandi Strike (bullock-cart protest) in 1893?", "1893-ൽ വില്ലുവണ്ടി സമരം നടത്തിയ നവോത്ഥാന നായകൻ?", ("Vaikunda Swamikal", "വൈകുണ്ഠ സ്വാമികൾ"), ("Ayyankali", "അയ്യങ്കാളി"), ("K. Kelappan", "കെ. കേളപ്പൻ"), ("T.K. Madhavan", "ടി.കെ. മാധവൻ"), "B", "Ayyankali rode a decorated bullock cart to claim road access.", "സഞ്ചാരസ്വാതന്ത്ര്യത്തിനായി അയ്യങ്കാളിയാണ് വില്ലുവണ്ടി സമരം നടത്തിയത്.", "cit-kr2-scert1"),
            ("Which reformer authored 'Pracheena Malayalam' and 'Vedadhikara Nirupanam'?", "'പ്രാചീന മലയാളം', 'വേദാധികാര നിരൂപണം' എന്നീ കൃതികൾ രചിച്ചതാര്?", ("Chattampi Swamikal", "ചട്ടമ്പിസ്വാമികൾ"), ("Sree Narayana Guru", "ശ്രീനാരായണ ഗുരു"), ("Pandit Karuppan", "പണ്ഡിറ്റ് കറുപ്പൻ"), ("Kumaranasan", "കുമാരനാശാൻ"), "A", "Chattampi Swamikal challenged caste hierarchy in Hindu scriptures.", "ചട്ടമ്പിസ്വാമികളാണ് പ്രാചീന മലയാളം, വേദാധികാര നിരൂപണം എന്നിവ രചിച്ചത്.", "cit-kr2-prd"),
            ("In which year was the Sadhu Jana Paripalana Sangham (SJPS) founded?", "സാധുജന പരിപാലന സംഘം (SJPS) സ്ഥാപിതമായ വർഷം?", ("1903", "1903"), ("1907", "1907"), ("1914", "1914"), ("1917", "1917"), "B", "Ayyankali founded SJPS in 1907.", "1907-ലാണ് അയ്യങ്കാളി സാധുജന പരിപാലന സംഘം സ്ഥാപിച്ചത്.", "cit-kr2-scert1"),
            ("Who organized the historic 'Misrabhojanam' (inter-caste feast) at Cherai in 1917?", "1917-ൽ ചെറായിയിൽ മിശ്രഭോജനത്തിന് നേതൃത്വം നൽകിയതാര്?", ("Vagbhatananda", "വാഗ്ഭടാനന്ദൻ"), ("Sahodaran Ayyappan", "സഹോദരൻ അയ്യപ്പൻ"), ("Mannathu Padmanabhan", "മന്നത്ത് പത്മനാഭൻ"), ("Brahmananda Sivayogi", "ബ്രഹ്മാനന്ദ ശിവയോഗി"), "B", "Sahodaran Ayyappan held Misrabhojanam at Cherai on 29 May 1917.", "1917 മെയ് 29-ന് ചെറായിയിൽ സഹോദരൻ അയ്യപ്പനാണ് മിശ്രഭോജനം സംഘടിപ്പിച്ചത്.", "cit-kr2-scert1"),
            ("Who founded 'Atmavidya Sangham' in Malabar?", "മലബാറിൽ ആത്മവിദ്യാസംഘം സ്ഥാപിച്ചതാര്?", ("Vagbhatananda", "വാഗ്ഭടാനന്ദൻ"), ("Dr. Palpu", "ഡോ. പൽപ്പു"), ("Vakkom Moulavi", "വക്കം മൗലവി"), ("Poykayil Yohannan", "പൊയ്കയിൽ യോഹന്നാൻ"), "A", "Vagbhatananda founded Atmavidya Sangham in 1917.", "1917-ൽ വാഗ്ഭടാനന്ദനാണ് ആത്മവിദ്യാസംഘം സ്ഥാപിച്ചത്.", "cit-kr2-prd"),
            ("At which place did Sree Narayana Guru convene the All-Religions Conference in 1924?", "1924-ൽ ശ്രീനാരായണ ഗുരു സർവ്വമത സമ്മേളനം വിളിച്ചുചേർത്ത സ്ഥലം?", ("Sivagiri", "ശിവഗിരി"), ("Aluva", "ആലുവ"), ("Varkala", "വർക്കല"), ("Kollam", "കൊല്ലം"), "B", "Aluva Advaita Ashram hosted the 1924 All-Religions Conference.", "ആലുവ അദ്വൈതാശ്രമത്തിലാണ് 1924-ലെ സർവ്വമത സമ്മേളനം നടന്നത്.", "cit-kr2-scert2"),
            ("Which reformer was fondly addressed as 'Lincoln of Kerala' and 'Karappuram Kesari' / 'Kumaran Asan'?", "പണ്ഡിറ്റ് കറുപ്പന്റെ പ്രശസ്തമായ കൃതി ഏതാണ്?", ("Jathikkummi", "ജാതിക്കുമ്മി"), ("Veena Poovu", "വീണപൂവ്"), ("Kundalatha", "കുന്ദലത"), ("Indulekha", "ഇന്ദുലേഖ"), "A", "Pandit K.P. Karuppan wrote Jathikkummi attacking caste.", "പണ്ഡിറ്റ് കറുപ്പന്റെ വിഖ്യാത കൃതിയാണ് 'ജാതിക്കുമ്മി'.", "cit-kr2-prd"),
            ("Where did Sree Narayana Guru consecrate a mirror bearing 'Om Shanti' instead of an idol?", "'ഓം ശാന്തി' എന്ന് എഴുതിയ കണ്ണാടി ശ്രീനാരായണ ഗുരു പ്രതിഷ്ഠിച്ച സ്ഥലം?", ("Aruvippuram", "അരുവിപ്പുറം"), ("Kalavamkodam", "കളവംകോടം"), ("Murukkumpuzha", "മുരുക്കുംപുഴ"), ("Karamukku", "കാരമുക്ക്"), "B", "Kalavamkodam temple (1927) received the 'Om Shanti' mirror.", "ആലപ്പുഴയിലെ കളവംകോടത്താണ് ഗുരു കണ്ണാടി പ്രതിഷ്ഠ നടത്തിയത്.", "cit-kr2-scert2"),
            ("Who among these was known as the 'Father of Modern Kerala Renaissance Movement' for leading Vaikom and founding SNDP?", "1903-ൽ എസ്.എൻ.ഡി.പി യോഗത്തിന്റെ ആദ്യ അധ്യക്ഷനും ആദ്യ സെക്രട്ടറിയും ആരായിരുന്നു?", ("Narayana Guru & Kumaran Asan", "ശ്രീനാരായണ ഗുരു & കുമാരനാശാൻ"), ("Dr. Palpu & Madhavan", "ഡോ. പൽപ്പു & മാധവൻ"), ("Chattampi & Ayyankali", "ചട്ടമ്പി & അയ്യങ്കാളി"), ("Sahodaran & Kelappan", "സഹോദരൻ & കേളപ്പൻ"), "A", "Sree Narayana Guru was lifelong President and Kumaran Asan first General Secretary.", "ശ്രീനാരായണ ഗുരു സ്ഥിരം അധ്യക്ഷനും കുമാരനാശാൻ ആദ്യ ജനറൽ സെക്രട്ടറിയുമായിരുന്നു.", "cit-kr2-scert1"),
        ],
    },

    # 7. Kerala Renaissance 3/3
    {
        "lesson_id": "lesson-kerala-renaissance-agitations-temple-entry",
        "module_id": "kerala-renaissance",
        "topic_id": "kerala-renaissance-organizations-agitations",
        "title": {
            "en": "Reform Organizations & Temple-Entry Agitations in Kerala",
            "ml": "കേരളത്തിലെ നവോത്ഥാന സംഘടനകളും ക്ഷേത്രപ്രവേശന സമരങ്ങളും",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Malayali Memorial (1891) submitted 10,028 signatures demanding fair representation for Travancore natives, followed by Ezhava Memorial (1896).",
                "SNDP Yogam (1903), NSS (1914, Mannathu Padmanabhan), and Yogakshema Sabha (1908, V.T. Bhattathiripad era) transformed communities.",
                "Vaikom Satyagraha (30 March 1924 – 23 November 1925, 603 days) demanded temple-road access led by T.K. Madhavan and K. Kelappan.",
                "Guruvayur Satyagraha (1 November 1931 – 2 October 1932) saw A.K. Gopalan as volunteer captain and P. Krishna Pillai's bell strike.",
                "Travancore Temple Entry Proclamation was issued by Sree Chithira Thirunal Balarama Varma on 12 November 1936.",
            ],
            "ml": [
                "1891-ലെ മലയാളി മെമ്മോറിയലും 1896-ലെ ഈഴവ മെമ്മോറിയലും സർക്കാർ ഉദ്യോഗങ്ങളിലെ പ്രാതിനിധ്യത്തിനായുള്ള നിവേദനങ്ങളായിരുന്നു.",
                "എസ്.എൻ.ഡി.പി യോഗം (1903), എൻ.എസ്.എസ് (1914 - മന്നത്ത് പത്മനാഭൻ), യോഗക്ഷേമസഭ (1908) എന്നിവ സാമൂഹിക പരിഷ്കരണത്തിന് നേതൃത്വം നൽകി.",
                "1924 മാർച്ച് 30-ന് ആരംഭിച്ച വൈക്കം സത്യാഗ്രഹം (603 ദിവസം) ടി.കെ. മാധവന്റെയും കെ. കേളപ്പന്റെയും നേതൃത്വത്തിൽ നടന്നു.",
                "1931 നവംബർ 1-ലെ ഗുരുവായൂർ സത്യാഗ്രഹത്തിൽ എ.കെ. ഗോപാലൻ വോളണ്ടിയർ ക്യാപ്റ്റനും പി. കൃഷ്ണപിള്ള മണിയടി സമരനായകനുമായിരുന്നു.",
                "1936 നവംബർ 12-ന് ശ്രീ ചിത്തിര തിരുനാൾ ബാലരാമവർമ്മ തിരുവിതാംകൂർ ക്ഷേത്രപ്രവേശന വിളംബരം പുറപ്പെടുവിച്ചു.",
            ],
        },
        "citations": [
            cit_tb("cit-kr3-scert1", "scert-kl-std10-social1-part1-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social1-part1-en", 5, 87, 104, "Vaikom, Guruvayur, Savarna Jatha, and Temple Entry Proclamation"),
            cit_doc("cit-kr3-prd", "kerala-prd-handbook", "C_kerala_govt", "https://prd.kerala.gov.in/", "Temple Entry Agitations & Organizations", "I&PRD dates for Malayali Memorial, NSS, Vaikom, Guruvayur, 1936"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-kr3-1", "label": {"en": "Malayali & Ezhava Memorials", "ml": "മലയാളി & ഈഴവ മെമ്മോറിയലുകൾ"}, "detail": {"en": "Malayali Memorial (1891, G.P. Pillai); Ezhava Memorial (1896, Dr. Palpu)", "ml": "മലയാളി മെമ്മോറിയൽ (1891 - ജി.പി. പിള്ള); ഈഴവ മെമ്മോറിയൽ (1896 - ഡോ. പൽപ്പു)"}, "citation_ids": ["cit-kr3-prd"]},
            {"fact_id": "fact-kr3-2", "label": {"en": "Nair Service Society (NSS)", "ml": "നായർ സർവ്വീസ് സൊസൈറ്റി (NSS)"}, "detail": {"en": "Founded 31 October 1914 by Mannathu Padmanabhan at Perunna", "ml": "1914 ഒക്ടോബർ 31-ന് മന്നത്ത് പത്മനാഭൻ പെരുന്നയിൽ സ്ഥാപിച്ചു"}, "citation_ids": ["cit-kr3-prd"]},
            {"fact_id": "fact-kr3-3", "label": {"en": "Vaikom Satyagraha (1924-25)", "ml": "വൈക്കം സത്യാഗ്രഹം (1924-25)"}, "detail": {"en": "603 days; Savarna Jatha from Vaikom to Thiruvananthapuram led by Mannathu Padmanabhan", "ml": "603 ദിവസം നീണ്ടു; സവർണ്ണ ജാഥ നയിച്ചത് മന്നത്ത് പത്മനാഭൻ"}, "citation_ids": ["cit-kr3-scert1"]},
            {"fact_id": "fact-kr3-4", "label": {"en": "Guruvayur Satyagraha (1931)", "ml": "ഗുരുവായൂർ സത്യാഗ്രഹം (1931)"}, "detail": {"en": "Leader: K. Kelappan; Volunteer Captain: A.K. Gopalan", "ml": "നേതാവ്: കെ. കേളപ്പൻ; വോളണ്ടിയർ ക്യാപ്റ്റൻ: എ.കെ. ഗോപാലൻ"}, "citation_ids": ["cit-kr3-scert1"]},
            {"fact_id": "fact-kr3-5", "label": {"en": "Temple Entry Proclamation", "ml": "ക്ഷേത്രപ്രവേശന വിളംബരം"}, "detail": {"en": "12 November 1936 by Sree Chithira Thirunal (Dewan: Sir C.P. Ramaswami Iyer)", "ml": "1936 നവംബർ 12 — ശ്രീ ചിത്തിര തിരുനാൾ ബാലരാമവർമ്മ"}, "citation_ids": ["cit-kr3-prd"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Chronology of Agitations", "ml": "പ്രധാന സമരങ്ങളുടെ ക്രമം"}, "hook": {"en": "1924 Vaikom -> 1931 Guruvayur -> 1936 Travancore Proclamation -> 1947 Cochin/Madras Acts", "ml": "1924 വൈക്കം -> 1931 ഗുരുവായൂർ -> 1936 തിരുവിതാംകൂർ വിളംബരം"}},
            {"target_concept": {"en": "Three Temple Satyagraha Roles", "ml": "സത്യാഗ്രഹ നായകർ"}, "hook": {"en": "Vaikom (T.K. Madhavan brain, Mannam Savarna Jatha) | Guruvayur (Kelappan fast, AKG captain)", "ml": "വൈക്കം (ടി.കെ. മാധവൻ, മന്നം സവർണ്ണ ജാഥ) | ഗുരുവായൂർ (കേളപ്പൻ നിരാഹാരം, എ.കെ.ജി ക്യാപ്റ്റൻ)"}},
        ],
        "mcq_specs": [
            ("Who drafted and led the Malayali Memorial submitted in 1891?", "1891-ലെ മലയാളി മെമ്മോറിയലിന് പിന്നിൽ പ്രവർത്തിച്ച പ്രധാന നേതാവ്?", ("Dr. Palpu", "ഡോ. പൽപ്പു"), ("G. Parameswaran Pillai (G.P. Pillai)", "ജി. പരമേശ്വരൻ പിള്ള"), ("T.K. Madhavan", "ടി.കെ. മാധവൻ"), ("Vakkom Moulavi", "വക്കം മൗലവി"), "B", "G.P. Pillai drafted the Malayali Memorial signed by 10,028 natives.", "ജി.പി. പിള്ളയും സി.വി. രാമൻപിള്ളയും ചേർന്നാണ് മലയാളി മെമ്മോറിയൽ തയ്യാറാക്കിയത്.", "cit-kr3-prd"),
            ("Who led the Savarna Jatha from Vaikom to Thiruvananthapuram in 1924?", "1924-ൽ വൈക്കത്തുനിന്ന് തിരുവനന്തപുരത്തേക്ക് സവർണ്ണ ജാഥ നയിച്ചതാര്?", ("K. Kelappan", "കെ. കേളപ്പൻ"), ("Mannathu Padmanabhan", "മന്നത്ത് പത്മനാഭൻ"), ("T.K. Madhavan", "ടി.കെ. മാധവൻ"), ("P. Krishna Pillai", "പി. കൃഷ്ണപിള്ള"), "B", "Mannathu Padmanabhan marched from Vaikom to meet Regent Sethu Lakshmi Bayi.", "മന്നത്ത് പത്മനാഭനാണ് 1924 നവംബറിൽ സവർണ്ണ ജാഥ നയിച്ചത്.", "cit-kr3-scert1"),
            ("Who was the Volunteer Captain of the Guruvayur Satyagraha (1931)?", "ഗുരുവായൂർ സത്യാഗ്രഹത്തിന്റെ വോളണ്ടിയർ ക്യാപ്റ്റൻ ആരായിരുന്നു?", ("P. Krishna Pillai", "പി. കൃഷ്ണപിള്ള"), ("A.K. Gopalan", "എ.കെ. ഗോപാലൻ"), ("K. Kelappan", "കെ. കേളപ്പൻ"), ("E.M.S. Namboodiripad", "ഇ.എം.എസ് നമ്പൂതിരിപ്പാട്"), "B", "A.K. Gopalan served as volunteer captain while K. Kelappan led the satyagraha.", "എ.കെ. ഗോപാലനായിരുന്നു വോളണ്ടിയർ ക്യാപ്റ്റൻ; പി. കൃഷ്ണപിള്ള മണിയടിച്ചു.", "cit-kr3-scert1"),
            ("On which date was the historic Travancore Temple Entry Proclamation issued?", "ചരിത്രപ്രസിദ്ധമായ തിരുവിതാംകൂർ ക്ഷേത്രപ്രവേശന വിളംബരം പുറപ്പെടുവിച്ച തീയതി?", ("12 November 1936", "1936 നവംബർ 12"), ("1 November 1931", "1931 നവംബർ 1"), ("23 November 1925", "1925 നവംബർ 23"), ("26 July 1859", "1859 ജൂലൈ 26"), "A", "Sree Chithira Thirunal issued it on 12 November 1936.", "1936 നവംബർ 12-നാണ് ശ്രീ ചിത്തിര തിരുനാൾ വിളംബരം പുറപ്പെടുവിച്ചത്.", "cit-kr3-prd"),
            ("Who spearheaded the 1896 Ezhava Memorial seeking civic and job rights?", "1896-ലെ ഈഴവ മെമ്മോറിയലിന് നേതൃത്വം നൽകിയതാര്?", ("Kumaran Asan", "കുമാരനാശാൻ"), ("Dr. Palpu", "ഡോ. പൽപ്പു"), ("C. Kesavan", "സി. കേശവൻ"), ("R. Sankar", "ആർ. ശങ്കർ"), "B", "Dr. Palpu presented the Ezhava Memorial with 13,176 signatures.", "ഡോ. പൽപ്പുവിന്റെ നേതൃത്വത്തിൽ 13,176 പേർ ഒപ്പിട്ട ഈഴവ മെമ്മോറിയൽ സമർപ്പിച്ചു.", "cit-kr3-prd"),
            ("Who rang the temple bell during the Guruvayur Satyagraha in defiance of custom?", "ഗുരുവായൂർ സത്യാഗ്രഹത്തിനിടെ വിലക്ക് ലംഘിച്ച് ക്ഷേത്രമണി മുഴക്കിയതാര്?", ("K. Kelappan", "കെ. കേളപ്പൻ"), ("P. Krishna Pillai", "പി. കൃഷ്ണപിള്ള"), ("C. Kesavan", "സി. കേശവൻ"), ("Moyyarath Sankaran", "മൊയാരത്ത് ശങ്കരൻ"), "B", "P. Krishna Pillai rang the temple bell and faced assault.", "പി. കൃഷ്ണപിള്ളയാണ് സവർണ്ണ വിലക്ക് ലംഘിച്ച് ഗുരുവായൂർ ക്ഷേത്രമണി മുഴക്കിയത്.", "cit-kr3-scert1"),
            ("Which drama by V.T. Bhattathiripad spurred Namboodiri community reform?", "നമ്പൂതിരി സമുദായത്തിലെ അനാചാരങ്ങൾക്കെതിരെ വി.ടി. ഭട്ടതിരിപ്പാട് രചിച്ച നാടകം?", ("Adukkalayil Ninnu Arangathekku", "അടുക്കളയിൽ നിന്ന് അരങ്ങത്തേക്ക്"), ("Pattabakki", "പാട്ടബാക്കി"), ("Rithumathi", "ഋതുമതി"), ("Koottukrishi", "കൂട്ടുകൃഷി"), "A", "Adukkalayil Ninnu Arangathekku (1929) ignited Yogakshema youth reform.", "1929-ലെ 'അടുക്കളയിൽ നിന്ന് അരങ്ങത്തേക്ക്' വലിയ സാമൂഹിക ചലനം സൃഷ്ടിച്ചു.", "cit-kr3-scert1"),
            ("Which Muslim social reformer published 'Swadeshabhimani' and 'Al-Islam'?", "'സ്വദേശാഭിമാനി', 'അൽ-ഇസ്ലാം' എന്നിവയുമായി ബന്ധപ്പെട്ട നവോത്ഥാന നായകൻ?", ("Makthi Thangal", "മക്തി തങ്ങൾ"), ("Vakkom Abdul Khader Moulavi", "വക്കം അബ്ദുൾ ഖാദർ മൗലവി"), ("Chalilakath Kunhahamed Haji", "ചാലിലകത്ത് കുഞ്ഞഹമ്മദ് ഹാജി"), ("Muhammed Abdurahiman", "മുഹമ്മദ് അബ്ദുറഹ്മാൻ"), "B", "Vakkom Moulavi started Swadeshabhimani (1905) and Al-Islam.", "വക്കം മൗലവിയാണ് സ്വദേശാഭിമാനിയും അൽ-ഇസ്ലാമും ആരംഭിച്ചത്.", "cit-kr3-prd"),
            ("On which day was the Nair Service Society (NSS) originally founded as Nair Bhrithya Jana Sangham?", "നായർ സർവ്വീസ് സൊസൈറ്റി (NSS) സ്ഥാപിതമായ ദിവസം?", ("31 October 1914", "1914 ഒക്ടോബർ 31"), ("15 May 1903", "1903 മെയ് 15"), ("30 March 1924", "1924 മാർച്ച് 30"), ("12 November 1936", "1936 നവംബർ 12"), "A", "NSS was founded on 31 October 1914 at Perunna.", "1914 ഒക്ടോബർ 31-നാണ് പെരുന്നയിൽ എൻ.എസ്.എസ് രൂപീകരിച്ചത്.", "cit-kr3-prd"),
            ("Who resolved the Vaikom Satyagraha crisis through negotiations with Gandhi in 1925?", "1925-ൽ ഗാന്ധിജിയുമായി ചർച്ച നടത്തി വൈക്കം സത്യാഗ്രഹം ഒത്തുതീർപ്പാക്കിയ തിരുവിതാംകൂർ ഭരണാധികാരി?", ("Uthram Thirunal", "ഉത്രം തിരുനാൾ"), ("Regent Sethu Lakshmi Bayi", "റീജന്റ് സേതു ലക്ഷ്മി ബായി"), ("Chithira Thirunal", "ചിത്തിര തിരുനാൾ"), ("Moolam Thirunal", "മൂലം തിരുനാൾ"), "B", "Regent Maharani Sethu Lakshmi Bayi opened three roads after meeting Gandhi.", "റീജന്റ് സേതു ലക്ഷ്മി ബായിയുടെ കാലത്താണ് വൈക്കത്തെ മൂന്ന് വഴികൾ തുറന്നുകൊടുത്തത്.", "cit-kr3-scert1"),
        ],
    },

    # 8. Constitution & Acts 1/3
    {
        "lesson_id": "lesson-constitution-preamble-features",
        "module_id": "constitution-and-acts",
        "topic_id": "constitution-preamble-salient-features",
        "title": {
            "en": "Indian Constitution: Constituent Assembly, Preamble & Salient Features",
            "ml": "ഇന്ത്യൻ ഭരണഘടന: ഭരണഘടനാ നിർമ്മാണ സഭ, ആമുഖം, പ്രധാന സവിശേഷതകൾ",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "The Constituent Assembly met on 9 December 1946 with Dr. Sachchidananda Sinha as temporary and Dr. Rajendra Prasad as permanent President.",
                "Objective Resolution was moved by Jawaharlal Nehru on 13 December 1946 and became the basis of the Preamble.",
                "Adopted on 26 November 1949 (Constitution Day) and commenced on 26 January 1950 (Republic Day).",
                "Preamble declares India a Sovereign, Socialist, Secular, Democratic Republic (42nd Amendment 1976 added Socialist, Secular, Integrity).",
                "Supreme Court in Kesavananda Bharati (1973) held that the Preamble is part of the Constitution and Basic Structure cannot be destroyed.",
            ],
            "ml": [
                "ഭരണഘടനാ നിർമ്മാണ സഭയുടെ ആദ്യ സമ്മേളനം 1946 ഡിസംബർ 9-ന് ചേർന്നു; സ്ഥിരം അധ്യക്ഷൻ ഡോ. രാജേന്ദ്ര പ്രസാദായിരുന്നു.",
                "1946 ഡിസംബർ 13-ന് ജവഹർലാൽ നെഹ്റു അവതരിപ്പിച്ച ലക്ഷ്യപ്രമേയം (Objective Resolution) ആമുഖത്തിന്റെ അടിസ്ഥാനമായി.",
                "1949 നവംബർ 26-ന് ഭരണഘടന അംഗീകരിക്കുകയും 1950 ജനുവരി 26-ന് നിലവിൽ വരുകയും ചെയ്തു.",
                "1976-ലെ 42-ാം ഭേദഗതിയിലൂടെ 'സോഷ്യലിസ്റ്റ്, മതേതരത്വം, അഖണ്ഡത' എന്നീ പദങ്ങൾ ആമുഖത്തിൽ കൂട്ടിച്ചേർത്തു.",
                "കേശവാനന്ദ ഭാരതി കേസിൽ (1973) ആമുഖം ഭരണഘടനയുടെ ഭാഗമാണെന്നും അടിസ്ഥാന ഘടന മാറ്റാനാകില്ലെന്നും സുപ്രീം കോടതി വിധിച്ചു.",
            ],
        },
        "citations": [
            cit_doc("cit-con1-ic", "indiacode-constitution", "D_statute", "https://www.indiacode.nic.in/", "Preamble & Article 1–4, Adoption Clause", "Constitution of India — Preamble & 42nd Amendment Act 1976", is_statute=True),
            cit_tb("cit-con1-scert", "scert-kl-std9-social1-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std9-social1-part1-ml", 1, 1, 104, "ഭരണഘടന: നിർമ്മാണസഭയും ആമുഖവും"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-con1-1", "label": {"en": "Drafting Committee Chairman", "ml": "ഡ്രാഫ്റ്റിംഗ് കമ്മിറ്റി ചെയർമാൻ"}, "detail": {"en": "Dr. B.R. Ambedkar (7 members, appointed 29 August 1947)", "ml": "ഡോ. ബി.ആർ. അംബേദ്കർ (1947 ആഗസ്റ്റ് 29-ന് രൂപീകരിച്ചു)"}, "citation_ids": ["cit-con1-scert"]},
            {"fact_id": "fact-con1-2", "label": {"en": "Time Taken to Frame", "ml": "ഭരണഘടനാ നിർമ്മാണ സമയം"}, "detail": {"en": "2 years, 11 months, 18 days (11 sessions, 165 days)", "ml": "2 വർഷം 11 മാസം 18 ദിവസം"}, "citation_ids": ["cit-con1-scert"]},
            {"fact_id": "fact-con1-3", "label": {"en": "Constitutional Advisor", "ml": "ഭരണഘടനാ ഉപദേഷ്ടാവ്"}, "detail": {"en": "Sir B.N. Rau", "ml": "സർ ബി.എൻ. റാവു"}, "citation_ids": ["cit-con1-scert"]},
            {"fact_id": "fact-con1-4", "label": {"en": "42nd Amendment (1976)", "ml": "42-ാം ഭരണഘടനാ ഭേദഗതി (1976)"}, "detail": {"en": "Inserted Socialist, Secular, and Integrity into the Preamble once only", "ml": "ആമുഖം ആകെ ഒരു തവണ മാത്രമേ ഭേദഗതി ചെയ്തിട്ടുള്ളൂ"}, "citation_ids": ["cit-con1-ic"]},
            {"fact_id": "fact-con1-5", "label": {"en": "Borrowed Features Highlights", "ml": "കടമെടുത്ത സവിശേഷതകൾ"}, "detail": {"en": "Fundamental Rights (USA), DPSP (Ireland), Parliamentary system (UK), Concurrent List (Australia)", "ml": "മൗലികാവകാശം (USA), നിർദ്ദേശക തത്വം (അയർലൻഡ്), പാർലമെന്ററി രീതി (UK)"}, "citation_ids": ["cit-con1-ic"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "42nd Amendment Added Words", "ml": "42-ാം ഭേദഗതി ചേർത്ത വാക്കുകൾ"}, "hook": {"en": "S-S-I: Socialist, Secular, Integrity (added once in 1976)", "ml": "സോ-മ-അ: സോഷ്യലിസ്റ്റ്, മതേതരത്വം, അഖണ്ഡത (1976)"}},
            {"target_concept": {"en": "Assembly Milestones (1946)", "ml": "ഭരണഘടനാ സഭയിലെ ഡിസംബർ തീയതികൾ"}, "hook": {"en": "Dec 9 First Meet (Sinha) -> Dec 11 President (Rajendra Prasad) -> Dec 13 Objective Resolution (Nehru)", "ml": "ഡിസം 9 ആദ്യ സമ്മേളനം -> ഡിസം 11 രാജേന്ദ്ര പ്രസാദ് -> ഡിസം 13 ലക്ഷ്യപ്രമേയം"}},
        ],
        "mcq_specs": [
            ("Who served as the Constitutional Advisor to the Constituent Assembly?", "ഭരണഘടനാ നിർമ്മാണ സഭയുടെ ഉപദേഷ്ടാവ് ആരായിരുന്നു?", ("B.R. Ambedkar", "ബി.ആർ. അംബേദ്കർ"), ("B.N. Rau", "ബി.എൻ. റാവു"), ("K.M. Munshi", "കെ.എം. മുൻഷി"), ("N. Gopalaswami Ayyangar", "ഗോപാലസ്വാമി അയ്യങ്കാർ"), "B", "Sir B.N. Rau prepared the initial draft framework.", "സർ ബി.എൻ. റാവു ആയിരുന്നു ഭരണഘടനാ ഉപദേഷ്ടാവ്.", "cit-con1-scert"),
            ("Which three words were added to the Preamble by the 42nd Amendment Act (1976)?", "1976-ലെ 42-ാം ഭേദഗതിയിലൂടെ ആമുഖത്തിൽ ചേർത്ത മൂന്ന് വാക്കുകൾ?", ("Socialist, Secular, Integrity", "സോഷ്യലിസ്റ്റ്, മതേതരത്വം, അഖണ്ഡത"), ("Democratic, Republic, Justice", "ജനാധിപത്യം, റിപ്പബ്ലിക്, നീതി"), ("Liberty, Equality, Fraternity", "സ്വാതന്ത്ര്യം, സമത്വം, സാഹോദര്യം"), ("Federal, Sovereign, Unity", "ഫെഡറൽ, പരമാധികാരം, ഐക്യം"), "A", "Only the 42nd Amendment amended the Preamble.", "സോഷ്യലിസ്റ്റ്, മതേതരത്വം, അഖണ്ഡത എന്നീ പദങ്ങളാണ് ചേർത്തത്.", "cit-con1-ic"),
            ("Who moved the Objective Resolution on 13 December 1946?", "1946 ഡിസംബർ 13-ന് ലക്ഷ്യപ്രമേയം അവതരിപ്പിച്ചതാര്?", ("Sardar Patel", "സർദാർ പട്ടേൽ"), ("Jawaharlal Nehru", "ജവഹർലാൽ നെഹ്റു"), ("Rajendra Prasad", "രാജേന്ദ്ര പ്രസാദ്"), ("Maulana Azad", "മൗലാനാ ആസാദ്"), "B", "Nehru moved the Objective Resolution unanimously adopted on 22 Jan 1947.", "ജവഹർലാൽ നെഹ്റുവാണ് ലക്ഷ്യപ്രമേയം അവതരിപ്പിച്ചത്.", "cit-con1-scert"),
            ("In which landmark verdict did the Supreme Court rule that the Preamble is part of the Constitution and Basic Structure?", "ആമുഖം ഭരണഘടനയുടെ ഭാഗമാണെന്ന് സുപ്രീം കോടതി വിധിച്ച പ്രശസ്തമായ കേസ്?", ("Berubari Union (1960)", "ബെരുബാരി കേസ്"), ("Kesavananda Bharati (1973)", "കേശവാനന്ദ ഭാരതി കേസ്"), ("Golaknath (1967)", "ഗോലക്‌നാഥ് കേസ്"), ("A.K. Gopalan (1950)", "എ.കെ. ഗോപാലൻ കേസ്"), "B", "Kesavananda Bharati overruled Berubari on Preamble inclusion.", "1973-ലെ കേശവാനന്ദ ഭാരതി കേസിലാണ് ഈ ചരിത്രവിധി ഉണ്ടായത്.", "cit-con1-ic"),
            ("From which country were the Directive Principles of State Policy (DPSP) borrowed?", "രാഷ്ട്രനയത്തിന്റെ നിർദ്ദേശക തത്വങ്ങൾ കടമെടുത്തത് ഏത് രാജ്യത്തുനിന്നാണ്?", ("USA", "അമേരിക്ക"), ("Ireland", "അയർലൻഡ്"), ("Canada", "കാനഡ"), ("Australia", "ഓസ്‌ട്രേലിയ"), "B", "Part IV DPSP drew from the Irish Constitution.", "അയർലൻഡ് ഭരണഘടനയിൽ നിന്നാണ് നിർദ്ദേശക തത്വങ്ങൾ കടമെടുത്തത്.", "cit-con1-ic"),
            ("When is Constitution Day (Samvidhan Diwas) observed in India?", "ഇന്ത്യയിൽ ഭരണഘടനാ ദിനം ആചരിക്കുന്നത് എന്ന്?", ("26 January", "ജനുവരി 26"), ("15 August", "ആഗസ്റ്റ് 15"), ("26 November", "നവംബർ 26"), ("9 December", "ഡിസംബർ 9"), "C", "The Assembly adopted the Constitution on 26 November 1949.", "1949 നവംബർ 26-ന് ഭരണഘടന അംഗീകരിച്ചതിന്റെ ഓർമ്മയ്ക്കായി നവംബർ 26 ആചരിക്കുന്നു.", "cit-con1-scert"),
            ("Who was elected as the temporary Chairman at the first sitting on 9 Dec 1946?", "1946 ഡിസംബർ 9-ലെ ആദ്യ സമ്മേളനത്തിലെ താത്കാലിക അധ്യക്ഷൻ?", ("Dr. Rajendra Prasad", "ഡോ. രാജേന്ദ്ര പ്രസാദ്"), ("Dr. Sachchidananda Sinha", "ഡോ. സച്ചിദാനന്ദ സിൻഹ"), ("H.C. Mukherjee", "എച്ച്.സി. മുഖർജി"), ("G.V. Mavalankar", "ജി.വി. മാവ്‌ലങ്കർ"), "B", "Dr. Sachchidananda Sinha chaired the inaugural session.", "ഡോ. സച്ചിദാനന്ദ സിൻഹയായിരുന്നു താത്കാലിക അധ്യക്ഷൻ.", "cit-con1-scert"),
            ("Which schedule originally listed the languages recognized by the Constitution?", "ഭരണഘടന അംഗീകരിച്ച ഔദ്യോഗിക ഭാഷകൾ ഉൾപ്പെടുത്തിയിട്ടുള്ള പട്ടിക?", ("7th Schedule", "7-ാം പട്ടിക"), ("8th Schedule", "8-ാം പട്ടിക"), ("9th Schedule", "9-ാം പട്ടിക"), ("10th Schedule", "10-ാം പട്ടിക"), "B", "8th Schedule currently lists 22 recognized languages.", "എട്ടാം പട്ടികയിലാണ് 22 അംഗീകൃത ഭാഷകളുള്ളത്.", "cit-con1-ic"),
            ("Who was the hand-calligrapher of the original English Constitution text?", "ഇന്ത്യൻ ഭരണഘടനയുടെ ഇംഗ്ലീഷ് കയ്യെഴുത്തുപ്രതി തയ്യാറാക്കിയതാര്?", ("Nandalal Bose", "നന്ദലാൽ ബോസ്"), ("Prem Behari Narain Raizada", "പ്രേം ബിഹാരി നരേൻ റായ്സാദ"), ("Beohar Rammanohar Sinha", "രാംമനോഹർ സിൻഹ"), ("Vasant Krishan Vaidya", "വസന്ത് കൃഷ്ണൻ വൈദ്യ"), "B", "Prem Behari Narain Raizada handwrote it in italic style.", "പ്രേം ബിഹാരി നരേൻ റായ്സാദയാണ് ഇംഗ്ലീഷ് പതിപ്പ് കയ്യെഴുത്ത് നടത്തിയത്.", "cit-con1-scert"),
            ("What does the term 'Secular' in the Preamble ensure?", "ആമുഖത്തിലെ 'മതേതരത്വം' (Secular) എന്താണ് ഉറപ്പാക്കുന്നത്?", ("No state religion; equal respect to all faiths", "രാഷ്ട്രത്തിന് ഔദ്യോഗിക മതമില്ല; എല്ലാ മതങ്ങൾക്കും തുല്യബഹുമാനം"), ("Ban on public worship", "ആരാധന നിരോധിക്കുന്നു"), ("Mandatory state religion", "ഒരു മതം നിർബന്ധമാക്കുന്നു"), ("Only minority rule", "ന്യൂനപക്ഷ ഭരണം മാത്രം"), "A", "India has no state religion and protects freedom of conscience.", "രാഷ്ട്രത്തിന് പ്രത്യേക മതമില്ലാതെ എല്ലാ മതങ്ങളെയും തുല്യമായി കാണുന്നു.", "cit-con1-ic"),
        ],
    },

    # 9. Constitution & Acts 2/3
    {
        "lesson_id": "lesson-constitution-fundamental-rights-dpsp",
        "module_id": "constitution-and-acts",
        "topic_id": "constitution-fundamental-rights-dpsp-duties",
        "title": {
            "en": "Fundamental Rights, Writs, DPSP & Fundamental Duties",
            "ml": "മൗലികാവകാശങ്ങൾ, റിട്ടുകൾ, നിർദ്ദേശക തത്വങ്ങൾ, മൗലിക കടമകൾ",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Part III (Articles 12–35) guarantees six Fundamental Rights; Right to Property was moved to Article 300A by the 44th Amendment (1978).",
                "Article 32 grants Supreme Court writ jurisdiction (Article 226 for High Courts), called 'Heart and Soul' by Dr. Ambedkar.",
                "Five writs exist: Habeas Corpus, Mandamus, Prohibition, Certiorari, and Quo-Warranto.",
                "Part IV (Articles 36–51) houses non-justiciable Directive Principles guiding welfare governance (e.g., Art 40 Panchayats, Art 44 UCC).",
                "Part IVA (Article 51A) added 10 Fundamental Duties via 42nd Amendment (1976, Swaran Singh Committee) + 11th duty by 86th Amendment (2002).",
            ],
            "ml": [
                "ഭാഗം 3 (ആർട്ടിക്കിൾ 12–35) ആറ് മൗലികാവകാശങ്ങൾ ഉറപ്പാക്കുന്നു; സ്വത്തവകാശം 1978-ലെ 44-ാം ഭേദഗതിയിലൂടെ 300A-യിലേക്ക് മാറ്റി.",
                "ആർട്ടിക്കിൾ 32 (ഹൈക്കോടതികൾക്ക് 226) പ്രകാരം റിട്ടുകൾ പുറപ്പെടുവിക്കാം; ഇതിനെ അംബേദ്കർ ഭരണഘടനയുടെ 'ഹൃദയവും ആത്മാവും' എന്ന് വിശേഷിപ്പിച്ചു.",
                "ഹേബിയസ് കോർപ്പസ്, മാൻഡമസ്, പ്രൊഹിബിഷൻ, സെർഷ്യോററി, ക്വോ-വാറന്റോ എന്നിവയാണ് അഞ്ച് റിട്ടുകൾ.",
                "ഭാഗം 4 (ആർട്ടിക്കിൾ 36–51) ക്ഷേമരാഷ്ട്ര നിർദ്ദേശക തത്വങ്ങൾ ഉൾക്കൊള്ളുന്നു; ഇവ കോടതിയിലൂടെ നിർബന്ധമാക്കാനാവില്ല.",
                "42-ാം ഭേദഗതിയിലൂടെ (1976, സ്വരൺ സിംഗ് കമ്മിറ്റി) ഭാഗം 4A (ആർട്ടിക്കിൾ 51A) മൗലിക കടമകൾ കൂട്ടിച്ചേർത്തു.",
            ],
        },
        "citations": [
            cit_doc("cit-con2-ic", "indiacode-constitution", "D_statute", "https://www.indiacode.nic.in/", "Part III (Art 12–35), Part IV (Art 36–51), Part IVA (Art 51A)", "Constitution of India — Fundamental Rights, Writs, DPSP, Fundamental Duties", is_statute=True),
            cit_doc("cit-con2-rte", "indiacode-rte-act-2009", "D_statute", "https://www.indiacode.nic.in/", "Article 21A & 86th Amendment Context", "86th Amendment inserting Article 21A Right to Education", is_statute=True),
        ],
        "key_facts_table": [
            {"fact_id": "fact-con2-1", "label": {"en": "Abolition of Untouchability", "ml": "അയിത്ത നിർമ്മാർജ്ജനം"}, "detail": {"en": "Article 17 (absolute fundamental right)", "ml": "ആർട്ടിക്കിൾ 17"}, "citation_ids": ["cit-con2-ic"]},
            {"fact_id": "fact-con2-2", "label": {"en": "Right to Education (Art 21A)", "ml": "വിദ്യാഭ്യാസ അവകാശം (Art 21A)"}, "detail": {"en": "Added by 86th Amendment Act 2002 (ages 6–14 free & compulsory)", "ml": "2002-ലെ 86-ാം ഭേദഗതി (6 മുതൽ 14 വയസ്സ് വരെ സൗജന്യ വിദ്യാഭ്യാസം)"}, "citation_ids": ["cit-con2-rte"]},
            {"fact_id": "fact-con2-3", "label": {"en": "Habeas Corpus Writ", "ml": "ഹേബിയസ് കോർപ്പസ് റിട്ട്"}, "detail": {"en": "Literal meaning: 'To have the body of' (against illegal detention)", "ml": "അനധികൃത തടങ്കലിനെതിരെ ('ശരീരം ഹാജരാക്കുക')"}, "citation_ids": ["cit-con2-ic"]},
            {"fact_id": "fact-con2-4", "label": {"en": "Article 40 & Article 44", "ml": "ആർട്ടിക്കിൾ 40-ഉം 44-ഉം"}, "detail": {"en": "Art 40: Village Panchayats | Art 44: Uniform Civil Code", "ml": "Art 40: ഗ്രാമപഞ്ചായത്തുകൾ | Art 44: ഏകീകൃത സിവിൽ കോഡ്"}, "citation_ids": ["cit-con2-ic"]},
            {"fact_id": "fact-con2-5", "label": {"en": "44th Amendment (1978)", "ml": "44-ാം ഭേദഗതി (1978)"}, "detail": {"en": "Moved Right to Property from Art 31 to legal right Art 300A", "ml": "സ്വത്തവകാശം മൗലികാവകാശത്തിൽ നിന്ന് ആർട്ടിക്കിൾ 300A നിയമപരമായ അവകാശമാക്കി"}, "citation_ids": ["cit-con2-ic"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "5 Writs", "ml": "അഞ്ച് റിട്ടുകൾ (Ha-Ma-Pro-Cer-Quo)"}, "hook": {"en": "Ha-Ma-Pro-Cer-Quo: Habeas (freedom), Mandamus (command duty), Prohibition (stop lower court), Certiorari (quash order), Quo-Warranto (by what authority)", "ml": "ഹ-മാ-പ്രൊ-സെ-ക്വോ: ഹേബിയസ് (തടങ്കൽ മോചനം), മാൻഡമസ് (കർത്തവ്യ നിർവഹണം), പ്രൊഹിബിഷൻ (തടയൽ), സെർഷ്യോററി (റദ്ദാക്കൽ), ക്വോ-വാറന്റോ (അധികാര ചോദ്യം)"}},
            {"target_concept": {"en": "Arts 14–18 Equality", "ml": "സമത്വത്തിനുള്ള അവകാശം (14–18)"}, "hook": {"en": "14 Law -> 15 No Discrimination -> 16 Jobs -> 17 Untouchability -> 18 Titles gone", "ml": "14 നിയമം -> 15 വിവേചനമില്ല -> 16 തൊഴിൽ -> 17 അയിത്തമില്ല -> 18 പദവികളില്ല"}},
        ],
        "mcq_specs": [
            ("Which Article did Dr. B.R. Ambedkar describe as the 'Heart and Soul of the Constitution'?", "ഡോ. ബി.ആർ. അംബേദ്കർ ഭരണഘടനയുടെ 'ഹൃദയവും ആത്മാവും' എന്ന് വിശേഷിപ്പിച്ച ആർട്ടിക്കിൾ?", ("Article 14", "ആർട്ടിക്കിൾ 14"), ("Article 19", "ആർട്ടിക്കിൾ 19"), ("Article 21", "ആർട്ടിക്കിൾ 21"), ("Article 32", "ആർട്ടിക്കിൾ 32"), "D", "Article 32 guarantees direct constitutional remedies before the Supreme Court.", "ഭരണഘടനാപരമായ പരിഹാരങ്ങൾക്കുള്ള അവകാശമായ ആർട്ടിക്കിൾ 32-നെയാണ് അദ്ദേഹം ഇങ്ങനെ വിശേഷിപ്പിച്ചത്.", "cit-con2-ic"),
            ("Which writ translates literally to 'By what authority or warrant'?", "'ഏത് അധികാരത്താൽ' എന്നർത്ഥം വരുന്ന റിട്ട് ഏതാണ്?", ("Mandamus", "മാൻഡമസ്"), ("Certiorari", "സെർഷ്യോററി"), ("Quo-Warranto", "ക്വോ-വാറന്റോ"), ("Prohibition", "പ്രൊഹിബിഷൻ"), "C", "Quo-Warranto checks the legality of holding a public office.", "പൊതുപദവിയിലിരിക്കുന്ന വ്യക്തിയുടെ യോഗ്യത പരിശോധിക്കാൻ ക്വോ-വാറന്റോ ഉപയോഗിക്കുന്നു.", "cit-con2-ic"),
            ("Which Amendment removed Right to Property from Fundamental Rights?", "സ്വത്തവകാശത്തെ മൗലികാവകാശ പട്ടികയിൽ നിന്ന് ഒഴിവാക്കിയ ഭേദഗതി?", ("42nd (1976)", "42-ാം ഭേദഗതി"), ("44th (1978)", "44-ാം ഭേദഗതി"), ("73rd (1992)", "73-ാം ഭേദഗതി"), ("86th (2002)", "86-ാം ഭേദഗതി"), "B", "The 44th Amendment made property a legal right under Article 300A.", "1978-ലെ 44-ാം ഭേദഗതിയിലൂടെ സ്വത്തവകാശം ആർട്ടിക്കിൾ 300A-യിലേക്ക് മാറ്റി.", "cit-con2-ic"),
            ("Which Article abolishes untouchability in any form?", "അയിത്താചരണം പൂർണ്ണമായും നിരോധിക്കുന്ന ഭരണഘടനാ അനുച്ഛേദം?", ("Article 15", "ആർട്ടിക്കിൾ 15"), ("Article 16", "ആർട്ടിക്കിൾ 16"), ("Article 17", "ആർട്ടിക്കിൾ 17"), ("Article 18", "ആർട്ടിക്കിൾ 18"), "C", "Article 17 forbids untouchability and punishes its practice.", "ആർട്ടിക്കിൾ 17 അയിത്തം നിരോധിക്കുന്നു.", "cit-con2-ic"),
            ("Which committee recommended adding Fundamental Duties in 1976?", "മൗലിക കടമകൾ കൂട്ടിച്ചേർക്കാൻ ശുപാർശ ചെയ്ത കമ്മിറ്റി ഏതാണ്?", ("Sarkaria Commission", "സർക്കാരിയ കമ്മീഷൻ"), ("Swaran Singh Committee", "സ്വരൺ സിംഗ് കമ്മിറ്റി"), ("Verma Committee", "വർമ്മ കമ്മിറ്റി"), ("Balwant Rai Mehta", "ബൽവന്ത് റായ് മേത്ത"), "B", "Swaran Singh Committee recommendations led to Part IVA (Art 51A).", "സ്വരൺ സിംഗ് കമ്മിറ്റി ശുപാർശ പ്രകാരം 1976-ൽ മൗലിക കടമകൾ ചേർത്തു.", "cit-con2-ic"),
            ("Which DPSP article directs the State to organize Village Panchayats?", "ഗ്രാമപഞ്ചായത്തുകൾ രൂപീകരിക്കാൻ നിർദ്ദേശിക്കുന്ന അനുച്ഛേദം ഏത്?", ("Article 39A", "ആർട്ടിക്കിൾ 39A"), ("Article 40", "ആർട്ടിക്കിൾ 40"), ("Article 43", "ആർട്ടിക്കിൾ 43"), ("Article 50", "ആർട്ടിക്കിൾ 50"), "B", "Article 40 is a Gandhian Directive Principle.", "ആർട്ടിക്കിൾ 40 ഗ്രാമപഞ്ചായത്തുകളുടെ രൂപീകരണം നിർദ്ദേശിക്കുന്നു.", "cit-con2-ic"),
            ("How many Fundamental Duties are currently enumerated under Article 51A?", "നിലവിൽ ആർട്ടിക്കിൾ 51A പ്രകാരം എത്ര മൗലിക കടമകളുണ്ട്?", ("9", "9"), ("10", "10"), ("11", "11"), ("12", "12"), "C", "Original 10 duties + 11th parent/guardian education duty (2002).", "ആദ്യം 10 കടമകളും 2002-ൽ 86-ാം ഭേദഗതിയിലൂടെ 11-ാം കടമയും ചേർത്തു.", "cit-con2-rte"),
            ("Which Fundamental Rights can NEVER be suspended even during a National Emergency (Article 359)?", "ദേശീയ അടിയന്തരാവസ്ഥക്കാലത്തും സസ്പെൻഡ് ചെയ്യാൻ കഴിയാത്ത മൗലികാവകാശങ്ങൾ?", ("Articles 14 & 15", "ആർട്ടിക്കിൾ 14, 15"), ("Articles 19 & 22", "ആർട്ടിക്കിൾ 19, 22"), ("Articles 20 & 21", "ആർട്ടിക്കിൾ 20, 21"), ("Articles 25 & 29", "ആർട്ടിക്കിൾ 25, 29"), "C", "44th Amendment protected Articles 20 and 21 from suspension.", "ആർട്ടിക്കിൾ 20, 21 എന്നിവ അടിയന്തരാവസ്ഥയിലും റദ്ദാക്കാനാവില്ല.", "cit-con2-ic"),
            ("Article 21A guarantees free and compulsory education for children aged:", "ആർട്ടിക്കിൾ 21A പ്രകാരം ഏതു പ്രായപരിധിയിലുള്ള കുട്ടികൾക്കാണ് സൗജന്യ വിദ്യാഭ്യാസം ഉറപ്പാക്കുന്നത്?", ("3–10 years", "3–10 വയസ്സ്"), ("6–14 years", "6–14 വയസ്സ്"), ("6–18 years", "6–18 വയസ്സ്"), ("5–16 years", "5–16 വയസ്സ്"), "B", "6 to 14 years via 86th Amendment.", "6 മുതൽ 14 വയസ്സുവരെയുള്ള കുട്ടികൾക്കാണ് സൗജന്യ വിദ്യാഭ്യാസം.", "cit-con2-rte"),
            ("Which writ literally means 'We Command' to compel a public official to perform legal duty?", "പൊതു ഉദ്യോഗസ്ഥനോട് കർത്തവ്യം നിർവഹിക്കാൻ ആവശ്യപ്പെടുന്ന റിട്ട്?", ("Habeas Corpus", "ഹേബിയസ് കോർപ്പസ്"), ("Mandamus", "മാൻഡമസ്"), ("Prohibition", "പ്രൊഹിബിഷൻ"), ("Certiorari", "സെർഷ്യോററി"), "B", "Mandamus enforces public duty upon officials or bodies.", "മാൻഡമസ് എന്നാൽ 'ഞങ്ങൾ ആജ്ഞാപിക്കുന്നു' എന്നാണ്.", "cit-con2-ic"),
        ],
    },

    # 10. Constitution & Acts 3/3
    {
        "lesson_id": "lesson-constitution-key-acts-rti-rights",
        "module_id": "constitution-and-acts",
        "topic_id": "constitution-key-acts-rti-rights-cyber",
        "title": {
            "en": "Key Acts: Right to Information (RTI 2005), Consumer & Human Rights",
            "ml": "പ്രധാന നിയമങ്ങൾ: വിവരാവകാശ നിയമം (RTI 2005), ഉപഭോക്തൃ-മനുഷ്യാവകാശ നിയമങ്ങൾ",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "The Right to Information Act, 2005 replaced the 2002 Act and came into full force on 12 October 2005.",
                "Public Information Officer (PIO) must reply within 30 days (48 hours if life or liberty is involved).",
                "BPL applicants pay zero RTI fee; Central/State Information Commissions adjudicate second appeals.",
                "National Human Rights Commission (NHRC) was constituted under the Protection of Human Rights Act, 1993.",
                "Consumer Protection Act, 2019 established CCPA and 3-tier Consumer Commissions across District, State, and National levels.",
            ],
            "ml": [
                "വിവരാവകാശ നിയമം (RTI Act 2005) 2005 ഒക്ടോബർ 12-ന് രാജ്യവ്യാപകമായി പ്രാബല്യത്തിൽ വന്നു.",
                "പബ്ലിക് ഇൻഫർമേഷൻ ഓഫീസർ (PIO) 30 ദിവസത്തിനുള്ളിലും ജീവനും സ്വാതന്ത്ര്യവും സംബന്ധിച്ചവ 48 മണിക്കൂറിനുള്ളിലും മറുപടി നൽകണം.",
                "ദാരിദ്ര്യരേഖയ്ക്ക് താഴെയുള്ളവർക്ക് (BPL) വിവരാവകാശ അപേക്ഷാ ഫീസ് സൗജന്യമാണ്.",
                "1993-ലെ മനുഷ്യാവകാശ സംരക്ഷണ നിയമപ്രകാരമാണ് ദേശീയ മനുഷ്യാവകാശ കമ്മീഷൻ (NHRC) സ്ഥാപിച്ചത്.",
                "2019-ലെ ഉപഭോക്തൃ സംരക്ഷണ നിയമം CCPA-യും ത്രിതല ഉപഭോക്തൃ കമ്മീഷനുകളും സ്ഥാപിച്ചു.",
            ],
        },
        "citations": [
            cit_doc("cit-act-rti", "indiacode-rti-act-2005", "D_statute", "https://www.indiacode.nic.in/", "Sections 6, 7, 8, 12, 15, 19 & 20 of RTI Act 2005", "Right to Information Act, 2005 — Time limits, exemptions & penalties", is_statute=True),
            cit_doc("cit-act-const", "indiacode-constitution", "D_statute", "https://www.indiacode.nic.in/", "Article 19(1)(a) & Right to Information Jurisprudence", "Constitutional foundation under Freedom of Speech", is_statute=True),
        ],
        "key_facts_table": [
            {"fact_id": "fact-act-1", "label": {"en": "RTI Act 2005 Enforcement", "ml": "RTI നിയമം പ്രാബല്യം"}, "detail": {"en": "12 October 2005 (Assent: 15 June 2005)", "ml": "2005 ഒക്ടോബർ 12 (അനുമതി: 2005 ജൂൺ 15)"}, "citation_ids": ["cit-act-rti"]},
            {"fact_id": "fact-act-2", "label": {"en": "Standard vs Life/Liberty SLA", "ml": "മറുപടി സമയപരിധി"}, "detail": {"en": "30 days normal; 48 hours for life or liberty; 35 days if via APIO", "ml": "സാധാരണ 30 ദിവസം; ജീവനും സ്വാതന്ത്ര്യവും 48 മണിക്കൂർ"}, "citation_ids": ["cit-act-rti"]},
            {"fact_id": "fact-act-3", "label": {"en": "Section 20 Penalty", "ml": "സെക്ഷൻ 20 പിഴ"}, "detail": {"en": "Rs. 250 per day up to maximum Rs. 25,000 for unreasonable denial/delay", "ml": "പ്രതിദിനം 250 രൂപ വീതം പരമാവധി 25,000 രൂപ വരെ പിഴ"}, "citation_ids": ["cit-act-rti"]},
            {"fact_id": "fact-act-4", "label": {"en": "First & Second Appeal", "ml": "ഒന്നാം & രണ്ടാം അപ്പീൽ"}, "detail": {"en": "First appeal within 30 days; Second appeal to SIC/CIC within 90 days", "ml": "ഒന്നാം അപ്പീൽ 30 ദിവസം; രണ്ടാം അപ്പീൽ (കമ്മീഷൻ) 90 ദിവസം"}, "citation_ids": ["cit-act-rti"]},
            {"fact_id": "fact-act-5", "label": {"en": "Exemptions (Section 8)", "ml": "ഒഴിവാക്കപ്പെട്ട വിവരങ്ങൾ (സെക്ഷൻ 8)"}, "detail": {"en": "Sovereignty/security, cabinet papers before decision, personal privacy without public interest", "ml": "രാജ്യസുരക്ഷ, പരമാധികാരം, സ്വകാര്യത എന്നിവയുമായി ബന്ധപ്പെട്ടവ"}, "citation_ids": ["cit-act-rti"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "RTI Deadlines (30-48-30-90)", "ml": "RTI സമയപരിധികൾ"}, "hook": {"en": "48h Life | 30d PIO | 35d APIO | 30d First Appeal | 90d CIC/SIC Appeal", "ml": "48 മണിക്കൂർ (ജീവൻ) | 30 ദിവസം (PIO) | 35 (APIO) | 30 (ഒന്നാം അപ്പീൽ) | 90 (രണ്ടാം അപ്പീൽ)"}},
            {"target_concept": {"en": "Penalty Cap", "ml": "പിഴ പരിധി"}, "hook": {"en": "Rs 250/day -> capped at Rs 25,000 (100 days multiplier) under Sec 20", "ml": "ദിവസം 250 രൂപ -> പരമാവധി 25,000 രൂപ (സെക്ഷൻ 20)"}},
        ],
        "mcq_specs": [
            ("On which date did the Right to Information Act, 2005 come fully into force?", "വിവരാവകാശ നിയമം 2005 പൂർണ്ണമായി പ്രാബല്യത്തിൽ വന്ന തീയതി?", ("15 June 2005", "2005 ജൂൺ 15"), ("12 October 2005", "2005 ഒക്ടോബർ 12"), ("26 January 2006", "2006 ജനുവരി 26"), ("1 April 2005", "2005 ഏപ്രിൽ 1"), "B", "12 October 2005 marked full enforcement of the RTI Act.", "2005 ഒക്ടോബർ 12-നാണ് വിവരാവകാശ നിയമം പ്രാബല്യത്തിൽ വന്നത്.", "cit-act-rti"),
            ("Within how many hours must RTI information concerning life or liberty be furnished?", "വ്യക്തിയുടെ ജീവനും സ്വാതന്ത്ര്യവും സംബന്ധിച്ച വിവരം എത്ര മണിക്കൂറിനകം നൽകണം?", ("12 hours", "12 മണിക്കൂർ"), ("24 hours", "24 മണിക്കൂർ"), ("48 hours", "48 മണിക്കൂർ"), ("72 hours", "72 മണിക്കൂർ"), "C", "Section 7(1) mandates 48-hour disposal for life or liberty.", "സെക്ഷൻ 7(1) പ്രകാരം 48 മണിക്കൂറിനുള്ളിൽ മറുപടി നൽകണം.", "cit-act-rti"),
            ("What is the maximum penalty per day under Section 20 of the RTI Act?", "RTI നിയമത്തിലെ സെക്ഷൻ 20 പ്രകാരം ഒരു ദിവസത്തെ പരമാവധി പിഴ എത്ര?", ("Rs. 100 (max 10,000)", "100 രൂപ"), ("Rs. 250 (max 25,000)", "250 രൂപ (പരമാവധി 25,000)"), ("Rs. 500 (max 50,000)", "500 രൂപ"), ("Rs. 1,000", "1,000 രൂപ"), "B", "Penalty is Rs. 250 per day of delay, capped at Rs. 25,000.", "പ്രതിദിനം 250 രൂപ വീതം പരമാവധി 25,000 രൂപ വരെ പിഴ ചുമത്താം.", "cit-act-rti"),
            ("What fee must Below Poverty Line (BPL) applicants pay for an RTI request?", "ബി.പി.എൽ (BPL) വിഭാഗത്തിൽപ്പെട്ടവർക്ക് വിവരാവകാശ അപേക്ഷാ ഫീസ് എത്ര?", ("Rs. 10", "10 രൂപ"), ("Rs. 5", "5 രൂപ"), ("No fee (Free)", "ഫീസ് ഇല്ല (സൗജന്യം)"), ("Rs. 50", "50 രൂപ"), "C", "Section 7(5) exempts BPL citizens from paying application/copying fees.", "ബി.പി.എൽ കാർഡുടമകൾക്ക് അപേക്ഷാ ഫീസിൽ നിന്ന് പൂർണ്ണ ഇളവുണ്ട്.", "cit-act-rti"),
            ("Under which Fundamental Right did the Supreme Court recognize the Right to Information?", "ഏതു മൗലികാവകാശത്തിന്റെ ഭാഗമായാണ് സുപ്രീം കോടതി വിവരാവകാശത്തെ അംഗീകരിച്ചത്?", ("Article 19(1)(a)", "ആർട്ടിക്കിൾ 19(1)(a)"), ("Article 14", "ആർട്ടിക്കിൾ 14"), ("Article 25", "ആർട്ടിക്കിൾ 25"), ("Article 300A", "ആർട്ടിക്കിൾ 300A"), "A", "Right to Know flows from Freedom of Speech & Expression (Art 19(1)(a)).", "അഭിപ്രായ പ്രകടന സ്വാതന്ത്ര്യമായ ആർട്ടിക്കിൾ 19(1)(a)-യുടെ ഭാഗമാണ് വിവരാവകാശം.", "cit-act-const"),
            ("What is the time limit to file a Second Appeal before the State Information Commission?", "സംസ്ഥാന വിവരാവകാശ കമ്മീഷനിൽ രണ്ടാം അപ്പീൽ സമർപ്പിക്കാനുള്ള സമയപരിധി?", ("30 days", "30 ദിവസം"), ("60 days", "60 ദിവസം"), ("90 days", "90 ദിവസം"), ("180 days", "180 ദിവസം"), "C", "Second appeal lies within 90 days of the first appellate decision.", "90 ദിവസത്തിനുള്ളിൽ രണ്ടാം അപ്പീൽ നൽകാം.", "cit-act-rti"),
            ("Which Section of the RTI Act lists exemptions from disclosure of information?", "വിവരങ്ങൾ വെളിപ്പെടുത്തുന്നതിൽ നിന്ന് ഒഴിവാക്കിയവ പ്രതിപാദിക്കുന്ന RTI വകുപ്പ്?", ("Section 4", "സെക്ഷൻ 4"), ("Section 6", "സെക്ഷൻ 6"), ("Section 8", "സെക്ഷൻ 8"), ("Section 24", "സെക്ഷൻ 24"), "C", "Section 8 enumerates national security, trade secret, and privacy exemptions.", "സെക്ഷൻ 8-ലാണ് ഒഴിവാക്കപ്പെട്ട വിവരങ്ങളുടെ പട്ടികയുള്ളത്.", "cit-act-rti"),
            ("How many extra days are added if an RTI request is routed via an Assistant PIO (APIO)?", "APIO വഴി അപേക്ഷ നൽകുമ്പോൾ അധികമായി ലഭിക്കുന്ന ദിവസങ്ങൾ?", ("2 days", "2 ദിവസം"), ("5 days", "5 ദിവസം"), ("10 days", "10 ദിവസം"), ("15 days", "15 ദിവസം"), "B", "Section 5(2) adds 5 days to the normal 30-day limit (total 35 days).", "സെക്ഷൻ 5(2) പ്രകാരം 5 ദിവസം അധികമായി ചേർത്ത് ആകെ 35 ദിവസം ലഭിക്കും.", "cit-act-rti"),
            ("Which section requires public authorities to proactively disclose manuals and records (Suo Motu)?", "പൊതുസ്ഥാപനങ്ങൾ സ്വമേധയാ വിവരങ്ങൾ പ്രസിദ്ധീകരിക്കാൻ (Suo Motu) അനുശാസിക്കുന്ന വകുപ്പ്?", ("Section 4", "സെക്ഷൻ 4"), ("Section 11", "സെക്ഷൻ 11"), ("Section 18", "സെക്ഷൻ 18"), ("Section 22", "സെക്ഷൻ 22"), "A", "Section 4(1)(b) mandates proactive suo motu disclosures.", "സെക്ഷൻ 4 പ്രകാരം പൊതുസ്ഥാപനങ്ങൾ 17 ഇനം വിവരങ്ങൾ സ്വമേധയാ പ്രസിദ്ധീകരിക്കണം.", "cit-act-rti"),
            ("How long must records requested as 'third party information' take when a third party is consulted under Sec 7(7)?", "തേർഡ് പാർട്ടി വിവരങ്ങളാണെങ്കിൽ (Sec 11) പരമാവധി മറുപടി സമയപരിധി എത്ര?", ("30 days", "30 ദിവസം"), ("40 days", "40 ദിവസം"), ("45 days", "45 ദിവസം"), ("60 days", "60 ദിവസം"), "B", "Up to 40 days including 10 days for third-party representation.", "തേർഡ് പാർട്ടിക്ക് 10 ദിവസം കൂടി ഉൾപ്പെടെ 40 ദിവസമാണ് പരമാവധി പരിധി.", "cit-act-rti"),
        ],
    },

    # 11. Quantitative Aptitude 1/3
    {
        "lesson_id": "lesson-quant-number-system-hcf-lcm",
        "module_id": "quantitative-aptitude",
        "topic_id": "quant-number-system-simplification",
        "title": {
            "en": "Number System, Divisibility Rules, HCF & LCM Shortcuts",
            "ml": "സംഖ്യാശാസ്ത്രം, ഹരണനിയമങ്ങൾ, ഉ.സാ.ഘ (HCF), ല.സാ.ഗു (LCM)",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "For any two positive integers a and b: a x b = HCF(a, b) x LCM(a, b).",
                "HCF of fractions = HCF(numerators) / LCM(denominators); LCM of fractions = LCM(numerators) / HCF(denominators).",
                "Divisibility by 3 or 9 holds iff the sum of digits is divisible by 3 or 9 respectively.",
                "Divisibility by 11 holds iff (sum of odd-place digits) - (sum of even-place digits) is 0 or a multiple of 11.",
                "Sum of first n natural numbers = n(n+1)/2; sum of first n odd numbers = n^2.",
            ],
            "ml": [
                "രണ്ട് സംഖ്യകളുടെ ഗുണനഫലം അവയുടെ ഉ.സാ.ഘ (HCF), ല.സാ.ഗു (LCM) എന്നിവയുടെ ഗുണനഫലത്തിന് തുല്യമാണ്.",
                "ഭിന്നസംഖ്യകളുടെ HCF = അംശങ്ങളുടെ HCF / ഛേദങ്ങളുടെ LCM; LCM = അംശങ്ങളുടെ LCM / ഛേദങ്ങളുടെ HCF.",
                "അക്കങ്ങളുടെ തുക 9-ന്റെ ഗുണിതമാണെങ്കിൽ ആ സംഖ്യയെ 9 കൊണ്ട് നിശ്ശേഷം ഹരിക്കാം.",
                "ഒന്നിടവിട്ട അക്കങ്ങളുടെ തുകകൾ തമ്മിലുള്ള വ്യത്യാസം 0 അഥവാ 11-ന്റെ ഗുണിതമായാൽ സംഖ്യ 11 കൊണ്ട് ഹരിക്കപ്പെടും.",
                "ആദ്യ n എണ്ണൽ സംഖ്യകളുടെ തുക = n(n+1)/2; ആദ്യ n ഒറ്റസംഖ്യകളുടെ തുക = n^2.",
            ],
        },
        "citations": [
            cit_tb("cit-qa1-scert", "scert-kl-std10-maths-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-maths-part1-ml", 1, 59, 72, "അങ്കഗണിത ശ്രേണികളും സംഖ്യാബന്ധങ്ങളും"),
            cit_tb("cit-qa1-ncert", "ncert-official-textbooks", "https://ncert.nic.in/", "ncert-official-textbooks", 1, 1, 18, "NCERT Class X Mathematics Real Numbers — Euclid/Fundamental Theorem & HCF/LCM"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-qa1-1", "label": {"en": "HCF-LCM Product Rule", "ml": "HCF-LCM നിയമം"}, "detail": {"en": "First Number x Second Number = HCF x LCM", "ml": "ഒന്നാം സംഖ്യ x രണ്ടാം സംഖ്യ = HCF x LCM"}, "citation_ids": ["cit-qa1-ncert"]},
            {"fact_id": "fact-qa1-2", "label": {"en": "Smallest Prime & Only Even Prime", "ml": "ഏറ്റവും ചെറിയ അഭാജ്യ സംഖ്യ"}, "detail": {"en": "2 is the smallest prime and the only even prime (1 is neither prime nor composite)", "ml": "2 ആണ് ഏറ്റവും ചെറിയതും ഒരേയൊരു ഇരട്ട അഭാജ്യ സംഖ്യയും (1 അഭാജ്യമോ ഭാജ്യമോ അല്ല)"}, "citation_ids": ["cit-qa1-ncert"]},
            {"fact_id": "fact-qa1-3", "label": {"en": "Sum of n Consecutive Odd Numbers", "ml": "ആദ്യ n ഒറ്റസംഖ്യകളുടെ തുക"}, "detail": {"en": "1 + 3 + 5 + ... (n terms) = n^2", "ml": "1 + 3 + 5 + ... = n^2"}, "citation_ids": ["cit-qa1-scert"]},
            {"fact_id": "fact-qa1-4", "label": {"en": "Sum of Arithmetic Progression", "ml": "സമാന്തരശ്രേണിയുടെ തുക"}, "detail": {"en": "S_n = (n/2) x (first + last)", "ml": "S_n = (n/2) x (ആദ്യപദം + അവസാനപദം)"}, "citation_ids": ["cit-qa1-scert"]},
            {"fact_id": "fact-qa1-5", "label": {"en": "Co-prime Numbers", "ml": "സഹ-അഭാജ്യ സംഖ്യകൾ"}, "detail": {"en": "Two integers whose HCF = 1 (LCM = product)", "ml": "HCF = 1 ആയ സംഖ്യാജോഡികൾ"}, "citation_ids": ["cit-qa1-ncert"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Fractions HCF vs LCM", "ml": "ഭിന്നസംഖ്യകളുടെ HCF / LCM"}, "hook": {"en": "Top gets what you WANT (want HCF -> numerator HCF / denominator LCM)", "ml": "ആവശ്യമുള്ളത് മുകളിൽ (അംശത്തിൽ), മറുപടി താഴെ (ഛേദത്തിൽ)"}},
            {"target_concept": {"en": "Prime Count up to 100", "ml": "100 വരെയുള്ള അഭാജ്യ സംഖ്യകൾ"}, "hook": {"en": "There are exactly 25 primes from 1 to 100 (15 up to 50)", "ml": "1 മുതൽ 100 വരെ 25 അഭാജ്യ സംഖ്യകൾ (50 വരെ 15 എണ്ണം)"}},
        ],
        "mcq_specs": [
            ("Two numbers have HCF = 12 and LCM = 144. If one number is 36, find the other:", "രണ്ട് സംഖ്യകളുടെ HCF 12-ഉം LCM 144-ഉം ആണ്. ഒരു സംഖ്യ 36 എങ്കിൽ മറ്റേ സംഖ്യ ഏത്?", ("24", "24"), ("48", "48"), ("60", "60"), ("72", "72"), "B", "Other number = (12 x 144) / 36 = 48.", "(12 x 144) / 36 = 48.", "cit-qa1-ncert"),
            ("Find the sum of the first 25 positive odd integers:", "ആദ്യത്തെ 25 ഒറ്റസംഖ്യകളുടെ തുക എത്ര?", ("500", "500"), ("625", "625"), ("650", "650"), ("525", "525"), "B", "Sum of first n odd numbers = n^2 = 25^2 = 625.", "ആദ്യ n ഒറ്റസംഖ്യകളുടെ തുക = n^2 = 25^2 = 625.", "cit-qa1-scert"),
            ("What is the LCM of 2/3, 4/9, and 8/15?", "2/3, 4/9, 8/15 എന്നിവയുടെ ല.സാ.ഗു (LCM) എത്ര?", ("8/3", "8/3"), ("2/45", "2/45"), ("8/45", "8/45"), ("16/3", "16/3"), "A", "LCM(2,4,8) / HCF(3,9,15) = 8 / 3.", "LCM(2,4,8) / HCF(3,9,15) = 8 / 3.", "cit-qa1-ncert"),
            ("If 78*3945 is divisible by 11, what digit replaces *?", "78*3945 എന്ന സംഖ്യയെ 11 കൊണ്ട് നിശ്ശേഷം ഹരിക്കാമെങ്കിൽ * സ്ഥാനത്ത് വരുന്ന അക്കം?", ("0", "0"), ("1", "1"), ("3", "3"), ("5", "5"), "D", "Odd places (7+*+9+5)=21+*, even places (8+3+4)=15; 21+*-15=11 => *=5.", "ഒന്നിടവിട്ട അക്കങ്ങളുടെ തുക തമ്മിലുള്ള വ്യത്യാസം 11 കിട്ടാൻ * = 5 ആകണം.", "cit-qa1-ncert"),
            ("Which of these is the ONLY even prime number?", "ഏക ഇരട്ട അഭാജ്യ സംഖ്യ ഏതാണ്?", ("0", "0"), ("2", "2"), ("4", "4"), ("6", "6"), "B", "2 has exactly two divisors: 1 and 2.", "2 മാത്രമാണ് ഇരട്ട സംഖ്യയായ അഭാജ്യ സംഖ്യ.", "cit-qa1-ncert"),
            ("Find the sum of natural numbers from 1 to 20:", "1 മുതൽ 20 വരെയുള്ള എണ്ണൽ സംഖ്യകളുടെ തുക?", ("190", "190"), ("200", "200"), ("210", "210"), ("220", "220"), "C", "20 x 21 / 2 = 210.", "20 x 21 / 2 = 210.", "cit-qa1-scert"),
            ("What is the HCF of two co-prime numbers a and b?", "രണ്ട് സഹ-അഭാജ്യ സംഖ്യകളുടെ (Co-primes) ഉ.സാ.ഘ എത്ര?", ("0", "0"), ("1", "1"), ("a + b", "a + b"), ("a x b", "a x b"), "B", "Co-primes share no common factor other than 1.", "സഹ-അഭാജ്യ സംഖ്യകളുടെ പൊതുഘടകം 1 മാത്രമാണ്.", "cit-qa1-ncert"),
            ("Three bells toll every 12, 15, and 20 minutes. If they ring together at 9:00 AM, when next?", "മൂന്ന് മണികൾ യഥാക്രമം 12, 15, 20 മിനിറ്റ് ഇടവിട്ട് അടിക്കുന്നു. രാവിലെ 9 മണിക്ക് ഒന്നിച്ച് അടിച്ചാൽ ഇനി എപ്പോൾ ഒന്നിച്ച് അടിക്കും?", ("9:30 AM", "9:30 AM"), ("9:45 AM", "9:45 AM"), ("10:00 AM", "10:00 AM"), ("10:30 AM", "10:30 AM"), "C", "LCM(12, 15, 20) = 60 minutes -> 10:00 AM.", "12, 15, 20 എന്നിവയുടെ LCM 60 മിനിറ്റ് ആയതിനാൽ 10:00 AM-ന് വീണ്ടും ഒന്നിച്ചടിക്കും.", "cit-qa1-ncert"),
            ("What is the unit digit of 7^42?", "7^42 എന്ന സംഖ്യയുടെ ഒറ്റയുടെ സ്ഥാനത്തെ അക്കം ഏത്?", ("1", "1"), ("3", "3"), ("7", "7"), ("9", "9"), "D", "Powers of 7 cycle every 4: 7,9,3,1; 42 mod 4 = 2 -> 7^2 ends in 9.", "7-ന്റെ കൃതികൾ 4-ൽ ആവർത്തിക്കും; ശിഷ്ടം 2 ആയതിനാൽ 7^2 = 49 -> അക്കം 9.", "cit-qa1-scert"),
            ("In an AP, if first term is 5 and 10th term is 41, find the sum of first 10 terms:", "ആദ്യപദം 5-ഉം പത്താം പദം 41-ഉം ആയ സമാന്തരശ്രേണിയുടെ ആദ്യ 10 പദങ്ങളുടെ തുക?", ("210", "210"), ("230", "230"), ("240", "240"), ("250", "250"), "B", "(10/2) x (5 + 41) = 5 x 46 = 230.", "(10/2) x (5 + 41) = 5 x 46 = 230.", "cit-qa1-scert"),
        ],
    },

    # 12. Quantitative Aptitude 2/3
    {
        "lesson_id": "lesson-quant-percentage-profit-interest",
        "module_id": "quantitative-aptitude",
        "topic_id": "quant-percentage-profit-interest",
        "title": {
            "en": "Percentage, Profit & Loss, Simple and Compound Interest",
            "ml": "ശതമാനം, ലാഭവും നഷ്ടവും, സാധാരണ പലിശയും കൂട്ടുപലിശയും",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Successive percentage changes a% and b% yield a net change of (a + b + ab/100)%.",
                "Profit or Loss percentage is always computed on Cost Price (CP), while Discount percentage is computed on Marked Price (MP).",
                "Selling two articles at the same SP with equal +x% profit and -x% loss always gives a net loss of (x/10)^2%.",
                "Simple Interest SI = (P x R x T) / 100; Compound Amount A = P(1 + R/100)^n.",
                "Difference between CI and SI for 2 years = P x (R/100)^2.",
            ],
            "ml": [
                "തുടർച്ചയായ a%, b% മാറ്റങ്ങളുടെ ആകെ ഫലം (a + b + ab/100)% ആണ്.",
                "ലാഭശതമാനവും നഷ്ടശതമാനവും എപ്പോഴും വാങ്ങിയ വിലയെ (CP) അടിസ്ഥാനമാക്കിയും ഡിസ്കൗണ്ട് പരസ്യവിലയെ (MP) അടിസ്ഥാനമാക്കിയും കണക്കാക്കുന്നു.",
                "ഒരേ വിലയ്ക്ക് വിറ്റ രണ്ട് സാധനങ്ങളിൽ ഒന്നിൽ x% ലാഭവും മറ്റൊന്നിൽ x% നഷ്ടവും വന്നാൽ ആകെ നഷ്ടം (x/10)^2% ആയിരിക്കും.",
                "സാധാരണ പലിശ SI = (PNR)/100; കൂട്ടുപലിശ തുക A = P(1 + R/100)^n.",
                "2 വർഷത്തേക്കുള്ള കൂട്ടുപലിശയും സാധാരണ പലിശയും തമ്മിലുള്ള വ്യത്യാസം = P(R/100)^2.",
            ],
        },
        "citations": [
            cit_tb("cit-qa2-scert", "scert-kl-std10-maths-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-maths-part1-ml", 2, 73, 96, "അനുപാതവും ശതമാനവും സാമ്പത്തിക ഗണിതവും"),
            cit_tb("cit-qa2-ncert", "ncert-official-textbooks", "https://ncert.nic.in/", "ncert-official-textbooks", 8, 115, 134, "NCERT Comparing Quantities: Profit, Loss, Discount & CI"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-qa2-1", "label": {"en": "Equal Profit & Loss Trick", "ml": "തുല്യ ലാഭ-നഷ്ട സൂത്രവാക്യം"}, "detail": {"en": "Always Loss = (x^2 / 100)% when two items sell at same SP", "ml": "ഒരേ വിറ്റവിലയിൽ എപ്പോഴും നഷ്ടം = (x/10)^2%"}, "citation_ids": ["cit-qa2-ncert"]},
            {"fact_id": "fact-qa2-2", "label": {"en": "Price Increase vs Consumption Cut", "ml": "വിലവർദ്ധനവും ഉപയോഗ നിയന്ത്രണവും"}, "detail": {"en": "If price rises r%, cut consumption by [r / (100+r)] x 100%", "ml": "വില r% കൂടിയാൽ ചെലവ് കൂടാതിരിക്കാൻ ഉപയോഗം [r/(100+r)] x 100% കുറയ്ക്കണം"}, "citation_ids": ["cit-qa2-scert"]},
            {"fact_id": "fact-qa2-3", "label": {"en": "2-Year CI - SI Difference", "ml": "2 വർഷത്തെ CI - SI വ്യത്യാസം"}, "detail": {"en": "CI - SI = P x (R / 100)^2", "ml": "വ്യത്യാസം = P x (R / 100)^2"}, "citation_ids": ["cit-qa2-ncert"]},
            {"fact_id": "fact-qa2-4", "label": {"en": "Selling Price Formula", "ml": "വിറ്റവില സൂത്രവാക്യം"}, "detail": {"en": "SP = CP x (100 + Gain%) / 100", "ml": "വിറ്റവില = CP x (100 + ലാഭം%) / 100"}, "citation_ids": ["cit-qa2-ncert"]},
            {"fact_id": "fact-qa2-5", "label": {"en": "Half-Yearly Compounding", "ml": "അർദ്ധവാർഷിക കൂട്ടുപലിശ"}, "detail": {"en": "Rate becomes R/2 and periods become 2T", "ml": "പലിശനിരക്ക് പകുതിയും (R/2) കാലയളവ് ഇരട്ടിയും (2T) ആകുന്നു"}, "citation_ids": ["cit-qa2-ncert"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "CI-SI 2yr Gap", "ml": "2 വർഷത്തെ പലിശ വ്യത്യാസം"}, "hook": {"en": "Square the R% twice over 100: P(R/100)^2", "ml": "P x (R/100) x (R/100)"}},
            {"target_concept": {"en": "Successive Discounts", "ml": "തുടർച്ചയായ ഡിസ്കൗണ്ട്"}, "hook": {"en": "Effective Discount = d1 + d2 - (d1*d2)/100 (always LESS than d1+d2)", "ml": "ഫലപ്രദമായ ഡിസ്കൗണ്ട് = d1 + d2 - (d1*d2)/100"}},
        ],
        "mcq_specs": [
            ("If an article costs Rs. 500 and is sold for Rs. 600, what is the profit percentage?", "500 രൂപയ്ക്ക് വാങ്ങിയ സാധനം 600 രൂപയ്ക്ക് വിറ്റാൽ ലാഭശതമാനം എത്ര?", ("15%", "15%"), ("20%", "20%"), ("25%", "25%"), ("10%", "10%"), "B", "Profit = 100 on CP 500 -> (100/500)*100 = 20%.", "(100 / 500) x 100 = 20%.", "cit-qa2-ncert"),
            ("Two articles are sold at Rs. 990 each, one at 10% gain and the other at 10% loss. Net result is:", "രണ്ട് സാധനങ്ങൾ 990 രൂപ വീതം വിറ്റതിൽ ഒന്നിൽ 10% ലാഭവും മറ്റൊന്നിൽ 10% നഷ്ടവും വന്നാൽ ആകെ ഫലം?", ("No profit no loss", "ലാഭവുമില്ല നഷ്ടവുമില്ല"), ("1% gain", "1% ലാഭം"), ("1% loss", "1% നഷ്ടം"), ("2% loss", "2% നഷ്ടം"), "C", "Net loss = (10/10)^2% = 1% loss.", "(10/10)^2 = 1% നഷ്ടം.", "cit-qa2-ncert"),
            ("Find the single equivalent discount for successive discounts of 20% and 10%:", "20%, 10% എന്നീ തുടർച്ചയായ ഡിസ്കൗണ്ടുകൾക്ക് തുല്യമായ ഒറ്റ ഡിസ്കൗണ്ട് എത്ര?", ("30%", "30%"), ("28%", "28%"), ("25%", "25%"), ("27%", "27%"), "B", "20 + 10 - (20*10)/100 = 28%.", "20 + 10 - (20x10)/100 = 28%.", "cit-qa2-scert"),
            ("Find the difference between CI and SI on Rs. 10,000 at 10% p.a. for 2 years:", "10,000 രൂപയ്ക്ക് 10% നിരക്കിൽ 2 വർഷത്തെ കൂട്ടുപലിശയും സാധാരണ പലിശയും തമ്മിലുള്ള വ്യത്യാസം?", ("Rs. 50", "50 രൂപ"), ("Rs. 100", "100 രൂപ"), ("Rs. 150", "150 രൂപ"), ("Rs. 200", "200 രൂപ"), "B", "10000 x (10/100)^2 = 100.", "10000 x (10/100)^2 = 100 രൂപ.", "cit-qa2-ncert"),
            ("If price of sugar rises by 25%, by what % must consumption be cut so expenditure remains unchanged?", "പഞ്ചസാര വില 25% കൂടിയാൽ ചെലവ് കൂടാതിരിക്കാൻ ഉപയോഗം എത്ര ശതമാനം കുറയ്ക്കണം?", ("25%", "25%"), ("20%", "20%"), ("15%", "15%"), ("12.5%", "12.5%"), "B", "(25 / 125) x 100 = 20%.", "(25 / 125) x 100 = 20%.", "cit-qa2-scert"),
            ("At what simple interest rate does a sum double itself in 10 years?", "ഒരു തുക സാധാരണ പലിശ നിരക്കിൽ 10 വർഷം കൊണ്ട് ഇരട്ടിയാകാൻ പലിശനിരക്ക് എത്രയാകണം?", ("5%", "5%"), ("8%", "8%"), ("10%", "10%"), ("12%", "12%"), "C", "R = 100 / T = 100 / 10 = 10%.", "R = 100 / 10 = 10%.", "cit-qa2-scert"),
            ("If CP of 12 pens equals SP of 10 pens, find the profit percentage:", "12 പേനയുടെ വാങ്ങിയ വില 10 പേനയുടെ വിറ്റവിലയ്ക്ക് തുല്യമാണെങ്കിൽ ലാഭശതമാനം?", ("10%", "10%"), ("20%", "20%"), ("25%", "25%"), ("16.67%", "16.67%"), "B", "Gain = (12 - 10)/10 x 100 = 20%.", "(2 / 10) x 100 = 20%.", "cit-qa2-ncert"),
            ("Find 15% of 400:", "400-ന്റെ 15% എത്ര?", ("45", "45"), ("60", "60"), ("75", "75"), ("80", "80"), "B", "15 x 4 = 60.", "15 x 4 = 60.", "cit-qa2-scert"),
            ("A salary increases by 10% and then decreases by 10%. Overall change is:", "ഒരാളുടെ ശമ്പളം 10% കൂട്ടിയ ശേഷം 10% കുറച്ചാൽ ആകെ മാറ്റം?", ("0%", "മാറ്റമില്ല"), ("+1%", "1% വർദ്ധനവ്"), ("-1%", "1% കുറവ്"), ("-2%", "2% കുറവ്"), "C", "10 - 10 - 100/100 = -1% (decrease).", "10 - 10 - 1 = -1% (1% കുറവ്).", "cit-qa2-scert"),
            ("Find Compound Amount on Rs. 1,000 at 10% for 2 years compounded annually:", "1,000 രൂപയ്ക്ക് 10% വാർഷിക കൂട്ടുപലിശയിൽ 2 വർഷത്തിന് ശേഷമുള്ള ആകെ തുക?", ("Rs. 1,200", "1,200 രൂപ"), ("Rs. 1,210", "1,210 രൂപ"), ("Rs. 1,220", "1,220 രൂപ"), ("Rs. 1,100", "1,100 രൂപ"), "B", "1000 x 1.1 x 1.1 = 1210.", "1000 x 1.1 x 1.1 = 1210 രൂപ.", "cit-qa2-ncert"),
        ],
    },

    # 13. Quantitative Aptitude 3/3
    {
        "lesson_id": "lesson-quant-ratio-time-work-distance",
        "module_id": "quantitative-aptitude",
        "topic_id": "quant-ratio-time-work-distance",
        "title": {
            "en": "Ratio, Averages, Time & Work, and Time-Speed-Distance",
            "ml": "അംശബന്ധം, ശരാശരി, സമയവും പ്രവൃത്തിയും, വേഗതയും ദൂരവും",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "If A finishes a work in x days and B in y days, together they finish in (xy) / (x + y) days.",
                "Chain rule: (M1 x D1 x H1) / W1 = (M2 x D2 x H2) / W2.",
                "Unit conversion: 1 km/h = 5/18 m/s; 1 m/s = 18/5 km/h.",
                "Average speed over equal distances at speeds u and v is the harmonic mean: 2uv / (u + v).",
                "Train crossing a pole covers its own length L; crossing a bridge of length B covers (L + B).",
            ],
            "ml": [
                "A ഒരു ജോലി x ദിവസത്തിലും B y ദിവസത്തിലും പൂർത്തിയാക്കിയാൽ ഇരുവരും ചേർന്ന് (xy)/(x+y) ദിവസം കൊണ്ട് പൂർത്തിയാക്കും.",
                "ചെയിൻ റൂൾ: (M1 x D1 x H1) / W1 = (M2 x D2 x H2) / W2.",
                "യൂണിറ്റ് മാറ്റം: 1 km/h = 5/18 m/s; 1 m/s = 18/5 km/h.",
                "തുല്യ ദൂരങ്ങൾ u, v വേഗതയിൽ സഞ്ചരിച്ചാൽ ശരാശരി വേഗത = 2uv / (u + v).",
                "തീവണ്ടി ഒരു പോസ്റ്റ് കടക്കാൻ സ്വന്തം നീളവും, പാലം കടക്കാൻ (തീവണ്ടിയുടെ നീളം + പാലത്തിന്റെ നീളം) ദൂരവും സഞ്ചരിക്കണം.",
            ],
        },
        "citations": [
            cit_tb("cit-qa3-scert", "scert-kl-std10-maths-part2-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-maths-part2-ml", 1, 7, 144, "അംശബന്ധവും ഗണിതപ്രശ്നങ്ങളും"),
            cit_tb("cit-qa3-ncert", "ncert-official-textbooks", "https://ncert.nic.in/", "ncert-official-textbooks", 8, 173, 186, "NCERT Direct and Inverse Proportions"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-qa3-1", "label": {"en": "km/h to m/s Conversion", "ml": "km/h -> m/s മാറ്റം"}, "detail": {"en": "Multiply km/h by 5/18 to get m/s", "ml": "5/18 കൊണ്ട് ഗുണിച്ചാൽ m/s ലഭിക്കും"}, "citation_ids": ["cit-qa3-scert"]},
            {"fact_id": "fact-qa3-2", "label": {"en": "Relative Speed", "ml": "ആപേക്ഷിക വേഗത"}, "detail": {"en": "Opposite directions: u + v | Same direction: |u - v|", "ml": "എതിർദിശ: u + v | ഒരേ ദിശ: |u - v|"}, "citation_ids": ["cit-qa3-ncert"]},
            {"fact_id": "fact-qa3-3", "label": {"en": "Combined Work Shortcut", "ml": "കൂട്ടുപ്രവൃത്തി സൂത്രം"}, "detail": {"en": "Together = (x*y)/(x+y); A alone = (x*y)/(y-x) given (A+B) and B", "ml": "ഒന്നിച്ച് = (xy)/(x+y)"}, "citation_ids": ["cit-qa3-ncert"]},
            {"fact_id": "fact-qa3-4", "label": {"en": "Average Speed (Equal Distance)", "ml": "തുല്യദൂര ശരാശരി വേഗത"}, "detail": {"en": "2uv / (u + v) (NOT (u+v)/2)", "ml": "2uv / (u + v)"}, "citation_ids": ["cit-qa3-scert"]},
            {"fact_id": "fact-qa3-5", "label": {"en": "Boat & Stream Speeds", "ml": "ബോട്ടും ഒഴുക്കും"}, "detail": {"en": "Still water = (Down + Up)/2; Stream = (Down - Up)/2", "ml": "നിശ്ചലജലം = (D+U)/2; ഒഴുക്ക് = (D-U)/2"}, "citation_ids": ["cit-qa3-scert"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "5/18 vs 18/5 Factor", "ml": "5/18 vs 18/5"}, "hook": {"en": "Going to SMALLER unit (m/s) -> SMALLER numerator (5/18); going to BIGGER unit (km/h) -> 18/5", "ml": "ചെറിയ യൂണിറ്റിലേക്ക് (m/s) -> ചെറിയ അംശം (5/18); വലിയതിലേക്ക് (km/h) -> 18/5"}},
            {"target_concept": {"en": "Same vs Opposite Relative Speed", "ml": "ആപേക്ഷിക വേഗത"}, "hook": {"en": "Same-Subtract; Opposite-Add", "ml": "ഒരേ ദിശ -> കുറയ്ക്കുക; എതിർദിശ -> കൂട്ടുക"}},
        ],
        "mcq_specs": [
            ("Convert 72 km/h into m/s:", "72 km/h വേഗതയെ m/s ആക്കി മാറ്റിയാൽ എത്ര?", ("15 m/s", "15 m/s"), ("20 m/s", "20 m/s"), ("25 m/s", "25 m/s"), ("36 m/s", "36 m/s"), "B", "72 x (5/18) = 20 m/s.", "72 x (5/18) = 20 m/s.", "cit-qa3-scert"),
            ("A finishes a job in 12 days and B in 24 days. Working together, how many days?", "A ഒരു ജോലി 12 ദിവസത്തിലും B 24 ദിവസത്തിലും തീർത്താൽ ഇരുവരും ചേർന്ന് എത്ര ദിവസത്തിൽ തീർക്കും?", ("6 days", "6 ദിവസം"), ("8 days", "8 ദിവസം"), ("9 days", "9 ദിവസം"), ("10 days", "10 ദിവസം"), "B", "(12 x 24) / (12 + 24) = 288 / 36 = 8 days.", "(12 x 24) / 36 = 8 ദിവസം.", "cit-qa3-ncert"),
            ("A car travels from P to Q at 40 km/h and returns at 60 km/h. Average speed?", "ഒരു കാർ 40 km/h വേഗതയിൽ പോയി 60 km/h വേഗതയിൽ തിരിച്ചെത്തിയാൽ ശരാശരി വേഗത?", ("50 km/h", "50 km/h"), ("48 km/h", "48 km/h"), ("45 km/h", "45 km/h"), ("52 km/h", "52 km/h"), "B", "(2 x 40 x 60) / (40 + 60) = 4800 / 100 = 48 km/h.", "2 x 40 x 60 / 100 = 48 km/h.", "cit-qa3-scert"),
            ("If A:B = 2:3 and B:C = 4:5, what is A:B:C?", "A:B = 2:3-ഉം B:C = 4:5-ഉം ആയാൽ A:B:C എത്ര?", ("8:12:15", "8:12:15"), ("6:12:15", "6:12:15"), ("8:10:15", "8:10:15"), ("2:7:5", "2:7:5"), "A", "Multiply first ratio by 4 and second by 3 -> 8:12:15.", "8:12:15.", "cit-qa3-scert"),
            ("A 150 m long train runs at 54 km/h. How long does it take to pass an electric pole?", "150 മീറ്റർ നീളമുള്ള ട്രെയിൻ 54 km/h വേഗതയിൽ സഞ്ചരിച്ചാൽ ഒരു പോസ്റ്റ് കടക്കാൻ എത്ര സമയം വേണം?", ("8 s", "8 സെക്കൻഡ്"), ("10 s", "10 സെക്കൻഡ്"), ("12 s", "12 സെക്കൻഡ്"), ("15 s", "15 സെക്കൻഡ്"), "B", "54 km/h = 15 m/s; Time = 150 / 15 = 10 s.", "വേഗത = 15 m/s; സമയം = 150 / 15 = 10 സെക്കൻഡ്.", "cit-qa3-scert"),
            ("If 15 men finish a work in 10 days, how many days will 25 men take?", "15 പേർ 10 ദിവസം കൊണ്ട് ചെയ്യുന്ന ജോലി 25 പേർ എത്ര ദിവസം കൊണ്ട് പൂർത്തിയാക്കും?", ("5 days", "5 ദിവസം"), ("6 days", "6 ദിവസം"), ("8 days", "8 ദിവസം"), ("12 days", "12 ദിവസം"), "B", "15 x 10 / 25 = 6 days.", "(15 x 10) / 25 = 6 ദിവസം.", "cit-qa3-ncert"),
            ("The average of 5 numbers is 20. If one number is excluded, average drops to 18. Excluded number is:", "5 സംഖ്യകളുടെ ശരാശരി 20 ആണ്. ഒന്ന് ഒഴിവാക്കിയപ്പോൾ ശരാശരി 18 ആയാൽ ഒഴിവാക്കിയ സംഖ്യ?", ("24", "24"), ("26", "26"), ("28", "28"), ("30", "30"), "C", "100 - 72 = 28.", "(5 x 20) - (4 x 18) = 100 - 72 = 28.", "cit-qa3-scert"),
            ("A boat moves downstream at 14 km/h and upstream at 8 km/h. Speed of the stream is:", "ഒരു ബോട്ട് ഒഴുക്കിനൊത്ത് 14 km/h-ലും എതിർദിശയിൽ 8 km/h-ലും സഞ്ചരിച്ചാൽ ഒഴുക്കിന്റെ വേഗത?", ("2 km/h", "2 km/h"), ("3 km/h", "3 km/h"), ("6 km/h", "6 km/h"), ("11 km/h", "11 km/h"), "B", "(14 - 8) / 2 = 3 km/h.", "(14 - 8) / 2 = 3 km/h.", "cit-qa3-scert"),
            ("Divide Rs. 600 in the ratio 2:3. The larger share is:", "600 രൂപ 2:3 അംശബന്ധത്തിൽ വിഭജിച്ചാൽ വലിയ വിഹിതം എത്ര?", ("Rs. 240", "240 രൂപ"), ("Rs. 300", "300 രൂപ"), ("Rs. 360", "360 രൂപ"), ("Rs. 400", "400 രൂപ"), "C", "(3/5) x 600 = Rs. 360.", "(3/5) x 600 = 360 രൂപ.", "cit-qa3-ncert"),
            ("What is the average of the first 10 positive multiples of 3?", "3-ന്റെ ആദ്യത്തെ 10 ഗുണിതങ്ങളുടെ ശരാശരി എത്ര?", ("15", "15"), ("16.5", "16.5"), ("18", "18"), ("19.5", "19.5"), "B", "(3 + 30) / 2 = 16.5.", "(3 + 30) / 2 = 16.5.", "cit-qa3-scert"),
        ],
    },
]
