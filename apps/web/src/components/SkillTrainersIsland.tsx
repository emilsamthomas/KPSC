import { useEffect, useMemo, useState } from "preact/hooks";
import { MATH_CATEGORIES, generateMathQuestion, type GeneratedMathQuestion, type MathCategory } from "../lib/mathGenerator.ts";
import {
  loadQuestionLang,
  resolveQuestionText,
  saveQuestionLang,
  type QuestionLangMode,
} from "../lib/questionLang.ts";
import { recordQuestionAttempt } from "../lib/studyEngine.ts";

interface BankMcq {
  question_id: string;
  lesson_id: string;
  module_id: string;
  topic_id: string;
  stem: { en?: string; ml?: string };
  options: Record<"A" | "B" | "C" | "D", { en?: string; ml?: string }>;
  correct_option: "A" | "B" | "C" | "D";
  explanation: { en?: string; ml?: string };
  citation_ids?: string[];
}

function fnv1a32(str: string, seed: number): number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const KERALA_DISTRICTS = [
  { name: "Thiruvananthapuram", ml: "തിരുവനന്തപുരം", hq: "Thiruvananthapuram", formed: "1949-07-01", note: "Southernmost district, Vizhinjam Port, Neyyar Dam, Ponmudi" },
  { name: "Kollam", ml: "കൊല്ലം", hq: "Kollam", formed: "1949-07-01", note: "Ashtamudi & Sasthamkotta lakes, Thenmala ecotourism, Cashew hub" },
  { name: "Pathanamthitta", ml: "പത്തനംതിട്ട", hq: "Pathanamthitta", formed: "1982-11-01", note: "Sabarimala, Konni elephant camp, Gavi, Kakki Dam, 0% coastal line" },
  { name: "Alappuzha", ml: "ആലപ്പുഴ", hq: "Alappuzha", formed: "1957-08-17", note: "Smallest district by area, Venice of the East, Kuttanad below sea level" },
  { name: "Kottayam", ml: "കോട്ടയം", hq: "Kottayam", formed: "1949-07-01", note: "First 100% literate town, Akshara Nagari, Vaikom & Ilaveezhapoonchira" },
  { name: "Idukki", ml: "ഇടുക്കി", hq: "Painavu", formed: "1972-01-26", note: "Anamudi (2695m), Idukki Arch Dam, Eravikulam, lowest population density" },
  { name: "Ernakulam", ml: "എറണാകുളം", hq: "Kakkanad", formed: "1958-04-01", note: "High Court HQ, Kochi Metro, Mangalavanam Bird Sanctuary, CIAL" },
  { name: "Thrissur", ml: "തൃശ്ശൂർ", hq: "Thrissur", formed: "1949-07-01", note: "Cultural Capital, Athirappilly falls, Peechi & Chimmini, Kerala Kalamandalam" },
  { name: "Palakkad", ml: "പാലക്കാട്", hq: "Palakkad", formed: "1957-01-01", note: "Largest district by area, Palakkad Gap (32km), Silent Valley, Malampuzha" },
  { name: "Malappuram", ml: "മലപ്പുറം", hq: "Malappuram", formed: "1969-06-16", note: "Most populous district, Thunchath Ezhuthachan University, Nilambur teak" },
  { name: "Kozhikode", ml: "കോഴിക്കോട്", hq: "Kozhikode", formed: "1957-01-01", note: "Kappad (1498), Beypore Uru, UNESCO City of Literature, Kakkayam Dam" },
  { name: "Wayanad", ml: "വയനാട്", hq: "Kalpetta", formed: "1980-11-01", note: "Edakkal Caves, Banasura Sagar Dam, Kabini (East-flowing), Muthanga" },
  { name: "Kannur", ml: "കണ്ണൂർ", hq: "Kannur", formed: "1957-01-01", note: "Longest coastline district, Payyannur, Aralam Wildlife Sanctuary, Theyyam" },
  { name: "Kasaragod", ml: "കാസർഗോഡ്", hq: "Kasaragod", formed: "1984-05-24", note: "Northernmost & youngest district, Bekal Fort, Manjeswaram (12 rivers)" },
];

