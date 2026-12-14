import { useState } from "preact/hooks";
import { buildScorecardShareText, type ScorecardPayload } from "../lib/scorecardCanvas.ts";

interface Props {
  payload: ScorecardPayload;
  compact?: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines.slice(0, maxLines);
}

async function renderScorecardPngBlob(p: ScorecardPayload): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable.");

  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, "#064e3b");
  bg.addColorStop(0.55, "#0f5132");
  bg.addColorStop(1, "#0f766e");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.beginPath();
  ctx.arc(960, 140, 260, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(64, 56, 952, 8);

  ctx.fillStyle = "#fde68a";
  ctx.font = "700 28px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("KPSC SELF-STUDY · കേരള പി.എസ്.സി OMR സ്കോർകാർഡ്", 64, 114);

  const dateLabel = p.dateIso ?? new Date().toISOString().slice(0, 10);
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = "600 24px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(`Verified +1 / −1/3 Official Marking · ${dateLabel}`, 64, 152);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 42px system-ui, -apple-system, 'Segoe UI', sans-serif";
  const titleLines = wrapTextLines(ctx, p.title, 952, 2);
  titleLines.forEach((ln, idx) => {
    ctx.fillText(ln, 64, 222 + idx * 52);
  });

  if (p.subtitle) {
    ctx.fillStyle = "#d1fae5";
    ctx.font = "600 24px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText(p.subtitle.slice(0, 72), 64, 320);
  }

  drawRoundedRect(ctx, 64, 355, 952, 285, 24);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.fillStyle = "#0f5132";
  ctx.font = "700 24px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("NET KPSC SCORE", 104, 412);

  ctx.fillStyle = "#064e3b";
  ctx.font = "900 108px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(`${p.netScore}`, 104, 526);

  const netTextW = ctx.measureText(`${p.netScore}`).width;
  ctx.fillStyle = "#475569";
  ctx.font = "700 40px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(`/ ${p.maxScore}`, 120 + netTextW, 526);

  const safeTarget = p.safeTarget100 ?? 65;
  const inSafe = p.scaled100 >= safeTarget;
  drawRoundedRect(ctx, 104, 558, 420, 48, 12);
  ctx.fillStyle = inSafe ? "#dcfce7" : "#fef3c7";
  ctx.fill();
  ctx.fillStyle = inSafe ? "#166534" : "#92400e";
  ctx.font = "700 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(
    inSafe ? `SAFE ZONE · Scaled ${p.scaled100.toFixed(1)} / 100` : `Target ${safeTarget}+ · Scaled ${p.scaled100.toFixed(1)} / 100`,
    126,
    590,
  );

  drawRoundedRect(ctx, 660, 392, 316, 212, 18);
  ctx.fillStyle = "#f0fdf4";
  ctx.fill();
  ctx.fillStyle = "#166534";
  ctx.font = "700 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("ACCURACY", 704, 444);
  ctx.font = "900 78px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(`${p.accuracy}%`, 704, 534);
  ctx.fillStyle = "#475569";
  ctx.font = "600 20px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(`Penalty −${p.penaltyLost} marks`, 704, 578);

  const stats = [
    { label: "Correct (+1)", value: String(p.correct), color: "#15803d", bg: "#f0fdf4" },
    { label: "Wrong (−1/3)", value: String(p.wrong), color: "#b91c1c", bg: "#fef2f2" },
    { label: "Skipped", value: String(p.skipped), color: "#334155", bg: "#f8fafc" },
    { label: "Cutoff Ref", value: `${safeTarget}+`, color: "#0f766e", bg: "#f0fdfa" },
  ];
  stats.forEach((st, idx) => {
    const x = 64 + idx * 244;
    drawRoundedRect(ctx, x, 672, 220, 152, 18);
    ctx.fillStyle = st.bg;
    ctx.fill();
    ctx.fillStyle = "#475569";
    ctx.font = "700 20px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText(st.label, x + 22, 720);
    ctx.fillStyle = st.color;
    ctx.font = "800 54px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText(st.value, x + 22, 790);
  });

  drawRoundedRect(ctx, 64, 856, 952, 344, 24);
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = "800 28px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("Weak-Topic Focus Areas (Priority Revision)", 104, 912);

  const topics = p.weakTopics.slice(0, 3);
  if (topics.length === 0) {
    ctx.fillStyle = "#475569";
    ctx.font = "600 24px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText("Great balance across attempted syllabus topics!", 104, 982);
  } else {
    topics.forEach((wt, i) => {
      const y = 960 + i * 76;
      const barColor = wt.pct < 50 ? "#dc2626" : wt.pct < 75 ? "#d97706" : "#16a34a";
      ctx.fillStyle = "#1e293b";
      ctx.font = "700 22px system-ui, -apple-system, 'Segoe UI', sans-serif";
      const label = wt.label.replace(/-/g, " ").slice(0, 44);
      ctx.fillText(`${i + 1}. ${label}`, 104, y);
      ctx.fillStyle = barColor;
      ctx.fillText(`${wt.pct}%`, 912, y);

      drawRoundedRect(ctx, 104, y + 14, 868, 16, 8);
      ctx.fillStyle = "#e2e8f0";
      ctx.fill();
      drawRoundedRect(ctx, 104, y + 14, Math.max(24, Math.round((868 * Math.min(100, wt.pct)) / 100)), 16, 8);
      ctx.fillStyle = barColor;
      ctx.fill();
    });
  }

  ctx.fillStyle = "#fde68a";
  ctx.font = "800 26px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("Free · No Login · 150+ KPSC Papers & 72 SCERT/NCERT Books", 64, 1262);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 28px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("https://kpsc-self-study.web.app", 64, 1304);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Canvas PNG encoding failed."));
    }, "image/png");
  });
}

