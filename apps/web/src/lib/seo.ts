export const SITE_BASE_URL = "https://kpsc-self-study.web.app";

export interface ProgrammaticExamConfig {
  exam_id: string;
  slug: string;
  short_en: string;
  full_en: string;
  short_ml: string;
  full_ml: string;
  pattern_note_en: string;
}

export const PROGRAMMATIC_EXAMS: ProgrammaticExamConfig[] = [
  {
    exam_id: "sslc-prelims-ldc",
    slug: "ldc",
    short_en: "LDC",
    full_en: "Lower Division Clerk (LDC / SSLC Prelims)",
    short_ml: "എൽ.ഡി.സി (LDC)",
    full_ml: "ലോവർ ഡിവിഷൻ ക്ലർക്ക് (LDC / SSLC പ്രിലിംസ്)",
    pattern_note_en: "100 Q · 75 min · +1 / −1/3 negative marking",
  },
  {
    exam_id: "sslc-lgs",
    slug: "lgs",
    short_en: "LGS",
    full_en: "Last Grade Servants (LGS)",
    short_ml: "എൽ.ജി.എസ് (LGS)",
    full_ml: "ലാസ്റ്റ് ഗ്രേഡ് സർവന്റ്സ് (LGS)",
    pattern_note_en: "100 Q · 75 min · +1 / −1/3 negative marking",
  },
  {
    exam_id: "village-field-assistant",
    slug: "veo-vfa",
    short_en: "VEO / VFA",
    full_en: "Village Field Assistant / VEO",
    short_ml: "വി.ഇ.ഒ / വി.എഫ്.എ (VEO/VFA)",
    full_ml: "വില്ലേജ് ഫീൽഡ് അസിസ്റ്റന്റ് / വി.ഇ.ഒ",
    pattern_note_en: "100 Q · 75 min · +1 / −1/3 negative marking",
  },
];

const PAPER_LABELS: Record<string, { en: string; ml: string }> = {
  "degree-prelims-2026-054-m": {
    en: "Degree Level Prelims 2026 Question Paper (054/2026-M)",
    ml: "ഡിഗ്രി ലെവൽ പ്രിലിംസ് 2026 ചോദ്യപേപ്പർ (054/2026-M)",
  },
  "excise-inspector-2026-096-m": {
    en: "Excise Inspector 2026 Question Paper (096/2026-M)",
    ml: "എക്സൈസ് ഇൻസ്പെക്ടർ 2026 ചോദ്യപേപ്പർ (096/2026-M)",
  },
  "fire-rescue-officer-2026-063-m": {
    en: "Fire and Rescue Officer 2026 Question Paper (063/2026-M)",
    ml: "ഫയർ ആൻഡ് റെസ്ക്യൂ ഓഫീസർ 2026 ചോദ്യപേപ്പർ (063/2026-M)",
  },
  "junior-assistant-ldc-2026-102-m": {
    en: "Junior Assistant / LDC 2026 Question Paper (102/2026-M)",
    ml: "ജൂനിയർ അസിസ്റ്റന്റ് / എൽ.ഡി.സി 2026 ചോദ്യപേപ്പർ (102/2026-M)",
  },
  "kat-assistant-2026-103-m": {
    en: "KAT Assistant 2026 Question Paper (103/2026-M)",
    ml: "കെ.എ.ടി അസിസ്റ്റന്റ് 2026 ചോദ്യപേപ്പർ (103/2026-M)",
  },
  "ldc-assistant-sergeant-2026-069-m": {
    en: "LDC / Assistant Sergeant 2026 Question Paper (069/2026-M)",
    ml: "എൽ.ഡി.സി / അസിസ്റ്റന്റ് സർജന്റ് 2026 ചോദ്യപേപ്പർ (069/2026-M)",
  },
  "police-cpo-2026-058-m": {
    en: "Civil Police Officer (CPO) 2026 Question Paper (058/2026-M)",
    ml: "സിവിൽ പോലീസ് ഓഫീസർ (CPO) 2026 ചോദ്യപേപ്പർ (058/2026-M)",
  },
  "sslc-lgs-2026-062-m": {
    en: "SSLC / LGS 2026 Question Paper (062/2026-M)",
    ml: "എൽ.ജി.എസ് (LGS) 2026 ചോദ്യപേപ്പർ (062/2026-M)",
  },
  "sslc-prelims-ldc-2026-080-m": {
    en: "SSLC Prelims / LDC 2026 Question Paper (080/2026-M)",
    ml: "എൽ.ഡി.സി (LDC / SSLC പ്രിലിംസ്) 2026 ചോദ്യപേപ്പർ (080/2026-M)",
  },
  "technical-overseer-civil-2026-071-en": {
    en: "Technical Overseer (Civil) 2026 Question Paper (071/2026-EN)",
    ml: "ടെക്നിക്കൽ ഓവർസീയർ (സിവിൽ) 2026 ചോദ്യപേപ്പർ (071/2026-EN)",
  },
  "university-board-assistant-2026-091-m": {
    en: "University / Board Assistant 2026 Question Paper (091/2026-M)",
    ml: "യൂണിവേഴ്സിറ്റി / ബോർഡ് അസിസ്റ്റന്റ് 2026 ചോദ്യപേപ്പർ (091/2026-M)",
  },
  "village-field-assistant-2026-094-m": {
    en: "Village Field Assistant (VFA) 2026 Question Paper (094/2026-M)",
    ml: "വില്ലേജ് ഫീൽഡ് അസിസ്റ്റന്റ് (VFA) 2026 ചോദ്യപേപ്പർ (094/2026-M)",
  },
};

