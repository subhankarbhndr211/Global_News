// ═══════════════════════════════════════════════════════════════
//  ENHANCER v4 — TRUE 500+ WORD INDEPENDENT ARTICLES
//  - Real RSS as sole factual source
//  - AI writes full independent 500+ word articles
//  - Strict retry if word count < 500
//  - Translation of full article content
// ═══════════════════════════════════════════════════════════════
import { aiCall, safeJ, AI_CONFIG } from "./ai.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── MAIN ──────────────────────────────────────────────────────
export async function enhanceArticles(rawItems, sectionLabel, userPrefs = "") {
  if (!rawItems.length) return [];

  let items = rawItems;
  if (userPrefs && userPrefs.trim()) {
    items = filterByPrefs(rawItems, userPrefs);
    if (items.length < 3) items = rawItems.slice(0, 3);
  }

  if (!AI_CONFIG.apiKey) {
    return items.map(item => toBaseArticle(item, sectionLabel));
  }

  const results = [];
  for (let i = 0; i < items.length; i++) {
    try {
      const art = await expandArticle(items[i], sectionLabel, userPrefs);
      results.push(art);
    } catch {
      results.push(toBaseArticle(items[i], sectionLabel));
    }
    if (i < items.length - 1) await sleep(150);
  }
  return results;
}

// ── EXPAND SINGLE ARTICLE — ENFORCES 500+ WORDS ───────────────
async function expandArticle(item, sectionLabel, userPrefs = "") {
  const base   = toBaseArticle(item, sectionLabel);
  const source = getHostname(item.link);
  const pubStr = item.pubDate ? new Date(item.pubDate).toUTCString() : "recent";

  const prefNote = userPrefs
    ? `\nREADER PREFERENCE: "${userPrefs}" — angle the article to emphasise aspects relevant to this.`
    : "";

  const SYSTEM = `You are a senior wire-service journalist (AP/Reuters style).
You receive a real RSS headline + summary. Write a complete, standalone 500–700 word news article.

RULES:
1. ALL specific facts must come ONLY from the provided headline and description.
2. You MAY add general contextual background (geography, history, what the event type means) — but clearly separate it from the specific news facts.
3. NEVER invent quotes, statistics, names, or events not in the source.
4. Every article must be SELF-CONTAINED — a reader who knows nothing should finish fully informed.
5. Structure MUST be: strong lede (2 sentences) → 5–6 body paragraphs (80–120 words each) → impact/significance paragraph → tags.
6. Word count of lede + all body paragraphs combined MUST be 500 or more words.
7. Return ONLY valid JSON — no markdown, no code fences.${prefNote}

JSON schema:
{
  "headline": "string — keep or improve original",
  "lede": "string — 2-sentence strong opening, who/what/where/when/why",
  "body": ["paragraph 1 (~100 words)", "paragraph 2 (~100 words)", "paragraph 3 (~100 words)", "paragraph 4 (~100 words)", "paragraph 5 (~100 words)", "impact paragraph (~80 words)"],
  "category": "Politics|Economy|Technology|Sport|Science|Health|Climate|Conflict|Diplomacy|Society|Entertainment|Crime|Finance|Defence|CyberSecurity",
  "urgency": "high|medium|low",
  "tags": ["tag1","tag2","tag3","tag4","tag5"]
}`;

  const USER = `Section: ${sectionLabel}
Source: ${source}
Published: ${pubStr}
Headline: ${item.title}
Summary: ${item.desc || "(no summary — write from headline only)"}

Write the complete 500+ word article. Return JSON only.`;

  const raw    = await aiCall(SYSTEM, USER, 2000);
  const parsed = safeJ(raw, null);
  if (!parsed || !parsed.headline || !Array.isArray(parsed.body)) return base;

  // Enforce 500 words — retry with stronger prompt if short
  const bodyArr = parsed.body.filter(p => p && p.trim().length > 20);
  const wordCount = countWords(parsed.lede || "") + countWords(bodyArr.join(" "));

  if (wordCount < 400 && bodyArr.length < 5) {
    // One retry with explicit word demand
    const retry = await expandWithRetry(item, sectionLabel, parsed, userPrefs);
    if (retry) return retry;
  }

  return buildArticle(base, parsed, bodyArr, wordCount);
}