const KERALA_RIVERS = [
  { name: "Periyar (പെരിയാർ)", len: "244 km", origin: "Sivagiri Hills (Sundaramala)", flow: "West", facts: "Longest river in Kerala; Idukki, Mullaperiyar & Lower Periyar dams" },
  { name: "Bharathapuzha (ഭാരതപ്പുഴ)", len: "209 km", origin: "Anamalai Hills (TN)", flow: "West", facts: "2nd longest river; Mamankam at Thirunavaya; Malampuzha Dam" },
  { name: "Pamba (പമ്പ)", len: "176 km", origin: "Pulachimala (Peerumedu)", flow: "West", facts: "3rd longest; 'Dakshina Bhageerathi'; Sabarimala; Aranmula boat race" },
  { name: "Chaliyar (ചാലിയാർ)", len: "169 km", origin: "Ilambalari Hills", flow: "West", facts: "4th longest; gold deposits at Nilambur; least polluted stretch historically" },
  { name: "Chalakudy (ചാലക്കുടിപ്പുഴ)", len: "145 km", origin: "Anamalai Hills", flow: "West", facts: "Athirappilly & Vazhachal waterfalls; Sholayar & Poringalkuthu dams" },
  { name: "Kadalundi (കടലുണ്ടിപ്പുഴ)", len: "130 km", origin: "Silent Valley / Cherakombumala", flow: "West", facts: "Kadalundi Bird Sanctuary at estuary" },
  { name: "Achankovil (അച്ചൻകോവിലാർ)", len: "128 km", origin: "Pasukidamettu / Rishi Mala", flow: "West", facts: "Meets Pamba at Veeyapuram" },
  { name: "Kallada (കല്ലടയാർ)", len: "121 km", origin: "Kulathupuzha Hills", flow: "West", facts: "Thenmala Dam (Kallada Irrigation Project); meets Ashtamudi Lake" },
  { name: "Muvattupuzha (മൂവാറ്റുപുഴയാർ)", len: "121 km", origin: "Erattayar / Kothayar", flow: "West", facts: "Idukki Tail-race water flows through Muvattupuzha; Vaikom on Vembanad" },
  { name: "Kabini (കബനി)", len: "East-Flowing", origin: "Wayanad (Thondarnad)", flow: "East → Kaveri", facts: "Longest east-flowing river of Kerala; Banasura Sagar Dam on tributary" },
  { name: "Bhavani (ഭവാനി)", len: "East-Flowing", origin: "Nilgiris (via Attappady)", flow: "East → Kaveri", facts: "Enters Kerala at Attappady; Mukkali stretch" },
  { name: "Pambar (പാമ്പാർ)", len: "East-Flowing", origin: "Devikulam / Anaimudi", flow: "East → Kaveri", facts: "Flows through Chinnar & Marayoor before entering Tamil Nadu" },
];

const KERALA_REFORMERS = [
  { name: "Vaikunda Swamikal (വൈകുണ്ഠസ്വാമി)", year: "1809–1851", org: "Samathwa Samajam (1836)", works: "Akilathirattu, Arul Nool; Mirror consecration at Swamithoppu" },
  { name: "Chattampi Swamikal (ചട്ടമ്പിസ്വാമികൾ)", year: "1853–1924", org: "Panmana / Spiritual reform", works: "Pracheena Malayalam, Advaitha Chintha Paddhathi, Vedadhikara Niroopanam" },
  { name: "Sree Narayana Guru (ശ്രീനാരായണ ഗുരു)", year: "1856–1928", org: "SNDP Yogam (1903)", works: "Aruvippuram (1888), Atmopadesa Satakam, Daiva Dasakam, One Caste One Religion One God" },
  { name: "Ayyankali (അയ്യങ്കാളി)", year: "1863–1941", org: "Sadhujana Paripalana Sangham (1907)", works: "Villuvandi strike (1893), Kallumala strike (1915), First agricultural labour strike (1913)" },
  { name: "Vakkom Abdul Khader Moulavi", year: "1873–1932", org: "Travancore Muslim Mahajanasabha", works: "Started Swadeshabhimani newspaper (1905); Al-Islam, Deepika" },
  { name: "Kumaran Asan (കുമാരനാശാൻ)", year: "1873–1924", org: "1st SNDP General Secretary", works: "Veenapoovu, Duravastha, Chandalabhikshuki; Editor of Vivekodayam" },
  { name: "Mannathu Padmanabhan (മന്നത്ത് പത്മനാഭൻ)", year: "1878–1970", org: "Nair Service Society / NSS (1914)", works: "Savarna Jatha (Vaikom 1924), Guruvayur volunteer, Bharat Kesari" },
  { name: "Vagbhatananda (വാഗ്ഭടാനന്ദൻ)", year: "1885–1939", org: "Atmavidya Sangham (1917)", works: "Abhinava Keralam, Atmavidya Kahalam; 'Wake up, remember the creator'" },
  { name: "Sahodaran Ayyappan (സഹോദരൻ അയ്യപ്പൻ)", year: "1889–1968", org: "Sahodara Sangham (1917)", works: "Misrabhojanam at Cherai (1917), Sahodaran magazine, Yukthivadi; No Caste No Religion No God" },
  { name: "K. Kelappan (കെ. കേളപ്പൻ)", year: "1889–1971", org: "Kerala Gandhi / KPCC", works: "Payyannur Salt Satyagraha (1930), Guruvayur Satyagraha leader (1931)" },
];