export default function ScorecardShareBar({ payload, compact = false }: Props) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");

  const safeSlug = payload.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "omr";
  const shareText = buildScorecardShareText(payload);

  async function handleDownloadPng() {
    setBusy(true);
    setStatus("");
    try {
      const blob = await renderScorecardPngBlob(payload);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kpsc-scorecard-${safeSlug}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatus("Scorecard PNG saved!");
    } catch {
      setStatus("Could not render PNG in this browser.");
    } finally {
      setBusy(false);
    }
  }

  async function handleWhatsApp() {
    setBusy(true);
    setStatus("");
    try {
      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (typeof nav.share === "function" && typeof File !== "undefined") {
        const blob = await renderScorecardPngBlob(payload);
        const file = new File([blob], `kpsc-scorecard-${safeSlug}.png`, { type: "image/png" });
        if (nav.canShare?.({ files: [file] })) {
          await nav.share({
            title: `${payload.title} — KPSC Scorecard`,
            text: shareText,
            files: [file],
          });
          setStatus("Shared Scorecard PNG!");
          return;
        }
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setStatus("Share cancelled.");
        return;
      }
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
    } finally {
      setBusy(false);
    }
  }

  function handleTelegram() {
    const tUrl = `https://t.me/share/url?url=${encodeURIComponent("https://kpsc-self-study.web.app")}&text=${encodeURIComponent(shareText)}`;
    window.open(tUrl, "_blank", "noopener,noreferrer");
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shareText);
      setStatus("Copied result ✓");
      setTimeout(() => setStatus(""), 2500);
    } catch {
      setStatus("Copy blocked by browser.");
    }
  }

  return (
    <div style={`display:flex; flex-wrap:wrap; align-items:center; gap:0.45rem; ${compact ? "margin-top:0.45rem;" : "margin-top:0.75rem;"}`}>
      <button
        type="button"
        class="btn btn-primary"
        style={compact ? "font-size:0.8rem; padding:0.28rem 0.6rem;" : "font-size:0.86rem;"}
        disabled={busy}
        onClick={() => void handleDownloadPng()}
      >
        {busy ? "Rendering PNG..." : "📸 Download Scorecard PNG"}
      </button>
      <button
        type="button"
        class="btn"
        style={`background:var(--ok-bg); border-color:var(--ok-border); color:var(--ok-text); ${compact ? "font-size:0.8rem; padding:0.28rem 0.6rem;" : "font-size:0.86rem;"}`}
        disabled={busy}
        onClick={() => void handleWhatsApp()}
      >
        📲 WhatsApp Share
      </button>
      <button
        type="button"
        class="btn"
        style={`background:var(--surface-tint-info); border-color:var(--accent); color:var(--accent-dark); ${compact ? "font-size:0.8rem; padding:0.28rem 0.6rem;" : "font-size:0.86rem;"}`}
        onClick={handleTelegram}
      >
        ✈️ Telegram Share
      </button>
      <button
        type="button"
        class="btn btn-secondary"
        style={compact ? "font-size:0.8rem; padding:0.28rem 0.6rem;" : "font-size:0.86rem;"}
        onClick={() => void handleCopy()}
      >
        📋 Copy Result
      </button>
      {status && (
        <span class="badge badge-ok" style="font-size:0.78rem;">
          {status}
        </span>
      )}
    </div>
  );
}