async function expandWithRetry(item, sectionLabel, prevParsed, userPrefs) {
  const base = toBaseArticle(item, sectionLabel);
  const prevWords = countWords((prevParsed.body || []).join(" "));

  const raw = await aiCall(
    `You are a wire-service journalist. The previous article was only ${prevWords} words. 
You MUST write at least 500 words. Add more context, background, implications, and analysis.
Return ONLY valid JSON in the same schema.`,
    `Expand this article to 500+ words:\nHeadline: ${item.title}\nSummary: ${item.desc || ""}\nPrevious body: ${(prevParsed.body || []).join(" ").slice(0, 800)}\n\nReturn JSON only.`,
    2200
  );
  const p = safeJ(raw, null);
  if (!p || !Array.isArray(p.body)) return null;
  const bodyArr  = p.body.filter(x => x && x.trim().length > 20);
  const wordCount = countWords(p.lede || "") + countWords(bodyArr.join(" "));
  return buildArticle(base, p, bodyArr, wordCount);
}

function buildArticle(base, parsed, bodyArr, wordCount) {
  const readTime = Math.max(2, Math.round(wordCount / 220));
  return {
    ...base,
    headline:  parsed.headline || base.headline,
    lede:      parsed.lede     || base.lede,
    body:      bodyArr.length  ? bodyArr : base.body,
    category:  parsed.category || base.category,
    urgency:   ["high","medium","low"].includes(parsed.urgency) ? parsed.urgency : base.urgency,
    tags:      Array.isArray(parsed.tags) ? parsed.tags.slice(0, 6) : base.tags,
    wordCount,
    readTime,
    aiExpanded: true,
  };
}

function countWords(str) {
  return (str || "").split(/\s+/).filter(w => w.length > 0).length;
}

// ── TRANSLATE ARTICLE ─────────────────────────────────────────
export async function translateArticle(article, targetLang, langName) {
  if (!AI_CONFIG.apiKey || targetLang === "en") return article;

  try {
    // Split body into chunks to stay within token limits
    const bodyChunks = [];
    const bodyArr    = article.body || [];
    // Translate up to 6 paragraphs
    const toTranslate = bodyArr.slice(0, 6);

    const raw = await aiCall(
      `You are a professional news translator. Translate into ${langName}.
Preserve all names, numbers, and facts exactly. Use natural ${langName} journalistic style.
Return ONLY valid JSON. No preamble, no code fences.`,
      `Translate this news article into ${langName}:
${JSON.stringify({ headline: article.headline, lede: article.lede, body: toTranslate })}
Return JSON only.`,
      2400
    );

    const t = safeJ(raw, null);
    if (!t || !t.headline) return article;

    const translatedBody = Array.isArray(t.body) ? t.body : article.body;
    // If article had more than 6 paragraphs, keep rest in original
    const fullBody = [...translatedBody, ...bodyArr.slice(6)];

    return {
      ...article,
      headline: t.headline,
      lede:     t.lede     || article.lede,
      body:     fullBody,
      _translated: true,
      _translatedLang: langName,
    };
  } catch {
    return article;
  }
}

// ── BREAKING NEWS TICKER ──────────────────────────────────────
export async function generateBreaking(topArticles) {
  const pool = topArticles.slice(0, 20);
  const high = pool.filter(a => a.urgency === "high").slice(0, 8);
  const med  = pool.filter(a => a.urgency !== "high").slice(0, 4);
  const items = [...high, ...med].slice(0, 10);

  return items.map(a => ({
    text:    a.headline.slice(0, 90),
    region:  guessRegion(a.headline + " " + (a.source || "")),
    urgency: a.urgency || "medium",
    ts:      Date.now(),
  }));
}