export default function SkillTrainersIsland() {
  const [tab, setTab] = useState<"maths" | "ml" | "en" | "atlas">("maths");
  const [questionLang, setQuestionLang] = useState<QuestionLangMode>("ml");
  const [mathCat, setMathCat] = useState<MathCategory | "mixed">("mixed");
  const [mathQ, setMathQ] = useState<GeneratedMathQuestion>(() => generateMathQuestion(undefined, 101));
  const [mathPicked, setMathPicked] = useState<string | null>(null);
  const [mathStats, setMathStats] = useState({ correct: 0, wrong: 0 });

  const [shardsByMod, setShardsByMod] = useState<Record<string, BankMcq[]>>({});
  const [bankLoading, setBankLoading] = useState(false);
  const [bankError, setBankError] = useState("");
  const [langPicked, setLangPicked] = useState<Record<string, "A" | "B" | "C" | "D">>({});
  const [langCap, setLangCap] = useState(20);
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [atlasFilter, setAtlasFilter] = useState("");

  function changeQuestionLang(next: QuestionLangMode) {
    setQuestionLang(next);
    saveQuestionLang(next);
  }

  useEffect(() => {
    setQuestionLang(loadQuestionLang("ml"));
  }, []);

  useEffect(() => {
    if (tab !== "ml" && tab !== "en") return;
    const modId = tab === "ml" ? "malayalam-language" : "english-language";
    if (shardsByMod[modId]) return;
    setBankLoading(true);
    setBankError("");
    void (async () => {
      try {
        const res = await fetch(`/data/bank/${modId}.json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { questions?: BankMcq[] };
        setShardsByMod((prev) => ({ ...prev, [modId]: json.questions ?? [] }));
      } catch (err) {
        setBankError(err instanceof Error ? err.message : "Could not load language shard.");
      } finally {
        setBankLoading(false);
      }
    })();
  }, [tab, shardsByMod]);

  function nextMath(catOverride?: MathCategory | "mixed") {
    const activeCat = catOverride ?? mathCat;
    const next = generateMathQuestion(
      activeCat === "mixed" ? undefined : activeCat,
      Date.now() + Math.floor(Math.random() * 99999),
    );
    setMathQ(next);
    setMathPicked(null);
  }

  function pickMathOption(opt: "A" | "B" | "C" | "D") {
    if (mathPicked) return;
    setMathPicked(opt);
    setMathStats((s) => ({
      correct: s.correct + (opt === mathQ.correct_option ? 1 : 0),
      wrong: s.wrong + (opt === mathQ.correct_option ? 0 : 1),
    }));
  }

  const mathNet = Number((mathStats.correct - mathStats.wrong / 3).toFixed(2));
  const resolvedMathStem = resolveQuestionText(
    { en: mathQ.stem_en, ml: mathQ.stem_ml },
    mathPicked ? "both" : questionLang,
    "quantitative-aptitude",
  );

  const langQuestions = useMemo(() => {
    const targetMod = tab === "ml" ? "malayalam-language" : "english-language";
    const list = shardsByMod[targetMod] ?? [];
    if (shuffleSeed === 0) return list;
    return [...list].sort(
      (a, b) => fnv1a32(a.question_id, shuffleSeed) - fnv1a32(b.question_id, shuffleSeed),
    );
  }, [shardsByMod, tab, shuffleSeed]);

  const langScore = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    for (const q of langQuestions) {
      const p = langPicked[q.question_id];
      if (!p) continue;
      if (p === q.correct_option) correct += 1;
      else wrong += 1;
    }
    return {
      attempted: correct + wrong,
      correct,
      wrong,
      net: Number((correct - wrong / 3).toFixed(2)),
    };
  }, [langQuestions, langPicked]);

  const qAtlas = atlasFilter.trim().toLowerCase();

  return (
    <section>
      <div class="card">
        <div class="controls" style="justify-content:space-between; align-items:center;">
          <div style="display:flex; flex-wrap:wrap; gap:0.45rem;">
            <button type="button" class={`btn ${tab === "maths" ? "btn-primary" : ""}`} onClick={() => setTab("maths")}>
              🧮 Maths &amp; Reasoning Generator
            </button>
            <button
              type="button"
              class={`btn ${tab === "ml" ? "btn-primary" : ""}`}
              onClick={() => {
                setTab("ml");
                setLangCap(20);
              }}
            >
              ✍️ Malayalam Grammar &amp; Lit
            </button>
            <button
              type="button"
              class={`btn ${tab === "en" ? "btn-primary" : ""}`}
              onClick={() => {
                setTab("en");
                setLangCap(20);
              }}
            >
              🔤 English Grammar &amp; Vocab
            </button>
            <button type="button" class={`btn ${tab === "atlas" ? "btn-primary" : ""}`} onClick={() => setTab("atlas")}>
              🗺️ Kerala Quick-Atlas (Printable)
            </button>
          </div>
          {tab !== "atlas" && (
            <div style="display:flex; align-items:center; gap:0.3rem; flex-wrap:wrap;" role="group" aria-label="Question script mode">
              <span style="font-size:0.8rem; font-weight:600; color:var(--muted);">Script:</span>
              {(["ml", "en", "both"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  class={`btn ${questionLang === mode ? "btn-primary" : ""}`}
                  data-lang-mode={mode}
                  aria-pressed={questionLang === mode}
                  style="font-size:0.76rem; padding:0.2rem 0.5rem;"
                  onClick={() => changeQuestionLang(mode)}
                >
                  {mode === "ml" ? "ML" : mode === "en" ? "EN" : "Both"}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {tab === "maths" && (
        <div class="card">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.75rem;">
            <div aria-live="polite" aria-atomic="true" style="display:flex; flex-wrap:wrap; gap:0.4rem;">
              <span class="badge badge-accent">{mathQ.category_label}</span>
              <span class="badge badge-gold" data-trainer-math-net="true">Net (+1/−⅓): {mathNet}</span>
              <span class="badge badge-ok">Right: {mathStats.correct}</span>
              <span class="badge badge-pending">Wrong: {mathStats.wrong}</span>
            </div>
            <div class="controls" style="margin-bottom:0;">
              <select
                aria-label="Select Maths category"
                value={mathCat}
                onChange={(e) => {
                  const val = (e.target as HTMLSelectElement).value as MathCategory | "mixed";
                  setMathCat(val);
                  nextMath(val);
                }}
              >
                <option value="mixed">All 8 KPSC Maths Topics (Mixed)</option>
                {MATH_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label_en} / {c.label_ml}
                  </option>
                ))}
              </select>
              <button type="button" class="btn btn-primary" onClick={() => nextMath()}>
                Next Fresh Problem →
              </button>
            </div>
          </div>

          <p lang={resolvedMathStem.primaryLang} style="font-weight:700; font-size:1.05rem; margin:0.25rem 0;">
            {resolvedMathStem.primary}
          </p>
          {resolvedMathStem.secondary && (
            <p lang={resolvedMathStem.primaryLang === "ml" ? "en" : "ml"} style="color:var(--muted); margin:0 0 0.75rem;">
              {resolvedMathStem.secondary}
            </p>
          )}

          <div class="controls mcq-options" style="flex-direction:column; align-items:stretch;">
            {(["A", "B", "C", "D"] as const).map((k) => {
              const isSel = mathPicked === k;
              const isCor = mathQ.correct_option === k;
              let bg = "var(--surface)";
              let border = "1px solid var(--border-subtle)";
              if (mathPicked) {
                if (isCor) {
                  bg = "var(--ok-bg)";
                  border = "1px solid var(--ok-border)";
                } else if (isSel) {
                  bg = "var(--err-bg)";
                  border = "1px solid var(--err-border)";
                }
              }
              return (
                <button
                  key={k}
                  type="button"
                  class="btn mcq-opt"
                  aria-disabled={mathPicked ? "true" : undefined}
                  style={`text-align:left; background:${bg}; border:${border}; ${mathPicked ? "cursor:default;" : ""}`}
                  onClick={() => pickMathOption(k)}
                >
                  <strong>({k})</strong> {mathQ.options[k]}
                </button>
              );
            })}
          </div>

          {mathPicked && (
            <div
              aria-live="polite"
              style="margin-top:0.75rem; padding:0.75rem 0.9rem; border-left:4px solid var(--accent); background:var(--surface-alt); border-radius:8px;"
            >
              <div><strong>Shortcut Formula:</strong> <code>{mathQ.formula}</code></div>
              <ol style="margin:0.4rem 0 0; padding-left:1.25rem; font-size:0.9rem;">
                {mathQ.steps.map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {(tab === "ml" || tab === "en") && (
        <section>
          <div class="card">
            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.45rem;">
              <h2 style="margin:0;">
                {tab === "ml"
                  ? `Malayalam Grammar, Vocabulary & Literature (${langQuestions.length} Verified Qs)`
                  : `English Grammar, Vocabulary & Comprehension (${langQuestions.length} Verified Qs)`}
              </h2>
              <div aria-live="polite" aria-atomic="true" style="display:flex; flex-wrap:wrap; gap:0.4rem; align-items:center;">
                <span class="badge badge-gold" data-trainer-lang-net="true">Net (+1/−⅓): {langScore.net}</span>
                <span class="badge badge-ok">Right: {langScore.correct}</span>
                <span class="badge badge-pending">Wrong: {langScore.wrong}</span>
                <button
                  type="button"
                  class="btn"
                  style="font-size:0.78rem; padding:0.22rem 0.55rem;"
                  onClick={() => setShuffleSeed((s) => s + 1)}
                >
                  🔀 Shuffle
                </button>
              </div>
            </div>
            <p style="margin:0; font-size:0.88rem; color:var(--muted);">
              Loaded from lightweight module shard (<code>/data/bank/{tab === "ml" ? "malayalam-language" : "english-language"}.json</code>). Every wrong attempt automatically enters your <a href="/mistakes/">Mistake Vault &amp; SM-2 Flashcards</a> with full A–D options.
            </p>
          </div>
          {bankLoading && <div class="card">Loading language shard…</div>}
          {bankError && (
            <div class="card" style="background:var(--err-bg); color:var(--err-text); border-color:var(--err-border);">
              Failed to load language shard ({bankError}). Check your connection and switch tabs to retry.
            </div>
          )}
          {langQuestions.slice(0, langCap).map((q, idx) => {
            const picked = langPicked[q.question_id];
            const stemMode: QuestionLangMode = picked ? "both" : questionLang;
            const resolvedStem = resolveQuestionText(q.stem, stemMode, q.module_id);
            return (
              <article class="card" key={q.question_id}>
                <div style="display:flex; gap:0.4rem; margin-bottom:0.4rem;">
                  <span class="badge badge-accent">#{idx + 1} · {q.topic_id}</span>
                </div>
                <p lang={resolvedStem.primaryLang} style="font-weight:600; margin:0.2rem 0 0.35rem;">
                  {resolvedStem.primary}
                </p>
                {resolvedStem.secondary && (
                  <p
                    lang={resolvedStem.primaryLang === "ml" ? "en" : "ml"}
                    style="margin:0 0 0.55rem; color:var(--muted); font-size:0.88rem;"
                  >
                    {resolvedStem.secondary}
                  </p>
                )}
                <div class="controls mcq-options" style="flex-direction:column; align-items:stretch;">
                  {(["A", "B", "C", "D"] as const).map((opt) => {
                    const isSel = picked === opt;
                    const isCor = q.correct_option === opt;
                    let bg = "var(--surface)";
                    let border = "1px solid var(--border-subtle)";
                    if (picked) {
                      if (isCor) {
                        bg = "var(--ok-bg)";
                        border = "1px solid var(--ok-border)";
                      } else if (isSel) {
                        bg = "var(--err-bg)";
                        border = "1px solid var(--err-border)";
                      }
                    }
                    const resolvedOpt = resolveQuestionText(q.options[opt], stemMode, q.module_id);
                    return (
                      <button
                        key={opt}
                        type="button"
                        class="btn mcq-opt"
                        aria-disabled={picked ? "true" : undefined}
                        style={`text-align:left; background:${bg}; border:${border}; ${picked ? "cursor:default;" : ""}`}
                        onClick={() => {
                          if (langPicked[q.question_id]) return;
                          setLangPicked((p) => ({ ...p, [q.question_id]: opt }));
                          const cOpt = q.options[q.correct_option];
                          recordQuestionAttempt({
                            question_id: q.question_id,
                            lesson_id: q.lesson_id,
                            topic_id: q.topic_id,
                            module_id: q.module_id,
                            source_label: `Skill Trainer (${tab === "ml" ? "Malayalam" : "English"})`,
                            stem_en: q.stem.en ?? q.stem.ml ?? "",
                            stem_ml: q.stem.ml ?? q.stem.en ?? "",
                            options: q.options,
                            chosen_option: opt,
                            correct_option: q.correct_option,
                            correct_text_en: cOpt?.en ?? cOpt?.ml ?? "",
                            correct_text_ml: cOpt?.ml ?? cOpt?.en ?? "",
                            explanation_en: q.explanation?.en ?? "",
                            explanation_ml: q.explanation?.ml ?? "",
                            citation_ids: q.citation_ids,
                          });
                        }}
                      >
                        <strong>({opt})</strong>{" "}
                        <span lang={resolvedOpt.primaryLang}>{resolvedOpt.primary}</span>
                        {resolvedOpt.secondary ? ` · ${resolvedOpt.secondary}` : ""}
                      </button>
                    );
                  })}
                </div>
                {picked && (
                  <div aria-live="polite" style="margin-top:0.5rem; font-size:0.88rem; color:var(--muted);">
                    <strong>{picked === q.correct_option ? "Correct (+1)" : "Wrong (−⅓)"} · Rule:</strong>{" "}
                    {q.explanation?.en || q.explanation?.ml}
                  </div>
                )}
              </article>
            );
          })}
          {langQuestions.length > langCap && (
            <div class="card" style="text-align:center;">
              <button type="button" class="btn btn-primary" onClick={() => setLangCap((n) => n + 20)}>
                Load 20 More Questions ({langQuestions.length - langCap} remaining)
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "atlas" && (
        <section>
          <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
              <h2 style="margin:0;">Kerala PSC Facts Mega-Atlas</h2>
              <div class="controls" style="margin-bottom:0;">
                <input
                  type="search"
                  placeholder="Filter district, river, or reformer…"
                  value={atlasFilter}
                  onInput={(e) => setAtlasFilter((e.target as HTMLInputElement).value)}
                />
                <button type="button" class="btn btn-primary" onClick={() => window.print()}>
                  🖨 Print A4 Cheat Sheet
                </button>
              </div>
            </div>
          </div>

          <div class="card">
            <h3 style="margin-top:0;">1. All 14 Kerala Districts</h3>
            <div class="table-scroll">
              <table>
                <thead>
                  <tr><th>District</th><th>HQ</th><th>Formed</th><th>High-Yield PSC Facts</th></tr>
                </thead>
                <tbody>
                  {KERALA_DISTRICTS.filter((d) => !qAtlas || `${d.name} ${d.ml} ${d.hq} ${d.note}`.toLowerCase().includes(qAtlas)).map((d) => (
                    <tr key={d.name}>
                      <td><strong>{d.name}</strong> <span lang="ml" style="color:var(--muted);">({d.ml})</span></td>
                      <td>{d.hq}</td>
                      <td>{d.formed}</td>
                      <td>{d.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <h3 style="margin-top:0;">2. High-Yield Kerala Rivers (West &amp; East Flowing)</h3>
            <div class="table-scroll">
              <table>
                <thead>
                  <tr><th>River</th><th>Length / Direction</th><th>Origin</th><th>PSC Dams &amp; Key Facts</th></tr>
                </thead>
                <tbody>
                  {KERALA_RIVERS.filter((r) => !qAtlas || `${r.name} ${r.origin} ${r.facts}`.toLowerCase().includes(qAtlas)).map((r) => (
                    <tr key={r.name}>
                      <td><strong>{r.name}</strong></td>
                      <td>{r.len} ({r.flow})</td>
                      <td>{r.origin}</td>
                      <td>{r.facts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <h3 style="margin-top:0;">3. Kerala Navodhana Reformers Chronology</h3>
            <div class="table-scroll">
              <table>
                <thead>
                  <tr><th>Reformer</th><th>Period</th><th>Organization</th><th>Key Milestones &amp; Works</th></tr>
                </thead>
                <tbody>
                  {KERALA_REFORMERS.filter((rf) => !qAtlas || `${rf.name} ${rf.org} ${rf.works}`.toLowerCase().includes(qAtlas)).map((rf) => (
                    <tr key={rf.name}>
                      <td><strong>{rf.name}</strong></td>
                      <td>{rf.year}</td>
                      <td>{rf.org}</td>
                      <td>{rf.works}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </section>
  );
}
