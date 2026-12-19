#!/usr/bin/env node
/**
 * Daily Current Affairs Updater (Zero-Cost, Official RSS Sources)
 * Fetches verified headlines from PIB India & Akashvani News RSS feeds,
 * filters for Kerala PSC exam relevance, deduplicates, and updates
 * content/current-affairs/daily.json.
 *
 * Run manually: node pipelines/ts/update-daily-ca.mjs
 * Automated via: .github/workflows/daily-ca.yml (daily at 00:30 UTC / 06:00 IST)
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const DAILY_PATH = path.join(ROOT, "content", "current-affairs", "daily.json");

const FEEDS = [
  {
    name: "PIB India (Press Information Bureau)",
    url: "https://www.pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3",
    tier: "A",
  },
  {
    name: "Akashvani News (All India Radio)",
    url: "https://www.newsonair.gov.in/feed/",
    tier: "A",
  },
];

const PSC_KEYWORDS = [
  "kerala", "keralam", "bill", "act", "parliament", "supreme court", "cabinet",
  "award", "nobel", "padma", "arjuna", "isro", "nasa", "summit", "brics", "g20",
  "rbi", "niti aayog", "census", "scheme", "yojana", "mission", "index", "unesco",
  "tiger", "wildlife", "climate", "treaty", "appointment", "governor", "chief justice",
  "election", "commission", "constitution", "amendment", "economy", "gdp", "budget",
  "asian games", "commonwealth", "olympic", "world cup", "chess", "badminton", "cricket",
];

function decodeXml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(xml) {
  const items = [];
  const itemRegex = /<item[\s\S]*?<\/item>/gi;
  const matches = xml.match(itemRegex) || [];
  for (const block of matches) {
    const title = decodeXml((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
    const link = decodeXml((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1]);
    const desc = decodeXml((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1]);
    const pubDate = decodeXml((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1]);
    if (title && link) {
      items.push({ title, link, desc, pubDate });
    }
  }
  return items;
}

function inferCategory(text) {
  const t = text.toLowerCase();
  if (t.includes("kerala") || t.includes("keralam")) return "Keralam";
  if (t.includes("award") || t.includes("nobel") || t.includes("padma") || t.includes("puraskar")) return "Awards";
  if (t.includes("isro") || t.includes("nasa") || t.includes("space") || t.includes("ai ") || t.includes("science")) return "Science & Tech";
  if (t.includes("game") || t.includes("cup") || t.includes("medal") || t.includes("sport") || t.includes("chess")) return "Sports";
  if (t.includes("bill") || t.includes("act") || t.includes("supreme court") || t.includes("constitution") || t.includes("cabinet")) return "Polity & Governance";
  if (t.includes("rbi") || t.includes("gdp") || t.includes("budget") || t.includes("economy") || t.includes("scheme")) return "Economy & Schemes";
  if (t.includes("summit") || t.includes("brics") || t.includes("un ") || t.includes("unesco")) return "International";
  return "National";
}

function isPscRelevant(title, desc) {
  const hay = `${title} ${desc}`.toLowerCase();
  return PSC_KEYWORDS.some((kw) => hay.includes(kw));
}

function toIsoDate(pubDate) {
  const d = pubDate ? new Date(pubDate) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

async function fetchFeed(feed) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(feed.url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        "Accept-Language": "en-IN,en;q=0.9",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const items = parseRssItems(xml);
    return { ok: true, items: items.map((it) => ({ ...it, feed })) };
  } catch (err) {
    console.warn(`[daily-ca] Skipping ${feed.name}: ${err.message}`);
    return { ok: false, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const existing = JSON.parse(fs.readFileSync(DAILY_PATH, "utf8"));
  const existingUrls = new Set(existing.items.map((it) => it.citation?.url).filter(Boolean));
  const existingIds = new Set(existing.items.map((it) => it.id));

  const fetched = [];
  let succeededFeeds = 0;
  for (const feed of FEEDS) {
    const result = await fetchFeed(feed);
    if (result.ok) succeededFeeds++;
    fetched.push(...result.items);
  }

  if (succeededFeeds === 0) {
    console.warn("[daily-ca] WARNING: All official RSS feeds failed or timed out; leaving daily.json untouched.");
    return;
  }

  let added = 0;
  const newItems = [];
  for (const raw of fetched) {
    if (added >= 6) break;
    if (existingUrls.has(raw.link)) continue;
    if (!isPscRelevant(raw.title, raw.desc)) continue;

    const date = toIsoDate(raw.pubDate);
    const hash = crypto.createHash("sha1").update(raw.link).digest("hex").slice(0, 8);
    const id = `ca-${date}-${hash}`;
    if (existingIds.has(id)) continue;

    const summary = raw.desc && raw.desc.length > 25 ? raw.desc.slice(0, 320) : raw.title;
    newItems.push({
      id,
      date,
      category: inferCategory(`${raw.title} ${raw.desc}`),
      title_en: raw.title,
      title_ml: raw.title,
      summary_en: summary,
      summary_ml: `${summary} (ഔദ്യോഗിക ${raw.feed.name} വാർത്താക്കുറിപ്പ്)`,
      psc_angle_en: "Auto-synced from official government feed. Verify key dates, ministries, and beneficiaries for Prelims.",
      psc_angle_ml: "ഔദ്യോഗിക വാർത്താ ഫീഡിൽ നിന്ന് ശേഖരിച്ചത് — തീയതി, മന്ത്രാലയം, പ്രധാന വസ്തുതകൾ എന്നിവ ശ്രദ്ധിക്കുക.",
      citation: {
        label: raw.feed.name,
        url: raw.link,
        tier: raw.feed.tier,
      },
    });
    existingUrls.add(raw.link);
    existingIds.add(id);
    added++;
  }

  if (added === 0) {
    console.log(
      `[daily-ca] Checked ${succeededFeeds}/${FEEDS.length} feed(s) (${fetched.length} headlines); 0 new PSC-relevant items — skipping no-op write.`,
    );
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  existing.last_updated = today;
  existing.items = [...newItems, ...existing.items]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 45);

  fs.writeFileSync(DAILY_PATH, JSON.stringify(existing, null, 2) + "\n", "utf8");
  console.log(`[daily-ca] Updated daily.json: +${added} new items, total ${existing.items.length}, last_updated=${today}`);
}

main().catch((err) => {
  console.error("[daily-ca] Failed:", err);
  process.exit(1);
});