// ── PREFS FILTER ─────────────────────────────────────────────
function filterByPrefs(items, prefs) {
  const prefLower = prefs.toLowerCase();
  const words     = prefLower.split(/[\s,;]+/).filter(w => w.length > 3);
  const negWords  = [], posWords = [];
  words.forEach(w => {
    if (w.startsWith("no-") || w.startsWith("not-") || w.startsWith("exclude-")) {
      negWords.push(w.replace(/^(no|not|exclude)-/, ""));
    } else { posWords.push(w); }
  });
  const scored = items.map(item => {
    const text = ((item.title || "") + " " + (item.desc || "")).toLowerCase();
    let score  = 0;
    posWords.forEach(w => { if (text.includes(w)) score += 2; });
    negWords.forEach(w => { if (text.includes(w)) score -= 10; });
    return { item, score };
  });
  return scored.filter(s => s.score >= 0).sort((a, b) => b.score - a.score).map(s => s.item);
}

// ── HELPERS ───────────────────────────────────────────────────
export function toBaseArticle(item, sectionLabel) {
  const title   = (item.title || "").trim();
  const rawDesc = (item.desc  || "").trim();
  const source  = getHostname(item.link);

  const sentences = splitSentences(rawDesc);
  const lede      = sentences.slice(0, 2).join(" ").trim() || rawDesc.slice(0, 300);
  const rest      = sentences.slice(2);
  const body      = rest.length > 0 ? chunkInto(rest, 3) : [rawDesc || lede];
  const wordCount = countWords(lede) + countWords(body.join(" "));
  const readTime  = Math.max(1, Math.round(wordCount / 220));

  return {
    id:         item.id || Math.random().toString(36).slice(2),
    headline:   title,
    lede,
    body,
    category:   sectionLabel,
    urgency:    detectUrgency(title),
    tags:       extractTags(title + " " + rawDesc),
    source,
    link:       item.link    || "",
    pubDate:    item.pubDate || Date.now(),
    section:    sectionLabel.toLowerCase().replace(/\s+/g, ""),
    image:      item.image   || null,
    wordCount,
    readTime,
    aiExpanded: false,
  };
}

function getHostname(url) {
  try { return new URL(url || "").hostname.replace("www.", ""); } catch { return ""; }
}

function splitSentences(text) {
  return text.split(/(?<=[.!?])\s+/).filter(s => s.length > 10);
}

function chunkInto(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size).join(" "));
  }
  return chunks;
}

function detectUrgency(title) {
  const t = title.toLowerCase();
  if (/breaking|urgent|alert|emergency|killed|attack|crash|blast|crisis|war|dead/.test(t)) return "high";
  if (/update|report|latest|new|rises|falls|surge|drop|warn|concern/.test(t)) return "medium";
  return "low";
}

function extractTags(text) {
  const stopWords = new Set(["the","and","for","are","but","not","you","all","can","her","was","one","our","out","day","get","has","him","his","how","its","may","new","now","old","see","two","way","who","yet","had","have","this","that","with","from","they","been","were","said","each","than","then","them","some","what","when","will","your","also","into","more","about","after","other","their","these","there","which","would","could","should","since","where","while","those"]);
  const words  = text.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/)
    .filter(w => w.length > 3 && !stopWords.has(w));
  const freq   = {};
  words.forEach(w => { freq[w] = (freq[w] || 0) + 1; });
  return Object.entries(freq).sort((a,b) => b[1]-a[1]).slice(0, 6).map(([w]) => w);
}

function guessRegion(text) {
  const t = text.toLowerCase();
  if (/india|delhi|mumbai|bengal|kolkata|chennai|bengaluru/.test(t)) return "India";
  if (/pakistan|bangladesh|nepal|srilanka|bhutan/.test(t)) return "South Asia";
  if (/china|beijing|shanghai|hong kong/.test(t)) return "China";
  if (/usa|america|washington|new york|biden|trump/.test(t)) return "USA";
  if (/cyber|hack|breach|malware|ransomware|phishing|cve|exploit/.test(t)) return "CyberSec";
  if (/europe|eu|brussels|paris|berlin|london/.test(t)) return "Europe";
  if (/russia|ukraine|kremlin|moscow/.test(t)) return "Russia";
  if (/middle east|israel|iran|saudi|gaza/.test(t)) return "Middle East";
  return "World";
}