export function getPaperTitle(paperId: string, year: number, code: string): { en: string; ml: string } {
  if (PAPER_LABELS[paperId]) return PAPER_LABELS[paperId];
  const archiveMatch = /^kpsc-pyq-archive-(\d{4})$/.exec(paperId);
  if (archiveMatch) {
    const y = archiveMatch[1];
    return {
      en: `Kerala PSC ${y} Solved Question Paper Archive (${code})`,
      ml: `കേരള പി.എസ്.സി ${y} മുൻവർഷ ചോദ്യപേപ്പർ & ഉത്തരസൂചിക`,
    };
  }
  const familyPatterns: Array<[RegExp, string, string]> = [
    [/^kas-prelims-/i, "KAS Prelims", "കെ.എ.എസ് (KAS) പ്രിലിംസ്"],
    [/^secretariat-assistant-/i, "Secretariat Assistant / Auditor", "സെക്രട്ടേറിയറ്റ് അസിസ്റ്റന്റ് / ഓഡിറ്റർ"],
    [/^secretariat-office-attendant-/i, "Secretariat Office Attendant", "സെക്രട്ടേറിയറ്റ് ഓഫീസ് അറ്റൻഡന്റ്"],
    [/^sub-inspector-mains-/i, "Sub Inspector (SI) Mains", "സബ് ഇൻസ്പെക്ടർ (SI) മെയിൻസ്"],
    [/^sub-inspector-/i, "Sub Inspector of Police (SI)", "സബ് ഇൻസ്പെക്ടർ ഓഫ് പോലീസ് (SI)"],
    [/^degree-prelims-/i, "Degree Level Common Prelims", "ഡിഗ്രി ലെവൽ കോമൺ പ്രിലിംസ്"],
    [/^plus-two-prelims-/i, "Plus Two Level Common Prelims", "പ്ലസ് ടു ലെവൽ പ്രിലിംസ്"],
    [/^tenth-prelims-/i, "10th Level Common Prelims", "പത്താം ക്ലാസ് ലെവൽ പ്രിലിംസ്"],
    [/^beat-forest-officer-/i, "Beat Forest Officer (BFO)", "ബീറ്റ് ഫോറസ്റ്റ് ഓഫീസർ (BFO)"],
    [/^women-civil-excise-officer-/i, "Women Civil Excise Officer", "വുമൺ സിവിൽ എക്സൈസ് ഓഫീസർ"],
    [/^civil-excise-officer-/i, "Civil Excise Officer", "സിവിൽ എക്സൈസ് ഓഫീസർ"],
    [/^woman-police-constable-/i, "Woman Police Constable", "വുമൺ പോലീസ് കോൺസ്റ്റബിൾ"],
    [/^police-constable-/i, "Police Constable (CPO)", "പോലീസ് കോൺസ്റ്റബിൾ (CPO)"],
    [/^village-field-assistant-/i, "Village Field Assistant (VFA)", "വില്ലേജ് ഫീൽഡ് അസിസ്റ്റന്റ് (VFA)"],
    [/^lp-school-teacher-/i, "LP School Teacher (Malayalam)", "എൽ.പി സ്കൂൾ ടീച്ചർ (മലയാളം)"],
    [/^up-school-teacher-/i, "UP School Teacher (Malayalam)", "യു.പി സ്കൂൾ ടീച്ചർ (മലയാളം)"],
    [/^sslc-prelims-ldc-/i, "SSLC Prelims / LDC", "എൽ.ഡി.സി (SSLC പ്രിലിംസ്)"],
    [/^ldc-/i, "Lower Division Clerk (LDC)", "ലോവർ ഡിവിഷൻ ക്ലർക്ക് (LDC)"],
    [/^sslc-lgs-/i, "Last Grade Servants (LGS)", "ലാസ്റ്റ് ഗ്രേഡ് സർവന്റ്സ് (LGS)"],
    [/^lgs-/i, "Last Grade Servants (LGS)", "ലാസ്റ്റ് ഗ്രേഡ് സർവന്റ്സ് (LGS)"],
  ];
  for (const [pat, enName, mlName] of familyPatterns) {
    if (pat.test(paperId)) {
      const stageMatch = /stage-?(\d+)/i.exec(paperId);
      const stageEn = stageMatch ? ` Stage ${stageMatch[1]}` : "";
      const stageMl = stageMatch ? ` ഘട്ടം ${stageMatch[1]}` : "";
      return {
        en: `${enName}${stageEn} ${year} Question Paper (${code})`,
        ml: `${mlName}${stageMl} ${year} ചോദ്യപേപ്പർ (${code})`,
      };
    }
  }
  const clean = paperId
    .split("-")
    .map((w) => (w.length <= 3 ? w.toUpperCase() : (w[0] ?? "").toUpperCase() + w.slice(1)))
    .join(" ");
  return {
    en: `${clean} (${year} · ${code})`,
    ml: `കേരള പി.എസ്.സി ${year} ചോദ്യപേപ്പർ (${code})`,
  };
}

