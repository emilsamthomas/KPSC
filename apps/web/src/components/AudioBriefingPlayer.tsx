import { useEffect, useRef, useState } from "preact/hooks";

export interface AudioItem {
  id: string;
  label?: string;
  text_en: string;
  text_ml?: string;
}

interface Props {
  title: string;
  items: AudioItem[];
  defaultLang?: "en" | "ml";
  compact?: boolean;
}

export function pickBestOfflineVoice(
  voices: SpeechSynthesisVoice[],
  lang: "en" | "ml",
): SpeechSynthesisVoice | undefined {
  const prefix = lang === "ml" ? "ml" : "en";
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (matching.length === 0) return undefined;
  const preferredLocale = lang === "ml" ? "ml-in" : "en-in";
  return (
    matching.find((v) => v.localService && v.lang.toLowerCase() === preferredLocale) ??
    matching.find((v) => v.lang.toLowerCase() === preferredLocale) ??
    matching.find((v) => v.localService) ??
    matching[0]
  );
}

export default function AudioBriefingPlayer({
  title,
  items,
  defaultLang = "en",
  compact = false,
}: Props) {
  const [supported, setSupported] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [idx, setIdx] = useState(0);
  const [rate, setRate] = useState(1.0);
  const [lang, setLang] = useState<"en" | "ml">(defaultLang);
  const playTokenRef = useRef(0);
  const itemsRef = useRef<AudioItem[]>(items);
  itemsRef.current = items;

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    const syncVoices = () => {
      try {
        setVoices(window.speechSynthesis.getVoices?.() ?? []);
      } catch {
        setVoices([]);
      }
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", syncVoices);
      playTokenRef.current++;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const hasMl = items.some((it) => Boolean(it.text_ml && it.text_ml.trim().length > 0));
  const mlVoiceAvailable = voices.some((v) => v.lang.toLowerCase().startsWith("ml"));

  function speakAt(targetIdx: number, speechRate = rate, speechLang = lang) {
    const list = itemsRef.current;
    if (!("speechSynthesis" in window) || list.length === 0) return;
    const bounded = ((targetIdx % list.length) + list.length) % list.length;
    const myToken = ++playTokenRef.current;
    window.speechSynthesis.cancel();
    const item = list[bounded];
    if (!item) return;
    const spokenText =
      speechLang === "ml" && item.text_ml && item.text_ml.trim()
        ? item.text_ml
        : item.text_en;
    const utter = new SpeechSynthesisUtterance(spokenText);
    utter.rate = speechRate;
    utter.lang = speechLang === "ml" ? "ml-IN" : "en-IN";
    const availableVoices = voices.length > 0 ? voices : (window.speechSynthesis.getVoices?.() ?? []);
    const matchVoice = pickBestOfflineVoice(availableVoices, speechLang);
    if (matchVoice) utter.voice = matchVoice;
    utter.onend = () => {
      if (playTokenRef.current !== myToken) return;
      if (bounded + 1 < itemsRef.current.length) {
        setIdx(bounded + 1);
        speakAt(bounded + 1, speechRate, speechLang);
      } else {
        setPlaying(false);
        setPaused(false);
        setIdx(0);
      }
    };
    utter.onerror = () => {
      if (playTokenRef.current !== myToken) return;
      setPlaying(false);
      setPaused(false);
    };
    setIdx(bounded);
    setPlaying(true);
    setPaused(false);
    window.speechSynthesis.speak(utter);
  }

  function togglePlay() {
    if (!("speechSynthesis" in window)) return;
    if (playing && !paused) {
      window.speechSynthesis.pause();
      setPaused(true);
      return;
    }
    if (playing && paused) {
      window.speechSynthesis.resume();
      setPaused(false);
      return;
    }
    speakAt(idx, rate, lang);
  }

  function stopPlayback() {
    if (!("speechSynthesis" in window)) return;
    playTokenRef.current++;
    window.speechSynthesis.cancel();
    setPlaying(false);
    setPaused(false);
  }

  if (!supported) {
    return (
      <div class="citation-item" data-read-aloud="true" style="font-size:0.86rem; color:var(--muted);">
        🔊 Offline Bilingual Read-Aloud requires a browser supporting Web Speech Synthesis.
      </div>
    );
  }

  if (items.length === 0) return null;

  const activeItem = items[Math.min(idx, items.length - 1)];

  return (
    <div
      class="no-print"
      data-read-aloud="true"
      style={`background:var(--surface-tint-accent); border:1px solid var(--ok-border); border-radius:9px; padding:${compact ? "0.65rem 0.8rem" : "0.85rem 1rem"};`}
      role="region"
      aria-label={title}
    >
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:0.5rem;">
        <div>
          <strong style="font-size:0.92rem; color:var(--accent-dark);">🔊 {title}</strong>
          <div style="font-size:0.8rem; color:var(--muted);">
            Offline Read-Aloud · Item {idx + 1} / {items.length}
            {activeItem?.label ? ` · ${activeItem.label}` : ""}
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.35rem; align-items:center;">
          <button
            type="button"
            class="btn"
            style="padding:0.28rem 0.55rem; font-size:0.82rem;"
            onClick={() => speakAt(idx - 1)}
            aria-label="Previous audio item"
          >
            ⏮ Prev
          </button>
          <button
            type="button"
            class="btn btn-primary"
            style="padding:0.28rem 0.72rem; font-size:0.84rem;"
            onClick={togglePlay}
            aria-label="Play or pause Read-Aloud"
          >
            {playing && !paused ? "⏸ Pause" : paused ? "▶ Resume" : "▶ Listen"}
          </button>
          <button
            type="button"
            class="btn"
            style="padding:0.28rem 0.55rem; font-size:0.82rem;"
            onClick={() => speakAt(idx + 1)}
            aria-label="Next audio item"
          >
            Next ⏭
          </button>
          {playing && (
            <button
              type="button"
              class="btn"
              style="padding:0.28rem 0.55rem; font-size:0.82rem;"
              onClick={stopPlayback}
            >
              ⏹ Stop
            </button>
          )}
          <select
            aria-label="Audio playback speed"
            value={String(rate)}
            style="padding:0.24rem 0.45rem; font-size:0.82rem;"
            onChange={(e) => {
              const r = Number((e.target as HTMLSelectElement).value) || 1.0;
              setRate(r);
              if (playing) speakAt(idx, r, lang);
            }}
          >
            <option value="0.8">0.8x</option>
            <option value="0.9">0.9x</option>
            <option value="1">1.0x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.5x</option>
          </select>
          {hasMl && (
            <select
              aria-label="Audio language"
              value={lang}
              style="padding:0.24rem 0.45rem; font-size:0.82rem;"
              onChange={(e) => {
                const nextLang = (e.target as HTMLSelectElement).value === "ml" ? "ml" : "en";
                setLang(nextLang);
                if (playing) speakAt(idx, rate, nextLang);
              }}
            >
              <option value="en">EN Audio</option>
              <option value="ml">ML മലയാളം</option>
            </select>
          )}
        </div>
      </div>
      {lang === "ml" && voices.length > 0 && !mlVoiceAvailable && (
        <div style="margin-top:0.35rem; font-size:0.78rem; color:var(--warn-text);">
          Tip: Your device has no offline Malayalam (ml-IN) TTS voice installed yet; speech falls back to system default. Android / Chrome on mobile includes Malayalam offline voices.
        </div>
      )}
      {playing && activeItem && (
        <p style="margin:0.45rem 0 0; font-size:0.84rem; color:var(--text); background:var(--surface); padding:0.4rem 0.6rem; border-radius:6px; border:1px solid var(--border);">
          {(lang === "ml" && activeItem.text_ml ? activeItem.text_ml : activeItem.text_en).slice(0, 220)}
          {(lang === "ml" && activeItem.text_ml ? activeItem.text_ml : activeItem.text_en).length > 220 ? "…" : ""}
        </p>
      )}
    </div>
  );
}
