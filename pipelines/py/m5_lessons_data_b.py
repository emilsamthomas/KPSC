"""Batch B (12 lessons covering remaining 12 Special-Topic modules to complete 25-lesson M5 scope)."""

from __future__ import annotations

from m5_lessons_data_a import cit_doc, cit_tb

LESSONS_BATCH_B: list[dict[str, object]] = [
    # 14. kerala-history-geography
    {
        "lesson_id": "lesson-kerala-geography-rivers-districts",
        "module_id": "kerala-history-geography",
        "topic_id": "kerala-geography-physiography-rivers",
        "title": {
            "en": "Physiography, Rivers, Backwaters & Districts of Kerala",
            "ml": "കേരളത്തിന്റെ ഭൂപ്രകൃതി, നദികൾ, കായലുകൾ, ജില്ലകൾ",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Kerala divides east-to-west into Highland (>75 m), Midland (7.5–75 m), and Lowland (<7.5 m coastal belt).",
                "Kerala has 44 rivers (>15 km): 41 west-flowing into the Arabian Sea/backwaters and 3 east-flowing (Kabini, Bhavani, Pambar).",
                "Periyar (244 km) is Kerala's longest river, followed by Bharathapuzha (209 km) and Pamba (176 km).",
                "Vembanad Lake is Kerala's largest brackish backwater and Ashtamudi Lake has an 8-armed Ramsar estuary.",
                "Palakkad Gap (32 km wide) is the largest pass through the Western Ghats, moderating central Kerala climate.",
            ],
            "ml": [
                "ഭൂപ്രകൃതി അനുസരിച്ച് കേരളത്തെ മലനാട് (>75 മീ), ഇടനാട് (7.5–75 മീ), തീരപ്രദേശം (<7.5 മീ) എന്നിങ്ങനെ മൂന്നായി തിരിക്കുന്നു.",
                "കേരളത്തിൽ 44 നദികളുണ്ട്: 41 എണ്ണം പടിഞ്ഞാറോട്ടും 3 എണ്ണം (കബനി, ഭവാനി, പാമ്പാർ) കിഴക്കോട്ടും ഒഴുകുന്നു.",
                "പെരിയാർ (244 കി.മീ) ആണ് ഏറ്റവും നീളം കൂടിയ നദി; ഭാരതപ്പുഴ (209 കി.മീ), പമ്പ (176 കി.മീ) എന്നിവ തൊട്ടുപിന്നിൽ.",
                "കേരളത്തിലെ ഏറ്റവും വലിയ കായലാണ് വേമ്പനാട്ട് കായൽ; അഷ്ടമുടി, ശാസ്താംകോട്ട എന്നിവ പ്രധാന റാംസർ തണ്ണീർത്തടങ്ങളാണ്.",
                "പശ്ചിമഘട്ടത്തിലെ ഏറ്റവും വലിയ ചുരമാണ് പാലക്കാട് ചുരം (32 കി.മീ വീതി).",
            ],
        },
        "citations": [
            cit_doc("cit-kg-prd", "kerala-prd-handbook", "C_kerala_govt", "https://prd.kerala.gov.in/", "Kerala Geography, 44 Rivers & 14 Districts", "I&PRD official figures on rivers, passes, backwaters, and districts"),
            cit_tb("cit-kg-scert", "scert-kl-std10-social2-part1-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social2-part1-ml", 1, 1, 128, "കേരളത്തിന്റെ ഭൂപ്രകൃതിയും നദീവ്യവസ്ഥയും"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-kg-1", "label": {"en": "East-Flowing Rivers (3)", "ml": "കിഴക്കോട്ടൊഴുകുന്ന നദികൾ (3)"}, "detail": {"en": "Kabini (Wayanad), Bhavani (Palakkad), Pambar (Idukki) — Kaveri tributaries", "ml": "കബനി, ഭവാനി, പാമ്പാർ (കാവേരിയുടെ പോഷകനദികൾ)"}, "citation_ids": ["cit-kg-prd"]},
            {"fact_id": "fact-kg-2", "label": {"en": "Largest Freshwater Lake", "ml": "ഏറ്റവും വലിയ ശുദ്ധജല തടാകം"}, "detail": {"en": "Sasthamcotta Lake (Kollam district, Ramsar wetland)", "ml": "ശാസ്താംകോട്ട കായൽ (കൊല്ലം ജില്ല)"}, "citation_ids": ["cit-kg-prd"]},
            {"fact_id": "fact-kg-3", "label": {"en": "Manjeswaram to Puzha Check", "ml": "വടക്കേയറ്റവും തെക്കേയറ്റവും നദികൾ"}, "detail": {"en": "Northernmost: Manjeswaram River | Southernmost: Neyyar River", "ml": "വടക്ക്: മഞ്ചേശ്വരം പുഴ | തെക്ക്: നെയ്യാർ"}, "citation_ids": ["cit-kg-prd"]},
            {"fact_id": "fact-kg-4", "label": {"en": "Most & Least Rivers by District", "ml": "ഏറ്റവും കൂടുതൽ/കുറവ് നദികളുള്ള ജില്ല"}, "detail": {"en": "Kasaragod: 12 rivers | District with longest coastline: Kannur", "ml": "കാസർഗോഡ്: 12 നദികൾ | കൂടുതൽ കടൽത്തീരം: കണ്ണൂർ"}, "citation_ids": ["cit-kg-prd"]},
            {"fact_id": "fact-kg-5", "label": {"en": "Youngest District (14th)", "ml": "ഏറ്റവും ഒടുവിൽ രൂപീകരിച്ച ജില്ല"}, "detail": {"en": "Kasaragod (formed 24 May 1984)", "ml": "കാസർഗോഡ് (1984 മെയ് 24)"}, "citation_ids": ["cit-kg-prd"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "3 East-Flowing Rivers", "ml": "കിഴക്കോട്ടൊഴുകുന്ന 3 നദികൾ"}, "hook": {"en": "Ka-Bha-Pa: Kabini, Bhavani, Pambar flow east into Karnataka/Tamil Nadu", "ml": "ക-ഭ-പാ: കബനി, ഭവാനി, പാമ്പാർ"}},
            {"target_concept": {"en": "Top 4 Longest Rivers", "ml": "നീളം കൂടിയ 4 നദികൾ"}, "hook": {"en": "Pe-Bha-Pa-Cha: Periyar (244), Bharathapuzha (209), Pamba (176), Chaliyar (169)", "ml": "പെ-ഭാ-പ-ചാ: പെരിയാർ, ഭാരതപ്പുഴ, പമ്പ, ചാലിയാർ"}},
        ],
        "mcq_specs": [
            ("How many rivers in Kerala are officially listed as east-flowing?", "കേരളത്തിൽ കിഴക്കോട്ടൊഴുകുന്ന എത്ര നദികളുണ്ട്?", ("2", "2"), ("3", "3"), ("4", "4"), ("5", "5"), "B", "Kabini, Bhavani, and Pambar flow eastwards.", "കബനി, ഭവാനി, പാമ്പാർ എന്നീ 3 നദികൾ കിഴക്കോട്ടൊഴുകുന്നു.", "cit-kg-prd"),
            ("Which is Kerala's longest river at 244 km?", "കേരളത്തിലെ ഏറ്റവും നീളം കൂടിയ നദി (244 കി.മീ)?", ("Bharathapuzha", "ഭാരതപ്പുഴ"), ("Periyar", "പെരിയാർ"), ("Pamba", "പമ്പ"), ("Chaliyar", "ചാലിയാർ"), "B", "Periyar is Kerala's longest and lifeblood river.", "പെരിയാറാണ് കേരളത്തിലെ ഏറ്റവും നീളം കൂടിയ നദി.", "cit-kg-prd"),
            ("Which district in Kerala has the maximum number of rivers (12)?", "കേരളത്തിൽ ഏറ്റവും കൂടുതൽ നദികൾ (12) ഒഴുകുന്ന ജില്ല?", ("Idukki", "ഇടുക്കി"), ("Kasaragod", "കാസർഗോഡ്"), ("Palakkad", "പാലക്കാട്"), ("Thrissur", "തൃശ്ശൂർ"), "B", "12 rivers drain through Kasaragod district.", "കാസർഗോഡ് ജില്ലയിലാണ് ഏറ്റവും കൂടുതൽ നദികളുള്ളത്.", "cit-kg-prd"),
            ("Which is the largest freshwater lake in Kerala?", "കേരളത്തിലെ ഏറ്റവും വലിയ ശുദ്ധജല തടാകം ഏതാണ്?", ("Vembanad", "വേമ്പനാട്ട് കായൽ"), ("Ashtamudi", "അഷ്ടമുടി കായൽ"), ("Sasthamcotta", "ശാസ്താംകോട്ട കായൽ"), ("Veli", "വേളി"), "C", "Sasthamcotta in Kollam is Kerala's largest freshwater lake.", "കൊല്ലം ജില്ലയിലെ ശാസ്താംകോട്ട തടാകമാണ് ഏറ്റവും വലിയ ശുദ്ധജല തടാകം.", "cit-kg-prd"),
            ("Which mountain pass in Kerala connects Palakkad with Coimbatore?", "പാലക്കാടിനെ കോയമ്പത്തൂരുമായി ബന്ധിപ്പിക്കുന്ന പ്രമുഖ ചുരം?", ("Thamarassery Pass", "താമരശ്ശേരി ചുരം"), ("Palakkad Gap", "പാലക്കാട് ചുരം"), ("Aryankavu Pass", "ആര്യങ്കാവ് ചുരം"), ("Periya Pass", "പേരിയ ചുരം"), "B", "Palakkad Gap is ~32 km wide through the Western Ghats.", "പാലക്കാട് ചുരമാണ് ഏറ്റവും വീതി കൂടിയ ചുരം.", "cit-kg-prd"),
            ("On which river is the Idukki Arch Dam constructed?", "ഇടുക്കി ആർച്ച് ഡാം ഏത് നദിയിലാണ് നിർമ്മിച്ചിരിക്കുന്നത്?", ("Pamba", "പമ്പ"), ("Periyar", "പെരിയാർ"), ("Chalakudy", "ചാലക്കുടിപ്പുഴ"), ("Kallada", "കല്ലടയാർ"), "B", "Idukki Arch Dam stands across Periyar between Kuravan and Kurathi hills.", "പെരിയാറിലാണ് ഇടുക്കി ആർച്ച് ഡാം സ്ഥിതി ചെയ്യുന്നത്.", "cit-kg-scert"),
            ("Which is the southernmost river of Kerala?", "കേരളത്തിലെ ഏറ്റവും തെക്കേയറ്റത്തുള്ള നദി ഏത്?", ("Karamana", "കരമനയാർ"), ("Neyyar", "നെയ്യാർ"), ("Vamanapuram", "വാമനപുരം"), ("Ithikkara", "ഇത്തിക്കര"), "B", "Neyyar originating from Agasthyarkoodam is southernmost.", "നെയ്യാറാണ് കേരളത്തിലെ ഏറ്റവും തെക്കേയറ്റത്തുള്ള നദി.", "cit-kg-prd"),
            ("Which district in Kerala was formed most recently on 24 May 1984?", "1984 മെയ് 24-ന് രൂപീകൃതമായ കേരളത്തിലെ 14-ാമത് ജില്ല?", ("Pathanamthitta", "പത്തനംതിട്ട"), ("Kasaragod", "കാസർഗോഡ്"), ("Wayanad", "വയനാട്"), ("Malappuram", "മലപ്പുറം"), "B", "Kasaragod became the 14th district on 24 May 1984.", "കാസർഗോഡാണ് കേരളത്തിലെ 14-ാമത്തെ ജില്ല.", "cit-kg-prd"),
            ("Silent Valley National Park is drained primarily by which tributary of Bharathapuzha?", "സൈലന്റ് വാലി ദേശീയോദ്യാനത്തിലൂടെ ഒഴുകുന്ന നദി?", ("Kunthipuzha", "കുന്തിപ്പുഴ"), ("Kalpathipuzha", "കല്പാത്തിപ്പുഴ"), ("Gayathripuzha", "ഗായത്രിപ്പുഴ"), ("Thoothapuzha", "തൂതപ്പുഴ"), "A", "Kunthipuzha flows cleanly through Silent Valley.", "കുന്തിപ്പുഴയാണ് സൈലന്റ് വാലിയിലൂടെ ഒഴുകുന്നത്.", "cit-kg-prd"),
            ("Which district has the longest coastline in Kerala?", "കേരളത്തിൽ ഏറ്റവും കൂടുതൽ കടൽത്തീരമുള്ള ജില്ല?", ("Alappuzha", "ആലപ്പുഴ"), ("Kannur", "കണ്ണൂർ"), ("Thiruvananthapuram", "തിരുവനന്തപുരം"), ("Kozhikode", "കോഴിക്കോട്"), "B", "Kannur leads districts in coastline length (Kasaragod smallest/Idukki none).", "കണ്ണൂർ ജില്ലയ്ക്കാണ് ഏറ്റവും കൂടുതൽ കടൽത്തീരമുള്ളത്.", "cit-kg-prd"),
        ],
    },

    # 15. kerala-schemes-governance
    {
        "lesson_id": "lesson-kerala-welfare-missions-governance",
        "module_id": "kerala-schemes-governance",
        "topic_id": "kerala-schemes-welfare-missions",
        "title": {
            "en": "Kerala Welfare Schemes & Navakeralam Missions",
            "ml": "കേരളത്തിലെ ക്ഷേമപദ്ധതികളും നവകേരളം മിഷനുകളും",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "Navakeralam Karma Padhathi coordinates four core missions: Haritha Keralam, LIFE, Aardram, and Public Education Rejuvenation.",
                "LIFE Mission (Livelihood Inclusion and Financial Empowerment) provides safe housing to landless and homeless households.",
                "Aardram Mission upgrades Primary Health Centres into people-friendly Family Health Centres (FHCs).",
                "Kudumbashree (launched May 1998 at Malappuram) is Kerala's flagship women-led poverty eradication and SHG network.",
                "K-FON (Kerala Fibre Optic Network) aims to make high-speed internet a citizen's basic right across households and offices.",
            ],
            "ml": [
                "ഹരിതകേരളം, ലൈഫ്, ആർദ്രം, പൊതുവിദ്യാഭ്യാസ സംരക്ഷണ യജ്ഞം എന്നിവയാണ് നാല് നവകേരളം മിഷനുകൾ.",
                "ഭൂരഹിത-ഭവനരഹിത കുടുംബങ്ങൾക്ക് സുരക്ഷിത വീടുകൾ നൽകുന്ന പദ്ധതിയാണ് ലൈഫ് (LIFE) മിഷൻ.",
                "പ്രാഥമികാരോഗ്യ കേന്ദ്രങ്ങളെ കുടുംബാരോഗ്യ കേന്ദ്രങ്ങളായി (FHC) ഉയർത്തുന്ന പദ്ധതിയാണ് ആർദ്രം മിഷൻ.",
                "1998 മെയ് മാസത്തിൽ മലപ്പുറത്ത് ഉദ്ഘാടനം ചെയ്ത കുടുംബശ്രീ വനിതാ ശാക്തീകരണ-ദാരിദ്ര്യ നിർമ്മാർജ്ജന ശൃംഖലയാണ്.",
                "ഇന്റർനെറ്റ് പൗരാവകാശമാക്കുക എന്ന ലക്ഷ്യത്തോടെയാണ് കെ-ഫോൺ (K-FON) പദ്ധതി നടപ്പിലാക്കിയത്.",
            ],
        },
        "citations": [
            cit_doc("cit-ks-prd", "kerala-prd-handbook", "C_kerala_govt", "https://prd.kerala.gov.in/", "Navakeralam Missions & Kudumbashree", "Official Kerala I&PRD mission overview"),
            cit_doc("cit-ks-spb", "kerala-spb-economic-review", "C_kerala_govt", "https://spb.kerala.gov.in/", "Social Security, LIFE, Aardram & Poverty Eradication", "Kerala Economic Review state welfare metrics"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-ks-1", "label": {"en": "Kudumbashree Launch", "ml": "കുടുംബശ്രീ ഉദ്ഘാടനം"}, "detail": {"en": "17 May 1998 by PM Atal Bihari Vajpayee at Malappuram (NHG->ADS->CDS)", "ml": "1998 മെയ് 17-ന് മലപ്പുറത്ത് (ത്രിതല ഘടന: NHG-ADS-CDS)"}, "citation_ids": ["cit-ks-prd"]},
            {"fact_id": "fact-ks-2", "label": {"en": "Aardram Mission Focus", "ml": "ആർദ്രം മിഷൻ"}, "detail": {"en": "Transforming PHCs into Family Health Centres with extended OP hours", "ml": "PHC-കളെ കുടുംബാരോഗ്യ കേന്ദ്രങ്ങളാക്കി (FHC) മാറ്റൽ"}, "citation_ids": ["cit-ks-spb"]},
            {"fact_id": "fact-ks-3", "label": {"en": "Haritha Keralam Mission", "ml": "ഹരിതകേരളം മിഷൻ"}, "detail": {"en": "Integrates waste management (Suchitwa), water conservation, and organic farming", "ml": "മാലിന്യ സംസ്കരണം, ജലസംരക്ഷണം, ജൈവകൃഷി എന്നിവ ഏകോപിപ്പിക്കുന്നു"}, "citation_ids": ["cit-ks-prd"]},
            {"fact_id": "fact-ks-4", "label": {"en": "Karunya Health Scheme (KASP)", "ml": "കാരുണ്യ ആരോഗ്യ സുരക്ഷാ പദ്ധതി"}, "detail": {"en": "Provides Rs. 5 lakh/family/year inpatient health cover", "ml": "കുടുംബത്തിന് പ്രതിവർഷം 5 ലക്ഷം രൂപയുടെ ചികിത്സാ പരിരക്ഷ"}, "citation_ids": ["cit-ks-spb"]},
            {"fact_id": "fact-ks-5", "label": {"en": "e-Governance: Akshaya (2002)", "ml": "അക്ഷയ പദ്ധതി (2002)"}, "detail": {"en": "Launched at Malappuram (18 Nov 2002) achieving 100% district e-literacy", "ml": "2002 നവംബർ 18-ന് മലപ്പുറത്ത് ആരംഭിച്ചു"}, "citation_ids": ["cit-ks-prd"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "4 Navakeralam Missions", "ml": "4 നവകേരളം മിഷനുകൾ"}, "hook": {"en": "H-L-A-V: Haritha (Green), LIFE (Housing), Aardram (Health), Vidyabhyasa (Public Schools)", "ml": "ഹ-ലൈ-ആ-വി: ഹരിതകേരളം, ലൈഫ്, ആർദ്രം, വിദ്യാഭ്യാസ യജ്ഞം"}},
            {"target_concept": {"en": "Kudumbashree 3 Tiers", "ml": "കുടുംബശ്രീ ത്രിതല ഘടന"}, "hook": {"en": "NHG (Ayalkoottam) -> ADS (Ward) -> CDS (Panchayat/Municipality)", "ml": "അയൽക്കൂട്ടം (NHG) -> വാർഡ് സമിതി (ADS) -> പഞ്ചായത്ത് സമിതി (CDS)"}},
        ],
        "mcq_specs": [
            ("Where was Kudumbashree officially inaugurated on 17 May 1998?", "1998 മെയ് 17-ന് കുടുംബശ്രീ പദ്ധതി ഔദ്യോഗികമായി ഉദ്ഘാടനം ചെയ്തതെവിടെ?", ("Kottayam", "കോട്ടയം"), ("Malappuram", "മലപ്പുറം"), ("Palakkad", "പാലക്കാട്"), ("Thrissur", "തൃശ്ശൂർ"), "B", "Launched in Malappuram as a 3-tier community network.", "മലപ്പുറത്താണ് കുടുംബശ്രീ പദ്ധതി ഉദ്ഘാടനം ചെയ്തത്.", "cit-ks-prd"),
            ("Which Navakeralam mission transforms PHCs into Family Health Centres?", "പ്രാഥമികാരോഗ്യ കേന്ദ്രങ്ങളെ കുടുംബാരോഗ്യ കേന്ദ്രങ്ങളാക്കുന്ന നവകേരളം മിഷൻ?", ("LIFE", "ലൈഫ്"), ("Haritha Keralam", "ഹരിതകേരളം"), ("Aardram", "ആർദ്രം"), ("Snehapoorvam", "സ്നേഹപൂർവ്വം"), "C", "Aardram revamps public health infrastructure.", "ആർദ്രം മിഷൻ ആരോഗ്യ മേഖലയുടെ നവീകരണത്തിനുള്ളതാണ്.", "cit-ks-spb"),
            ("What does LIFE stand for in Kerala's housing mission?", "കേരളത്തിലെ ഭവന പദ്ധതിയായ LIFE മിഷന്റെ പൂർണ്ണരൂപം?", ("Livelihood Inclusion and Financial Empowerment", "Livelihood Inclusion and Financial Empowerment"), ("Local Infrastructure Fund for Everyone", "Local Infrastructure Fund"), ("Literacy Innovation for Employment", "Literacy Innovation"), ("Low Income Family Equity", "Low Income Family"), "A", "Livelihood Inclusion and Financial Empowerment.", "Livelihood Inclusion and Financial Empowerment എന്നാണ് പൂർണ്ണരൂപം.", "cit-ks-prd"),
            ("Which district became India's first fully e-literate district via the Akshaya project?", "അക്ഷയ പദ്ധതിയിലൂടെ ഇന്ത്യയിലെ ആദ്യ സമ്പൂർണ്ണ ഇ-സാക്ഷരതാ ജില്ലയായത്?", ("Ernakulam", "എറണാകുളം"), ("Malappuram", "മലപ്പുറം"), ("Kozhikode", "കോഴിക്കോട്"), ("Kollam", "കൊല്ലം"), "B", "Malappuram pioneered Akshaya e-literacy in 2002.", "മലപ്പുറമാണ് ഇന്ത്യയിലെ ആദ്യ ഇ-സാക്ഷരതാ ജില്ല.", "cit-ks-prd"),
            ("Which component is NOT among the three pillars of Haritha Keralam Mission?", "താഴെ പറയുന്നവയിൽ ഹരിതകേരളം മിഷന്റെ മൂന്ന് ഉപമിഷനുകളിൽ പെടാത്തത് ഏത്?", ("Waste Management", "മാലിന്യ സംസ്കരണം"), ("Water Conservation", "ജലസംരക്ഷണം"), ("Organic Agriculture", "ജൈവകൃഷി"), ("Free Housing Construction", "സൗജന്യ ഭവന നിർമ്മാണം"), "D", "Housing is under LIFE Mission; Haritha covers Waste, Water, Farming.", "ഭവന നിർമ്മാണം ലൈഫ് മിഷന്റെ ഭാഗമാണ്.", "cit-ks-prd"),
            ("What is the apex body of Kudumbashree at the Local Self-Government level?", "തദ്ദേശ സ്വയംഭരണ തലത്തിലുള്ള കുടുംബശ്രീയുടെ പരമോന്നത സമിതി?", ("NHG", "NHG"), ("ADS", "ADS"), ("CDS", "CDS"), ("SHG", "SHG"), "C", "Community Development Society (CDS) sits at the LSG level.", "കമ്മ്യൂണിറ്റി ഡെവലപ്മെന്റ് സൊസൈറ്റി (CDS) ആണ് പഞ്ചായത്ത്/നഗരസഭാ തല സമിതി.", "cit-ks-prd"),
            ("What annual hospitalization coverage does KASP (Karunya Arogya Suraksha Padhathi) provide per family?", "കാരുണ്യ ആരോഗ്യ സുരക്ഷാ പദ്ധതി പ്രകാരം ഒരു കുടുംബത്തിന് ലഭിക്കുന്ന വാർഷിക ചികിത്സാ പരിരക്ഷ?", ("Rs. 2 lakh", "2 ലക്ഷം"), ("Rs. 3 lakh", "3 ലക്ഷം"), ("Rs. 5 lakh", "5 ലക്ഷം"), ("Rs. 10 lakh", "10 ലക്ഷം"), "C", "KASP provides Rs. 5 lakh health coverage per eligible family.", "അർഹരായ കുടുംബത്തിന് പ്രതിവർഷം 5 ലക്ഷം രൂപയുടെ ചികിത്സാ പരിരക്ഷ ലഭിക്കും.", "cit-ks-spb"),
            ("Which mission targets universal high-speed broadband access across public offices and BPL families?", "എല്ലാ പൊതുസ്ഥാപനങ്ങൾക്കും ബി.പി.എൽ കുടുംബങ്ങൾക്കും സൗജന്യ/വേഗതയേറിയ ഇന്റർനെറ്റ് ലക്ഷ്യമിടുന്ന പദ്ധതി?", ("K-DISC", "കെ-ഡിസ്ക്"), ("K-FON", "കെ-ഫോൺ"), ("K-SWIFT", "കെ-സ്വിഫ്റ്റ്"), ("K-Rail", "കെ-റെയിൽ"), "B", "Kerala Fibre Optic Network (K-FON).", "കേരള ഫൈബർ ഒപ്റ്റിക് നെറ്റ്‌വർക്ക് (K-FON) ആണ് ആ പദ്ധതി.", "cit-ks-prd"),
            ("Which program offers residential financial support for orphaned children living with relatives in Kerala?", "കേരളത്തിൽ അനാഥരായ കുട്ടികൾക്ക് ബന്ധുക്കളോടൊപ്പം താമസിച്ച് പഠിക്കാൻ ധനസഹായം നൽകുന്ന പദ്ധതി?", ("Snehapoorvam", "സ്നേഹപൂർവ്വം"), ("Vayomithram", "വയോമിത്രം"), ("Aswasakiranam", "ആശ്വാസകിരണം"), ("Subhiksha", "സുഭിക്ഷ"), "A", "Snehapoorvam supports children who lost one or both parents.", "മാതാപിതാക്കൾ നഷ്ടപ്പെട്ട കുട്ടികൾക്ക് സാമൂഹ്യനീതി വകുപ്പിന്റെ പദ്ധതിയാണ് സ്നേഹപൂർവ്വം.", "cit-ks-spb"),
            ("In which year was Kerala's Vidyabhyasa Samrakshana Yajnam (Hi-Tech Classrooms) launched?", "കേരളത്തിൽ പൊതുവിദ്യാഭ്യാസ സംരക്ഷണ യജ്ഞം (നവകേരളം മിഷൻ) ആരംഭിച്ച വർഷം?", ("2011", "2011"), ("2016", "2016"), ("2020", "2020"), ("2022", "2022"), "B", "Launched in late 2016/2017 alongside the other Navakeralam missions.", "2016-ലാണ് പൊതുവിദ്യാഭ്യാസ സംരക്ഷണ യജ്ഞം ആരംഭിച്ചത്.", "cit-ks-spb"),
        ],
    },

    # 16. lsg-panchayati-raj
    {
        "lesson_id": "lesson-lsg-73rd-74th-kerala-panchayat",
        "module_id": "lsg-panchayati-raj",
        "topic_id": "lsg-constitutional-amendments",
        "title": {
            "en": "73rd & 74th Constitutional Amendments and Kerala Panchayat Raj Act, 1994",
            "ml": "73, 74 ഭരണഘടനാ ഭേദഗതികളും കേരള പഞ്ചായത്ത് രാജ് നിയമവും (1994)",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "73rd Constitutional Amendment (1992, effective 24 April 1993) added Part IX (Art 243–243O) and 11th Schedule (29 subjects).",
                "74th Amendment (effective 1 June 1993) added Part IXA (Art 243P–243ZG) and 12th Schedule (18 urban subjects).",
                "Kerala Panchayat Raj Act, 1994 (Act 13 of 1994) came into force on 23 April 1994 creating 3-tier Panchayats: Grama, Block, District.",
                "Grama Sabha (Art 243A) comprises all registered voters in a Panchayat ward; Kerala mandates convening it at least 4 times a year.",
                "Kerala enhanced women's reservation in LSGs from 33.3% to 50% in 2009 and introduced People's Plan Campaign (1996).",
            ],
            "ml": [
                "73-ാം ഭേദഗതി (നിലവിൽ വന്നത് 1993 ഏപ്രിൽ 24) ഭാഗം 9-ഉം (Art 243–243O) 11-ാം പട്ടികയും (29 വിഷയങ്ങൾ) കൂട്ടിച്ചേർത്തു.",
                "74-ാം ഭേദഗതി (നിലവിൽ വന്നത് 1993 ജൂൺ 1) ഭാഗം 9A-ഉം 12-ാം പട്ടികയും (18 നഗരസഭാ വിഷയങ്ങൾ) ചേർത്തു.",
                "കേരള പഞ്ചായത്ത് രാജ് നിയമം 1994 ഏപ്രിൽ 23-ന് പ്രാബല്യത്തിൽ വന്നു; ത്രിതല പഞ്ചായത്തുകൾ (ഗ്രാമ-ബ്ലോക്ക്-ജില്ല) രൂപീകരിച്ചു.",
                "വാർഡിലെ എല്ലാ വോട്ടർമാരും ഉൾപ്പെടുന്ന ഗ്രാമസഭ വർഷത്തിൽ കുറഞ്ഞത് 4 തവണ കൂടണമെന്ന് കേരളം വ്യവസ്ഥ ചെയ്യുന്നു.",
                "കേരളത്തിൽ തദ്ദേശ സ്ഥാപനങ്ങളിൽ 50% സീറ്റുകൾ വനിതകൾക്കായി സംവരണം ചെയ്തിരിക്കുന്നു.",
            ],
        },
        "citations": [
            cit_doc("cit-lsg-const", "indiacode-constitution", "D_statute", "https://www.indiacode.nic.in/", "Part IX (Art 243–243O), Part IXA & 11th/12th Schedules", "Constitution of India — 73rd and 74th Amendments", is_statute=True),
            cit_doc("cit-lsg-act", "kerala-panchayat-raj-act-1994", "D_statute", "https://www.indiacode.nic.in/", "Kerala Panchayat Raj Act, 1994 (Sections 3, 22, 166, Ombudsman)", "Kerala Panchayat Raj Act 1994 governance structure", is_statute=True),
        ],
        "key_facts_table": [
            {"fact_id": "fact-lsg-1", "label": {"en": "National Panchayati Raj Day", "ml": "ദേശീയ പഞ്ചായത്തിരാജ് ദിനം"}, "detail": {"en": "24 April (73rd Amendment effective 24 April 1993)", "ml": "ഏപ്രിൽ 24 (1993 ഏപ്രിൽ 24-ന് നിയമം പ്രാബല്യത്തിൽ വന്നു)"}, "citation_ids": ["cit-lsg-const"]},
            {"fact_id": "fact-lsg-2", "label": {"en": "11th vs 12th Schedule Items", "ml": "11, 12 പട്ടികകളിലെ വിഷയങ്ങൾ"}, "detail": {"en": "11th Schedule: 29 Rural subjects | 12th Schedule: 18 Urban subjects", "ml": "11-ാം പട്ടിക: 29 വിഷയങ്ങൾ | 12-ാം പട്ടിക: 18 വിഷയങ്ങൾ"}, "citation_ids": ["cit-lsg-const"]},
            {"fact_id": "fact-lsg-3", "label": {"en": "Kerala Act 13 of 1994 Effective", "ml": "കേരള പഞ്ചായത്ത് രാജ് ആക്ട് പ്രാബല്യം"}, "detail": {"en": "23 April 1994", "ml": "1994 ഏപ്രിൽ 23"}, "citation_ids": ["cit-lsg-act"]},
            {"fact_id": "fact-lsg-4", "label": {"en": "Minimum Age & Term", "ml": "മത്സരിക്കാനുള്ള പ്രായവും കാലാവധിയും"}, "detail": {"en": "Minimum contesting age: 21 years (Art 243F); Term: 5 years", "ml": "കുറഞ്ഞ പ്രായം: 21 വയസ്സ്; കാലാവധി: 5 വർഷം"}, "citation_ids": ["cit-lsg-const"]},
            {"fact_id": "fact-lsg-5", "label": {"en": "LSG Ombudsman in Kerala", "ml": "തദ്ദേശ സ്വയംഭരണ ഓംബുഡ്‌സ്മാൻ"}, "detail": {"en": "First state in India to set up Ombudsman for LSGs (single-member retired HC Judge)", "ml": "ഇന്ത്യയിൽ ആദ്യമായി തദ്ദേശ സ്ഥാപനങ്ങൾക്കായി ഓംബുഡ്‌സ്മാൻ സ്ഥാപിച്ച സംസ്ഥാനം"}, "citation_ids": ["cit-lsg-act"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "73rd vs 74th Dates & Schedules", "ml": "73, 74 ഭേദഗതി തീയതികളും പട്ടികകളും"}, "hook": {"en": "24 Apr 1993 (73rd -> 11th Sch, 29) | 1 Jun 1993 (74th -> 12th Sch, 18)", "ml": "1993 ഏപ്രിൽ 24 (73 -> 11-ാം പട്ടിക, 29) | 1993 ജൂൺ 1 (74 -> 12-ാം പട്ടിക, 18)"}},
            {"target_concept": {"en": "Art 243 Key Sub-clauses", "ml": "ആർട്ടിക്കിൾ 243 ഉപവകുപ്പുകൾ"}, "hook": {"en": "A: Assembly (Grama Sabha) | D: Diversity Reservation | I: Income (State Finance Comm) | K: Kshetra Elections (SEC)", "ml": "A: ഗ്രാമസഭ | D: സംവരണം | I: ധനകാര്യ കമ്മീഷൻ | K: തിരഞ്ഞെടുപ്പ് കമ്മീഷൻ"}},
        ],
        "mcq_specs": [
            ("How many subjects are listed in the 11th Schedule added by the 73rd Amendment?", "73-ാം ഭരണഘടനാ ഭേദഗതി കൂട്ടിച്ചേർത്ത 11-ാം പട്ടികയിൽ എത്ര വിഷയങ്ങളുണ്ട്?", ("18", "18"), ("24", "24"), ("29", "29"), ("33", "33"), "C", "The 11th Schedule transfers 29 functional items to Panchayats.", "11-ാം പട്ടികയിൽ 29 വിഷയങ്ങളാണുള്ളത് (12-ാം പട്ടികയിൽ 18).", "cit-lsg-const"),
            ("On which date did the Kerala Panchayat Raj Act, 1994 come into force?", "കേരള പഞ്ചായത്ത് രാജ് നിയമം 1994 പ്രാബല്യത്തിൽ വന്ന തീയതി?", ("24 April 1993", "1993 ഏപ്രിൽ 24"), ("23 April 1994", "1994 ഏപ്രിൽ 23"), ("2 October 1995", "1995 ഒക്ടോബർ 2"), ("1 June 1994", "1994 ജൂൺ 1"), "B", "Kerala enacted and enforced Act 13 of 1994 on 23 April 1994.", "1994 ഏപ്രിൽ 23-നാണ് കേരള പഞ്ചായത്ത് രാജ് നിയമം പ്രാബല്യത്തിൽ വന്നത്.", "cit-lsg-act"),
            ("What is the minimum age required to contest a Panchayat election in India?", "പഞ്ചായത്ത് തിരഞ്ഞെടുപ്പിൽ മത്സരിക്കുന്നതിനുള്ള കുറഞ്ഞ പ്രായപരിധി?", ("18 years", "18 വയസ്സ്"), ("21 years", "21 വയസ്സ്"), ("25 years", "25 വയസ്സ്"), ("30 years", "30 വയസ്സ്"), "B", "Article 243F stipulates 21 years for contesting LSG elections.", "തിരഞ്ഞെടുപ്പിൽ മത്സരിക്കാൻ കുറഞ്ഞത് 21 വയസ്സ് വേണം.", "cit-lsg-const"),
            ("Who first recommended the three-tier Panchayati Raj system in India (1957)?", "ഇന്ത്യയിൽ ത്രിതല പഞ്ചായത്തിരാജ് സംവിധാനം ശുപാർശ ചെയ്ത ആദ്യ കമ്മിറ്റി (1957)?", ("Ashok Mehta Committee", "അശോക് മേത്ത കമ്മിറ്റി"), ("Balwant Rai Mehta Committee", "ബൽവന്ത് റായ് മേത്ത കമ്മിറ്റി"), ("G.V.K. Rao Committee", "ജി.വി.കെ. റാവു കമ്മിറ്റി"), ("L.M. Singhvi Committee", "എൽ.എം. സിംഗ്വി കമ്മിറ്റി"), "B", "Balwant Rai Mehta Committee (1957) recommended 3 tiers.", "1957-ലെ ബൽവന്ത് റായ് മേത്ത കമ്മിറ്റിയാണ് ത്രിതല സംവിധാനം നിർദ്ദേശിച്ചത്.", "cit-lsg-const"),
            ("What percentage of seats in Kerala's Local Self-Governments are reserved for women?", "കേരളത്തിലെ തദ്ദേശ സ്വയംഭരണ സ്ഥാപനങ്ങളിൽ വനിതകൾക്ക് സംവരണം ചെയ്ത സീറ്റുകളുടെ ശതമാനം?", ("33%", "33%"), ("40%", "40%"), ("50%", "50%"), ("25%", "25%"), "C", "Kerala raised women's reservation to 50% in 2009.", "കേരളത്തിൽ 50 ശതമാനം സീറ്റുകൾ വനിതകൾക്ക് സംവരണം ചെയ്തിട്ടുണ്ട്.", "cit-lsg-act"),
            ("Which Article provides for the State Election Commission to conduct Panchayat elections?", "പഞ്ചായത്ത് തിരഞ്ഞെടുപ്പുകൾക്കായി സംസ്ഥാന തിരഞ്ഞെടുപ്പ് കമ്മീഷനെ വ്യവസ്ഥ ചെയ്യുന്ന അനുച്ഛേദം?", ("Article 243D", "ആർട്ടിക്കിൾ 243D"), ("Article 243I", "ആർട്ടിക്കിൾ 243I"), ("Article 243K", "ആർട്ടിക്കിൾ 243K"), ("Article 243G", "ആർട്ടിക്കിൾ 243G"), "C", "Article 243K vests superintendence of LSG elections in the SEC.", "ആർട്ടിക്കിൾ 243K പ്രകാരമാണ് സംസ്ഥാന തിരഞ്ഞെടുപ്പ് കമ്മീഷൻ പ്രവർത്തിക്കുന്നത്.", "cit-lsg-const"),
            ("What constitutes the quorum of a Grama Sabha meeting in Kerala (after 2022 amendment/general rule)?", "കേരള പഞ്ചായത്ത് രാജ് നിയമപ്രകാരം ഗ്രാമസഭയുടെ കോറം എത്രയാണ്?", ("10% of total voters in the ward", "വാർഡിലെ വോട്ടർമാരുടെ 10 ശതമാനം"), ("25% of voters", "25 ശതമാനം"), ("50% of voters", "50 ശതമാനം"), ("Fixed 100 voters", "100 പേർ"), "A", "Minimum 10% of registered voters in the ward (50 members/10% rule under Kerala Act).", "വാർഡിലെ ആകെ വോട്ടർമാരുടെ 10 ശതമാനമാണ് കോറം.", "cit-lsg-act"),
            ("Which district in Rajasthan first inaugurated Panchayati Raj on 2 October 1959?", "1959 ഒക്ടോബർ 2-ന് ഇന്ത്യയിൽ ആദ്യമായി പഞ്ചായത്തിരാജ് ഉദ്ഘാടനം ചെയ്ത രാജസ്ഥാനിലെ ജില്ല?", ("Jaipur", "ജയ്പൂർ"), ("Nagaur", "നാഗൗർ"), ("Udaipur", "ഉദയ്പൂർ"), ("Ajmer", "അജ്മീർ"), "B", "Nehru inaugurated Panchayati Raj at Nagaur on 2 October 1959.", "രാജസ്ഥാനിലെ നാഗൗർ ജില്ലയിലാണ് 1959 ഒക്ടോബർ 2-ന് ഉദ്ഘാടനം നടന്നത്.", "cit-lsg-const"),
            ("How many subjects are listed under the 12th Schedule for Municipalities?", "നഗരസഭകൾക്കായുള്ള 12-ാം പട്ടികയിൽ ഉൾപ്പെടുത്തിയിട്ടുള്ള വിഷയങ്ങളുടെ എണ്ണം?", ("12", "12"), ("18", "18"), ("25", "25"), ("29", "29"), "B", "12th Schedule assigns 18 municipal responsibilities.", "12-ാം പട്ടികയിൽ 18 വിഷയങ്ങളാണുള്ളത്.", "cit-lsg-const"),
            ("Which state launched the landmark 'People's Plan Campaign' (Janakeeyasoothranam) in 1996?", "1996-ൽ 'ജനകീയാസൂത്രണ പ്രസ്ഥാനം' ആരംഭിച്ച സംസ്ഥാനം ഏത്?", ("West Bengal", "പശ്ചിമ ബംഗാൾ"), ("Karnataka", "കർണാടക"), ("Kerala", "കേരളം"), ("Madhya Pradesh", "മധ്യപ്രദേശ്"), "C", "Kerala devolved 35–40% of Plan funds directly to LSGs in 1996.", "കേരളമാണ് 1996-ൽ ജനകീയാസൂത്രണം ആരംഭിച്ചത്.", "cit-lsg-act"),
        ],
    },

    # 17. economy-india-kerala
    {
        "lesson_id": "lesson-economy-planning-rbi-kerala-model",
        "module_id": "economy-india-kerala",
        "topic_id": "economy-planning-niti-banking",
        "title": {
            "en": "Economic Planning, NITI Aayog, RBI & Kerala Model of Development",
            "ml": "സാമ്പത്തികാസൂത്രണം, നിതി ആയോഗ്, റിസർവ് ബാങ്ക്, കേരള വികസന മാതൃക",
        },
        "estimated_read_minutes": 7,
        "must_know_summary": {
            "en": [
                "Planning Commission (1950) executed 12 Five-Year Plans before NITI Aayog replaced it on 1 January 2015.",
                "RBI was established on 1 April 1935 (Hilton Young Commission) and nationalized on 1 January 1949.",
                "RBI Monetary Policy tools include Repo, Reverse Repo, CRR, SLR, and Bank Rate; MPC sets the policy repo rate.",
                "GST (101st Constitutional Amendment) launched on 1 July 2017 unifying indirect taxes under a GST Council (Art 279A).",
                "Kerala Model combines high Human Development Indicators (literacy, life expectancy, low IMR) with modest per-capita output and strong remittance inflows.",
            ],
            "ml": [
                "1950-ൽ സ്ഥാപിതമായ ആസൂത്രണ കമ്മീഷന് പകരമായി 2015 ജനുവരി 1-ന് നിതി ആയോഗ് (NITI Aayog) നിലവിൽ വന്നു.",
                "ഹിൽട്ടൺ യംഗ് കമ്മീഷൻ ശുപാർശ പ്രകാരം 1935 ഏപ്രിൽ 1-ന് RBI സ്ഥാപിതമായി; 1949 ജനുവരി 1-ന് ദേശസാൽക്കരിച്ചു.",
                "റീപ്പോ നിരക്ക്, റിവേഴ്സ് റീപ്പോ, CRR, SLR എന്നിവയാണ് RBI-യുടെ പ്രധാന പണനയ ഉപകരണങ്ങൾ.",
                "101-ാം ഭരണഘടനാ ഭേദഗതിയിലൂടെ 2017 ജൂലൈ 1-ന് ജി.എസ്.ടി (GST) നിലവിൽ വന്നു; GST കൗൺസിൽ ആർട്ടിക്കിൾ 279A പ്രകാരമാണ്.",
                "കുറഞ്ഞ പ്രതിശീർഷ ഉൽപ്പാദനത്തിനിടയിലും ഉയർന്ന സാക്ഷരതയും ആയുർദൈർഘ്യവും കൈവരിച്ചതാണ് 'കേരള വികസന മാതൃക'.",
            ],
        },
        "citations": [
            cit_doc("cit-eco-rbi", "rbi-official-portal", "E_central_govt", "https://www.rbi.org.in/", "RBI History, Monetary Policy Tools & MPC", "Reserve Bank of India official portal documentation"),
            cit_doc("cit-eco-spb", "kerala-spb-economic-review", "C_kerala_govt", "https://spb.kerala.gov.in/", "Kerala Macroeconomic & Human Development Overview", "Kerala State Planning Board Economic Review"),
            cit_tb("cit-eco-scert", "scert-kl-std10-social2-part2-en", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-social2-part2-en", 6, 7, 54, "Banks, fiscal policy, and Kerala economy concepts"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-eco-1", "label": {"en": "NITI Aayog Formation", "ml": "നിതി ആയോഗ് രൂപീകരണം"}, "detail": {"en": "1 January 2015; Ex-officio Chairperson: Prime Minister", "ml": "2015 ജനുവരി 1; അധ്യക്ഷൻ: പ്രധാനമന്ത്രി"}, "citation_ids": ["cit-eco-scert"]},
            {"fact_id": "fact-eco-2", "label": {"en": "RBI Establishment & HQ", "ml": "RBI സ്ഥാപനവും ആസ്ഥാനവും"}, "detail": {"en": "1 April 1935 (First Governor: Sir Osborne Smith; 1st Indian: C.D. Deshmukh); HQ Mumbai", "ml": "1935 ഏപ്രിൽ 1 (ആദ്യ ഇന്ത്യൻ ഗവർണർ: സി.ഡി. ദേശ്മുഖ്); ആസ്ഥാനം: മുംബൈ"}, "citation_ids": ["cit-eco-rbi"]},
            {"fact_id": "fact-eco-3", "label": {"en": "Repo vs Reverse Repo", "ml": "റീപ്പോ vs റിവേഴ്സ് റീപ്പോ"}, "detail": {"en": "Repo: RBI lends short-term to banks | Standing Deposit / Reverse Repo absorbs liquidity", "ml": "റീപ്പോ: RBI ബാങ്കുകൾക്ക് നൽകുന്ന വായ്പാ പലിശ | റിവേഴ്സ് റീപ്പോ: തിരിച്ചു നിക്ഷേപിക്കുന്ന പലിശ"}, "citation_ids": ["cit-eco-rbi"]},
            {"fact_id": "fact-eco-4", "label": {"en": "16th Finance Commission Chairman", "ml": "16-ാം ധനകാര്യ കമ്മീഷൻ"}, "detail": {"en": "Chaired by Dr. Arvind Panagariya (Article 280)", "ml": "ഡോ. അരവിന്ദ് പനഗരിയ (ആർട്ടിക്കിൾ 280)"}, "citation_ids": ["cit-eco-spb"]},
            {"fact_id": "fact-eco-5", "label": {"en": "Kerala GSVA Dominant Sector", "ml": "കേരള സമ്പദ്‌വ്യവസ്ഥയിലെ പ്രധാന മേഖല"}, "detail": {"en": "Tertiary (Service) sector contributes over 60% of Kerala's Gross State Value Added", "ml": "സേവന മേഖല (Tertiary sector) ആണ് കേരളത്തിന്റെ സമ്പദ്‌വ്യവസ്ഥയിൽ ഏറ്റവും വലിയ പങ്കുവഹിക്കുന്നത്"}, "citation_ids": ["cit-eco-spb"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Planning Models", "ml": "ആദ്യ പഞ്ചവത്സര പദ്ധതി മാതൃകകൾ"}, "hook": {"en": "1st Plan (Harrod-Domar: Agriculture) -> 2nd Plan (Mahalanobis: Heavy Industry)", "ml": "ഒന്നാം പദ്ധതി: ഹാരോഡ്-ഡോമർ (കൃഷി) -> രണ്ടാം പദ്ധതി: മഹലനോബിസ് (വ്യവസായം)"}},
            {"target_concept": {"en": "Quantitative RBI Tools", "ml": "RBI പണനയ ഉപകരണങ്ങൾ"}, "hook": {"en": "Higher Repo / CRR / SLR = Tight Money (fights inflation)", "ml": "നിരക്ക് കൂട്ടിയാൽ പണലഭ്യത കുറയും -> പണപ്പെരുപ്പം നിയന്ത്രിക്കാം"}},
        ],
        "mcq_specs": [
            ("On which date did NITI Aayog officially replace the Planning Commission?", "ആസൂത്രണ കമ്മീഷന് പകരമായി നിതി ആയോഗ് നിലവിൽ വന്ന തീയതി?", ("1 April 2014", "2014 ഏപ്രിൽ 1"), ("1 January 2015", "2015 ജനുവരി 1"), ("15 August 2014", "2014 ആഗസ്റ്റ് 15"), ("1 July 2017", "2017 ജൂലൈ 1"), "B", "NITI Aayog started operations on 1 January 2015.", "2015 ജനുവരി 1-നാണ് നിതി ആയോഗ് പ്രവർത്തനം ആരംഭിച്ചത്.", "cit-eco-scert"),
            ("Which commission's recommendation led to the creation of the Reserve Bank of India (1935)?", "റിസർവ് ബാങ്ക് ഓഫ് ഇന്ത്യ (1935) സ്ഥാപിക്കാൻ കാരണമായ കമ്മീഷൻ?", ("Narasimham Committee", "നരസിംഹം കമ്മിറ്റി"), ("Hilton Young Commission", "ഹിൽട്ടൺ യംഗ് കമ്മീഷൻ"), ("Sarkaria Commission", "സർക്കാരിയ കമ്മീഷൻ"), ("Kelkar Committee", "കേൽക്കർ കമ്മിറ്റി"), "B", "The Hilton Young (Royal) Commission of 1926 proposed RBI.", "ഹിൽട്ടൺ യംഗ് കമ്മീഷൻ ശുപാർശ പ്രകാരമാണ് 1935-ൽ RBI സ്ഥാപിച്ചത്.", "cit-eco-rbi"),
            ("Who was the first Indian Governor of the Reserve Bank of India?", "റിസർവ് ബാങ്ക് ഓഫ് ഇന്ത്യയുടെ ആദ്യ ഇന്ത്യൻ ഗവർണർ ആരായിരുന്നു?", ("Benegal Rama Rau", "ബി. രാമറാവു"), ("C.D. Deshmukh", "സി.ഡി. ദേശ്മുഖ്"), ("Osborne Smith", "ഓസ്ബോൺ സ്മിത്ത്"), ("I.G. Patel", "ഐ.ജി. പട്ടേൽ"), "B", "Sir C.D. Deshmukh took office in 1943.", "സി.ഡി. ദേശ്മുഖ് ആണ് ആദ്യ ഇന്ത്യൻ ആർ.ബി.ഐ ഗവർണർ.", "cit-eco-rbi"),
            ("Which Constitutional Amendment introduced the Goods and Services Tax (GST)?", "ചരക്കു സേവന നികുതി (GST) നടപ്പിലാക്കിയ ഭരണഘടനാ ഭേദഗതി?", ("100th Amendment", "100-ാം ഭേദഗതി"), ("101st Amendment", "101-ാം ഭേദഗതി"), ("102nd Amendment", "102-ാം ഭേദഗതി"), ("104th Amendment", "104-ാം ഭേദഗതി"), "B", "The 101st Amendment Act inserted Article 279A.", "101-ാം ഭരണഘടനാ ഭേദഗതിയാണ് GST കൊണ്ടുവന്നത്.", "cit-eco-scert"),
            ("The Second Five-Year Plan (1956–61) was based on whose growth model?", "രണ്ടാം പഞ്ചവത്സര പദ്ധതി ഏതു സാമ്പത്തിക വിദഗ്ധന്റെ മാതൃകയെ അടിസ്ഥാനമാക്കിയായിരുന്നു?", ("Harrod-Domar", "ഹാരോഡ്-ഡോമർ"), ("P.C. Mahalanobis", "പി.സി. മഹലനോബിസ്"), ("D.R. Gadgil", "ഡി.ആർ. ഗാഡ്ഗിൽ"), ("Amartya Sen", "അമർത്യ സെൻ"), "B", "P.C. Mahalanobis designed the heavy-industry focused 2nd Plan.", "പി.സി. മഹലനോബിസ് മാതൃകയായിരുന്നു രണ്ടാം പഞ്ചവത്സര പദ്ധതിയുടെ അടിസ്ഥാനം.", "cit-eco-scert"),
            ("What does CRR (Cash Reserve Ratio) denote?", "ബാങ്കിംഗ് മേഖലയിൽ CRR (Cash Reserve Ratio) എന്നാലെന്ത്?", ("Minimum cash reserve banks hold with RBI", "വാണിജ്യ ബാങ്കുകൾ RBI-യിൽ സൂക്ഷിക്കേണ്ട കരുതൽ പണം"), ("Loan rate to government", "സർക്കാരിനുള്ള വായ്പാ നിരക്ക്"), ("Gold held abroad", "വിദേശ സ്വർണ്ണ നിക്ഷേപം"), ("Maximum ATM withdrawal", "എ.ടി.എം പരിധി"), "A", "CRR is the share of NDTL commercial banks must keep as cash with RBI.", "വാണിജ്യ ബാങ്കുകൾ നിക്ഷേപത്തിന്റെ നിശ്ചിത ശതമാനം പണമായി RBI-യിൽ സൂക്ഷിക്കുന്നതാണ് CRR.", "cit-eco-rbi"),
            ("Which Article mandates constitution of the Union Finance Commission every five years?", "ഓരോ അഞ്ച് വർഷത്തിലും കേന്ദ്ര ധനകാര്യ കമ്മീഷനെ നിയമിക്കാൻ വ്യവസ്ഥ ചെയ്യുന്ന അനുച്ഛേദം?", ("Article 243I", "ആർട്ടിക്കിൾ 243I"), ("Article 280", "ആർട്ടിക്കിൾ 280"), ("Article 315", "ആർട്ടിക്കിൾ 315"), ("Article 324", "ആർട്ടിക്കിൾ 324"), "B", "Article 280 deals with the Finance Commission.", "ആർട്ടിക്കിൾ 280 പ്രകാരമാണ് ധനകാര്യ കമ്മീഷൻ രൂപീകരിക്കുന്നത്.", "cit-eco-spb"),
            ("Which sector contributes the largest share to Kerala's Gross State Value Added (GSVA)?", "കേരളത്തിന്റെ സംസ്ഥാന ആഭ്യന്തര ഉൽപ്പാദനത്തിൽ (GSVA) ഏറ്റവും വലിയ പങ്കുവഹിക്കുന്ന മേഖല?", ("Primary (Agriculture)", "പ്രാഥമിക മേഖല"), ("Secondary (Manufacturing)", "ദ്വിതീയ മേഖല"), ("Tertiary (Services)", "തൃതീയ മേഖല (സേവന മേഖല)"), ("Mining", "ഖനനം"), "C", "Services drive over 60% of Kerala's economic output.", "സേവന മേഖലയാണ് കേരളത്തിൽ ഏറ്റവും വലിയ വിഹിതം നൽകുന്നത്.", "cit-eco-spb"),
            ("Bank notes of all denominations (except Rs. 1 note & coins) bear the signature of:", "ഒരു രൂപ നോട്ട് ഒഴികെയുള്ള ഇന്ത്യൻ കറൻസി നോട്ടുകളിൽ ഒപ്പിടുന്നതാര്?", ("Finance Minister", "ധനകാര്യ മന്ത്രി"), ("Finance Secretary", "ധനകാര്യ സെക്രട്ടറി"), ("RBI Governor", "റിസർവ് ബാങ്ക് ഗവർണർ"), ("President of India", "രാഷ്ട്രപതി"), "C", "RBI Governor signs Rs. 2 and above; Finance Secretary signs Re. 1 notes.", "റിസർവ് ബാങ്ക് ഗവർണറാണ് ഒരു രൂപയ്ക്ക് മുകളിലുള്ള നോട്ടുകളിൽ ഒപ്പിടുന്നത്.", "cit-eco-rbi"),
            ("When is India's financial year counted?", "ഇന്ത്യയിലെ സാമ്പത്തിക വർഷം ഏതു കാലയളവാണ്?", ("1 Jan – 31 Dec", "ജനുവരി 1 – ഡിസംബർ 31"), ("1 April – 31 March", "ഏപ്രിൽ 1 – മാർച്ച് 31"), ("1 July – 30 June", "ജൂലൈ 1 – ജൂൺ 30"), ("1 Oct – 30 Sep", "ഒക്ടോബർ 1 – സെപ്റ്റംബർ 30"), "B", "Union & State fiscal years run from 1 April to 31 March.", "ഏപ്രിൽ 1 മുതൽ മാർച്ച് 31 വരെയാണ് ഇന്ത്യയിലെ സാമ്പത്തിക വർഷം.", "cit-eco-spb"),
        ],
    },

    # 18. science-and-tech
    {
        "lesson_id": "lesson-science-tech-isro-space-missions",
        "module_id": "science-and-tech",
        "topic_id": "science-tech-space-atomic-defence",
        "title": {
            "en": "ISRO Space Missions, Atomic Energy & Defence Technology",
            "ml": "ഇന്ത്യൻ ബഹിരാകാശ ദൗത്യങ്ങൾ (ISRO), ആണവോർജ്ജം, പ്രതിരോധ സാങ്കേതികവിദ്യ",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "ISRO (formed 15 August 1969, HQ Bengaluru) grew from INCOSPAR (1962) with Thumba (TERLS) launching India's first sounding rocket (1963).",
                "Vikram Sarabhai is the Father of the Indian Space Programme; Homi J. Bhabha pioneered India's Atomic Energy programme.",
                "Chandrayaan-3 (LVM3-M4) soft-landed near the lunar south pole (Shiv Shakti Point) on 23 August 2023 (National Space Day).",
                "Aditya-L1 (PSLV-C57) studies the Sun from the Sun-Earth Lagrange Point L1.",
                "A.P.J. Abdul Kalam steered IGMDP developing Prithvi, Agni, Trishul, Nag, and Akash missiles.",
            ],
            "ml": [
                "1969 ആഗസ്റ്റ് 15-ന് ബംഗളൂരു ആസ്ഥാനമായി ISRO സ്ഥാപിതമായി; 1963-ൽ തുമ്പയിൽ (TERLS) നിന്നാണ് ഇന്ത്യയുടെ ആദ്യ റോക്കറ്റ് വിക്ഷേപിച്ചത്.",
                "ഇന്ത്യൻ ബഹിരാകാശ പദ്ധതിയുടെ പിതാവ് വിക്രം സാരാഭായിയും ആണവോർജ്ജ പദ്ധതിയുടെ പിതാവ് ഹോമി ജെ. ഭാഭയുമാണ്.",
                "2023 ആഗസ്റ്റ് 23-ന് ചന്ദ്രയാൻ-3 ചന്ദ്രന്റെ ദക്ഷിണധ്രുവത്തിനടുത്ത് (ശിവശക്തി പോയിന്റ്) വിജയകരമായി ഇറങ്ങി (ദേശീയ ബഹിരാകാശ ദിനം).",
                "സൂര്യനെക്കുറിച്ച് പഠിക്കാൻ ISRO അയച്ച ആദ്യ ദൗത്യമാണ് ആദിത്യ-L1 (PSLV-C57).",
                "എ.പി.ജെ. അബ്ദുൾ കലാമിന്റെ നേതൃത്വത്തിലുള്ള IGMDP ആണ് പൃഥ്വി, അഗ്നി, തൃശൂർ, നാഗ്, ആകാശ് മിസൈലുകൾ വികസിപ്പിച്ചത്.",
            ],
        },
        "citations": [
            cit_doc("cit-st-pib", "pib-official-releases", "E_central_govt", "https://pib.gov.in/", "Department of Space / ISRO Milestones & National Space Day", "PIB official releases on Chandrayaan-3, Aditya-L1, VSSC Thumba"),
            cit_tb("cit-st-scert", "scert-kl-std10-physics-part2-ml", "https://samagra.kite.kerala.gov.in/", "scert-kl-std10-physics-part2-ml", 1, 27, 72, "ഊർജ്ജസ്രോതസ്സുകളും ആണവോർജ്ജവും"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-st-1", "label": {"en": "First Indian Satellite", "ml": "ആദ്യ ഇന്ത്യൻ ഉപഗ്രഹം"}, "detail": {"en": "Aryabhata (launched 19 April 1975 via Soviet Kosmos-3M)", "ml": "ആര്യഭട്ട (1975 ഏപ്രിൽ 19)"}, "citation_ids": ["cit-st-pib"]},
            {"fact_id": "fact-st-2", "label": {"en": "Chandrayaan-3 Touchdown", "ml": "ചന്ദ്രയാൻ-3 സോഫ്റ്റ് ലാൻഡിംഗ്"}, "detail": {"en": "23 August 2023 (Vikram lander + Pragyan rover); National Space Day", "ml": "2023 ആഗസ്റ്റ് 23; ദേശീയ ബഹിരാകാശ ദിനമായി ആചരിക്കുന്നു"}, "citation_ids": ["cit-st-pib"]},
            {"fact_id": "fact-st-3", "label": {"en": "Launchport in Kerala", "ml": "കേരളത്തിലെ ബഹിരാകാശ കേന്ദ്രം"}, "detail": {"en": "Vikram Sarabhai Space Centre (VSSC), Thumba, Thiruvananthapuram", "ml": "വി.എസ്.എസ്.സി (VSSC), തുമ്പ, തിരുവനന്തപുരം"}, "citation_ids": ["cit-st-pib"]},
            {"fact_id": "fact-st-4", "label": {"en": "Kudankulam & Tarapur Reactors", "ml": "ആണവനിലയങ്ങൾ"}, "detail": {"en": "Tarapur (1969, first in India); Kudankulam (Tamil Nadu, largest)", "ml": "താരാപ്പൂർ (ആദ്യത്തേത്); കൂടംകുളം (ഏറ്റവും വലുത്)"}, "citation_ids": ["cit-st-scert"]},
            {"fact_id": "fact-st-5", "label": {"en": "IGMDP 5 Missiles", "ml": "IGMDP മിസൈലുകൾ"}, "detail": {"en": "PATNA: Prithvi, Agni, Trishul, Nag, Akash", "ml": "PATNA: പൃഥ്വി, അഗ്നി, തൃശൂർ, നാഗ്, ആകാശ്"}, "citation_ids": ["cit-st-pib"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "5 IGMDP Missiles", "ml": "5 പ്രധാന മിസൈലുകൾ"}, "hook": {"en": "PATNA: Prithvi, Agni, Trishul, Nag, Akash", "ml": "PATNA: പൃഥ്വി, അഗ്നി, തൃശൂർ, നാഗ്, ആകാശ്"}},
            {"target_concept": {"en": "Chandrayaan Rockets", "ml": "ചന്ദ്രയാൻ വിക്ഷേപണ വാഹനങ്ങൾ"}, "hook": {"en": "C-1 (PSLV-C11, 2008) | C-2 (GSLV MkIII-M1, 2019) | C-3 (LVM3-M4, 2023)", "ml": "C-1: PSLV (2008) | C-2: GSLV MkIII (2019) | C-3: LVM3-M4 (2023)"}},
        ],
        "mcq_specs": [
            ("Which date is celebrated in India as National Space Day commemorating Chandrayaan-3?", "ചന്ദ്രയാൻ-3 വിജയത്തിന്റെ സ്മരണയ്ക്കായി ദേശീയ ബഹിരാകാശ ദിനമായി ആചരിക്കുന്ന തീയതി?", ("15 August", "ആഗസ്റ്റ് 15"), ("23 August", "ആഗസ്റ്റ് 23"), ("21 November", "നവംബർ 21"), ("2 September", "സെപ്റ്റംബർ 2"), "B", "Vikram lander touched down near the lunar south pole on 23 Aug 2023.", "2023 ആഗസ്റ്റ് 23-നാണ് ചന്ദ്രയാൻ-3 ചന്ദ്രനിൽ ഇറങ്ങിയത്.", "cit-st-pib"),
            ("Name the first artificial satellite launched by India in 1975:", "1975-ൽ ഇന്ത്യ വിക്ഷേപിച്ച ആദ്യ കൃത്രിമോപഗ്രഹം ഏതാണ്?", ("Rohini", "രോഹിണി"), ("Bhaskara-I", "ഭാസ്കര-1"), ("Aryabhata", "ആര്യഭട്ട"), ("INSAT-1A", "ഇൻസാറ്റ്-1A"), "C", "Aryabhata was launched on 19 April 1975.", "1975 ഏപ്രിൽ 19-ന് വിക്ഷേപിച്ച 'ആര്യഭട്ട'യാണ് ആദ്യ ഉപഗ്രഹം.", "cit-st-pib"),
            ("Which launch vehicle placed Aditya-L1 into orbit?", "ആദിത്യ-L1 ദൗത്യം വിക്ഷേപിച്ച റോക്കറ്റ് ഏതാണ്?", ("LVM3-M4", "LVM3-M4"), ("PSLV-C57", "PSLV-C57"), ("GSLV-F12", "GSLV-F12"), ("SSLV-D2", "SSLV-D2"), "B", "PSLV-C57 launched Aditya-L1 on 2 September 2023.", "PSLV-C57 റോക്കറ്റാണ് ആദിത്യ-L1 വിക്ഷേപിച്ചത്.", "cit-st-pib"),
            ("Where in Kerala was India's first sounding rocket (Nike-Apache) launched in 1963?", "1963-ൽ ഇന്ത്യയുടെ ആദ്യ സൗണ്ടിംഗ് റോക്കറ്റ് (നൈക്ക്-അപ്പാച്ചെ) വിക്ഷേപിച്ച കേരളത്തിലെ സ്ഥലം?", ("Valiamala", "വലിയമല"), ("Thumba", "തുമ്പ"), ("Aluva", "ആലുവ"), ("Kochi", "കൊച്ചി"), "B", "Thumba Equatorial Rocket Launching Station (TERLS) launched it on 21 Nov 1963.", "തിരുവനന്തപുരത്തെ തുമ്പയിൽ നിന്നാണ് ആദ്യ റോക്കറ്റ് വിക്ഷേപിച്ചത്.", "cit-st-pib"),
            ("Who is hailed as the 'Father of Indian Nuclear Programme'?", "ഇന്ത്യൻ ആണവോർജ്ജ പദ്ധതിയുടെ പിതാവ് എന്നറിയപ്പെടുന്നതാര്?", ("Vikram Sarabhai", "വിക്രം സാരാഭായ്"), ("Homi Jehangir Bhabha", "ഹോമി ജെ. ഭാഭ"), ("C.V. Raman", "സി.വി. രാമൻ"), ("Satish Dhawan", "സതീഷ് ധവാൻ"), "B", "Homi J. Bhabha founded TIFR and AEET (now BARC).", "ഹോമി ജെ. ഭാഭയാണ് ഇന്ത്യൻ ആണവ പദ്ധതിക്ക് അടിത്തറയിട്ടത്.", "cit-st-scert"),
            ("In the IGMDP mnemonic 'PATNA', which missile is an anti-tank guided missile?", "'PATNA' മിസൈലുകളിൽ ടാങ്ക് വേധ മിസൈൽ ഏതാണ്?", ("Prithvi", "പൃഥ്വി"), ("Agni", "അഗ്നി"), ("Nag", "നാഗ്"), ("Akash", "ആകാശ്"), "C", "Nag is India's fire-and-forget anti-tank guided missile.", "'നാഗ്' ആണ് ഇന്ത്യയുടെ ടാങ്ക് വേധ മിസൈൽ.", "cit-st-pib"),
            ("What was named 'Shiv Shakti Point' on the Moon?", "ചന്ദ്രനിൽ 'ശിവശക്തി പോയിന്റ്' എന്ന് നാമകരണം ചെയ്തത് എന്തിനെയാണ്?", ("Chandrayaan-2 crash site", "ചന്ദ്രയാൻ-2 ഇറങ്ങിയ സ്ഥലം"), ("Chandrayaan-3 landing site", "ചന്ദ്രയാൻ-3 ഇറങ്ങിയ സ്ഥലം"), ("Luna-25 crater", "ലൂണ-25 സ്ഥലം"), ("Apollo-11 site", "അപ്പോളോ-11 സ്ഥലം"), "B", "Chandrayaan-3's soft-landing site is Shiv Shakti Point.", "ചന്ദ്രയാൻ-3 വിക്രം ലാൻഡർ ഇറങ്ങിയ സ്ഥാനമാണ് ശിവശക്തി പോയിന്റ്.", "cit-st-pib"),
            ("Which Indian atomic power station is the oldest (commissioned 1969)?", "ഇന്ത്യയിലെ ആദ്യത്തെ ആണവ വൈദ്യുത നിലയം (1969)?", ("Kalpakkam", "കൽപ്പാക്കം"), ("Narora", "നറോറ"), ("Tarapur", "താരാപ്പൂർ"), ("Kaiga", "കൈഗ"), "C", "Tarapur Atomic Power Station (Maharashtra) started in 1969.", "മഹാരാഷ്ട്രയിലെ താരാപ്പൂർ ആണ് ഇന്ത്യയിലെ ആദ്യ ആണവ നിലയം.", "cit-st-scert"),
            ("Which rocket is nicknamed 'Bahubali' / LVM3 by ISRO?", "ISRO-യുടെ 'ബാഹുബലി' എന്ന് അറിയപ്പെടുന്ന കരുത്തുറ്റ വിക്ഷേപണ വാഹനം?", ("PSLV", "PSLV"), ("LVM3 (GSLV Mk-III)", "LVM3 (GSLV Mk-III)"), ("SSLV", "SSLV"), ("ASLV", "ASLV"), "B", "LVM3 carries heavy 4-tonne GTO payloads and launched Chandrayaan-3.", "ചന്ദ്രയാൻ-3 വിക്ഷേപിച്ച LVM3 (GSLV Mk-III) ആണ് 'ബാഹുബലി'.", "cit-st-pib"),
            ("Where is ISRO's Satish Dhawan Space Centre (SDSC) main launchpad located?", "സതീഷ് ധവാൻ ബഹിരാകാശ കേന്ദ്രം (ശ്രീഹരിക്കോട്ട) ഏതു സംസ്ഥാനത്താണ്?", ("Tamil Nadu", "തമിഴ്‌നാട്"), ("Karnataka", "കർണാടക"), ("Andhra Pradesh", "ആന്ധ്രാപ്രദേശ്"), ("Odisha", "ഒഡീഷ"), "C", "Sriharikota in Tirupati district, Andhra Pradesh.", "ആന്ധ്രാപ്രദേശിലെ ശ്രീഹരിക്കോട്ടയിലാണ് സതീഷ് ധവാൻ സ്പേസ് സെന്റർ.", "cit-st-pib"),
        ],
    },

    # 19. environment-disaster
    {
        "lesson_id": "lesson-environment-kerala-parks-western-ghats",
        "module_id": "environment-disaster",
        "topic_id": "environment-biodiversity-kerala-parks",
        "title": {
            "en": "Biodiversity, Western Ghats, Kerala National Parks & Ramsar Wetlands",
            "ml": "ജൈവവൈവിധ്യം, പശ്ചിമഘട്ടം, കേരളത്തിലെ ദേശീയോദ്യാനങ്ങളും റാംസർ തണ്ണീർത്തടങ്ങളും",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "The Western Ghats (UNESCO World Heritage Site, 2012) form a global biodiversity hotspot harboring endemic Nilgiri Tahr and Lion-tailed Macaque.",
                "Kerala has 6 National Parks: Eravikulam, Silent Valley, Pampadum Shola, Mathikettan Shola, Anamudi Shola, and Periyar (largest).",
                "Kerala hosts 3 Ramsar wetlands: Vembanad-Kol, Ashtamudi Lake, and Sasthamcotta Lake.",
                "India launched Project Tiger (1973); Kerala has two Tiger Reserves: Periyar and Parambikulam.",
                "Nilgiri Biosphere Reserve (1986) was India's first Biosphere Reserve; Agasthyamala is Kerala's second.",
            ],
            "ml": [
                "2012-ൽ യുനെസ്കോ ലോകപൈതൃക പട്ടികയിൽ ഇടംനേടിയ പശ്ചിമഘട്ടം ആഗോള ജൈവവൈവിധ്യ ഹോട്ട്‌സ്‌പോട്ടാണ്.",
                "കേരളത്തിൽ 6 ദേശീയോദ്യാനങ്ങളുണ്ട്: ഇരവികുളം, സൈലന്റ് വാലി, പാമ്പാടുംചോല, മതികെട്ടാൻ ചോല, ആനമുടി ചോല, പെരിയാർ.",
                "വേമ്പനാട്ട്-കോൾ, അഷ്ടമുടി, ശാസ്താംകോട്ട എന്നിവയാണ് കേരളത്തിലെ മൂന്ന് റാംസർ തണ്ണീർത്തടങ്ങൾ.",
                "1973-ൽ ആരംഭിച്ച പ്രോജക്റ്റ് ടൈഗറിന് കീഴിൽ കേരളത്തിൽ പെരിയാർ, പറമ്പിക്കുളം കടുവാ സങ്കേതങ്ങളുണ്ട്.",
                "ഇന്ത്യയിലെ ആദ്യ ബയോസ്ഫിയർ റിസർവായ നീലഗിരി (1986), അഗസ്ത്യമല എന്നിവ കേരളത്തിൽ വ്യാപിച്ചുകിടക്കുന്നു.",
            ],
        },
        "citations": [
            cit_doc("cit-env-prd", "kerala-prd-handbook", "C_kerala_govt", "https://prd.kerala.gov.in/", "Forests, 6 National Parks & Wildlife Sanctuaries", "Official Kerala I&PRD Protected Areas directory"),
            cit_doc("cit-env-pib", "pib-official-releases", "E_central_govt", "https://pib.gov.in/", "UNESCO Western Ghats, Biosphere Reserves & Ramsar Sites", "MoEFCC / PIB protected area notifications"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-env-1", "label": {"en": "First National Park in Kerala", "ml": "കേരളത്തിലെ ആദ്യ ദേശീയോദ്യാനം"}, "detail": {"en": "Eravikulam National Park (1978, Idukki) — home to Nilgiri Tahr & Neelakurinji", "ml": "ഇരവികുളം (1978, ഇടുക്കി) — വരയാടുകളുടെയും നീലക്കുറിഞ്ഞിയുടെയും ആവാസകേന്ദ്രം"}, "citation_ids": ["cit-env-prd"]},
            {"fact_id": "fact-env-2", "label": {"en": "Smallest National Park in Kerala", "ml": "കേരളത്തിലെ ഏറ്റവും ചെറിയ ദേശീയോദ്യാനം"}, "detail": {"en": "Pampadum Shola National Park (1.32 sq km, Idukki)", "ml": "പാമ്പാടുംചോല (1.32 ച.കി.മീ, ഇടുക്കി)"}, "citation_ids": ["cit-env-prd"]},
            {"fact_id": "fact-env-3", "label": {"en": "Largest National Park in Kerala", "ml": "ഏറ്റവും വലിയ ദേശീയോദ്യാനം"}, "detail": {"en": "Periyar National Park (350 sq km, Idukki/Pathanamthitta)", "ml": "പെരിയാർ ദേശീയോദ്യാനം (350 ച.കി.മീ)"}, "citation_ids": ["cit-env-prd"]},
            {"fact_id": "fact-env-4", "label": {"en": "Silent Valley Protection", "ml": "സൈലന്റ് വാലി ദേശീയോദ്യാനം"}, "detail": {"en": "Declared National Park in 1984 (Palakkad) famous for Lion-tailed Macaque", "ml": "1984-ൽ ദേശീയോദ്യാനമായി (പാലക്കാട്); സിംഹവാലൻ കുരങ്ങ്"}, "citation_ids": ["cit-env-prd"]},
            {"fact_id": "fact-env-5", "label": {"en": "Ramsar Convention Date", "ml": "റാംസർ ഉടമ്പടി"}, "detail": {"en": "Signed 2 Feb 1971 in Iran (World Wetlands Day); 3 sites in Kerala", "ml": "1971 ഫെബ്രുവരി 2 (ലോക തണ്ണീർത്തട ദിനം)"}, "citation_ids": ["cit-env-pib"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "6 National Parks of Kerala", "ml": "കേരളത്തിലെ 6 ദേശീയോദ്യാനങ്ങൾ"}, "hook": {"en": "4 in Idukki (Eravikulam, Anamudi, Mathikettan, Pampadum) + Periyar (Idukki/PTA) + Silent Valley (Palakkad)", "ml": "ഇടുക്കിയിലെ 3 ചോലകൾ + ഇരവികുളം + പെരിയാർ + സൈലന്റ് വാലി (പാലക്കാട്)"}},
            {"target_concept": {"en": "3 Kerala Ramsar Sites", "ml": "കേരളത്തിലെ 3 റാംസർ സൈറ്റുകൾ"}, "hook": {"en": "VAS: Vembanad-Kol, Ashtamudi, Sasthamcotta (all designated Nov 2002)", "ml": "VAS: വേമ്പനാട്, അഷ്ടമുടി, ശാസ്താംകോട്ട (2002)"}},
        ],
        "mcq_specs": [
            ("How many National Parks exist in Kerala?", "കേരളത്തിൽ ആകെ എത്ര ദേശീയോദ്യാനങ്ങളുണ്ട്?", ("4", "4"), ("5", "5"), ("6", "6"), ("7", "7"), "C", "Kerala has 6 National Parks (4 in Idukki + Periyar + Silent Valley).", "കേരളത്തിൽ ആകെ 6 ദേശീയോദ്യാനങ്ങളാണുള്ളത്.", "cit-env-prd"),
            ("Which is Kerala's smallest National Park by area?", "കേരളത്തിലെ ഏറ്റവും ചെറിയ ദേശീയോദ്യാനം ഏതാണ്?", ("Silent Valley", "സൈലന്റ് വാലി"), ("Pampadum Shola", "പാമ്പാടുംചോല"), ("Eravikulam", "ഇരവികുളം"), ("Anamudi Shola", "ആനമുടി ചോല"), "B", "Pampadum Shola spans just 1.32 sq km.", "പാമ്പാടുംചോലയാണ് ഏറ്റവും ചെറിയ ദേശീയോദ്യാനം (1.32 ച.കി.മീ).", "cit-env-prd"),
            ("Which National Park protects the largest wild population of Nilgiri Tahr (Varayadu)?", "വരയാടുകളുടെ സംരക്ഷണത്തിനായി അറിയപ്പെടുന്ന കേരളത്തിലെ ആദ്യ ദേശീയോദ്യാനം?", ("Periyar", "പെരിയാർ"), ("Eravikulam", "ഇരവികുളം"), ("Silent Valley", "സൈലന്റ് വാലി"), ("Mathikettan Shola", "മതികെട്ടാൻ ചോല"), "B", "Eravikulam (Rajamalai) is prime Nilgiri Tahr habitat.", "ഇരവികുളം ദേശീയോദ്യാനമാണ് വരയാടുകളുടെ പ്രധാന ആവാസകേന്ദ്രം.", "cit-env-prd"),
            ("Which endangered primate is the flagship species of Silent Valley National Park?", "സൈലന്റ് വാലി ദേശീയോദ്യാനത്തിലെ പ്രധാന സംരക്ഷിത ജീവി ഏതാണ്?", ("Nilgiri Tahr", "വരയാട്"), ("Lion-tailed Macaque", "സിംഹവാലൻ കുരങ്ങ്"), ("Slender Loris", "കുട്ടിത്തേവാങ്ക്"), ("Bengal Tiger", "കടുവ"), "B", "Lion-tailed Macaque inhabits Silent Valley evergreen canopy.", "സിംഹവാലൻ കുരങ്ങാണ് സൈലന്റ് വാലിയിലെ പ്രധാന സവിശേഷ ജീവി.", "cit-env-prd"),
            ("How many wetlands in Kerala hold Ramsar Convention designation?", "കേരളത്തിൽ എത്ര റാംസർ തണ്ണീർത്തടങ്ങളുണ്ട്?", ("2", "2"), ("3", "3"), ("4", "4"), ("5", "5"), "B", "Vembanad-Kol, Ashtamudi, and Sasthamcotta.", "വേമ്പനാട്, അഷ്ടമുടി, ശാസ്താംകോട്ട എന്നീ 3 റാംസർ തണ്ണീർത്തടങ്ങളാണുള്ളത്.", "cit-env-pib"),
            ("In which year was the Nilgiri Biosphere Reserve, India's first, established?", "ഇന്ത്യയിലെ ആദ്യത്തെ ബയോസ്ഫിയർ റിസർവായ നീലഗിരി സ്ഥാപിതമായ വർഷം?", ("1973", "1973"), ("1984", "1984"), ("1986", "1986"), ("2001", "2001"), "C", "Established in 1986 across Kerala, Tamil Nadu, and Karnataka.", "1986-ലാണ് നീലഗിരി ബയോസ്ഫിയർ റിസർവ് സ്ഥാപിച്ചത്.", "cit-env-pib"),
            ("Which Kerala district is the ONLY one hosting India's first Peafowl Sanctuary (Choolannur)?", "കേരളത്തിലെ ഏക മയിൽ സംരക്ഷണ കേന്ദ്രമായ ചൂലന്നൂർ ഏതു ജില്ലയിലാണ്?", ("Thrissur", "തൃശ്ശൂർ"), ("Palakkad", "പാലക്കാട്"), ("Wayanad", "വയനാട്"), ("Kollam", "കൊല്ലം"), "B", "Choolannur Peafowl Sanctuary lies in Palakkad district.", "പാലക്കാട് ജില്ലയിലെ ചൂലന്നൂരാണ് കേരളത്തിലെ ഏക മയിൽ സങ്കേതം.", "cit-env-prd"),
            ("When is World Wetlands Day observed?", "ലോക തണ്ണീർത്തട ദിനം എന്ന്?", ("2 February", "ഫെബ്രുവരി 2"), ("22 March", "മാർച്ച് 22"), ("5 June", "ജൂൺ 5"), ("16 September", "സെപ്റ്റംബർ 16"), "A", "Marks the 2 February 1971 signing of the Ramsar Convention.", "1971 ഫെബ്രുവരി 2-ലെ റാംസർ ഉടമ്പടിയുടെ ഓർമ്മയ്ക്കായി ഫെബ്രുവരി 2.", "cit-env-pib"),
            ("Which two Tiger Reserves are located in Kerala?", "കേരളത്തിലെ രണ്ട് കടുവാ സങ്കേതങ്ങൾ ഏവ?", ("Periyar & Silent Valley", "പെരിയാർ & സൈലന്റ് വാലി"), ("Periyar & Parambikulam", "പെരിയാർ & പറമ്പിക്കുളം"), ("Wayanad & Aralam", "വയനാട് & ആറളം"), ("Chimmony & Neyyar", "ചിമ്മിനി & നെയ്യാർ"), "B", "Periyar (1978) and Parambikulam (2009/10).", "പെരിയാറും പറമ്പിക്കുളവുമാണ് കേരളത്തിലെ കടുവാ സങ്കേതങ്ങൾ.", "cit-env-prd"),
            ("Who authored the Gadgil Committee Report on Western Ghats Ecology?", "പശ്ചിമഘട്ട സംരക്ഷണവുമായി ബന്ധപ്പെട്ട ഗാഡ്ഗിൽ കമ്മിറ്റി റിപ്പോർട്ട് തയ്യാറാക്കിയതാര്?", ("K. Kasturirangan", "കെ. കസ്തൂരിരംഗൻ"), ("Madhav Gadgil", "മാധവ് ഗാഡ്ഗിൽ"), ("M.S. Swaminathan", "എം.എസ്. സ്വാമിനാഥൻ"), ("Salim Ali", "സാലിം അലി"), "B", "Madhav Gadgil chaired the WGEEP (2011).", "പ്രൊഫ. മാധവ് ഗാഡ്ഗിൽ അധ്യക്ഷനായ സമിതിയാണ് 2011-ൽ റിപ്പോർട്ട് നൽകിയത്.", "cit-env-pib"),
        ],
    },

    # 20. malayalam-language
    {
        "lesson_id": "lesson-malayalam-sandhi-samasam-grammar",
        "module_id": "malayalam-language",
        "topic_id": "malayalam-grammar-sandhi-samasam",
        "title": {
            "en": "Malayalam Grammar: Sandhi, Samasam, Vakya Shuddhi & Usage",
            "ml": "മലയാള വ്യാകരണം: സന്ധി, സമാസം, വാക്യശുദ്ധി, പദപ്രയോഗം",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "Sandhi combines two words cleanly via four Malayalam processes: Lopa (elision), Agama (insertion), Dwitwa (gemination), and Adesa (substitution).",
                "Samasam compounds words without case markers: Tatpurusha, Karmadharaya, Dwandwa, Dwigu, Bahuvrihi, Avyayibhava.",
                "Malayalam preserves 5 atomic Unicode chillu consonants: ൺ (nn), ൻ (n), ർ (r), ൽ (l), ൾ (ll).",
                "Subject-verb agreement, proper vibhakti suffixes, and avoiding pleonasm (ആവർത്തനവിരസത e.g. 'ഏറ്റവും ഉത്തമം') decide Vakya Shuddhi.",
                "Distinguish closely spelled pairs like പ്രവർത്തി (deed/action noun context) vs പ്രവൃത്തി (activity/work) and പ്രാസാദം vs പ്രസാദം.",
            ],
            "ml": [
                "മലയാളത്തിലെ പ്രധാന സന്ധികൾ നാലാണ്: ലോപസന്ധി, ആഗമസന്ധി, ആദേശസന്ധി, ദ്വിത്വസന്ധി.",
                "രണ്ടോ അതിലധികമോ പദങ്ങൾ വിഭക്തിപ്രത്യയങ്ങൾ ലോപിച്ചു ഒന്നിക്കുന്നതാണ് സമാസം (തത്പുരുഷൻ, കർമ്മധാരയൻ, ദ്വന്ദ്വൻ, ബഹുവ്രീഹി, ദ്വിഗു, അവ്യയീഭാവൻ).",
                "മലയാളത്തിൽ അഞ്ച് ചില്ലക്ഷരങ്ങളാണുള്ളത്: ൺ, ൻ, ർ, ൽ, ൾ.",
                "വാക്യശുദ്ധിയിൽ 'ഏറ്റവും ഉത്തമം', 'എല്ലാ ജനങ്ങളും എല്ലാവരും' തുടങ്ങിയ ഇരട്ടിപ്പുകൾ ഒഴിവാക്കണം.",
                "പ്രസാദം (കൃപ) - പ്രാസാദം (കൊട്ടാരം), പ്രവൃത്തി (തൊഴിൽ) - പ്രവർത്തിക്കുക (ക്രിയ) തുടങ്ങിയ പദഭേദങ്ങൾ പി.എസ്.സിയിൽ പ്രധാനമാണ്.",
            ],
        },
        "citations": [
            cit_doc("cit-ml-kpsc", "kpsc-syllabus-sslc-lgs", "A_official_kpsc", "https://www.keralapsc.gov.in/", "Malayalam Language & Grammar Unit Syllabus", "Official KPSC syllabus grammar topics: Sandhi, Samasam, Vakya Shuddhi"),
            cit_doc("cit-ml-key91", "kpsc-qp-university-board-assistant-2026-091-2026-m", "A_official_kpsc", "https://www.keralapsc.gov.in/", "Q91–Q100 Malayalam Section", "Official KPSC 91/26-M Malayalam grammar benchmark questions"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-ml-1", "label": {"en": "Lopa Sandhi (ലോപസന്ധി)", "ml": "ലോപസന്ധി"}, "detail": {"en": "One sound drops on joining: തണുപ്പ് + ഉണ്ട് = തണുപ്പുണ്ട്", "ml": "തണുപ്പ് + ഉണ്ട് = തണുപ്പുണ്ട് (സംവൃതോകാരം ലോപിക്കുന്നു)"}, "citation_ids": ["cit-ml-kpsc"]},
            {"fact_id": "fact-ml-2", "label": {"en": "Agama Sandhi (ആഗമസന്ധി)", "ml": "ആഗമസന്ധി"}, "detail": {"en": "Glide y/v inserted between vowels: തിരു + ഓണം = തിരുവോണം", "ml": "തിരു + ഓണം = തിരുവോണം ('വ്' ആഗമിക്കുന്നു)"}, "citation_ids": ["cit-ml-kpsc"]},
            {"fact_id": "fact-ml-3", "label": {"en": "Dwitwa Sandhi (ദ്വിത്വസന്ധി)", "ml": "ദ്വിത്വസന്ധി"}, "detail": {"en": "Consonant doubles: കൺ + നീർ = കണ്ണീർ", "ml": "കൺ + നീർ = കണ്ണീർ"}, "citation_ids": ["cit-ml-kpsc"]},
            {"fact_id": "fact-ml-4", "label": {"en": "Dwandwa vs Dwigu", "ml": "ദ്വന്ദ്വൻ vs ദ്വിഗു സമാസം"}, "detail": {"en": "Dwandwa ('and'): രാമലക്ഷ്മണന്മാർ | Dwigu (number prefix): ത്രിലോകം", "ml": "ദ്വന്ദ്വൻ: രാമലക്ഷ്മണന്മാർ | ദ്വിഗു: നവരത്നങ്ങൾ"}, "citation_ids": ["cit-ml-kpsc"]},
            {"fact_id": "fact-ml-5", "label": {"en": "Pravruthi / Pravarthikkuka", "ml": "പ്രവൃത്തി - പ്രവർത്തിക്കുക"}, "detail": {"en": "Noun: പ്രവൃത്തി (deed) | Verb: പ്രവർത്തിക്കുക (to act)", "ml": "നാമം: പ്രവൃത്തി | ക്രിയ: പ്രവർത്തിക്കുക"}, "citation_ids": ["cit-ml-key91"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "4 Sandhi Types", "ml": "4 സന്ധികൾ (ലോ-ആ-ആ-ദ്വി)"}, "hook": {"en": "ലോ-ആ-ആ-ദ്വി: ലോപം (പോകുന്നു), ആഗമം (പുതുതായി വരുന്നു), ആദേശം (മാറി വരുന്നു), ദ്വിത്വം (ഇരട്ടിക്കുന്നു)", "ml": "ലോപം (കുറയൽ), ആഗമം (കൂടൽ), ആദേശം (പകരമാകൽ), ദ്വിത്വം (ഇരട്ടിക്കൽ)"}},
            {"target_concept": {"en": "7 Malayalam Vibhaktis", "ml": "ഏഴ് വിഭക്തികൾ"}, "hook": {"en": "നി-പ്ര-സ-ഉ-പ്ര-സം-ആ: നിർദ്ദേശിക, പ്രതിഗ്രാഹിക (എ), സംയോജിക (ഓടു), ഉദ്ദേശിക (ക്ക്/ന്), പ്രയോജിക (ആൽ), സംബന്ധിക (ന്റെ/ഉടെ), ആധാരിക (ഇൽ/കൽ)", "ml": "എ-ഓടു-ക്ക്-ആൽ-ന്റെ-ഇൽ (പ്രതിഗ്രാഹിക മുതൽ ആധാരിക വരെ)"}},
        ],
        "mcq_specs": [
            ("'തിരു + ഓണം = തിരുവോണം' എന്നത് ഏതു സന്ധിക്ക് ഉദാഹരണമാണ്?", "'തിരുവോണം' എന്നതിലെ സന്ധി ഏത്?", ("ലോപസന്ധി", "ലോപസന്ധി"), ("ആഗമസന്ധി", "ആഗമസന്ധി"), ("ആദേശസന്ധി", "ആദേശസന്ധി"), ("ദ്വിത്വസന്ധി", "ദ്വിത്വസന്ധി"), "B", "'തിരു + ഓണം' ചേരുമ്പോൾ 'വ്' എന്ന അക്ഷരം പുതുതായി ആഗമിക്കുന്നു.", "ഇടയിൽ 'വ്' ആഗമിക്കുന്നതിനാൽ ആഗമസന്ധി.", "cit-ml-kpsc"),
            ("'കൺ + നീർ = കണ്ണീർ' ഇതിൽ പ്രവർത്തിച്ച സന്ധി?", "'കണ്ണീർ' എന്ന പദത്തിലെ സന്ധി?", ("ദ്വിത്വസന്ധി", "ദ്വിത്വസന്ധി"), ("ലോപസന്ധി", "ലോപസന്ധി"), ("ആഗമസന്ധി", "ആഗമസന്ധി"), ("ആദേശസന്ധി", "ആദേശസന്ധി"), "A", "ണകാരം ഇരട്ടിക്കുന്നതിനാൽ ദ്വിത്വസന്ധി.", "'ൺ' ഇരട്ടിച്ചതിനാൽ ദ്വിത്വസന്ധി.", "cit-ml-kpsc"),
            ("താഴെ കൊടുത്തവയിൽ നാമം-ക്രിയ ശരിയായ ജോഡി ഏതാണ്?", "താഴെ പറയുന്നവയിൽ ശരിയായ ജോഡി കണ്ടെത്തുക:", ("പ്രവൃത്തി - പ്രവർത്തിക്കുക", "പ്രവൃത്തി - പ്രവർത്തിക്കുക"), ("പ്രവർത്തി - പ്രവൃത്തിക്കുക", "പ്രവർത്തി - പ്രവൃത്തിക്കുക"), ("പ്രവർത്തി - പ്രവർത്തിക്കുക", "പ്രവർത്തി - പ്രവർത്തിക്കുക"), ("പ്രവൃത്തി - പ്രവൃത്തിക്കുക", "പ്രവൃത്തി - പ്രവൃത്തിക്കുക"), "A", "പ്രവൃത്തി (നാമം) - പ്രവർത്തിക്കുക (ക്രിയ) ആണ് ശരിയായ രൂപം.", "പ്രവൃത്തി എന്നാൽ കർമ്മം; പ്രവർത്തിക്കുക എന്നാണ് ക്രിയാരൂപം.", "cit-ml-key91"),
            ("'രാമലക്ഷ്മണന്മാർ' എന്ന സമസ്തപദം ഏതു സമാസത്തിൽ പെടുന്നു?", "'രാമലക്ഷ്മണന്മാർ' ഏതു സമാസമാണ്?", ("തത്പുരുഷൻ", "തത്പുരുഷൻ"), ("ദ്വന്ദ്വ സമാസം", "ദ്വന്ദ്വ സമാസം"), ("ബഹുവ്രീഹി", "ബഹുവ്രീഹി"), ("ദ്വിഗു സമാസം", "ദ്വിഗു സമാസം"), "B", "രാമനും ലക്ഷ്മണനും എന്ന ഉഭയപദപ്രധാനമായ സമാസം.", "രണ്ടു പദങ്ങൾക്കും തുല്യപ്രാധാന്യമുള്ളതിനാൽ ദ്വന്ദ്വ സമാസം.", "cit-ml-kpsc"),
            ("താഴെ പറയുന്നവയിൽ ശരിയായ വിപരീതപദ ജോഡി അല്ലാത്തത് ഏത്?", "ശരിയല്ലാത്ത വിപരീതപദ ജോഡി തിരഞ്ഞെടുക്കുക:", ("ഐഹികം x പാരത്രികം", "ഐഹികം x പാരത്രികം"), ("ചഞ്ചലം x നിശ്ചലം", "ചഞ്ചലം x നിശ്ചലം"), ("വ്യയം x ദ്വയം", "വ്യയം x ദ്വയം"), ("ത്യാജ്യം x ഗ്രാഹ്യം", "ത്യാജ്യം x ഗ്രാഹ്യം"), "C", "വ്യയം (ചെലവ്) എന്നതിന്റെ വിപരീതം ആയം (വരവ്) ആണ്.", "'വ്യയം x ആയം' ആണ് ശരി; 'ദ്വയം' എന്നല്ല.", "cit-ml-key91"),
            ("'നവരത്നങ്ങൾ' എന്നത് ഏതു സമാസത്തിന് ഉദാഹരണമാണ്?", "'നവരത്നങ്ങൾ' എന്ന പദത്തിലെ സമാസം?", ("ദ്വിഗു സമാസം", "ദ്വിഗു സമാസം"), ("കർമ്മധാരയൻ", "കർമ്മധാരയൻ"), ("അവ്യയീഭാവൻ", "അവ്യയീഭാവൻ"), ("തത്പുരുഷൻ", "തത്പുരുഷൻ"), "A", "സംഖ്യാവാചകമായ മുൻപദമുള്ളതിനാൽ ദ്വിഗു സമാസം.", "ആദ്യപദം സംഖ്യയായതിനാൽ ദ്വിഗു സമാസം.", "cit-ml-kpsc"),
            ("'മരത്തിൽനിന്ന് ഇല വീണു' — ഇതിലെ വിഭക്തി ഏത്?", "'മരത്തിൽനിന്ന്' എന്നതിലെ വിഭക്തി ഏത്?", ("പ്രതിഗ്രാഹിക", "പ്രതിഗ്രാഹിക"), ("സംയോജിക", "സംയോജിക"), ("ആധാരിക", "ആധാരിക"), ("പ്രയോജിക", "പ്രയോജിക"), "C", "'ഇൽ' എന്ന പ്രത്യയം സ്ഥലസൂചകമായ ആധാരിക വിഭക്തിയാണ്.", "ആധാരിക വിഭക്തിപ്രത്യയമാണ് 'ഇൽ' (+ നിന്ന്).", "cit-ml-kpsc"),
            ("താഴെ കൊടുത്തവയിൽ ശരിയായ പദം തിരഞ്ഞെടുക്കുക:", "അക്ഷരശുദ്ധിയുള്ള പദം ഏതാണ്?", ("അദ്ധ്യാപകൻ", "അദ്ധ്യാപകൻ"), ("അധ്യാപകൻ", "അധ്യാപകൻ"), ("അധ്യാപകൺ", "അധ്യാപകൺ"), ("അദ്ധ്യാപകം", "അദ്ധ്യാപകം"), "B", "'അധ്യാപകൻ' എന്നതാണ് ആധുനിക മലയാളം അക്ഷരവിന്യാസ പ്രകാരം ശരി.", "യകാരത്തിന്റെ മുന്നിൽ ധകാരം ഇരട്ടിക്കാത്ത 'അധ്യാപകൻ' ആണ് ശരി.", "cit-ml-kpsc"),
            ("'ആകാശം നോക്കുക' എന്ന ശൈലിയുടെ അർത്ഥമെന്ത്?", "'ആകാശം നോക്കുക' എന്ന ശൈലി എന്താണ് സൂചിപ്പിക്കുന്നത്?", ("സന്തോഷിക്കുക", "സന്തോഷിക്കുക"), ("നിരാശപ്പെടുക / പ്രതീക്ഷയോടെ കാത്തിരിക്കുക", "നിരാശയോടെ അസാധ്യമായത് പ്രതീക്ഷിക്കുക"), ("യാത്ര പോകുക", "യാത്ര പോകുക"), ("ശ്രദ്ധിക്കുക", "ശ്രദ്ധിക്കുക"), "B", "നിരാശയോടെയോ നിരാലംബമായോ പ്രതീക്ഷിക്കുന്ന അവസ്ഥ.", "നിരാശയോടെ നിരാലംബമായി കാത്തിരിക്കുക എന്നർത്ഥം.", "cit-ml-key91"),
            ("മലയാളത്തിലെ ആകെ ചില്ലക്ഷരങ്ങൾ എത്ര?", "മലയാള ഭാഷയിൽ എത്ര ചില്ലക്ഷരങ്ങളുണ്ട്?", ("4", "4"), ("5", "5"), ("6", "6"), ("7", "7"), "B", "ൺ, ൻ, ർ, ൽ, ൾ എന്നീ 5 ശുദ്ധവ്യഞ്ജന ചില്ലുകൾ.", "ൺ, ൻ, ർ, ൽ, ൾ എന്നിവയാണ് 5 ചില്ലക്ഷരങ്ങൾ.", "cit-ml-kpsc"),
        ],
    },

    # 21. english-language
    {
        "lesson_id": "lesson-english-tenses-voice-grammar",
        "module_id": "english-language",
        "topic_id": "english-grammar-tenses-voice",
        "title": {
            "en": "English Grammar Essentials: Tenses, Concord, Inversion, Voice & Tags",
            "ml": "ഇംഗ്ലീഷ് വ്യാകരണം: ടെൻസ്, ആക്ടീവ്/പാസ്സീവ് വോയ്സ്, ക്വസ്റ്റ്യൻ ടാഗ്",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "'Scarcely / Hardly ... when' and 'No sooner ... than' require past perfect/simple past inversion (Wait: never use 'than' after Scarcely).",
                "'Neither of / Either of / Each of' + plural noun always takes a singular verb ('Neither of the two candidates was suitable').",
                "Past Perfect ('By the time we reached, the train had left') shows an action completed before another past action.",
                "Question tags reverse polarity: positive statement -> negative tag; 'Nobody/Everyone' takes 'they', 'Let us' takes 'shall we'.",
                "Passive voice shifts object to subject with auxiliary 'be' + past participle (V3) preserving original tense.",
            ],
            "ml": [
                "'Scarcely / Hardly' എന്നതിനൊപ്പം 'when'-ഉം 'No sooner' എന്നതിനൊപ്പം 'than'-ഉം ഉപയോഗിക്കുന്നു.",
                "'Neither of / Either of / Each of + plural noun' വന്നാൽ ഏകവചന ക്രിയ (singular verb — was/is) ആണ് ഉപയോഗിക്കേണ്ടത്.",
                "ഭൂതകാലത്തിലെ രണ്ട് പ്രവൃത്തികളിൽ ആദ്യം നടന്നതിന് Past Perfect (had + V3) ഉപയോഗിക്കണം.",
                "പോസിറ്റീവ് വാക്യത്തിന് നെഗറ്റീവ് ക്വസ്റ്റ്യൻ ടാഗും, 'Let us' വന്നാൽ 'shall we?' എന്നും ഉപയോഗിക്കുന്നു.",
                "പാസ്സീവ് വോയ്സിൽ കാലം മാറാതെ തന്നെ 'be + V3' രൂപം ഉപയോഗിക്കുന്നു.",
            ],
        },
        "citations": [
            cit_doc("cit-eng-key", "kpsc-qp-university-board-assistant-2026-091-2026-m", "A_official_kpsc", "https://www.keralapsc.gov.in/", "Q81–Q90 English Grammar Section", "KPSC 91/26-M official grammar test items (Scarcely/when, Neither of, Past Perfect)"),
            cit_doc("cit-eng-syl", "kpsc-syllabus-degree-prelims", "A_official_kpsc", "https://www.keralapsc.gov.in/", "English Grammar Syllabus Unit", "KPSC Official Syllabus — Types of Sentences, Tenses, Concord, Voice"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-eng-1", "label": {"en": "Correlative Pairs", "ml": "ജോഡി പദങ്ങൾ"}, "detail": {"en": "Hardly/Scarcely -> when | No sooner -> than | Lest -> should", "ml": "Hardly/Scarcely -> when | No sooner -> than"}, "citation_ids": ["cit-eng-key"]},
            {"fact_id": "fact-eng-2", "label": {"en": "Distributive Pronoun Concord", "ml": "ഏകവചന ക്രിയാ നിയമം"}, "detail": {"en": "Neither of / Each of / Everyone + plural noun + SINGULAR verb", "ml": "Neither of + ബഹുവചന നാമം -> ഏകവചന ക്രിയ (was/is)"}, "citation_ids": ["cit-eng-key"]},
            {"fact_id": "fact-eng-3", "label": {"en": "If-Clause Type 3", "ml": "കണ്ടീഷണൽ ക്ലോസ് (Type 3)"}, "detail": {"en": "If + Subject + had + V3, ... would have + V3", "ml": "If + had + V3 ... would have + V3"}, "citation_ids": ["cit-eng-syl"]},
            {"fact_id": "fact-eng-4", "label": {"en": "Question Tag Special Cases", "ml": "പ്രത്യേക ക്വസ്റ്റ്യൻ ടാഗുകൾ"}, "detail": {"en": "I am -> aren't I? | Little/Few/Seldom -> positive tag | Let's -> shall we?", "ml": "I am -> aren't I? | Let's -> shall we?"}, "citation_ids": ["cit-eng-syl"]},
            {"fact_id": "fact-eng-5", "label": {"en": "Past Before Past", "ml": "രണ്ട് ഭൂതകാല ക്രിയകൾ"}, "detail": {"en": "Earlier event uses Past Perfect (had + V3); later event Simple Past", "ml": "ആദ്യം നടന്ന പ്രവൃത്തിക്ക് had + V3 ഉപയോഗിക്കുന്നു"}, "citation_ids": ["cit-eng-key"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Scarcely vs No Sooner", "ml": "Scarcely / No sooner"}, "hook": {"en": "No SOONER ends in -er (comparative) -> takes THAN! Hardly/Scarcely -> WHEN!", "ml": "Sooner (-er) -> THAN | Hardly / Scarcely -> WHEN"}},
            {"target_concept": {"en": "Negative Words Tag", "ml": "നെഗറ്റീവ് പദങ്ങളുടെ ടാഗ്"}, "hook": {"en": "Seldom, Rarely, Hardly, Little, Few look positive but ARE NEGATIVE -> give POSITIVE tag", "ml": "Seldom, Hardly, Little, Few വന്നാൽ പോസിറ്റീവ് ടാഗ് നൽകുക"}},
        ],
        "mcq_specs": [
            ("Choose the grammatically correct sentence:", "വ്യാകരണപരമായി ശരിയായ വാക്യം തിരഞ്ഞെടുക്കുക:", ("Scarcely had I entered than the meeting began.", "Scarcely had I entered than the meeting began."), ("Scarcely had I entered when the meeting began.", "Scarcely had I entered when the meeting began."), ("Scarcely I had entered when the meeting began.", "Scarcely I had entered when the meeting began."), ("Scarcely had entered I when the meeting began.", "Scarcely had entered I when the meeting began."), "B", "Scarcely takes inversion ('had I') paired with 'when'.", "Scarcely-ക്ക് ശേഷം inversion ('had I')-ഉം 'when'-ഉം വരുന്നു.", "cit-eng-key"),
            ("Choose the grammatically correct sentence:", "ശരിയായ വാക്യം കണ്ടെത്തുക:", ("Neither of the two candidates were suitable.", "Neither of the two candidates were suitable."), ("Neither of the two candidates was suitable.", "Neither of the two candidates was suitable."), ("Neither of the two candidate was suitable.", "Neither of the two candidate was suitable."), ("Neither of the two candidates have been suitable.", "Neither of the two candidates have been suitable."), "B", "'Neither of + plural noun' always requires singular 'was'.", "'Neither of + plural noun' വരുമ്പോൾ ഏകവചന ക്രിയ 'was' ഉപയോഗിക്കണം.", "cit-eng-key"),
            ("Complete the sentence: By the time we reached the station, the train ____.", "ശരിയായ ടെൻസ് ഉപയോഗിച്ച് പൂരിപ്പിക്കുക: By the time we reached the station, the train ____.", ("left", "left"), ("has left", "has left"), ("had left", "had left"), ("was leaving", "was leaving"), "C", "Earlier past event uses Past Perfect ('had left').", "ആദ്യം നടന്ന പ്രവൃത്തിക്ക് Past Perfect (had left) ഉപയോഗിക്കുന്നു.", "cit-eng-key"),
            ("Add the correct question tag: 'Let us go for a walk, ____?'", "ശരിയായ ക്വസ്റ്റ്യൻ ടാഗ് ചേർക്കുക: 'Let us go for a walk, ____?'", ("won't we", "won't we"), ("shall we", "shall we"), ("aren't we", "aren't we"), ("do we", "do we"), "B", "Proposals starting with 'Let us / Let's' take 'shall we?'.", "'Let us' വന്നാൽ 'shall we' ആണ് ടാഗ്.", "cit-eng-syl"),
            ("Identify the correct passive voice: 'She wrote a letter.'", "'She wrote a letter' എന്നതിന്റെ ശരിയായ പാസ്സീവ് വോയ്സ്:", ("A letter is written by her.", "A letter is written by her."), ("A letter was written by her.", "A letter was written by her."), ("A letter has been written by her.", "A letter has been written by her."), ("A letter had written by her.", "A letter had written by her."), "B", "Simple past active converts to 'was/were + V3'.", "Simple past ആക്ടീവ് 'was + V3' ആകുന്നു.", "cit-eng-syl"),
            ("Choose the right tag: 'Few students attended the seminar, ____?'", "'Few students attended the seminar, ____?' ശരിയായ ടാഗ്:", ("didn't they", "didn't they"), ("did they", "did they"), ("don't they", "don't they"), ("were they", "were they"), "B", "'Few' (without 'a') is negative, so the tag is positive ('did they').", "'Few' നെഗറ്റീവ് അർത്ഥം നൽകുന്നതിനാൽ പോസിറ്റീവ് ടാഗ് ('did they') വരുന്നു.", "cit-eng-syl"),
            ("No sooner did the bell ring ____ the students rushed out.", "'No sooner did the bell ring ____ the students rushed out.' പൂരിപ്പിക്കുക:", ("when", "when"), ("than", "than"), ("then", "then"), ("while", "while"), "B", "No sooner always pairs with 'than'.", "No sooner-നൊപ്പം എപ്പോഴും 'than' ഉപയോഗിക്കുന്നു.", "cit-eng-key"),
            ("Walk carefully lest you ____ fall.", "'Walk carefully lest you ____ fall.' ശരിയായ പദം:", ("will", "will"), ("should", "should"), ("may", "may"), ("would not", "would not"), "B", "'Lest' pairs with 'should' (never use 'not' inside lest clause).", "'Lest'-ന് ശേഷം 'should' ഉപയോഗിക്കുന്നു.", "cit-eng-syl"),
            ("If he had studied hard, he ____ passed the exam.", "'If he had studied hard, he ____ passed the exam.'", ("will have", "will have"), ("would", "would"), ("would have", "would have"), ("had", "had"), "C", "Third conditional: had + V3 ... would have + V3.", "Type 3 conditional: would have + V3.", "cit-eng-syl"),
            ("What does the word 'UBIQUITOUS' most nearly mean?", "'UBIQUITOUS' എന്ന വാക്കിന് ഏറ്റവും അടുത്ത അർത്ഥം?", ("Rare", "Rare"), ("Omnipresent", "Omnipresent"), ("Temporary", "Temporary"), ("Invisible", "Invisible"), "B", "Ubiquitous means present everywhere at once (omnipresent).", "എല്ലായിടത്തും കാണപ്പെടുന്ന (Omnipresent) എന്നാണ് അർത്ഥം.", "cit-eng-key"),
        ],
    },

    # 22. mental-ability-reasoning
    {
        "lesson_id": "lesson-reasoning-coding-blood-direction",
        "module_id": "mental-ability-reasoning",
        "topic_id": "reasoning-coding-blood-direction",
        "title": {
            "en": "Mental Ability: Coding-Decoding, Blood Relations & Direction Sense",
            "ml": "മാനസിക ശേഷി: കോഡിംഗ്-ഡീകോഡിംഗ്, രക്തബന്ധങ്ങൾ, ദിശാനിർണ്ണയം",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "Alphabet EJOTY anchor positions (E=5, J=10, O=15, T=20, Y=25) speed up letter shifting and opposite-pair coding.",
                "Opposite letter pairs always sum to 27 (A=1 & Z=26 -> 27; B=2 & Y=25 -> 27).",
                "For Blood Relations, draw clear generation trees separating spouse (=), sibling (-), and parent-child (vertical) links.",
                "Right turn = +90 degrees clockwise; Left turn = -90 degrees anticlockwise (cancel equal L+R pairs before solving).",
                "Shortest displacement between orthogonal moves applies Pythagoras Theorem: hypotenuse = sqrt(x^2 + y^2).",
            ],
            "ml": [
                "ഇംഗ്ലീഷ് അക്ഷരങ്ങളുടെ സ്ഥാനം വേഗത്തിൽ കണ്ടെത്താൻ EJOTY (E=5, J=10, O=15, T=20, Y=25) ഉപയോഗിക്കാം.",
                "വിപരീത അക്ഷരജോഡികളുടെ (ഉദാ: A-Z, B-Y) സ്ഥാനസംഖ്യകളുടെ തുക എപ്പോഴും 27 ആയിരിക്കും.",
                "രക്തബന്ധ ചോദ്യങ്ങളിൽ തലമുറകൾ തിരിച്ചുള്ള കുടുംബവൃക്ഷം വരയ്ക്കുന്നത് പിഴവ് ഒഴിവാക്കും.",
                "വലത്തോട്ട് തിരിയുന്നത് 90° ഘടികാരദിശയിലും ഇടത്തോട്ട് തിരിയുന്നത് എതിർദിശയിലുമാണ്; തുല്യമായ ഇടത്-വലത് തിരിവുകൾ വെട്ടിക്കളയാം.",
                "നേർരേഖയിലുള്ള കുറഞ്ഞ ദൂരം കണ്ടെത്താൻ പൈതഗോറസ് സിദ്ധാന്തം sqrt(x^2 + y^2) ഉപയോഗിക്കുന്നു.",
            ],
        },
        "citations": [
            cit_doc("cit-rs-syl1", "kpsc-syllabus-degree-prelims", "A_official_kpsc", "https://www.keralapsc.gov.in/", "Simple Arithmetic & Mental Ability — Coding, Blood Relations, Directions", "Official KPSC syllabus Mental Ability topic listing"),
            cit_doc("cit-rs-syl2", "kpsc-syllabus-sslc-prelims-ldc", "A_official_kpsc", "https://www.keralapsc.gov.in/", "10th Preliminary Syllabus — Mental Ability", "Official KPSC SSLC Preliminary Mental Ability specification"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-rs-1", "label": {"en": "EJOTY Anchor Code", "ml": "EJOTY അക്ഷരസ്ഥാനം"}, "detail": {"en": "E(5), J(10), O(15), T(20), Y(25) + Opposite Pair Sum = 27", "ml": "E(5), J(10), O(15), T(20), Y(25); വിപരീത ജോഡികളുടെ തുക = 27"}, "citation_ids": ["cit-rs-syl1"]},
            {"fact_id": "fact-rs-2", "label": {"en": "Shadow Direction Rule", "ml": "നിഴൽ നിയമം"}, "detail": {"en": "Sunrise: shadow falls West | Sunset: shadow falls East", "ml": "സൂര്യോദയം: നിഴൽ പടിഞ്ഞാറ് | സൂര്യാസ്തമയം: നിഴൽ കിഴക്ക്"}, "citation_ids": ["cit-rs-syl2"]},
            {"fact_id": "fact-rs-3", "label": {"en": "Pythagorean Triples", "ml": "പൈതഗോറസ് ത്രയങ്ങൾ"}, "detail": {"en": "(3,4,5), (5,12,13), (8,15,17) save calculation time", "ml": "(3,4,5), (5,12,13), (8,15,17) വേഗത്തിൽ ഉത്തരം നൽകും"}, "citation_ids": ["cit-rs-syl2"]},
            {"fact_id": "fact-rs-4", "label": {"en": "Two Consecutive Turns", "ml": "തുടർച്ചയായ 2 വലത്/ഇടത്"}, "detail": {"en": "Two Rights (or two Lefts) reverse direction (180 degrees)", "ml": "തുടർച്ചയായി രണ്ട് വലത്തോട്ട് തിരിഞ്ഞാൽ എതിർദിശയിലാകും (180°)"}, "citation_ids": ["cit-rs-syl1"]},
            {"fact_id": "fact-rs-5", "label": {"en": "Blood Relation Generations", "ml": "രക്തബന്ധ തലമുറകൾ"}, "detail": {"en": "Maternal Uncle = Mother's brother; Sister-in-law = Spouse's sister / Brother's wife", "ml": "മാതുലൻ = അമ്മയുടെ സഹോദരൻ; നാത്തൂൻ/അളിയൻ ബന്ധങ്ങൾ"}, "citation_ids": ["cit-rs-syl1"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Letter Rank", "ml": "അക്ഷരസ്ഥാനം"}, "hook": {"en": "E-J-O-T-Y multiples of 5; reverse position = 27 - forward position", "ml": "EJOTY (5-ന്റെ ഗുണിതങ്ങൾ); വിപരീതം = 27 - മുന്നിൽ നിന്നുള്ള സ്ഥാനം"}},
            {"target_concept": {"en": "Morning Shadow", "ml": "രാവിലത്തെ നിഴൽ"}, "hook": {"en": "Sun in East -> shadow ALWAYS points West (facing North means shadow on your LEFT)", "ml": "രാവിലെ വടക്കോട്ട് നോക്കിയാൽ നിഴൽ ഇടതുവശത്തും തെക്കോട്ട് നോക്കിയാൽ വലതുവശത്തും"}},
        ],
        "mcq_specs": [
            ("If 'BOOK' is coded as 'CPPL', how is 'DESK' coded?", "'BOOK' എന്നത് 'CPPL' എന്ന് കോഡ് ചെയ്താൽ 'DESK' എങ്ങനെ എഴുതാം?", ("EFTL", "EFTL"), ("EFTM", "EFTM"), ("CDRJ", "CDRJ"), ("DFTL", "DFTL"), "A", "Each letter shifts +1 forward: D->E, E->F, S->T, K->L.", "ഓരോ അക്ഷരവും +1 മുന്നോട്ട്: EFTL.", "cit-rs-syl1"),
            ("Arun walks 3 km North, turns right and walks 4 km East. Shortest distance from start?", "അരുൺ 3 കി.മീ വടക്കോട്ടും പിന്നെ വലത്തോട്ട് തിരിഞ്ഞ് 4 കി.മീ കിഴക്കോട്ടും നടന്നാൽ തുടക്കത്തിൽ നിന്ന് എത്ര ദൂരം?", ("5 km", "5 കി.മീ"), ("6 km", "6 കി.മീ"), ("7 km", "7 കി.മീ"), ("4.5 km", "4.5 കി.മീ"), "A", "sqrt(3^2 + 4^2) = 5 km.", "sqrt(3^2 + 4^2) = 5 കി.മീ.", "cit-rs-syl2"),
            ("Pointing to a boy, Meera says, 'He is the son of my father's only daughter.' How is Meera related?", "ഒരു ആൺകുട്ടിയെ ചൂണ്ടി മീര പറഞ്ഞു: 'അവൻ എന്റെ അച്ഛന്റെ ഏക മകളുടെ മകനാണ്.' എങ്കിൽ മീര അവന്റെ ആര്?", ("Sister", "സഹോദരി"), ("Aunt", "അമ്മായി"), ("Mother", "അമ്മ"), ("Cousin", "കസിൻ"), "C", "Father's only daughter = Meera herself; so Meera is his mother.", "അച്ഛന്റെ ഏക മകൾ മീര തന്നെയാണ്; അതിനാൽ അമ്മ.", "cit-rs-syl1"),
            ("If the reverse code of A is Z, B is Y, what is the opposite letter of J?", "A യുടെ വിപരീതം Z ആയാൽ J യുടെ വിപരീത അക്ഷരം ഏത്?", ("P", "P"), ("Q", "Q"), ("R", "R"), ("O", "O"), "B", "J=10; 27 - 10 = 17 -> Q.", "J = 10; 27 - 10 = 17 -> Q.", "cit-rs-syl1"),
            ("Ravi faces West. He turns 90° clockwise and then 180° anticlockwise. Which direction now?", "രവി പടിഞ്ഞാറോട്ട് നോക്കി നിൽക്കുന്നു. 90° ഘടികാരദിശയിലും തുടർന്ന് 180° എതിർദിശയിലും തിരിഞ്ഞാൽ ഇപ്പോൾ ഏത് ദിശയിലായിരിക്കും?", ("North", "വടക്ക്"), ("South", "തെക്ക്"), ("East", "കിഴക്ക്"), ("West", "പടിഞ്ഞാറ്"), "B", "Net = 90° anticlockwise from West -> South.", "ആകെ 90° എതിർദിശ -> പടിഞ്ഞാറിൽ നിന്ന് തെക്കോട്ട്.", "cit-rs-syl2"),
            ("In the morning at 7 AM, two friends face each other. If Raj's shadow falls to his right, which way does Raj face?", "രാവിലെ 7 മണിക്ക് രാജിന്റെ നിഴൽ അവന്റെ വലതുവശത്ത് വീഴുന്നുവെങ്കിൽ രാജ് ഏത് ദിശയിലേക്കാണ് നോക്കുന്നത്?", ("North", "വടക്ക്"), ("South", "തെക്ക്"), ("East", "കിഴക്ക്"), ("West", "പടിഞ്ഞാറ്"), "B", "Morning shadow is West; West is right when facing South.", "രാവിലെ നിഴൽ പടിഞ്ഞാറ്; അത് വലത്താകാൻ തെക്കോട്ട് നോക്കണം.", "cit-rs-syl2"),
            ("If 'CAT' = 24 (3+1+20), what is 'DOG'?", "'CAT' = 24 ആയാൽ 'DOG' എത്ര?", ("26", "26"), ("28", "28"), ("30", "30"), ("25", "25"), "A", "D(4) + O(15) + G(7) = 26.", "D(4) + O(15) + G(7) = 26.", "cit-rs-syl1"),
            ("A man walks 10 m North, turns left, turns left again. Which direction is he facing?", "ഒരാൾ വടക്കോട്ട് നടന്ന് രണ്ട് തവണ ഇടത്തോട്ട് തിരിഞ്ഞാൽ ഏത് ദിശയിലേക്ക് തിരിഞ്ഞിരിക്കും?", ("North", "വടക്ക്"), ("South", "തെക്ക്"), ("East", "കിഴക്ക്"), ("West", "പടിഞ്ഞാറ്"), "B", "Two left turns (180°) reverse North to South.", "രണ്ട് തവണ ഇടത്തോട്ട് തിരിയുമ്പോൾ തെക്കോട്ടാകും.", "cit-rs-syl2"),
            ("A is the mother of B; C is the son of A; D is the brother of E; E is the daughter of B. Who is grandmother of D?", "A, B-യുടെ അമ്മയാണ്; D, E-യുടെ സഹോദരനും E, B-യുടെ മകളുമായാൽ D-യുടെ മുത്തശ്ശി ആര്?", ("A", "A"), ("B", "B"), ("C", "C"), ("E", "E"), "A", "A is B's mother, and D is B's child -> A is grandmother.", "B-യുടെ മകൻ D ആയതിനാൽ A ആണ് മുത്തശ്ശി.", "cit-rs-syl1"),
            ("Which letter lies exactly 15th in the English alphabet?", "ഇംഗ്ലീഷ് അക്ഷരമാലയിൽ 15-ാമത്തെ അക്ഷരം ഏത്?", ("N", "N"), ("O", "O"), ("P", "P"), ("M", "M"), "B", "E(5), J(10), O(15).", "EJOTY പ്രകാരം O ആണ് 15-ാം അക്ഷരം.", "cit-rs-syl1"),
        ],
    },

    # 23. current-affairs (time-sensitive expiry metadata!)
    {
        "lesson_id": "lesson-current-affairs-governance-awards-2026",
        "module_id": "current-affairs",
        "topic_id": "current-affairs-india-world-monthly",
        "title": {
            "en": "Current Affairs 2025–2026: National Appointments, Commissions & Awards",
            "ml": "ആനുകാലിക വിവരങ്ങൾ 2025–2026: പ്രധാന നിയമനങ്ങൾ, കമ്മീഷനുകൾ, പുരസ്കാരങ്ങൾ",
        },
        "estimated_read_minutes": 6,
        "expiry": {
            "is_time_sensitive": True,
            "review_after": "2027-03-06",
            "expires_at": "2027-06-04",
            "status": "fresh",
        },
        "must_know_summary": {
            "en": [
                "Current affairs facts are time-sensitive and automatically flagged for periodic review every 90–180 days.",
                "The 16th Finance Commission (constituted under Art 280) is chaired by Dr. Arvind Panagariya for the 2026–2031 award period.",
                "National Space Day (23 August) became an annual commemoration following Chandrayaan-3's historic 2023 lunar south-pole landing.",
                "Ezhuthachan Puraskaram is Kerala's highest literary honour instituted by the Government of Kerala in 1993.",
                "Always verify latest constitutional/cabinet officeholders against official PIB and Kerala I&PRD bulletins close to exam date.",
            ],
            "ml": [
                "ആനുകാലിക വിവരങ്ങൾ കാലബന്ധിതമായതിനാൽ ഓരോ 90–180 ദിവസത്തിലും ഔദ്യോഗിക രേഖകളുമായി ഒത്തുനോക്കി പുതുക്കേണ്ടതാണ്.",
                "2026–2031 കാലയളവിലേക്കുള്ള 16-ാം ധനകാര്യ കമ്മീഷൻ അധ്യക്ഷൻ ഡോ. അരവിന്ദ് പനഗരിയയാണ്.",
                "ചന്ദ്രയാൻ-3 വിജയത്തിന്റെ സ്മരണയ്ക്കായി ആഗസ്റ്റ് 23 ദേശീയ ബഹിരാകാശ ദിനമായി ആചരിക്കുന്നു.",
                "കേരള സർക്കാരിന്റെ പരമോന്നത സാഹിത്യ പുരസ്കാരമാണ് 1993-ൽ ആരംഭിച്ച എഴുത്തച്ഛൻ പുരസ്കാരം.",
                "പരീക്ഷയ്ക്ക് തൊട്ടുമുൻപ് PIB, കേരള I&PRD ബുള്ളറ്റിനുകളിലൂടെ പുതിയ പദവികൾ ഉറപ്പുവരുത്തുക.",
            ],
        },
        "citations": [
            cit_doc(
                "cit-ca-pib",
                "pib-official-releases",
                "E_central_govt",
                "https://pib.gov.in/",
                "Finance Commission & National Observances Notifications",
                "PIB official notifications on 16th Finance Commission & Space Day",
                expiry={"is_time_sensitive": True, "review_after": "2027-03-06", "expires_at": "2027-06-04", "status": "fresh"},
            ),
            cit_doc(
                "cit-ca-prd",
                "kerala-prd-handbook",
                "C_kerala_govt",
                "https://prd.kerala.gov.in/",
                "State Awards, KPSC & Governance Bulletins",
                "I&PRD Kerala official honours and state governance records",
                expiry={"is_time_sensitive": True, "review_after": "2027-03-06", "expires_at": "2027-06-04", "status": "fresh"},
            ),
        ],
        "key_facts_table": [
            {"fact_id": "fact-ca-1", "label": {"en": "16th Finance Commission Award Period", "ml": "16-ാം ധനകാര്യ കമ്മീഷൻ കാലയളവ്"}, "detail": {"en": "1 April 2026 to 31 March 2031 (Chair: Dr. Arvind Panagariya)", "ml": "2026 ഏപ്രിൽ 1 മുതൽ 2031 മാർച്ച് 31 വരെ (ചെയർമാൻ: ഡോ. അരവിന്ദ് പനഗരിയ)"}, "citation_ids": ["cit-ca-pib"], "is_time_sensitive": True},
            {"fact_id": "fact-ca-2", "label": {"en": "Pravasi Bharatiya Divas", "ml": "പ്രവാസി ഭാരതീയ ദിവസ്"}, "detail": {"en": "9 January every year (Gandhi's 1915 return)", "ml": "ജനുവരി 9 (1915-ലെ ഗാന്ധിജിയുടെ മടങ്ങിവരവ്)"}, "citation_ids": ["cit-ca-pib"]},
            {"fact_id": "fact-ca-3", "label": {"en": "Ezhuthachan Puraskaram First Recipient", "ml": "ആദ്യ എഴുത്തച്ഛൻ പുരസ്കാര ജേതാവ്"}, "detail": {"en": "Sooranad Kunjan Pillai (1993)", "ml": "ശൂരനാട് കുഞ്ഞൻപിള്ള (1993)"}, "citation_ids": ["cit-ca-prd"]},
            {"fact_id": "fact-ca-4", "label": {"en": "Jnanpith Awardees from Kerala (6)", "ml": "മലയാളത്തിലെ ജ്ഞാനപീഠം ജേതാക്കൾ (6)"}, "detail": {"en": "G. Sankara Kurup, S.K. Pottekkatt, Thakazhi, M.T., O.N.V., Akkitham", "ml": "ജി. ശങ്കരക്കുറുപ്പ്, എസ്.കെ. പൊറ്റെക്കാട്ട്, തകഴി, എം.ടി., ഒ.എൻ.വി., അക്കിത്തം"}, "citation_ids": ["cit-ca-prd"]},
            {"fact_id": "fact-ca-5", "label": {"en": "Verification Policy", "ml": "വിവര പരിശോധനാ നയം"}, "detail": {"en": "Review current appointments via PIB / KPSC Bulletin prior to exam", "ml": "ഓരോ 90 ദിവസത്തിലും ആനുകാലിക വിവരങ്ങൾ പുതുക്കുക"}, "citation_ids": ["cit-ca-pib"], "is_time_sensitive": True},
        ],
        "mnemonics": [
            {"target_concept": {"en": "6 Malayalam Jnanpith Winners", "ml": "6 മലയാളം ജ്ഞാനപീഠം ജേതാക്കൾ"}, "hook": {"en": "G -> SK -> Thakazhi -> MT -> ONV -> Akkitham", "ml": "ജി -> പൊറ്റെക്കാട്ട് -> തകഴി -> എം.ടി -> ഒ.എൻ.വി -> അക്കിത്തം"}},
            {"target_concept": {"en": "Finance Comm Chairs 14–16", "ml": "14, 15, 16 ധനകാര്യ കമ്മീഷൻ അധ്യക്ഷന്മാർ"}, "hook": {"en": "14 Y.V. Reddy -> 15 N.K. Singh -> 16 Arvind Panagariya", "ml": "14 വൈ.വി. റെഡ്ഡി -> 15 എൻ.കെ. സിംഗ് -> 16 അരവിന്ദ് പനഗരിയ"}},
        ],
        "mcq_specs": [
            ("Who was appointed Chairman of the 16th Finance Commission (2026–2031 period)?", "16-ാം ധനകാര്യ കമ്മീഷൻ ചെയർമാനായി നിയമിതനായതാര്?", ("N.K. Singh", "എൻ.കെ. സിംഗ്"), ("Arvind Panagariya", "അരവിന്ദ് പനഗരിയ"), ("Raghuram Rajan", "രഘുറാം രാജൻ"), ("Urjit Patel", "ഉർജിത് പട്ടേൽ"), "B", "Dr. Arvind Panagariya heads the 16th Finance Commission.", "ഡോ. അരവിന്ദ് പനഗരിയയാണ് 16-ാം ധനകാര്യ കമ്മീഷൻ അധ്യക്ഷൻ.", "cit-ca-pib"),
            ("Who won the very first Jnanpith Award in India (1965)?", "1965-ൽ ഇന്ത്യയിലെ പ്രഥമ ജ്ഞാനപീഠം പുരസ്കാരം നേടിയതാര്?", ("Thakazhi", "തകഴി"), ("G. Sankara Kurup", "ജി. ശങ്കരക്കുറുപ്പ്"), ("O.N.V. Kurup", "ഒ.എൻ.വി. കുറുപ്പ്"), ("Kuvempu", "കുവെമ്പു"), "B", "G. Sankara Kurup won for Odakkuzhal in 1965.", "'ഓടക്കുഴൽ' എന്ന കൃതിക്കാണ് ജി. ശങ്കരക്കുറുപ്പിന് ആദ്യ ജ്ഞാനപീഠം ലഭിച്ചത്.", "cit-ca-prd"),
            ("Who received the first Ezhuthachan Puraskaram in 1993?", "1993-ൽ ആദ്യ എഴുത്തച്ഛൻ പുരസ്കാരം ലഭിച്ചതാര്?", ("Vaikom Muhammad Basheer", "വൈക്കം മുഹമ്മദ് ബഷീർ"), ("Sooranad Kunjan Pillai", "ശൂരനാട് കുഞ്ഞൻപിള്ള"), ("Balamani Amma", "ബാലാമണിയമ്മ"), ("Kovilan", "കോവിലൻ"), "B", "Sooranad Kunjan Pillai was the inaugural recipient.", "ശൂരനാട് കുഞ്ഞൻപിള്ളയ്ക്കാണ് ആദ്യ എഴുത്തച്ഛൻ പുരസ്കാരം ലഭിച്ചത്.", "cit-ca-prd"),
            ("Which date is National Voters' Day in India (marking Election Commission foundation)?", "ദേശീയ സമ്മതിദായക ദിനമായി ആചരിക്കുന്നത് എന്ന്?", ("25 January", "ജനുവരി 25"), ("26 January", "ജനുവരി 26"), ("15 August", "ആഗസ്റ്റ് 15"), ("2 October", "ഒക്ടോബർ 2"), "A", "ECI was founded on 25 January 1950.", "1950 ജനുവരി 25-ന് തിരഞ്ഞെടുപ്പ് കമ്മീഷൻ സ്ഥാപിതമായതിന്റെ ഓർമ്മയ്ക്കായി ജനുവരി 25.", "cit-ca-pib"),
            ("Which Malayalam writer was the 6th Jnanpith laureate from Kerala?", "കേരളത്തിൽ നിന്ന് ജ്ഞാനപീഠം നേടിയ ആറാമത്തെ സാഹിത്യകാരൻ?", ("M.T. Vasudevan Nair", "എം.ടി. വാസുദേവൻ നായർ"), ("Akkitham Achuthan Namboothiri", "അക്കിത്തം അച്യുതൻ നമ്പൂതിരി"), ("Sugathakumari", "സുഗതകുമാരി"), ("C. Radhakrishnan", "സി. രാധാകൃഷ്ണൻ"), "B", "Akkitham received the 55th Jnanpith Award (2019).", "അക്കിത്തം അച്യുതൻ നമ്പൂതിരിയാണ് ആറാമത്തെ മലയാളം ജ്ഞാനപീഠം ജേതാവ്.", "cit-ca-prd"),
            ("Who won the first Vallathol Award (1991) or Odakkuzhal Award? Wait: which work earned M.T. his Jnanpith?", "കേരള സർക്കാരിന്റെ പരമോന്നത സാഹിത്യ പുരസ്കാരം ഏതാണ്?", ("Vallathol Award", "വള്ളത്തോൾ പുരസ്കാരം"), ("Ezhuthachan Puraskaram", "എഴുത്തച്ഛൻ പുരസ്കാരം"), ("Vayalar Award", "വയലാർ പുരസ്കാരം"), ("Asan Prize", "ആശാൻ പ്രൈസ്"), "B", "Ezhuthachan Puraskaram is Kerala Government's apex literary honour.", "എഴുത്തച്ഛൻ പുരസ്കാരമാണ് കേരള സർക്കാരിന്റെ പരമോന്നത സാഹിത്യ ബഹുമതി.", "cit-ca-prd"),
            ("Which ministry hosts the official Press Information Bureau (PIB)?", "പ്രസ് ഇൻഫർമേഷൻ ബ്യൂറോ (PIB) ഏതു കേന്ദ്ര മന്ത്രാലയത്തിന് കീഴിലാണ്?", ("Home Affairs", "ആഭ്യന്തര മന്ത്രാലയം"), ("Information and Broadcasting", "വാർത്താവിതരണ പ്രക്ഷേപണ മന്ത്രാലയം"), ("Electronics & IT", "ഐ.ടി മന്ത്രാലയം"), ("Culture", "സാംസ്കാരിക മന്ത്രാലയം"), "B", "PIB functions under Ministry of Information & Broadcasting.", "വാർത്താവിതരണ പ്രക്ഷേപണ മന്ത്രാലയത്തിന് കീഴിലാണ് PIB.", "cit-ca-pib"),
            ("From which date does the 16th Finance Commission's 5-year recommendation period start?", "16-ാം ധനകാര്യ കമ്മീഷന്റെ അഞ്ചു വർഷത്തെ ശുപാർശ കാലാവധി ആരംഭിക്കുന്നത് എന്ന്?", ("1 April 2025", "2025 ഏപ്രിൽ 1"), ("1 April 2026", "2026 ഏപ്രിൽ 1"), ("1 January 2026", "2026 ജനുവരി 1"), ("1 July 2026", "2026 ജൂലൈ 1"), "B", "Covers 1 April 2026 through 31 March 2031.", "2026 ഏപ്രിൽ 1 മുതൽ 2031 മാർച്ച് 31 വരെയാണ് കാലയളവ്.", "cit-ca-pib"),
            ("When is Kerala Formation Day (Kerala Piravi) celebrated?", "കേരളപ്പിറവി ദിനമായി ആചരിക്കുന്നത് എന്ന്?", ("1 November", "നവംബർ 1"), ("12 November", "നവംബർ 12"), ("15 August", "ആഗസ്റ്റ് 15"), ("26 January", "ജനുവരി 26"), "A", "Kerala state was formed on 1 November 1956.", "1956 നവംബർ 1-നാണ് ഐക്യകേരളം രൂപീകൃതമായത്.", "cit-ca-prd"),
            ("National Youth Day on 12 January marks the birth anniversary of:", "ജനുവരി 12 ദേശീയ യുവജന ദിനമായി ആചരിക്കുന്നത് ആരുടെ ജന്മദിനമാണ്?", ("Subhas Chandra Bose", "സുഭാഷ് ചന്ദ്രബോസ്"), ("Swami Vivekananda", "സ്വാമി വിവേകാനന്ദൻ"), ("Bhagat Singh", "ഭഗത് സിംഗ്"), ("A.P.J. Abdul Kalam", "എ.പി.ജെ. അബ്ദുൾ കലാം"), "B", "Swami Vivekananda's birthday (12 Jan) is National Youth Day.", "സ്വാമി വിവേകാനന്ദന്റെ ജന്മദിനമാണ് ദേശീയ യുവജന ദിനം.", "cit-ca-pib"),
        ],
    },

    # 24. teaching-pedagogy
    {
        "lesson_id": "lesson-teaching-rte-inclusive-pedagogy",
        "module_id": "teaching-pedagogy",
        "topic_id": "teaching-inclusive-education-policies",
        "title": {
            "en": "Inclusive Education, RTE Act 2009 & Child-Centred Pedagogy",
            "ml": "ഉൾച്ചേർന്ന വിദ്യാഭ്യാസം, വിദ്യാഭ്യാസ അവകാശ നിയമം (RTE 2009), ശിശുകേന്ദ്രീകൃത ബോധനശാസ്ത്രം",
        },
        "estimated_read_minutes": 6,
        "must_know_summary": {
            "en": [
                "RTE Act 2009 (effective 1 April 2010) enforces Article 21A granting free and compulsory elementary education for ages 6–14.",
                "Teacher-Pupil Ratios under RTE: 1:30 for Primary (Classes I–V) and 1:35 for Upper Primary (Classes VI–VIII).",
                "NCF 2005 advocates Constructivist learning, reducing rote memorization and connecting knowledge to life outside school.",
                "Jean Piaget formulated 4 stages of cognitive development: Sensorimotor, Pre-operational, Concrete Operational, Formal Operational.",
                "Lev Vygotsky emphasized Zone of Proximal Development (ZPD) and Scaffolding through social interaction.",
            ],
            "ml": [
                "ആർട്ടിക്കിൾ 21A നടപ്പാക്കുന്ന വിദ്യാഭ്യാസ അവകാശ നിയമം (RTE Act 2009) 2010 ഏപ്രിൽ 1-ന് പ്രാബല്യത്തിൽ വന്നു (6–14 വയസ്സ്).",
                "RTE പ്രകാരമുള്ള അധ്യാപക-വിദ്യാർത്ഥി അനുപാതം: എൽ.പി (I–V) 1:30, യു.പി (VI–VIII) 1:35.",
                "2005-ലെ ദേശീയ പാഠ്യപദ്ധതി ചട്ടക്കൂട് (NCF 2005) ജ്ഞാനനിർമ്മിതിവാദം (Constructivism) ഉയർത്തിപ്പിടിക്കുന്നു.",
                "ജീൻ പിയാഷെയുടെ 4 ബുദ്ധിവികാസ ഘട്ടങ്ങൾ: ഇന്ദ്രിയചാലക, പ്രാഗ്-മനോവ്യാപാര, മൂർത്ത, അമൂർത്ത ഘട്ടങ്ങൾ.",
                "സോൺ ഓഫ് പ്രോക്സിമൽ ഡെവലപ്മെന്റ് (ZPD), സ്കാഫോൾഡിംഗ് എന്നിവ ലെവ് വൈഗോട്സ്കിയുടെ സംഭാവനകളാണ്.",
            ],
        },
        "citations": [
            cit_doc("cit-ped-rte", "indiacode-rte-act-2009", "D_statute", "https://www.indiacode.nic.in/", "Sections 3, 12, 19, 25 & Schedule Norms of RTE Act 2009", "Right of Children to Free and Compulsory Education Act 2009 norms", is_statute=True),
            cit_doc("cit-ped-syl", "kpsc-syllabus-lp-up-school-teacher", "A_official_kpsc", "https://www.keralapsc.gov.in/", "LPSA / UPSA Official Pedagogy Syllabus", "KPSC LP/UP Teacher Educational Psychology & NCF Syllabus"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-ped-1", "label": {"en": "RTE Act Enforcement", "ml": "RTE നിയമം പ്രാബല്യത്തിൽ വന്നത്"}, "detail": {"en": "1 April 2010 across India", "ml": "2010 ഏപ്രിൽ 1"}, "citation_ids": ["cit-ped-rte"]},
            {"fact_id": "fact-ped-2", "label": {"en": "Primary / UP Working Days", "ml": "അധ്യയന ദിവസങ്ങൾ (RTE)"}, "detail": {"en": "Minimum 200 working days (800 hrs) LP; 220 days (1000 hrs) UP", "ml": "എൽ.പി: 200 ദിവസം (800 മണിക്കൂർ); യു.പി: 220 ദിവസം (1000 മണിക്കൂർ)"}, "citation_ids": ["cit-ped-rte"]},
            {"fact_id": "fact-ped-3", "label": {"en": "25% Disadvantaged Quota", "ml": "25% സൗജന്യ പ്രവേശന സംവരണം"}, "detail": {"en": "Section 12(1)(c) reserves 25% seats in unaided private schools at entry level", "ml": "സെക്ഷൻ 12(1)(c) പ്രകാരം സ്വകാര്യ സ്കൂളുകളിൽ 25% സീറ്റുകൾ"}, "citation_ids": ["cit-ped-rte"]},
            {"fact_id": "fact-ped-4", "label": {"en": "Piaget & Vygotsky Core", "ml": "പിയാഷെയും വൈഗോട്സ്കിയും"}, "detail": {"en": "Piaget: Cognitive stages | Vygotsky: Socio-cultural ZPD & Scaffolding", "ml": "പിയാഷെ: വൈജ്ഞാനിക വികാസ ഘട്ടങ്ങൾ | വൈഗോട്സ്കി: ZPD"}, "citation_ids": ["cit-ped-syl"]},
            {"fact_id": "fact-ped-5", "label": {"en": "NEP 2020 Curricular Structure", "ml": "ദേശീയ വിദ്യാഭ്യാസ നയം 2020 ഘടന"}, "detail": {"en": "5+3+3+4 framework (Foundational, Preparatory, Middle, Secondary)", "ml": "5+3+3+4 ഘടന"}, "citation_ids": ["cit-ped-syl"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Piaget's 4 Stages", "ml": "പിയാഷെയുടെ 4 ഘട്ടങ്ങൾ"}, "hook": {"en": "Some People Can Fly: Sensorimotor (0-2) -> Pre-operational (2-7) -> Concrete (7-11) -> Formal (11+)", "ml": "ഇ-പ്രാ-മൂ-അ: ഇന്ദ്രിയചാലക -> പ്രാഗ്-മനോവ്യാപാര -> മൂർത്ത -> അമൂർത്ത"}},
            {"target_concept": {"en": "RTE Days & Ratios", "ml": "RTE ദിനങ്ങളും അനുപാതവും"}, "hook": {"en": "Primary: 200 days / 800h / 1:30 | UP: 220 days / 1000h / 1:35", "ml": "എൽ.പി (200/800/1:30) | യു.പി (220/1000/1:35)"}},
        ],
        "mcq_specs": [
            ("On which date did the Right to Education (RTE) Act 2009 come into force?", "വിദ്യാഭ്യാസ അവകാശ നിയമം (RTE 2009) പ്രാബല്യത്തിൽ വന്ന തീയതി?", ("1 April 2009", "2009 ഏപ്രിൽ 1"), ("1 April 2010", "2010 ഏപ്രിൽ 1"), ("26 August 2009", "2009 ആഗസ്റ്റ് 26"), ("1 June 2010", "2010 ജൂൺ 1"), "B", "Enforced across India on 1 April 2010.", "2010 ഏപ്രിൽ 1-നാണ് RTE നിയമം പ്രാബല്യത്തിൽ വന്നത്.", "cit-ped-rte"),
            ("What is the prescribed Pupil-Teacher Ratio for Lower Primary (Classes I–V) under RTE?", "RTE നിയമപ്രകാരം എൽ.പി (I–V) തലത്തിലെ അധ്യാപക-വിദ്യാർത്ഥി അനുപാതം എത്ര?", ("1:25", "1:25"), ("1:30", "1:30"), ("1:35", "1:35"), ("1:40", "1:40"), "B", "1:30 for Classes I–V and 1:35 for Classes VI–VIII.", "എൽ.പി തലത്തിൽ 1:30-ഉം യു.പി തലത്തിൽ 1:35-ഉം ആണ് അനുപാതം.", "cit-ped-rte"),
            ("Who introduced the concepts 'Zone of Proximal Development (ZPD)' and Scaffolding?", "ZPD, സ്കാഫോൾഡിംഗ് എന്നീ ആശയങ്ങൾ അവതരിപ്പിച്ച മനഃശാസ്ത്രജ്ഞൻ?", ("Jean Piaget", "ജീൻ പിയാഷെ"), ("Lev Vygotsky", "ലെവ് വൈഗോട്സ്കി"), ("B.F. Skinner", "ബി.എഫ്. സ്കിന്നർ"), ("Jerome Bruner", "ജെറോം ബ്രൂണർ"), "B", "Lev Vygotsky developed socio-cultural learning and ZPD.", "ലെവ് വൈഗോട്സ്കിയാണ് ZPD ആശയം മുന്നോട്ടുവച്ചത്.", "cit-ped-syl"),
            ("Under RTE Act, minimum working days for Upper Primary classes (VI–VIII) per year is:", "യു.പി വിഭാഗത്തിന് (VI–VIII) ഒരു അധ്യയന വർഷത്തിൽ വേണ്ട കുറഞ്ഞ പ്രവൃത്തിദിനങ്ങൾ?", ("180", "180"), ("200", "200"), ("220", "220"), ("240", "240"), "C", "220 working days (1,000 instructional hours) for UP.", "യു.പി ക്ലാസ്സുകൾക്ക് കുറഞ്ഞത് 220 പ്രവൃത്തിദിനങ്ങൾ വേണം.", "cit-ped-rte"),
            ("Which National Policy introduced the 5+3+3+4 curricular structure?", "5+3+3+4 പാഠ്യപദ്ധതി ഘടന അവതരിപ്പിച്ച വിദ്യാഭ്യാസ നയം ഏത്?", ("NPE 1986", "NPE 1986"), ("NCF 2005", "NCF 2005"), ("NEP 2020", "ദേശീയ വിദ്യാഭ്യാസ നയം 2020"), ("Kothari Commission", "കോത്താരി കമ്മീഷൻ"), "C", "NEP 2020 replaced the 10+2 model with 5+3+3+4.", "NEP 2020 ആണ് 5+3+3+4 ഘടന കൊണ്ടുവന്നത്.", "cit-ped-syl"),
            ("According to Piaget, object permanence develops during which stage?", "പിയാഷെയുടെ ഏതു ഘട്ടത്തിലാണ് 'വസ്തുസ്ഥിരത' (Object permanence) വികസിക്കുന്നത്?", ("Sensorimotor stage", "ഇന്ദ്രിയചാലക ഘട്ടം"), ("Pre-operational stage", "പ്രാഗ്-മനോവ്യാപാര ഘട്ടം"), ("Concrete operational", "മൂർത്ത ഘട്ടം"), ("Formal operational", "അമൂർത്ത ഘട്ടം"), "A", "Object permanence emerges during the Sensorimotor stage (0–2 years).", "ഇന്ദ്രിയചാലക ഘട്ടത്തിൽ (0–2 വയസ്സ്) വസ്തുസ്ഥിരത രൂപപ്പെടുന്നു.", "cit-ped-syl"),
            ("What percentage of entry-level seats must private unaided schools reserve under Section 12(1)(c) RTE?", "സ്വകാര്യ അൺഎയ്ഡഡ് സ്കൂളുകളിൽ RTE സെക്ഷൻ 12(1)(c) പ്രകാരം സംവരണം ചെയ്യേണ്ട സീറ്റുകൾ?", ("15%", "15%"), ("20%", "20%"), ("25%", "25%"), ("50%", "50%"), "C", "25% seats are reserved for disadvantaged and weaker sections.", "25% സീറ്റുകൾ സാമ്പത്തികമായി പിന്നാക്കം നിൽക്കുന്നവർക്കായി മാറ്റിവയ്ക്കണം.", "cit-ped-rte"),
            ("Inclusive Education principally stands for:", "ഉൾച്ചേർന്ന വിദ്യാഭ്യാസം (Inclusive Education) എന്നതുകൊണ്ട് അർത്ഥമാക്കുന്നത്:", ("Separate schools for differently-abled", "ഭിന്നശേഷിക്കാർക്ക് പ്രത്യേക സ്കൂളുകൾ"), ("Integrating all learners regardless of ability in the same classroom", "എല്ലാ കുട്ടികളെയും ഒരേ ക്ലാസ്സ്മുറിയിൽ ഒരുമിച്ച് പഠിപ്പിക്കൽ"), ("Only gifted learners", "പ്രതിഭകൾക്ക് മാത്രം"), ("Home schooling only", "ഗൃഹപഠനം മാത്രം"), "B", "Educating all children together with tailored support.", "ഭിന്നശേഷിക്കാരായ കുട്ടികളെ ഉൾപ്പെടെ പൊതുക്ലാസ്സുകളിൽ ഒരുമിച്ച് പഠിപ്പിക്കുന്ന രീതിയാണിത്.", "cit-ped-syl"),
            ("Who is regarded as the pioneer of Multiple Intelligences theory (1983)?", "ബഹുമുഖ ബുദ്ധി സിദ്ധാന്തം (Multiple Intelligences) ആവിഷ്കരിച്ചതാര്?", ("Charles Spearman", "ചാൾസ് സ്പിയർമാൻ"), ("Howard Gardner", "ഹോവാർഡ് ഗാർഡ്നർ"), ("Alfred Binet", "ആൽഫ്രഡ് ബിനെ"), ("B.S. Bloom", "ബി.എസ്. ബ്ലൂം"), "B", "Howard Gardner proposed multiple distinct intelligences.", "ഹോവാർഡ് ഗാർഡ്നറാണ് ബഹുമുഖ ബുദ്ധി സിദ്ധാന്തത്തിന്റെ ഉപജ്ഞാതാവ്.", "cit-ped-syl"),
            ("What does CCE stand for in student assessment?", "വിലയിരുത്തൽ പ്രക്രിയയിലെ CCE എന്നതിന്റെ പൂർണ്ണരൂപം?", ("Central Curriculum Evaluation", "Central Curriculum Evaluation"), ("Continuous and Comprehensive Evaluation", "നിരന്തരവും സമഗ്രവുമായ മൂല്യനിർണ്ണയം"), ("Child Centred Exam", "Child Centred Exam"), ("Cumulative Class Exam", "Cumulative Class Exam"), "B", "Continuous and Comprehensive Evaluation under RTE & NCF.", "Continuous and Comprehensive Evaluation (നിരന്തരവും സമഗ്രവുമായ മൂല്യനിർണ്ണയം).", "cit-ped-rte"),
        ],
    },

    # 25. technical-optional
    {
        "lesson_id": "lesson-technical-optional-kpsc-roadmap",
        "module_id": "technical-optional",
        "topic_id": "technical-optional-index-overview",
        "title": {
            "en": "Layer 3 Technical, Civil & Departmental KPSC Syllabus Architecture",
            "ml": "ലെയർ 3: ടെക്നിക്കൽ, സിവിൽ എഞ്ചിനീയറിംഗ് & ഡിപ്പാർട്ട്‌മെന്റൽ പി.എസ്.സി പരീക്ഷാ ഘടന",
        },
        "estimated_read_minutes": 5,
        "must_know_summary": {
            "en": [
                "KPSC Self-Study isolates exam-specific technical/departmental content in Layer 3 while sharing Layer 1 GK modules.",
                "Technical posts (e.g., Overseer Grade III / Draftsman Civil) combine trade-specific core modules with standard GK/Renaissance.",
                "Departmental Tests evaluate service rules (KSR Part I–III), Kerala Treasury Code (KTC), and Kerala Financial Code (KFC).",
                "Zero-silo reuse prevents rewriting Constitution, Kerala Renaissance, or Maths across technical exams.",
                "Scoring schemes (negative marking & cancelled-question rule) always come from the active ExamConfig verified against KPSC PDFs.",
            ],
            "ml": [
                "ലെയർ 3-ൽ സാങ്കേതിക-വകുപ്പുതല വിഷയങ്ങൾ വേറിട്ടു സൂക്ഷിക്കുമ്പോൾ പൊതുവിഷയങ്ങൾ ലെയർ 1-ൽ നിന്ന് പങ്കിടുന്നു.",
                "ഓവർസീയർ ഗ്രേഡ് III പോലുള്ള ടെക്നിക്കൽ തസ്തികകളിൽ സാങ്കേതിക വിഷയങ്ങൾക്കൊപ്പം പൊതുവിജ്ഞാനവും ഉൾപ്പെടുന്നു.",
                "ഡിപ്പാർട്ട്‌മെന്റൽ ടെസ്റ്റുകൾ KSR, കേരള ട്രഷറി കോഡ് (KTC), ഫിനാൻഷ്യൽ കോഡ് (KFC) എന്നിവ പരിശോധിക്കുന്നു.",
                "ഭരണഘടന, കേരള നവോത്ഥാനം, ഗണിതം എന്നിവ എല്ലാ പരീക്ഷകളിലും പൊതുവായി പുനരുപയോഗിക്കുന്നു.",
                "നെഗറ്റീവ് മാർക്കും റദ്ദാക്കിയ ചോദ്യങ്ങളുടെ നയവും ഔദ്യോഗിക KPSC വിജ്ഞാപന പ്രകാരം മാത്രമേ നിശ്ചയിക്കൂ.",
            ],
        },
        "citations": [
            cit_doc("cit-tech-over", "kpsc-syllabus-technical-overseer-civil", "A_official_kpsc", "https://www.keralapsc.gov.in/", "Overseer Grade III / Draftsman Civil Official Syllabus", "Official KPSC technical engineering syllabus PDF"),
            cit_doc("cit-tech-port", "kpsc-official-portal", "A_official_kpsc", "https://www.keralapsc.gov.in/", "KPSC Departmental Test Notification Rules", "Official KPSC portal departmental exam overview"),
        ],
        "key_facts_table": [
            {"fact_id": "fact-tech-1", "label": {"en": "3-Layer Content Rule", "ml": "ത്രിതല ഉള്ളടക്ക ഘടന"}, "detail": {"en": "L1 Shared Modules + L2 Exam Configs + L3 Technical/Optional", "ml": "L1 പൊതുവിഷയങ്ങൾ + L2 പരീക്ഷാ കോൺഫിഗ് + L3 സാങ്കേതിക വിഷയങ്ങൾ"}, "citation_ids": ["cit-tech-over"]},
            {"fact_id": "fact-tech-2", "label": {"en": "Departmental Core Codes", "ml": "പ്രധാന വകുപ്പുതല കോഡുകൾ"}, "detail": {"en": "KSR (Service Rules), KFC (Financial Code), KTC (Treasury Code)", "ml": "KSR, KFC, KTC"}, "citation_ids": ["cit-tech-port"]},
            {"fact_id": "fact-tech-3", "label": {"en": "Civil Trade Units", "ml": "സിവിൽ എഞ്ചിനീയറിംഗ് യൂണിറ്റുകൾ"}, "detail": {"en": "Building Materials, Surveying & Levelling, Estimating, Hydraulics", "ml": "ബിൽഡിംഗ് മെറ്റീരിയൽസ്, സർവേയിംഗ്, എസ്റ്റിമേറ്റിംഗ്"}, "citation_ids": ["cit-tech-over"]},
            {"fact_id": "fact-tech-4", "label": {"en": "Chain Surveying Standard", "ml": "മെട്രിക് ചെയിൻ നീളം"}, "detail": {"en": "20 m (100 links) and 30 m (150 links) metric chains (20 cm/link)", "ml": "20 മീ (100 ലിങ്കുകൾ), 30 മീ (150 ലിങ്കുകൾ)"}, "citation_ids": ["cit-tech-over"]},
            {"fact_id": "fact-tech-5", "label": {"en": "Official Syllabus Dependency", "ml": "ഔദ്യോഗിക സിലബസ് നിർബന്ധം"}, "detail": {"en": "Departmental exams stay pending until verified KPSC syllabus PDF is ingested", "ml": "ഔദ്യോഗിക സിലബസ് PDF ലഭിച്ചാലേ പരീക്ഷാ വിവരങ്ങൾ അന്തിമമാക്കൂ"}, "citation_ids": ["cit-tech-port"]},
        ],
        "mnemonics": [
            {"target_concept": {"en": "Metric Chain Links", "ml": "മെട്രിക് ചെയിൻ ലിങ്കുകൾ"}, "hook": {"en": "Each metric link = 20 cm (0.2 m): 20m = 100 links, 30m = 150 links", "ml": "1 ലിങ്ക് = 20 സെ.മീ; 20 മീ = 100 ലിങ്ക്, 30 മീ = 150 ലിങ്ക്"}},
            {"target_concept": {"en": "Kerala Govt Codes Trio", "ml": "വകുപ്പുതല പരീക്ഷാ കോഡുകൾ"}, "hook": {"en": "K-S-R (Service) + K-T-C (Treasury) + K-F-C (Financial)", "ml": "KSR (സർവീസ്) + KTC (ട്രഷറി) + KFC (ഫിനാൻഷ്യൽ)"}},
        ],
        "mcq_specs": [
            ("How many links are in a standard 20-metre metric surveying chain?", "ഒരു 20 മീറ്റർ മെട്രിക് സർവേ ചെയിനിൽ എത്ര ലിങ്കുകളുണ്ട്?", ("50", "50"), ("100", "100"), ("150", "150"), ("200", "200"), "B", "Each link is 20 cm -> 20m / 0.2m = 100 links.", "ഓരോ ലിങ്കും 20 സെ.മീ ആയതിനാൽ 20 മീ ചെയിനിൽ 100 ലിങ്കുകളുണ്ട്.", "cit-tech-over"),
            ("What does KSR stand for in Kerala Departmental Tests?", "കേരള ഡിപ്പാർട്ട്‌മെന്റൽ ടെസ്റ്റുകളിൽ KSR എന്നതിന്റെ പൂർണ്ണരൂപം?", ("Kerala State Revenue", "Kerala State Revenue"), ("Kerala Service Rules", "കേരള സർവ്വീസ് റൂൾസ്"), ("Kerala Stamp Regulation", "Kerala Stamp Regulation"), ("Kerala School Register", "Kerala School Register"), "B", "Kerala Service Rules govern pay, leave, and pension.", "കേരള സർവ്വീസ് റൂൾസ് (Kerala Service Rules).", "cit-tech-port"),
            ("What is the length of one link in an Engineer's Chain?", "എഞ്ചിനീയേഴ്സ് ചെയിനിലെ ഒരു ലിങ്കിന്റെ നീളം എത്രയാണ്?", ("1 foot", "1 അടി"), ("0.66 feet", "0.66 അടി"), ("20 cm", "20 സെ.മീ"), ("1 metre", "1 മീറ്റർ"), "A", "Engineer's chain is 100 ft divided into 100 1-ft links.", "100 അടി നീളമുള്ള എഞ്ചിനീയേഴ്സ് ചെയിനിൽ 1 അടി വീതമുള്ള 100 ലിങ്കുകളുണ്ട്.", "cit-tech-over"),
            ("Which Kerala code regulates government receipts, payments, and treasury custody?", "സർക്കാർ ട്രഷറി ഇടപാടുകൾ നിയന്ത്രിക്കുന്ന കേരള സർക്കാർ കോഡ്?", ("KSR", "KSR"), ("KTC (Kerala Treasury Code)", "കേരള ട്രഷറി കോഡ് (KTC)"), ("KPR Act", "KPR ആക്ട്"), ("Motor Vehicles Rules", "മോട്ടോർ വാഹന നിയമം"), "B", "Kerala Treasury Code governs treasury operations.", "കേരള ട്രഷറി കോഡ് (KTC).", "cit-tech-port"),
            ("In KPSC Self-Study, where are shared GK topics referenced by technical exams stored?", "KPSC സെൽഫ്-സ്റ്റഡിയിൽ ടെക്നിക്കൽ പരീക്ഷകൾക്കും പൊതുവായ വിഷയങ്ങൾ എവിടെയാണ് ക്രമീകരിച്ചിരിക്കുന്നത്?", ("Layer 1 shared modules", "ലെയർ 1 പൊതു മൊഡ്യൂളുകൾ"), ("Duplicated per exam", "ഓരോ പരീക്ഷയിലും വെവ്വേറെ"), ("Hardcoded in UI", "UI-യിൽ"), ("Excluded completely", "ഒഴിവാക്കിയിരിക്കുന്നു"), "A", "Zero-silo architecture shares Layer 1 modules across all exams.", "ലെയർ 1 പൊതു മൊഡ്യൂളുകളിലാണ് പൊതുവിഷയങ്ങൾ ക്രമീകരിച്ചിരിക്കുന്നത്.", "cit-tech-over"),
            ("Which instrument measures horizontal and vertical angles accurately in surveying?", "സർവേയിംഗിൽ തിരശ്ചീനവും ലംബവുമായ കോണുകൾ അളക്കാൻ ഉപയോഗിക്കുന്ന ഉപകരണം?", ("Chain", "ചെയിൻ"), ("Theodolite", "തിയോഡോലൈറ്റ്"), ("Plumb bob", "തൂക്കുകട്ട"), ("Ranging rod", "റേഞ്ചിംഗ് റോഡ്"), "B", "Theodolite measures precision horizontal and vertical angles.", "തിയോഡോലൈറ്റ് ആണ് കൃത്യതയോടെ കോണുകൾ അളക്കുന്ന ഉപകരണം.", "cit-tech-over"),
            ("What is the initial setting time of Ordinary Portland Cement (OPC) under IS norms?", "ഓർഡിനറി പോർട്ട്ലാൻഡ് സിമന്റിന്റെ (OPC) കുറഞ്ഞ ഇനീഷ്യൽ സെറ്റിംഗ് സമയം എത്രയാണ്?", ("15 min", "15 മിനിറ്റ്"), ("30 min", "30 മിനിറ്റ്"), ("60 min", "60 മിനിറ്റ്"), ("10 hours", "10 മണിക്കൂർ"), "B", "OPC initial setting time is >= 30 minutes (final <= 10 hours).", "കുറഞ്ഞ ഇനീഷ്യൽ സെറ്റിംഗ് സമയം 30 മിനിറ്റാണ്.", "cit-tech-over"),
            ("Which test evaluates civil engineering materials' workability of fresh concrete?", "കോൺക്രീറ്റിന്റെ വർക്കബിലിറ്റി പരിശോധിക്കുന്ന പ്രധാന ടെസ്റ്റ്?", ("Slump test", "സ്ലമ്പ് ടെസ്റ്റ്"), ("Penetration test", "പെനട്രേഷൻ ടെസ്റ്റ്"), ("Los Angeles test", "ലോസ് ഏഞ്ചൽസ് ടെസ്റ്റ്"), ("Soundness only", "സൗണ്ട്നെസ്സ് ടെസ്റ്റ്"), "A", "Slump cone test gauges fresh concrete workability.", "സ്ലമ്പ് ടെസ്റ്റാണ് കോൺക്രീറ്റ് വർക്കബിലിറ്റി അളക്കുന്നത്.", "cit-tech-over"),
            ("How long does a 30 m metric chain contain in total links?", "ഒരു 30 മീറ്റർ മെട്രിക് ചെയിനിൽ ആകെ എത്ര ലിങ്കുകളുണ്ട്?", ("100", "100"), ("120", "120"), ("150", "150"), ("200", "200"), "C", "30m / 0.2m per link = 150 links.", "30 മീറ്റർ ചെയിനിൽ 150 ലിങ്കുകളുണ്ടാകും.", "cit-tech-over"),
            ("Which Portal publishes official Kerala PSC Departmental Test notifications & results?", "കേരള പി.എസ്.സി ഡിപ്പാർട്ട്‌മെന്റൽ ടെസ്റ്റ് വിജ്ഞാപനങ്ങൾ ഔദ്യോഗികമായി പ്രസിദ്ധീകരിക്കുന്നത് എവിടെ?", ("keralapsc.gov.in", "keralapsc.gov.in"), ("ncert.nic.in", "ncert.nic.in"), ("rbi.org.in", "rbi.org.in"), ("pib.gov.in", "pib.gov.in"), "A", "keralapsc.gov.in is Tier A official authority.", "keralapsc.gov.in ആണ് ഔദ്യോഗിക പി.എസ്.സി വെബ്സൈറ്റ്.", "cit-tech-port"),
        ],
    },
]