export function formatTextbookLabel(tbId: string): string {
  const mNcert = /^ncert-std(\d+)-([a-z0-9-]+?)(?:-part(\d+))?-(en|ml)$/i.exec(tbId);
  if (mNcert) {
    const std = mNcert[1] ?? "";
    const slug = (mNcert[2] ?? "").split("-").map((w) => (w[0] ?? "").toUpperCase() + w.slice(1)).join(" ");
    const part = mNcert[3] ? ` Part ${mNcert[3]}` : "";
    const lang = (mNcert[4] ?? "en").toUpperCase();
    return `NCERT Std ${std} ${slug}${part} (${lang})`;
  }
  const m = /^scert-kl-std(\d+)-([a-z0-9]+)(?:-part(\d+))?-(en|ml)$/i.exec(tbId);
  if (!m) return tbId;
  const std = m[1] ?? "";
  const subj = m[2] ?? "";
  const part = m[3];
  const lang = m[4] ?? "en";
  const subjMap: Record<string, string> = {
    social: "Social Science",
    social1: "Social Science I",
    social2: "Social Science II",
    basicscience: "Basic Science",
    biology: "Biology",
    chemistry: "Chemistry",
    physics: "Physics",
    maths: "Mathematics",
    gandhian: "Gandhian Studies",
    computer: "Computer Science",
    sociology: "Sociology",
    history: "History",
    geography: "Geography",
    economics: "Economics",
    political: "Political Science",
  };
  const label = subjMap[subj.toLowerCase()] ?? subj;
  const partStr = part ? ` Part ${part}` : "";
  return `SCERT Kerala Std ${std} ${label}${partStr} (${lang.toUpperCase()})`;
}

export function buildLibraryDeepLink(tbId: string, page: number, query: string, fromTitle?: string): string {
  const cleanQ = query.replace(/\s+/g, " ").trim().slice(0, 80);
  const params = new URLSearchParams({
    book: tbId,
    page: String(page || 1),
    q: cleanQ,
  });
  if (fromTitle) params.set("from", fromTitle);
  return `/library/?${params.toString()}`;
}

export interface QuizSchemaQuestion {
  stem: string;
  options: { A: string; B: string; C: string; D: string };
  correctOption: string;
  explanation?: string;
}

export function buildQuizJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  about?: string;
  questions: QuizSchemaQuestion[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Quiz",
    name: opts.name,
    description: opts.description,
    url: opts.url,
    ...(opts.about
      ? {
          educationalAlignment: {
            "@type": "AlignmentObject",
            alignmentType: "educationalSubject",
            targetName: opts.about,
          },
        }
      : {}),
    hasPart: opts.questions.slice(0, 20).map((q) => {
      const ansKey = q.correctOption as "A" | "B" | "C" | "D";
      const ansText = q.options[ansKey] ?? q.correctOption;
      return {
        "@type": "Question",
        eduQuestionType: "Multiple choice",
        text: q.stem,
        acceptedAnswer: {
          "@type": "Answer",
          text: `${ansKey}: ${ansText}`,
          ...(q.explanation ? { answerExplanation: { "@type": "Comment", text: q.explanation } } : {}),
        },
        suggestedAnswer: (["A", "B", "C", "D"] as const)
          .filter((k) => k !== ansKey)
          .map((k) => ({
            "@type": "Answer",
            text: `${k}: ${q.options[k]}`,
          })),
      };
    }),
  };
}

export function buildFaqJsonLd(items: Array<{ question: string; answer: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildCourseJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  courseCode?: string;
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: opts.name,
    description: opts.description,
    url: opts.url,
    ...(opts.courseCode ? { courseCode: opts.courseCode } : {}),
    inLanguage: ["en", "ml"],
    isAccessibleForFree: true,
    provider: {
      "@type": "Organization",
      name: "KPSC Self-Study",
      url: SITE_BASE_URL,
    },
  };
}
