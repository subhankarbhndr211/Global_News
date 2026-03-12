// ═══════════════════════════════════════════════════════════════
//  GLOBAL NEWSWIRE v6 — INDIA PRIORITY EDITION
//  Features:
//    • India tab FIRST with comprehensive national coverage
//    • 500+ word articles on every story (AI-expanded)
//    • Multi-AI: Groq / Claude / OpenAI / Gemini
//    • 30+ language support with live translation
//    • Live RSS from 50+ sources
//    • Copyright-free images (Wikimedia + Picsum)
//    • AI-WAF security
//  Run: PORT=3001 node server.js
// ═══════════════════════════════════════════════════════════════
import http              from "node:http";
import fs                from "node:fs";
import path              from "node:path";
import { fileURLToPath } from "node:url";
import { waf, getStats } from "./api/middleware/waf.js";
import { fetchSection }  from "./rss.js";
import { enhanceArticles, generateBreaking, toBaseArticle } from "./enhancer.js";
import { resolveImages } from "./images.js";
import { AI_CONFIG, AI_PROVIDERS } from "./ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CFG_FILE  = path.join(__dirname, ".gnw_config.json");
const PORT      = process.env.PORT || 3001;

// ── CONFIG — API KEY IS NEVER SAVED TO DISK ───────────────────
// API keys only come from:
//   1. Environment variables (Render/Railway dashboard) — recommended for hosting
//   2. Browser UI entry (stored in memory only, lost on server restart)
// Provider + model preference saved to .gnw_config.json (no secrets)

function loadConfig() {
  try {
    const raw = fs.readFileSync(CFG_FILE, "utf8");
    const cfg = JSON.parse(raw);
    // Only load non-secret settings from file
    if (cfg.provider) AI_CONFIG.provider = cfg.provider;
    if (cfg.model)    AI_CONFIG.model    = cfg.model;
    // NEVER load apiKey from file
    return cfg;
  } catch { return {}; }
}

function saveConfig(obj) {
  // Strip apiKey before writing — never persist the key to disk
  const { apiKey: _drop, ...safe } = obj;
  const existing = (() => { try { return JSON.parse(fs.readFileSync(CFG_FILE,"utf8")); } catch { return {}; } })();
  // Also strip any previously saved apiKey from existing config
  const { apiKey: _old, ...existingSafe } = existing;
  try { fs.writeFileSync(CFG_FILE, JSON.stringify({ ...existingSafe, ...safe }, null, 2)); } catch {}
}

loadConfig();

// ── LOAD API KEY FROM ENVIRONMENT VARIABLES (hosting platforms) ──
// Set these in Render/Railway dashboard under Environment Variables:
//   GROQ_API_KEY    = gsk_...
//   OPENAI_API_KEY  = sk-...
//   ANTHROPIC_KEY   = sk-ant-...
//   GEMINI_API_KEY  = AIza...
(function loadEnvKeys() {
  const envMap = [
    { env: "GROQ_API_KEY",   provider: "groq",   prefix: "gsk_" },
    { env: "OPENAI_API_KEY",  provider: "openai",  prefix: "sk-" },
    { env: "ANTHROPIC_KEY",   provider: "claude",  prefix: "sk-ant-" },
    { env: "GEMINI_API_KEY",  provider: "gemini",  prefix: "AIza" },
    { env: "GROQ_KEY",        provider: "groq",   prefix: "gsk_" },
    { env: "CLAUDE_KEY",      provider: "claude",  prefix: "sk-ant-" },
  ];
  for (const { env, provider } of envMap) {
    const val = process.env[env]?.trim();
    if (val && val.length > 10) {
      AI_CONFIG.apiKey   = val;
      AI_CONFIG.provider = provider;
      console.log("[config] API key loaded from env: " + env + " (" + provider + ")");
      break; // Use first found key
    }
  }
})();

// ── SECTION CONFIG — INDIA FIRST ─────────────────────────────
const SECTIONS = [
  // ── Row 1: India Focus ──
  { key:"india",         label:"India",            icon:"🇮🇳", style:"hero", rssKey:"india",        count:15, priority:1,  row:1 },
  { key:"indianbiz",     label:"India Business",   icon:"📈", style:"list", rssKey:"indianbiz",     count:12, priority:2,  row:1 },
  { key:"indiansport",   label:"India Sports",     icon:"🏏", style:"grid", rssKey:"indiansport",   count:10, priority:3,  row:1 },
  { key:"westbengal",    label:"West Bengal",      icon:"🐯", style:"grid", rssKey:"westbengal",    count:12, priority:4,  row:1 },
  { key:"cybersec",      label:"Cyber Security",   icon:"🔐", style:"grid", rssKey:"cybersec",      count:15, priority:5,  row:1 },
  { key:"technology",    label:"Technology",       icon:"💻", style:"grid", rssKey:"technology",    count:10, priority:6,  row:1 },
  { key:"science",       label:"Science & Health", icon:"🔬", style:"grid", rssKey:"science",       count:10, priority:7,  row:1 },
  { key:"entertainment", label:"Entertainment",    icon:"🎬", style:"grid", rssKey:"entertainment", count:8,  priority:8,  row:1 },
  // ── Row 2: World Focus ──
  { key:"top",           label:"World News",       icon:"🌍", style:"hero", rssKey:"top",           count:12, priority:9,  row:2 },
  { key:"bangladesh",    label:"Bangladesh",       icon:"🇧🇩", style:"grid", rssKey:"bangladesh",   count:10, priority:10, row:2 },
  { key:"pakistan",      label:"Pakistan",         icon:"🇵🇰", style:"grid", rssKey:"pakistan",     count:10, priority:11, row:2 },
  { key:"china",         label:"China",            icon:"🇨🇳", style:"grid", rssKey:"china",        count:10, priority:12, row:2 },
  { key:"business",      label:"Business",         icon:"💼", style:"list", rssKey:"business",      count:10, priority:13, row:2 },
  { key:"sports",        label:"Sports",           icon:"⚽", style:"grid", rssKey:"sports",        count:10, priority:14, row:2 },
  { key:"us",            label:"United States",    icon:"🇺🇸", style:"list", rssKey:"us",           count:8,  priority:15, row:2 },
  { key:"middleeast",    label:"Middle East",      icon:"🕌", style:"list", rssKey:"middleeast",    count:8,  priority:16, row:2 },
];

// Extra India RSS feeds added to rss.js INDIA_EXTRA


// Note: Telegram/Discord/X require auth tokens - not accessible via public RSS.
// Reddit provides native RSS on every subreddit (/.rss suffix) — best public source.
// X (Twitter) removed public RSS in 2023. Telegram channels require bot tokens.
// Discord has no public RSS. Coverage above maximises real public cyber intel feeds.


// ── STORE ─────────────────────────────────────────────────────
const STORE = {
  sections:     {},
  breaking:     [],
  updatedAt:    null,
  isGenerating: false,
  lastError:    null,
  fetchStats:   {},
};

// ── SSE CLIENTS ───────────────────────────────────────────────
const SSE = new Set();
const broadcast = msg => { const d = `data: ${JSON.stringify(msg)}\n\n`; SSE.forEach(c => { try { c.write(d); } catch {} }); };

const sendJSON = (res, s, o) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
const readBody = req => new Promise(ok => { let b=""; req.on("data",c=>{b+=c;}); req.on("end",()=>{ try{ok(JSON.parse(b));}catch{ok({});} }); req.on("error",()=>ok({})); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── CUSTOM RSS FETCHER FOR INDIA FEEDS ───────────────────────
// fetchCustomFeeds: uses RSS_SOURCES from rss.js via fetchSection
// All custom feeds (WB, cyber, BD, PK, CN) are now in rss.js RSS_SOURCES
// This function is kept for backward compat but simply wraps fetchSection
async function fetchCustomFeeds(urls, limit) {
  // urls param ignored - feeds live in rss.js RSS_SOURCES now
  // Caller should use fetchSection(key, limit) directly
  return [];
}

// ── PIPELINE ──────────────────────────────────────────────────
async function runPipeline(userPrefs = "") {
  if (STORE.isGenerating) return;
  STORE.isGenerating = true;
  STORE.lastError    = null;
  broadcast({ type:"start", ts:Date.now(), hasPrefs:!!userPrefs });
  if (userPrefs) broadcast({ type:"prefs", msg:"AI filtering: "+userPrefs.slice(0,60) });

  for (const sec of SECTIONS) {
    broadcast({ type:"progress", section:sec.key, label:sec.label, status:"fetching", step:"📡 Fetching RSS..." });
    try {
      // Fetch raw RSS items
      // All feeds are in rss.js RSS_SOURCES — one unified path
      let raw = await fetchSection(sec.rssKey, sec.count + 8);

      STORE.fetchStats[sec.key] = { rssCount: raw.length };
      broadcast({ type:"progress", section:sec.key, label:sec.label, status:"enhancing", step:`✓ ${raw.length} articles — expanding to 500+ words...` });

      // Expand articles to 500+ words
      let articles = await enhanceArticles(raw.slice(0, sec.count), sec.label, userPrefs);

      // Tag with id + section
      const tagged = articles.map((a, i) => ({ id:`${sec.key}-${Date.now()}-${i}`, section:sec.key, ...a }));

      // Resolve copyright-free images
      broadcast({ type:"progress", section:sec.key, label:sec.label, status:"imaging", step:"🖼 Finding images..." });
      try {
        STORE.sections[sec.key] = await resolveImages(tagged);
      } catch {
        STORE.sections[sec.key] = tagged;
      }

      STORE.fetchStats[sec.key].count = STORE.sections[sec.key].length;
      broadcast({ type:"progress", section:sec.key, label:sec.label, status:"done", count:STORE.sections[sec.key].length });

    } catch(err) {
      STORE.sections[sec.key] = [];
      broadcast({ type:"progress", section:sec.key, label:sec.label, status:"error", error:err.message });
    }
    await sleep(100);
  }

  // Breaking news — works with OR without AI key
  try {
    // Pool from all sections, prioritise high urgency
    const all = Object.values(STORE.sections).flat();
    const high = all.filter(a => a.urgency === "high").slice(0, 12);
    const med  = all.filter(a => a.urgency === "medium").slice(0, 8);
    const pool = [...high, ...med].slice(0, 15);

    if (AI_CONFIG.apiKey && pool.length > 0) {
      // With AI: generate polished ticker text
      try {
        STORE.breaking = await generateBreaking(pool);
      } catch {
        STORE.breaking = buildBreakingFromArticles(pool);
      }
    } else {
      // Without AI: build directly from article headlines
      STORE.breaking = buildBreakingFromArticles(pool);
    }
    broadcast({ type:"breaking", items: STORE.breaking });
  } catch { STORE.breaking = []; }

  STORE.updatedAt    = Date.now();
  STORE.isGenerating = false;
  broadcast({ type:"complete", updatedAt:STORE.updatedAt, total:Object.values(STORE.sections).reduce((n,s)=>n+s.length,0) });
}

// Build breaking ticker without AI key
function buildBreakingFromArticles(arts) {
  const regionMap = {
    india: "India", indianbiz: "India Biz", indiansport: "India Sport",
    westbengal: "West Bengal", top: "World", us: "USA", middleeast: "Middle East",
    china: "China", pakistan: "Pakistan", bangladesh: "Bangladesh",
    cybersec: "Cyber", technology: "Tech", business: "Business",
  };
  return arts.slice(0, 12).map(a => ({
    text:    (a.headline || "").slice(0, 90),
    region:  regionMap[a.section] || regionMap[a.category] || guessRegion(a.headline || ""),
    urgency: a.urgency || "medium",
    ts:      a.pubDate || Date.now(),
  }));
}

function guessRegion(text) {
  const t = text.toLowerCase();
  if (/india|delhi|mumbai|bengal|kolkata/.test(t)) return "India";
  if (/pakistan|islamabad|karachi/.test(t))        return "Pakistan";
  if (/bangladesh|dhaka/.test(t))                  return "Bangladesh";
  if (/china|beijing|shanghai/.test(t))            return "China";
  if (/usa|america|washington|biden|trump/.test(t)) return "USA";
  if (/cyber|hack|breach|malware|ransomware/.test(t)) return "Cyber";
  if (/europe|eu|paris|berlin/.test(t))            return "Europe";
  if (/middle east|israel|iran|saudi|gaza/.test(t)) return "Middle East";
  return "World";
}

// Auto-refresh every 30 min
setInterval(() => { if (!STORE.isGenerating) runPipeline(); }, 30*60*1000);

// ═══════════════════════════════════════════════════════════════
//  HTML PAGE
// ═══════════════════════════════════════════════════════════════
function buildHTML() {
  const secCfg = JSON.stringify(Object.fromEntries(SECTIONS.map(s=>[s.key,{label:s.label,icon:s.icon,style:s.style}])));
  const provCfg = JSON.stringify(AI_PROVIDERS);

  const LANGUAGES = [
    {code:"en",name:"English",native:"English"},
    {code:"hi",name:"Hindi",native:"हिन्दी"},
    {code:"bn",name:"Bengali",native:"বাংলা"},
    {code:"te",name:"Telugu",native:"తెలుగు"},
    {code:"mr",name:"Marathi",native:"मराठी"},
    {code:"ta",name:"Tamil",native:"தமிழ்"},
    {code:"gu",name:"Gujarati",native:"ગુજરાતી"},
    {code:"kn",name:"Kannada",native:"ಕನ್ನಡ"},
    {code:"ml",name:"Malayalam",native:"മലയാളം"},
    {code:"pa",name:"Punjabi",native:"ਪੰਜਾਬੀ"},
    {code:"ur",name:"Urdu",native:"اردو"},
    {code:"or",name:"Odia",native:"ଓଡ଼ିଆ"},
    {code:"as",name:"Assamese",native:"অসমীয়া"},
    {code:"zh",name:"Chinese",native:"中文"},
    {code:"ar",name:"Arabic",native:"العربية"},
    {code:"fr",name:"French",native:"Français"},
    {code:"de",name:"German",native:"Deutsch"},
    {code:"es",name:"Spanish",native:"Español"},
    {code:"pt",name:"Portuguese",native:"Português"},
    {code:"ru",name:"Russian",native:"Русский"},
    {code:"ja",name:"Japanese",native:"日本語"},
    {code:"ko",name:"Korean",native:"한국어"},
    {code:"tr",name:"Turkish",native:"Türkçe"},
    {code:"it",name:"Italian",native:"Italiano"},
    {code:"nl",name:"Dutch",native:"Nederlands"},
    {code:"pl",name:"Polish",native:"Polski"},
    {code:"uk",name:"Ukrainian",native:"Українська"},
    {code:"id",name:"Indonesian",native:"Bahasa Indonesia"},
    {code:"ms",name:"Malay",native:"Bahasa Melayu"},
    {code:"sw",name:"Swahili",native:"Kiswahili"},
    {code:"fa",name:"Persian",native:"فارسی"},
    {code:"he",name:"Hebrew",native:"עברית"},
  ];

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Global Newswire — India & World Live News</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;0,900;1,400&family=Source+Sans+3:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;600&display=swap" rel="stylesheet"/>
<style>
:root{
  --red:#C41E3A;--navy:#0A2342;--saffron:#FF9933;--green:#138808;--ashoka:#000080;
  --ink:#111;--ink2:#2D2D2D;--ink3:#4A4A4A;--ink4:#777;--ink5:#AAA;
  --rule:#DCDCDC;--rule2:#EFEFEF;
  --bg:#FFF;--bg2:#F9F8F5;--bg3:#F2F0EB;--bg4:#ECEAE4;
}
*{box-sizing:border-box;margin:0;padding:0}
html{font-size:16px;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
body{background:var(--bg);color:var(--ink);font-family:'Source Sans 3',sans-serif;line-height:1.5}
a{color:inherit;text-decoration:none}
button{cursor:pointer;border:none;background:none;font-family:inherit}
::-webkit-scrollbar{width:5px;height:5px}
::-webkit-scrollbar-track{background:#f0ede8}
::-webkit-scrollbar-thumb{background:#bbb;border-radius:3px}

/* ── INDIA BAR ── */
.india-bar{background:linear-gradient(90deg,var(--saffron),#fff 33%,#fff 66%,var(--green));height:4px;}

/* ── UTILITY BAR ── */
.util-bar{background:var(--navy);color:rgba(255,255,255,.8);font-size:11px;padding:5px 20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
.util-left{display:flex;align-items:center;gap:14px}
.util-links a{color:rgba(255,255,255,.5);margin-right:12px;font-size:10.5px}
.util-links a:hover{color:#fff}
.util-right{display:flex;align-items:center;gap:10px}
.waf-pill{display:flex;align-items:center;gap:5px;color:rgba(255,255,255,.45);font-size:10px}
.waf-dot{width:6px;height:6px;border-radius:50%;background:#4ade80;animation:blink 2s infinite}
@keyframes blink{0%,100%{opacity:1}50%{opacity:.3}}

/* ── LANGUAGE SELECTOR ── */
.lang-wrap{position:relative}
.lang-btn{display:flex;align-items:center;gap:6px;color:rgba(255,255,255,.75);font-size:11px;padding:4px 10px;border:1px solid rgba(255,255,255,.2);border-radius:3px;background:rgba(255,255,255,.07);cursor:pointer;white-space:nowrap}
.lang-btn:hover{background:rgba(255,255,255,.15);color:#fff}
.lang-dropdown{display:none;position:absolute;right:0;top:calc(100% + 6px);background:#fff;border:1px solid var(--rule);border-radius:4px;box-shadow:0 8px 32px rgba(0,0,0,.18);z-index:500;width:320px;max-height:420px;overflow-y:auto}
.lang-dropdown.open{display:block}
.lang-search-wrap{padding:10px;border-bottom:1px solid var(--rule2);position:sticky;top:0;background:#fff}
.lang-search{width:100%;padding:7px 10px;border:1.5px solid var(--rule);border-radius:3px;font-size:12px;font-family:'Source Sans 3',sans-serif;outline:none}
.lang-search:focus{border-color:var(--navy)}
.lang-grid{display:grid;grid-template-columns:1fr 1fr;gap:0}
.lang-opt{padding:9px 14px;font-size:12px;cursor:pointer;border-bottom:1px solid var(--rule2);display:flex;align-items:center;justify-content:space-between;transition:background .1s}
.lang-opt:hover{background:var(--bg2)}
.lang-opt.active{background:#EEF2FF;color:var(--navy);font-weight:700}
.lang-opt-native{font-size:11px;color:var(--ink4)}
.lang-opt.active .lang-opt-native{color:var(--navy)}
.translate-notice{font-size:10px;color:#7D5500;background:#FFFBEB;padding:6px 14px;border-bottom:1px solid #F59E0B}

/* ── AI PROVIDER BADGE ── */
.ai-badge{font-size:9.5px;font-weight:700;letter-spacing:.5px;padding:3px 8px;border-radius:2px;border:1px solid rgba(255,255,255,.25);color:rgba(255,255,255,.7);cursor:pointer;white-space:nowrap}
.ai-badge:hover{background:rgba(255,255,255,.12);color:#fff}

/* ── AI SETTINGS MODAL ── */
.modal-overlay{display:none;position:fixed;inset:0;background:rgba(10,20,40,.72);z-index:300;align-items:center;justify-content:center;backdrop-filter:blur(2px)}
.modal-overlay.open{display:flex}
.modal{background:#fff;width:min(640px,95vw);max-height:90vh;overflow-y:auto;border-radius:4px;box-shadow:0 24px 80px rgba(0,0,0,.3)}
.modal-hdr{background:var(--navy);padding:18px 24px;display:flex;justify-content:space-between;align-items:center}
.modal-hdr-title{font-family:'Playfair Display',serif;font-size:20px;font-weight:700;color:#fff}
.modal-close{color:rgba(255,255,255,.6);font-size:26px;line-height:1;cursor:pointer}
.modal-close:hover{color:#fff}
.modal-body{padding:28px 28px 24px}
.modal-section{margin-bottom:22px}
.modal-label{font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink4);margin-bottom:10px;font-family:'Source Sans 3',sans-serif}
.provider-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.provider-card{border:2px solid var(--rule);border-radius:4px;padding:14px 16px;cursor:pointer;transition:all .15s}
.provider-card:hover{border-color:var(--navy);background:var(--bg2)}
.provider-card.active{border-color:var(--navy);background:#EEF2FF}
.provider-name{font-size:13px;font-weight:700;color:var(--ink2);margin-bottom:2px}
.provider-hint{font-size:10.5px;color:var(--ink4)}
.model-select{width:100%;padding:9px 12px;border:1.5px solid var(--rule);border-radius:3px;font-size:13px;font-family:'Source Sans 3',sans-serif;outline:none;background:#fff;color:var(--ink)}
.model-select:focus{border-color:var(--navy)}
.key-input{width:100%;padding:9px 12px;border:1.5px solid var(--rule);border-radius:3px;font-size:13px;font-family:'Source Sans 3',sans-serif;outline:none}
.key-input:focus{border-color:var(--navy)}
.key-hint{font-size:11px;color:var(--ink4);margin-top:6px}
.key-hint a{color:var(--red);text-decoration:underline}
.modal-save{width:100%;background:var(--navy);color:#fff;padding:13px;font-size:13px;font-weight:700;letter-spacing:.8px;border-radius:3px;margin-top:8px;transition:background .15s}
.modal-save:hover{background:#0d3060}
.modal-status{font-size:11px;margin-top:8px;text-align:center;min-height:16px}
.modal-status.ok{color:#16A34A}
.modal-status.err{color:var(--red)}

/* ── API KEY BANNER ── */
.key-banner{background:#FFFBEB;border-bottom:2px solid #F59E0B;padding:12px 20px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.key-banner input{flex:1;min-width:260px;padding:8px 12px;border:1.5px solid #E5C07B;border-radius:3px;font-size:13px;font-family:'Source Sans 3',sans-serif;outline:none}
.key-banner input:focus{border-color:#F59E0B}
.key-banner .save-btn{background:var(--navy);color:#fff;padding:8px 20px;font-size:12px;font-weight:700;border-radius:3px;white-space:nowrap}
.key-note{font-size:11px;color:#7D5500;flex-basis:100%;margin-top:2px}
.key-note a{color:#B45309;text-decoration:underline}

/* ── BREAKING ── */
.breaking-bar{background:var(--red);display:none;height:36px;align-items:center;overflow:hidden}
.breaking-bar.show{display:flex}
.break-label{background:rgba(0,0,0,.25);height:100%;padding:0 16px;display:flex;align-items:center;gap:6px;font-size:10px;font-weight:700;letter-spacing:2px;white-space:nowrap;color:#fff;font-family:'IBM Plex Mono',monospace}
.break-scroll{flex:1;overflow:hidden}
.break-inner{white-space:nowrap;display:inline-block;padding-left:100%}
.break-item{display:inline-block;color:#fff;font-size:12.5px;font-weight:500;margin-right:60px}
.break-sep{color:rgba(255,255,255,.4);margin-right:8px}

/* ── MASTHEAD ── */
.masthead{background:#fff;padding:0 20px}
.masthead-inner{border-bottom:3px solid var(--navy);display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:16px 0 12px;gap:12px}
.mh-left,.mh-right{font-size:11px;color:var(--ink4);line-height:1.8}
.mh-right{text-align:right}
.mh-center{text-align:center}
.mh-name{font-family:'Playfair Display',serif;font-size:clamp(24px,4vw,56px);font-weight:900;color:var(--ink);letter-spacing:-1.5px;line-height:.95}
.mh-tagline-wrap{display:flex;align-items:center;gap:8px;justify-content:center;margin-top:8px}
.mh-rule-line{flex:1;height:1px;background:var(--rule);max-width:60px}
.mh-tagline{font-size:9px;letter-spacing:3px;color:var(--ink4);text-transform:uppercase;font-family:'Source Sans 3',sans-serif}
.mh-edition{font-weight:700;color:var(--red);font-size:10px;letter-spacing:1.5px;text-transform:uppercase}
@media(max-width:700px){.mh-left,.mh-right{display:none}.masthead-inner{grid-template-columns:1fr}}

/* ── NAV ── */
.nav-outer{background:#fff;border-bottom:3px solid var(--navy);position:sticky;top:0;z-index:200;box-shadow:0 2px 12px rgba(0,0,0,.06)}
.nav-rows{max-width:1440px;margin:0 auto;display:flex;flex-direction:column;padding:0 16px}
.nav-row{display:flex;align-items:stretch;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--rule2)}
.nav-row:last-child{border-bottom:none}
.nav-row::-webkit-scrollbar{display:none}
.nav-row-label{font-size:9px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink5);padding:0 10px;display:flex;align-items:center;white-space:nowrap;border-right:1px solid var(--rule2);margin-right:4px}
/* Keep old .nav-bar for compat */
.nav-bar{display:flex;align-items:stretch;overflow-x:auto;scrollbar-width:none}
.nav-bar::-webkit-scrollbar{display:none}
.nav-tab{padding:0 12px;height:40px;font-size:11px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;color:var(--ink3);white-space:nowrap;border-bottom:3px solid transparent;margin-bottom:-1px;transition:all .15s;font-family:'Source Sans 3',sans-serif;display:flex;align-items:center;gap:5px}
.nav-tab:hover{color:var(--ink);background:var(--bg2)}
.nav-tab.active{color:var(--navy);border-bottom-color:var(--navy)}
.nav-tab.india-tab{color:var(--saffron)}
.nav-tab.india-tab.active{color:var(--saffron);border-bottom-color:var(--saffron)}
.nav-tab.world-tab{color:#0369A1}
.nav-tab.world-tab.active{color:#0369A1;border-bottom-color:#0369A1}
.nav-tab.cyber-tab{color:#7C3AED}
.nav-tab.cyber-tab.active{color:#7C3AED;border-bottom-color:#7C3AED}
.nav-tab .cnt{font-size:9px;background:var(--bg3);color:var(--ink4);padding:1px 5px;border-radius:8px;font-weight:600}
.nav-tab.active .cnt{background:rgba(10,35,66,.1);color:var(--navy)}
.nav-spacer{flex:1;min-width:8px}
.nav-actions{display:flex;align-items:center;gap:8px;padding:0 0 0 12px;border-left:1px solid var(--rule2);white-space:nowrap}
.refresh-btn{background:var(--navy);color:#fff;padding:8px 14px;font-size:11px;font-weight:700;letter-spacing:.6px;border-radius:2px;display:flex;align-items:center;gap:5px;transition:background .15s}
.refresh-btn:hover{background:#0d3060}
.refresh-btn:disabled{background:#ccc;cursor:not-allowed}
.live-badge{font-size:9px;font-weight:700;letter-spacing:1px;color:var(--red);padding:2px 6px;border:1.5px solid var(--red);border-radius:2px;animation:blink 2s infinite}

/* ── PROGRESS ── */
.prog-outer{background:var(--bg2);border-bottom:1px solid var(--rule);display:none;padding:8px 20px}
.prog-outer.show{display:block}
.prog-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.prog-chip{font-size:10px;padding:3px 9px;border-radius:10px;border:1px solid var(--rule);font-family:'Source Sans 3',sans-serif;font-weight:500;display:flex;align-items:center;gap:4px;transition:all .2s}
.chip-wait{color:var(--ink5);background:#fff}
.chip-fetch{border-color:#3B82F6;color:#1D4ED8;background:#EFF6FF}
.chip-enhance{border-color:#B8860B;color:#7D5500;background:#FFFBEB}
.chip-imaging{border-color:#7C3AED;color:#5B21B6;background:#F5F3FF}
.chip-done{border-color:#16A34A;color:#15803D;background:#F0FDF4}
.chip-error{border-color:#DC2626;color:#B91C1C;background:#FEF2F2}

/* ── TRANSLATE BANNER ── */
.translate-banner{display:none;background:#EEF2FF;border-bottom:1px solid #C7D2FE;padding:8px 20px;font-size:12px;color:#3730A3;align-items:center;gap:10px}
.translate-banner.show{display:flex}
.translate-progress{display:flex;align-items:center;gap:8px;font-size:11px;color:var(--ink3)}
.translate-spinner{width:14px;height:14px;border:2px solid #C7D2FE;border-top-color:#3730A3;border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

/* ── MAIN ── */
.main{max-width:1400px;margin:0 auto;padding:0 20px 64px}
.sec-hdr{display:flex;align-items:baseline;gap:10px;margin:28px 0 16px;padding-bottom:10px;border-bottom:3px solid var(--navy)}
.sec-hdr.india{border-bottom-color:var(--saffron)}
.sec-hdr-icon{font-size:18px}
.sec-hdr-title{font-family:'Playfair Display',serif;font-size:22px;font-weight:700;color:var(--navy)}
.sec-hdr.india .sec-hdr-title{color:var(--saffron)}
.sec-hdr-fresh{font-size:9px;font-weight:700;color:#16A34A;padding:2px 7px;border:1px solid #16A34A;border-radius:2px;letter-spacing:1px}
.sec-hdr-count{margin-left:auto;font-size:10px;color:var(--ink5)}
.sec-hdr-sub{font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink4);margin:20px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--rule2)}

/* ── HERO LAYOUT ── */
.hero-wrap{display:grid;grid-template-columns:1.85fr 1fr;border:1px solid var(--rule);margin-bottom:1px}
.hero-main{padding:22px 26px;border-right:1px solid var(--rule);cursor:pointer;transition:background .1s}
.hero-main:hover{background:var(--bg2)}
.hero-img-wrap{width:100%;overflow:hidden;background:var(--bg3);margin-bottom:14px;position:relative;aspect-ratio:16/7}
.hero-img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .4s}
.hero-main:hover .hero-img{transform:scale(1.02)}
.img-credit{position:absolute;bottom:0;right:0;background:rgba(0,0,0,.5);color:rgba(255,255,255,.7);font-size:8px;padding:2px 7px;font-family:'IBM Plex Mono',monospace}
.hero-cat{font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--red);margin-bottom:8px}
.hero-hl{font-family:'Playfair Display',serif;font-size:clamp(17px,2.4vw,28px);font-weight:700;line-height:1.2;color:var(--ink);margin-bottom:10px;transition:color .1s}
.hero-main:hover .hero-hl{color:var(--navy)}
.hero-lede{font-size:14.5px;line-height:1.75;color:var(--ink3);margin-bottom:12px;font-family:'Source Sans 3',sans-serif}
.hero-meta{font-size:11px;color:var(--ink4);display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding-top:10px;border-top:1px solid var(--rule2)}
.hero-sidebar{display:flex;flex-direction:column}
.hero-side-item{padding:14px 16px;border-bottom:1px solid var(--rule);cursor:pointer;flex:1;transition:background .1s;min-height:0}
.hero-side-item:last-child{border-bottom:none}
.hero-side-item:hover{background:var(--bg2)}
.hsi-img{width:100%;aspect-ratio:16/9;overflow:hidden;background:var(--bg3);margin-bottom:8px;position:relative}
.hsi-img img,.hsi-img-el{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}
.hero-side-item:hover .hsi-img img{transform:scale(1.04)}
.hsi-cat{font-size:8.5px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--red);margin-bottom:4px}
.hsi-hl{font-family:'Playfair Display',serif;font-size:14px;font-weight:700;line-height:1.3;color:var(--ink);margin-bottom:5px;transition:color .1s}
.hero-side-item:hover .hsi-hl{color:var(--navy)}
.hsi-meta{font-size:10px;color:var(--ink5)}

/* ── CARD GRID ── */
.card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:1px;background:var(--rule)}
.card{background:#fff;cursor:pointer;transition:background .1s;display:flex;flex-direction:column}
.card:hover{background:var(--bg2)}
.card-img{width:100%;aspect-ratio:16/9;overflow:hidden;background:var(--bg3);position:relative}
.card-img img,.card-img-el{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}
.card:hover .card-img img{transform:scale(1.04)}
.card-body{padding:14px 16px;flex:1;display:flex;flex-direction:column}
.card-src{font-size:9px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--ink5);margin-bottom:3px;font-family:'IBM Plex Mono',monospace}
.card-cat{font-size:8.5px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--red);margin-bottom:6px}
.card-hl{font-family:'Playfair Display',serif;font-size:15px;font-weight:700;line-height:1.35;color:var(--ink);margin-bottom:7px;flex:1;transition:color .1s}
.card:hover .card-hl{color:var(--navy)}
.card-lede{font-size:12px;color:var(--ink3);line-height:1.65;margin-bottom:10px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.card-meta{display:flex;justify-content:space-between;align-items:center;font-size:10px;color:var(--ink4);border-top:1px solid var(--rule2);padding-top:8px;margin-top:auto}
.word-count{font-size:9px;color:#15803D;font-weight:700;font-family:'IBM Plex Mono',monospace}

/* ── LIST VIEW ── */
.list-view{border:1px solid var(--rule)}
.list-item{display:grid;grid-template-columns:34px 1fr 150px;gap:14px;padding:16px 18px;border-bottom:1px solid var(--rule2);cursor:pointer;align-items:start;transition:background .1s}
.list-item:last-child{border-bottom:none}
.list-item:hover{background:var(--bg2)}
.li-num{font-family:'Playfair Display',serif;font-size:26px;font-weight:900;color:var(--rule);line-height:1;text-align:right}
.list-item:hover .li-num{color:var(--saffron)}
.li-src{font-size:9px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--ink5);margin-bottom:3px;font-family:'IBM Plex Mono',monospace}
.li-cat{font-size:8.5px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--red);margin-bottom:4px}
.li-hl{font-family:'Playfair Display',serif;font-size:16px;font-weight:700;line-height:1.3;color:var(--ink);margin-bottom:6px;transition:color .1s}
.list-item:hover .li-hl{color:var(--navy)}
.li-lede{font-size:12px;color:var(--ink3);line-height:1.65}
.li-side{font-size:10px;color:var(--ink4);text-align:right;line-height:2}
.li-img{width:100%;aspect-ratio:16/9;overflow:hidden;background:var(--bg3);margin-bottom:6px;position:relative}
.li-img img,.li-img-el{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s}
.list-item:hover .li-img img{transform:scale(1.04)}

/* ── URGENCY ── */
.urg{padding:2px 6px;border-radius:2px;font-size:8.5px;font-weight:700;letter-spacing:.5px}
.urg-high{background:#FEE2E2;color:#991B1B}
.urg-medium{background:#FEF3C7;color:#92400E}
.urg-low{background:#D1FAE5;color:#065F46}

/* ── READER ── */
.reader{display:none;position:fixed;inset:0;background:rgba(10,20,40,.75);z-index:400;overflow-y:auto;backdrop-filter:blur(2px)}
.reader.open{display:block}
.reader-inner{background:#fff;max-width:800px;margin:28px auto 60px;position:relative;border-radius:2px;box-shadow:0 24px 80px rgba(0,0,0,.35)}
.reader-topbar{background:var(--navy);padding:10px 22px;display:flex;align-items:center;justify-content:space-between}
.reader-topbar-title{font-size:10px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:rgba(255,255,255,.55)}
.reader-topbar-right{display:flex;align-items:center;gap:12px}
.reader-close{color:rgba(255,255,255,.65);font-size:26px;line-height:1;cursor:pointer}
.reader-close:hover{color:#fff}
.reader-translate-btn{color:rgba(255,255,255,.65);font-size:11px;padding:4px 10px;border:1px solid rgba(255,255,255,.25);border-radius:3px;cursor:pointer;transition:all .15s}
.reader-translate-btn:hover{background:rgba(255,255,255,.12);color:#fff}
.reader-hero-img{width:100%;max-height:420px;overflow:hidden;position:relative;background:var(--bg3)}
.reader-hero-img img{width:100%;max-height:420px;object-fit:cover;display:block}
.reader-img-caption{position:absolute;bottom:0;left:0;right:0;background:linear-gradient(transparent,rgba(0,0,0,.65));padding:10px 18px 12px;display:flex;justify-content:space-between;align-items:flex-end}
.reader-img-caption span{color:rgba(255,255,255,.75);font-size:9.5px;font-family:'IBM Plex Mono',monospace}
.reader-content-wrap{padding:32px 40px 40px}
.reader-sec{font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--red);margin-bottom:8px}
.reader-hl{font-family:'Playfair Display',serif;font-size:clamp(20px,3vw,32px);font-weight:700;line-height:1.15;color:var(--ink);margin-bottom:12px}
.reader-meta{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--ink4);padding-bottom:14px;border-bottom:1px solid var(--rule);margin-bottom:18px;align-items:center}
.reader-lede{font-family:'Playfair Display',serif;font-size:16.5px;line-height:1.85;color:var(--ink2);margin-bottom:20px;font-style:italic}
.reader-p{font-size:15.5px;line-height:1.95;color:var(--ink3);margin-bottom:18px;font-family:'Source Sans 3',sans-serif}
.reader-footer{margin-top:24px;padding-top:16px;border-top:1px solid var(--rule2);font-size:11px;color:var(--ink5);display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.reader-orig{color:var(--red);font-weight:700;text-decoration:underline}
.reader-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.reader-tag{font-size:10px;padding:3px 9px;border:1px solid var(--rule);color:var(--ink4);border-radius:2px}
.reader-wc{font-size:10px;font-family:'IBM Plex Mono',monospace;color:#15803D;font-weight:700}
.reader-ai-badge{font-size:9px;padding:2px 7px;background:#F0FDF4;border:1px solid #86EFAC;color:#15803D;border-radius:2px;font-family:'IBM Plex Mono',monospace}
.reader-translate-notice{background:#EEF2FF;padding:6px 16px;font-size:11px;color:#3730A3;display:flex;align-items:center;gap:8px}
@media(max-width:600px){.reader-content-wrap{padding:18px 16px 28px}.hero-wrap{grid-template-columns:1fr}.list-item{grid-template-columns:26px 1fr}}

/* ── WAF ── */
.waf-panel{border:1px solid var(--rule)}
.waf-kpis{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid var(--rule)}
.waf-kpi{padding:20px;text-align:center;border-right:1px solid var(--rule)}
.waf-kpi:last-child{border-right:none}
.waf-kpi-val{font-family:'Playfair Display',serif;font-size:34px;font-weight:700;line-height:1}
.waf-kpi-val.r{color:var(--red)}
.waf-kpi-val.g{color:#15803D}
.waf-kpi-val.b{color:var(--navy)}
.waf-kpi-label{font-size:10px;text-transform:uppercase;letter-spacing:1px;color:var(--ink4);margin-top:5px}
.waf-log{max-height:400px;overflow-y:auto;font-family:'IBM Plex Mono',monospace}
.waf-log-hdr{padding:8px 16px;background:var(--bg2);border-bottom:1px solid var(--rule);font-size:9.5px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink3)}
.waf-row{display:grid;grid-template-columns:72px 76px 110px 1fr 56px;gap:8px;padding:5px 16px;border-bottom:1px solid var(--rule2);font-size:10px;align-items:center}
.waf-row:hover{background:var(--bg2)}
.sv{padding:2px 5px;border-radius:2px;font-size:8px;font-weight:700;text-align:center}
.sv-c{background:#FEE2E2;color:#991B1B}.sv-h{background:#FFEDD5;color:#9A3412}
.sv-m{background:#FEF9C3;color:#713F12}.sv-i{background:#E0E7FF;color:#3730A3}

/* ── EMPTY ── */
.empty{text-align:center;padding:72px 24px;color:var(--ink4)}
.empty-icon{font-size:52px;margin-bottom:16px}
.empty-title{font-family:'Playfair Display',serif;font-size:22px;font-weight:700;color:var(--ink3);margin-bottom:10px}
.empty-sub{font-size:13px;line-height:1.75;max-width:420px;margin:0 auto 24px;color:var(--ink4)}
.empty-btn{background:var(--navy);color:#fff;padding:11px 28px;font-size:12px;font-weight:700;letter-spacing:1px;border-radius:2px}

/* ── FOOTER ── */
footer{background:var(--navy);color:rgba(255,255,255,.4);padding:20px;text-align:center;font-size:11px;margin-top:24px}
footer strong{color:rgba(255,255,255,.7)}

@keyframes fadein{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.fadein{animation:fadein .3s ease}

/* ── PREFS DRAWER ── */
.prefs-fab{position:fixed;bottom:28px;right:24px;background:var(--navy);color:#fff;border:none;border-radius:50px;padding:12px 20px;font-size:13px;font-weight:700;letter-spacing:.4px;cursor:pointer;z-index:300;display:flex;align-items:center;gap:8px;box-shadow:0 4px 20px rgba(0,0,0,.3);transition:all .2s;font-family:'Source Sans 3',sans-serif}
.prefs-fab:hover{background:#0d3060;transform:translateY(-2px);box-shadow:0 6px 28px rgba(0,0,0,.35)}
.prefs-fab.active{background:#15803D}
.prefs-fab .fab-dot{width:8px;height:8px;border-radius:50%;background:#4ade80;animation:blink 2s infinite}
.prefs-drawer{position:fixed;top:0;right:-480px;width:460px;max-width:95vw;height:100vh;background:#fff;z-index:350;box-shadow:-8px 0 40px rgba(0,0,0,.18);transition:right .3s cubic-bezier(.4,0,.2,1);display:flex;flex-direction:column;overflow:hidden}
.prefs-drawer.open{right:0}
.prefs-drawer-overlay{display:none;position:fixed;inset:0;background:rgba(10,20,40,.45);z-index:340;backdrop-filter:blur(2px)}
.prefs-drawer-overlay.open{display:block}
.prefs-drawer-hdr{background:var(--navy);padding:18px 22px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
.prefs-drawer-title{color:#fff;font-family:'Playfair Display',serif;font-size:19px;font-weight:700}
.prefs-drawer-close{color:rgba(255,255,255,.65);font-size:26px;cursor:pointer;line-height:1;background:none;border:none;font-family:inherit}
.prefs-drawer-close:hover{color:#fff}
.prefs-drawer-body{flex:1;overflow-y:auto;padding:22px 22px 28px}
.prefs-drawer-desc{font-size:13.5px;color:var(--ink3);line-height:1.75;margin-bottom:16px;padding:12px 14px;background:var(--bg2);border-radius:3px;border-left:3px solid var(--navy)}
.prefs-section-label{font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink4);margin-bottom:9px;margin-top:18px}
.prefs-drawer .prefs-examples{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px}
.prefs-drawer .prefs-chip{font-size:11.5px;padding:6px 13px;border:1.5px solid var(--rule);border-radius:20px;cursor:pointer;color:var(--ink3);transition:all .15s;background:#fff;white-space:nowrap}
.prefs-drawer .prefs-chip:hover{border-color:var(--navy);color:var(--navy);background:#EEF2FF}
.prefs-drawer .prefs-textarea{width:100%;min-height:110px;padding:12px 14px;border:1.5px solid var(--rule);border-radius:3px;font-size:13.5px;font-family:'Source Sans 3',sans-serif;line-height:1.65;outline:none;resize:vertical;color:var(--ink);background:#FAFAFA;margin-top:4px}
.prefs-drawer .prefs-textarea:focus{border-color:var(--navy);background:#fff}
.prefs-drawer-footer{padding:16px 22px;border-top:1px solid var(--rule2);background:#fff;flex-shrink:0;display:flex;gap:10px;flex-wrap:wrap}
.prefs-drawer-save{flex:1;background:var(--navy);color:#fff;padding:12px;font-size:13px;font-weight:700;border-radius:3px;border:none;cursor:pointer;font-family:'Source Sans 3',sans-serif;transition:background .15s}
.prefs-drawer-save:hover{background:#0d3060}
.prefs-drawer-fetch{flex:1;background:var(--red);color:#fff;padding:12px;font-size:13px;font-weight:700;border-radius:3px;border:none;cursor:pointer;font-family:'Source Sans 3',sans-serif;transition:background .15s}
.prefs-drawer-fetch:hover{background:#a01530}
.prefs-active-badge{display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:700;padding:3px 8px;background:#F0FDF4;border:1px solid #86EFAC;color:#15803D;border-radius:2px;margin-left:8px;vertical-align:middle}
/* ── PREFS PANEL ── */
.prefs-panel{background:#fff;border:1px solid var(--rule);padding:28px 32px 32px;max-width:760px}
.prefs-desc{font-size:14px;color:var(--ink3);margin-bottom:18px;line-height:1.7}
.prefs-examples{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:18px}
.prefs-chip{font-size:11px;padding:5px 12px;border:1.5px solid var(--rule);border-radius:20px;cursor:pointer;color:var(--ink3);transition:all .15s;background:#fff}
.prefs-chip:hover{border-color:var(--navy);color:var(--navy);background:#EEF2FF}
.prefs-textarea{width:100%;min-height:130px;padding:12px 14px;border:1.5px solid var(--rule);border-radius:3px;font-size:14px;font-family:'Source Sans 3',sans-serif;line-height:1.65;outline:none;resize:vertical;color:var(--ink);background:#FAFAFA}
.prefs-textarea:focus{border-color:var(--navy);background:#fff}
.prefs-actions{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}
.prefs-save-btn{background:var(--navy);color:#fff;padding:11px 24px;font-size:12px;font-weight:700;letter-spacing:.6px;border-radius:3px;display:flex;align-items:center;gap:6px;transition:background .15s}
.prefs-save-btn:hover{background:#0d3060}
.prefs-clear-btn{background:#fff;color:var(--red);padding:11px 20px;font-size:12px;font-weight:700;border:1.5px solid var(--red);border-radius:3px;transition:all .15s}
.prefs-clear-btn:hover{background:#FEF2F2}
.prefs-status{margin-top:14px;font-size:12px;padding:9px 14px;border-radius:3px;border:1px solid var(--rule2);color:var(--ink4);background:var(--bg2)}
.prefs-status.active{background:#F0FDF4;border-color:#86EFAC;color:#15803D;font-weight:600}
/* ── TOAST ── */
#toast{position:fixed;bottom:24px;right:24px;padding:12px 20px;border-radius:4px;font-size:13px;font-weight:600;font-family:'Source Sans 3',sans-serif;z-index:999;box-shadow:0 4px 20px rgba(0,0,0,.2);transition:opacity .4s;max-width:340px;line-height:1.4;opacity:0;pointer-events:none}
#toast.show{opacity:1}

.sec-trans-btn{background:#EEF2FF;color:#3730A3;border:1.5px solid #C7D2FE;padding:4px 12px;font-size:10.5px;font-weight:700;border-radius:20px;cursor:pointer;font-family:'Source Sans 3',sans-serif;transition:all .15s;letter-spacing:.3px}
.sec-trans-btn:hover{background:#3730A3;color:#fff;border-color:#3730A3}

</style>
</head>
<body>

<!-- INDIA TRICOLOR BAR -->
<div class="india-bar"></div>

<!-- UTILITY BAR -->
<div class="util-bar">
  <div class="util-left">
    <div class="util-links">
      <a href="#" onclick="goSection('india');return false">India</a>
      <a href="#" onclick="goSection('top');return false">World</a>
      <a href="#" onclick="goSection('technology');return false">Tech</a>
      <a href="#" onclick="goSection('business');return false">Business</a>
      <a href="#" onclick="goSection('sports');return false">Sports</a>
    </div>
    <div class="waf-pill"><div class="waf-dot"></div><span>WAF Active</span><span id="waf-ct" style="margin-left:4px"></span></div>
  </div>
  <div class="util-right">
    <span id="util-dt" style="font-size:10.5px;color:rgba(255,255,255,.4)"></span>
    <!-- AI PROVIDER BADGE -->
    <span class="ai-badge" id="ai-badge" onclick="openAISettings()">⚙ AI: Loading...</span>
    <!-- LANGUAGE DROPDOWN -->
    <div class="lang-wrap" id="lang-wrap">
      <button class="lang-btn" id="lang-btn" onclick="toggleLang()">🌐 <span id="lang-label">English</span> ▾</button>
      <div class="lang-dropdown" id="lang-dropdown">
        <div class="lang-search-wrap">
          <input class="lang-search" id="lang-search" placeholder="Search language..." oninput="filterLangs()" onclick="event.stopPropagation()"/>
          <div class="translate-notice">⚡ Powered by AI — articles translated on demand</div>
        </div>
        <div class="lang-grid" id="lang-grid"></div>
      </div>
    </div>
  </div>
</div>

<!-- BREAKING TICKER -->
<div class="breaking-bar" id="breaking-bar">
  <div class="break-label">● BREAKING</div>
  <div class="break-scroll"><div class="break-inner" id="break-inner"></div></div>
</div>

<!-- API KEY BANNER -->
<div class="key-banner" id="key-banner">
  <span style="font-size:13px;font-weight:700;color:#7D5500">⚠ AI Key Required</span>
  <input type="password" id="key-input" placeholder="Paste your Groq API key (gsk_...) — or click ⚙ AI above for other providers"/>
  <button class="save-btn" onclick="quickSaveKey()">Save & Continue →</button>
  <div class="key-note">Free key: <a href="https://console.groq.com" target="_blank">console.groq.com</a> · Supports Groq, Claude, OpenAI, Gemini · Key held in memory only — never saved to disk</div>
</div>

<!-- MASTHEAD -->
<div class="masthead">
  <div class="masthead-inner">
    <div class="mh-left">
      <div id="mh-date" style="font-weight:600;color:var(--ink3);font-size:12px"></div>
      <div id="mh-stats" style="font-size:10.5px;color:var(--ink5);margin-top:2px">Live from 50+ RSS sources</div>
    </div>
    <div class="mh-center">
      <div class="mh-name">Global Newswire</div>
      <div class="mh-tagline-wrap">
        <div class="mh-rule-line"></div>
        <div class="mh-tagline">India & World · Live · AI-Enhanced</div>
        <div class="mh-rule-line"></div>
      </div>
    </div>
    <div class="mh-right">
      <div class="mh-edition">India Priority Edition v6</div>
      <div id="mh-updated" style="margin-top:4px;font-size:10.5px;color:var(--ink5)"></div>
      <div id="mh-next" style="font-size:10.5px;color:var(--ink5)"></div>
    </div>
  </div>
</div>

<!-- NAV -->
<div class="nav-outer">
  <div class="nav-rows" id="nav-bar">
    <div class="nav-row">
      <span class="nav-row-label">🇮🇳 INDIA</span>
      ${SECTIONS.filter(s=>s.row===1).map(s=>{
        const cls=s.key==='india'?' india-tab':s.key==='cybersec'?' cyber-tab':'';
        return '<button class="nav-tab'+cls+'" data-sec="'+s.key+'" onclick="goSection(this.dataset.sec)">'+s.icon+' '+s.label+'</button>';
      }).join('')}
      <button class="nav-tab cyber-tab" data-sec="waf" onclick="goSection(this.dataset.sec)">🛡 WAF</button>
      <button class="nav-tab" data-sec="prefs" onclick="goSection(this.dataset.sec)">🤖 AI Prefs</button>
    </div>
    <div class="nav-row">
      <span class="nav-row-label">🌍 WORLD</span>
      ${SECTIONS.filter(s=>s.row===2).map(s=>{
        const cls=['bangladesh','pakistan','china'].includes(s.key)?' world-tab':'';
        return '<button class="nav-tab'+cls+'" data-sec="'+s.key+'" onclick="goSection(this.dataset.sec)">'+s.icon+' '+s.label+'</button>';
      }).join('')}
    </div>
    <div class="nav-row" style="justify-content:flex-end;border-top:1px solid var(--rule2);padding:4px 0">
      <span class="live-badge">LIVE</span>
      <button class="refresh-btn" id="refresh-btn" onclick="startGenerate()">⚡ Fetch News</button>
    </div>
  </div>
</div>

<!-- PROGRESS -->
<div class="prog-outer" id="prog-outer">
  <div style="font-size:10px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--ink3)">⚡ FETCHING LIVE NEWS · 500+ WORD ARTICLES</div>
  <div class="prog-chips" id="prog-chips"></div>
</div>

<!-- TRANSLATE BANNER -->
<div class="translate-banner" id="translate-banner">
  <div class="translate-spinner"></div>
  <span id="translate-msg">Translating articles...</span>
</div>

<!-- CONTENT -->
<div class="main"><div id="content" class="fadein"></div></div>

<!-- FOOTER -->
<footer>
  <strong>Global Newswire v6</strong> · India Priority Edition · Live RSS from 50+ sources · 500+ word AI-expanded articles · 30+ languages · Groq / Claude / OpenAI / Gemini
</footer>

<!-- AI SETTINGS MODAL -->
<div class="modal-overlay" id="ai-modal" onclick="closeAIModalBg(event)">
  <div class="modal">
    <div class="modal-hdr">
      <span class="modal-hdr-title">⚙ AI Provider Settings</span>
      <span class="modal-close" onclick="closeAIModal()">×</span>
    </div>
    <div class="modal-body">
      <div class="modal-section">
        <div class="modal-label">Select AI Provider</div>
        <div class="provider-grid" id="provider-grid"></div>
      </div>
      <div class="modal-section">
        <div class="modal-label">Model</div>
        <select class="model-select" id="model-select"></select>
      </div>
      <div class="modal-section">
        <div class="modal-label">API Key</div>
        <input type="password" class="key-input" id="modal-key" placeholder="Paste your API key here"/>
        <div class="key-hint" id="modal-hint"></div>
      </div>
      <button class="modal-save" onclick="saveAISettings()">💾 Save Settings</button>
      <div class="modal-status" id="modal-status"></div>
    </div>
  </div>
</div>

<!-- PREFS FLOATING BUTTON -->
<button class="prefs-fab" id="prefs-fab" onclick="openPrefsDrawer()">
  🤖 Customise News
</button>

<!-- PREFS DRAWER OVERLAY -->
<div class="prefs-drawer-overlay" id="prefs-overlay" onclick="closePrefsDrawer()"></div>

<!-- PREFS DRAWER -->
<div class="prefs-drawer" id="prefs-drawer">
  <div class="prefs-drawer-hdr">
    <span class="prefs-drawer-title">🤖 Customise Your News</span>
    <button class="prefs-drawer-close" onclick="closePrefsDrawer()">×</button>
  </div>
  <div class="prefs-drawer-body" id="prefs-drawer-body">
    <!-- filled by JS -->
  </div>
  <div class="prefs-drawer-footer">
    <button class="prefs-drawer-save" onclick="savePrefsDrawer()">💾 Save</button>
    <button class="prefs-drawer-fetch" onclick="saveAndFetch()">⚡ Save &amp; Fetch News</button>
  </div>
</div>

<!-- READER OVERLAY -->
<div class="reader" id="reader" onclick="closeReaderBg(event)">
  <div class="reader-inner" id="reader-inner">
    <div class="reader-topbar">
      <span class="reader-topbar-title">Global Newswire</span>
      <div class="reader-topbar-right">
        <span class="reader-translate-btn" id="reader-trans-btn" onclick="translateCurrentArticle()">🌐 Translate</span>
        <span class="reader-close" onclick="closeReader()">×</span>
      </div>
    </div>
    <div id="reader-body"></div>
  </div>
</div>

<script>
"use strict";
// ── SERVER-INJECTED CONFIG ─────────────────────────────────────
var SECTION_CFG = ${secCfg};
var PROV_CFG    = ${provCfg};
var LANGS       = ${JSON.stringify(LANGUAGES)};

// ── APP STATE ─────────────────────────────────────────────────
var STORE        = { sections:{}, breaking:[], updatedAt:null };
var curSec       = "india";
var curLang      = { code:"en", name:"English", native:"English" };
var aiCfg        = { provider:"groq", model:"", hasKey:false };
var sseConn      = null;
var breakX       = 0, breakRAF = null;
var progState    = {};
var ntimer       = null;
var curArticleId = null;
var artCache     = {};
var userPrefs    = { prompt:"", active:false };

// ── INIT ──────────────────────────────────────────────────────
window.addEventListener("DOMContentLoaded", function() {
  document.getElementById("util-dt").textContent =
    new Date().toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
  document.getElementById("mh-date").textContent =
    new Date().toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"});

  buildLangGrid();
  buildProviderGrid();

  loadHealth().then(function() {
    loadStore().then(function() {
      renderSection();
      updateNavCounts();
      startWafPoll();
      scheduleNextRefresh();
    });
  });

  // close lang dropdown on outside click
  document.addEventListener("click", function(e) {
    var wrap = document.getElementById("lang-wrap");
    if (wrap && !wrap.contains(e.target))
      document.getElementById("lang-dropdown").classList.remove("open");
  });
});

// ── HEALTH ────────────────────────────────────────────────────
async function loadHealth() {
  try {
    var h = await fetch("/api/health").then(function(r){ return r.json(); });
    aiCfg.provider = h.provider || "groq";
    aiCfg.model    = h.model    || "";
    aiCfg.hasKey   = !!h.hasKey;
    updateAIBadge();
    if (h.hasKey) hideBanner();
  } catch(e) {}
}

async function loadStore() {
  try {
    var d = await fetch("/api/store").then(function(r){ return r.json(); });
    if (d.ok) {
      STORE = d;
      // If no breaking data saved yet, build from high-urgency articles
      if (!STORE.breaking || !STORE.breaking.length) {
        var allArts = [];
        Object.values(STORE.sections || {}).forEach(function(s) { allArts = allArts.concat(s); });
        var high = allArts.filter(function(a){ return a.urgency === "high"; }).slice(0,10);
        var med  = allArts.filter(function(a){ return a.urgency === "medium"; }).slice(0,6);
        STORE.breaking = buildBreakingClient([].concat(high, med));
      }
      updateMeta();
      renderBreaking();
    }
  } catch(e) {}
}

// Build breaking ticker client-side from articles (no AI needed)
function buildBreakingClient(arts) {
  var regionOf = function(a) {
    var sec = (a.section || a.category || "").toLowerCase();
    var regionMap = {
      india:"India", indianbiz:"India Biz", indiansport:"India Sport",
      westbengal:"West Bengal", top:"World", us:"USA", middleeast:"Middle East",
      china:"China", pakistan:"Pakistan", bangladesh:"Bangladesh",
      cybersec:"Cyber", technology:"Tech", business:"Business", sports:"Sports"
    };
    return regionMap[sec] || "World";
  };
  return arts.slice(0,14).map(function(a){
    return { text:(a.headline||"").slice(0,90), region:regionOf(a), urgency:a.urgency||"medium", ts:a.pubDate||Date.now() };
  });
}

function hideBanner() {
  var b = document.getElementById("key-banner");
  if (b) b.style.display = "none";
}

function updateMeta() {
  var flat = [];
  Object.values(STORE.sections||{}).forEach(function(s){ flat = flat.concat(s); });
  var total    = flat.length;
  var expanded = flat.filter(function(a){ return a.aiExpanded; }).length;
  if (total > 0) {
    var el = document.getElementById("mh-stats");
    if (el) el.textContent = total + " articles · " + expanded + " AI-expanded · Live from 50+ sources";
  }
  if (STORE.updatedAt) {
    var u = document.getElementById("mh-updated");
    if (u) u.textContent = "Updated: " + new Date(STORE.updatedAt).toLocaleTimeString("en-IN");
  }
}

// ── AI BADGE ─────────────────────────────────────────────────
function updateAIBadge() {
  var badge = document.getElementById("ai-badge");
  if (!badge) return;
  var p     = PROV_CFG[aiCfg.provider] || {};
  var pname = p.name || aiCfg.provider;
  var ms    = aiCfg.model ? aiCfg.model.split("-").slice(-2).join("-") : "";
  badge.textContent = "⚙ " + pname + (ms ? " · " + ms : "") + "  " + (aiCfg.hasKey ? "✓" : "✗");
}

// ── QUICK SAVE KEY (banner) ───────────────────────────────────
async function quickSaveKey() {
  var inp = document.getElementById("key-input");
  var key = inp ? inp.value.trim() : "";
  if (!key) { showToast("Paste your API key first.", "err"); return; }

  var provider = key.startsWith("gsk_")     ? "groq"
               : key.startsWith("sk-ant-")  ? "claude"
               : key.startsWith("sk-")      ? "openai"
               : key.startsWith("AIza")     ? "gemini"
               : key.length > 30 && !key.startsWith("sk") && !key.startsWith("gsk") ? "gemini"
               : "groq";
  var provObj = PROV_CFG[provider] || PROV_CFG["groq"] || {};
  var model   = provObj.defaultModel || "";

  var btn = document.getElementById("quick-save-btn");
  if (btn) { btn.textContent = "Saving..."; btn.disabled = true; }

  try {
    // Step 1: Save the key
    var r = await fetch("/api/set-ai", {
      method  : "POST",
      headers : { "Content-Type": "application/json" },
      body    : JSON.stringify({ provider: provider, model: model, apiKey: key })
    });
    var d = await r.json();
    if (!d.ok) {
      showToast("✗ " + (d.error || "Could not save key."), "err");
      return;
    }
    aiCfg = { provider: provider, model: d.model || model, hasKey: true };
    updateAIBadge();
    hideBanner();

    // Step 2: Test the key (separate call, won't block save)
    if (btn) btn.textContent = "Testing...";
    try {
      var t = await fetch("/api/test-ai", { method:"POST" });
      var td = await t.json();
      if (td.ok) {
        showToast("✓ " + provider + " key verified! Click ⚡ Fetch News.", "ok");
      } else {
        var err = td.error || "Key test failed";
        if (err.includes("403") || err.toLowerCase().includes("forbidden")) {
          showToast("⚠ Key saved but Gemini returned 403", "err");
          showGemini403Help();
        } else if (err.includes("400") || err.toLowerCase().includes("model")) {
          showToast("⚠ Key saved. Model issue: try changing model in ⚙ AI settings", "err");
        } else {
          showToast("⚠ Key saved but test failed: " + err.slice(0,80), "err");
        }
      }
    } catch(te) {
      // Test network error — key is still saved, just warn
      showToast("✓ Key saved. (Test skipped: " + te.message.slice(0,40) + ")", "ok");
    }
  } catch(e) {
    showToast("✗ Network error: " + e.message, "err");
  } finally {
    if (btn) { btn.textContent = "Save Key"; btn.disabled = false; }
  }
}

function showGemini403Help() {
  var existing = document.getElementById("gemini-help-modal");
  if (existing) existing.remove();
  var m = document.createElement("div");
  m.id = "gemini-help-modal";
  m.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center";
  m.innerHTML = '<div style="background:#fff;border-radius:8px;padding:28px 32px;max-width:500px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,.4)">'
    + '<h3 style="margin:0 0 16px;font-size:17px;color:#7C3AED">🔐 Gemini 403 — How to Fix</h3>'
    + '<p style="margin:0 0 10px;font-size:13.5px;line-height:1.6;color:#334155">Gemini keys from <b>aistudio.google.com</b> are tied to a Google Cloud project. The <b>Generative Language API</b> must be enabled for that project.</p>'
    + '<ol style="margin:0 0 16px;padding-left:20px;font-size:13px;line-height:1.9;color:#334155">'
    + '<li>Go to <a href="https://console.cloud.google.com/apis/library" target="_blank" style="color:#7C3AED">console.cloud.google.com/apis/library</a></li>'
    + '<li>Search <b>Generative Language API</b></li>'
    + '<li>Click <b>Enable</b></li>'
    + '<li>Wait ~30 seconds, then try your key again</li>'
    + '</ol>'
    + '<p style="margin:0 0 16px;font-size:12px;color:#64748b"><b>Also check:</b> Your API key has no IP/referrer restrictions in Google Cloud Console → APIs & Services → Credentials.</p>'
    + '<button onclick="document.getElementById(\"gemini-help-modal\").remove()" style="background:#7C3AED;color:#fff;border:none;padding:10px 24px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer">Got it</button>'
    + '</div>';
  document.body.appendChild(m);
  m.addEventListener("click", function(e){ if(e.target===m) m.remove(); });
}

// ── BREAKING TICKER ───────────────────────────────────────────
function renderBreaking() {
  var items = STORE.breaking || [];
  var bar   = document.getElementById("breaking-bar");
  if (!items.length) { bar.classList.remove("show"); return; }
  bar.classList.add("show");
  var inner = document.getElementById("break-inner");
  var rep   = items.concat(items).concat(items);
  inner.innerHTML = rep.map(function(b){
    return '<span class="break-item"><span class="break-sep">◆</span>'
      + esc(b.text) + ' <span style="opacity:.45;font-size:10px">[' + esc(b.region||"") + ']</span></span>';
  }).join("");
  if (breakRAF) cancelAnimationFrame(breakRAF);
  (function tick(){
    breakX -= 0.5;
    if (Math.abs(breakX) > items.length * 520) breakX = 0;
    inner.style.transform = "translateX(" + breakX + "px)";
    breakRAF = requestAnimationFrame(tick);
  })();
}

// ── GENERATE ─────────────────────────────────────────────────
function startGenerate() {
  var btn = document.getElementById("refresh-btn");
  btn.disabled = true;
  btn.textContent = "⏳ Fetching...";
  document.getElementById("prog-outer").classList.add("show");
  progState = {};
  document.getElementById("prog-chips").innerHTML = "";
  if (sseConn) sseConn.close();
  var url = "/api/generate";
  if (userPrefs.active && userPrefs.prompt)
    url += "?prefs=" + encodeURIComponent(userPrefs.prompt);
  sseConn = new EventSource(url);
  sseConn.onmessage = function(e){ handleProgress(JSON.parse(e.data)); };
  sseConn.onerror   = function(){ sseConn.close(); finishGenerate(); };
}

function handleProgress(msg) {
  if (msg.type === "breaking") {
    STORE.breaking = msg.items || [];
    renderBreaking();
    return;
  }
  if (msg.type === "progress") {
    progState[msg.section] = msg;
    renderChips();
    if (msg.status === "done") {
      loadStore().then(function(){
        updateNavCounts();
        if (curSec === msg.section) renderSection();
        updateMeta(); renderBreaking();
      });
    }
  }
  if (msg.type === "complete") {
    loadStore().then(function(){ updateNavCounts(); renderSection(); updateMeta(); renderBreaking(); });
    finishGenerate();
    scheduleNextRefresh();
    setTimeout(function(){ document.getElementById("prog-outer").classList.remove("show"); }, 5000);
    if (sseConn) sseConn.close();
  }
}

function renderChips() {
  var ic  = { done:"✓", fetching:"📡", enhancing:"\u2728", imaging:"🖼", error:"✗" };
  var cls = { done:"chip-done", fetching:"chip-fetch", enhancing:"chip-enhance", imaging:"chip-imaging", error:"chip-error" };
  var html = "";
  Object.keys(progState).forEach(function(k){
    var p   = progState[k];
    var cfg = SECTION_CFG[p.section] || {};
    html += '<span class="prog-chip ' + (cls[p.status]||"chip-wait") + '">'
          + (ic[p.status]||"·") + " " + esc(cfg.label||p.section)
          + (p.count ? " ("+p.count+")" : "") + "</span>";
  });
  document.getElementById("prog-chips").innerHTML = html;
}

function finishGenerate() {
  var btn = document.getElementById("refresh-btn");
  btn.disabled = false;
  btn.textContent = "↺ Refresh";
}

function scheduleNextRefresh() {
  if (ntimer) clearTimeout(ntimer);
  var next = Date.now() + 30*60*1000;
  (function tick(){
    var rem = next - Date.now();
    if (rem <= 0) { startGenerate(); return; }
    var el = document.getElementById("mh-next");
    if (el) el.textContent = "Refresh in " + pad(Math.floor(rem/60000)) + ":" + pad(Math.floor((rem%60000)/1000));
    ntimer = setTimeout(tick, 1000);
  })();
}
function pad(n){ return String(n).padStart(2,"0"); }

// ── NAV ───────────────────────────────────────────────────────
function goSection(key) {
  curSec = key;
  document.querySelectorAll(".nav-tab").forEach(function(b){
    b.classList.toggle("active", b.dataset.sec === key);
  });
  renderSection();
  window.scrollTo({ top:0, behavior:"smooth" });
}

function updateNavCounts() {
  document.querySelectorAll(".nav-tab[data-sec]").forEach(function(btn){
    var c = ((STORE.sections||{})[btn.dataset.sec]||[]).length;
    var badge = btn.querySelector(".cnt");
    if (!badge && c > 0) { badge = document.createElement("span"); badge.className="cnt"; btn.appendChild(badge); }
    if (badge) { if (c > 0) badge.textContent = c; else badge.remove(); }
  });
}

// ── IMAGE HELPERS ─────────────────────────────────────────────
function imgWrap(img, wrapCls, imgCls, alt) {
  if (!img || !img.url) return "";
  return '<div class="' + wrapCls + '">'
    + '<img class="' + imgCls + '" src="' + esc(img.url) + '" alt="' + esc(alt||"") + '" loading="lazy" onerror="imgErr(this)"/>'
    + (img.source ? '<div class="img-credit">' + esc(img.source) + (img.license?" · "+esc(img.license):"") + "</div>" : "")
    + "</div>";
}
function urgBadge(u) {
  var v = u||"medium";
  return '<span class="urg urg-' + v + '">' + v.toUpperCase() + "</span>";
}

// ── RENDER SECTION ────────────────────────────────────────────
function renderSection() {
  var area = document.getElementById("content");
  area.className = "fadein";
  void area.offsetWidth;

  if (curSec === "waf")   { renderWafSection(area); return; }
  if (curSec === "prefs") { renderPrefsSection(area); return; }

  var rawArts = ((STORE.sections||{})[curSec])||[];
  // Use translated versions from cache if a non-English language is active
  var arts = rawArts.map(function(a){
    if (curLang.code !== "en") {
      var ck = a.id + "-" + curLang.code;
      return artCache[ck] || a;
    }
    return a;
  });
  var cfg    = SECTION_CFG[curSec] || { label:curSec, style:"list", icon:"📰" };
  var india  = curSec==="india"||curSec==="indianbiz"||curSec==="indiansport";

  if (!arts.length) {
    area.innerHTML = '<div class="empty">'
      + '<div class="empty-icon">' + esc(cfg.icon||"📰") + "</div>"
      + '<div class="empty-title">' + esc(cfg.label) + "</div>"
      + '<div class="empty-sub">Click <b>⚡ Fetch News</b> to load live 500-word articles.</div>'
      + '<button class="empty-btn" onclick="startGenerate()">⚡ Fetch Live News</button></div>';
    return;
  }

  var fresh  = STORE.updatedAt ? '<span class="sec-hdr-fresh">LIVE · '+timeAgo(STORE.updatedAt)+"</span>" : "";
  var hdrCls = india ? " india" : "";
  var translatedCount = arts.filter(function(a){ return a._translated; }).length;
  var transBtn = curLang.code !== "en"
    ? '<button class="sec-trans-btn" onclick="translateSection()">'
      + (translatedCount > 0 ? "🌐 " + translatedCount + "/" + arts.length + " translated" : "🌐 Translate to " + curLang.native)
      + "</button>"
    : "";
  var html   = '<div class="sec-hdr'+hdrCls+'">'
    + '<span class="sec-hdr-icon">'+esc(cfg.icon||"")+"</span>"
    + '<span class="sec-hdr-title">'+esc(cfg.label)+"</span>"
    + fresh + transBtn + '<span class="sec-hdr-count">'+arts.length+" articles</span></div>";

  if (cfg.style==="hero" || curSec==="india" || curSec==="top") {
    html += buildHero(arts.slice(0,5));
    if (arts.length > 5) {
      html += '<div class="sec-hdr-sub" style="margin-top:20px">More '+esc(cfg.label)+" Stories</div>";
      html += buildCardGrid(arts.slice(5));
    }
  } else if (cfg.style==="grid") {
    html += buildCardGrid(arts);
  } else {
    html += buildList(arts);
  }
  area.innerHTML = html;
}

// ── HERO ─────────────────────────────────────────────────────
function buildHero(arts) {
  if (!arts.length) return "";
  var a = arts[0], sides = arts.slice(1,5);

  var sidesHTML = "";
  sides.forEach(function(s){
    sidesHTML += '<div class="hero-side-item" data-art="'+s.id+'" onclick="openArticle(this.dataset.art)">'+
      + imgWrap(s.image,"hsi-img","hsi-img-el",s.headline)
      + '<div class="hsi-cat">'+esc(s.category)+"</div>"
      + '<div class="hsi-hl">'+esc(s.headline)+"</div>"
      + '<div class="hsi-meta">'+esc(s.source||"")+" · "+timeAgo(s.pubDate)
      + (s.wordCount?" · ~"+s.wordCount+" words":"")+"</div></div>";
  });

  return '<div class="hero-wrap">'
    + '<div class="hero-main" data-art="'+a.id+'" onclick="openArticle(this.dataset.art)">'
    + imgWrap(a.image,"hero-img-wrap","hero-img",a.headline)
    + '<div class="hero-cat">'+esc(a.category)+"</div>"
    + '<div class="hero-hl">'+esc(a.headline)+"</div>"
    + '<div class="hero-lede">'+esc(a.lede)+"</div>"
    + '<div class="hero-meta">'
    + (a.source?'<span style="color:var(--red);font-weight:700">'+esc(a.source)+"</span>":"")
    + "<span>"+timeAgo(a.pubDate)+"</span>"
    + urgBadge(a.urgency)
    + (a.wordCount?'<span class="word-count">~'+a.wordCount+" words</span>":"")
    + (a.link?'<a style="color:var(--ink5);font-size:10px;text-decoration:underline" href="'+esc(a.link)+'" target="_blank" onclick="event.stopPropagation()">Source ↗</a>':"")
    + "</div></div>"
    + '<div class="hero-sidebar">'+sidesHTML+"</div></div>";
}

// ── CARD GRID ─────────────────────────────────────────────────
function buildCardGrid(arts) {
  var html = '<div class="card-grid">';
  arts.forEach(function(a){
    html += '<div class="card" data-art="'+a.id+'" onclick="openArticle(this.dataset.art)">'
      + imgWrap(a.image,"card-img","card-img-el",a.headline)
      + '<div class="card-body">'
      + (a.source?'<div class="card-src">'+esc(a.source)+"</div>":"")
      + '<div class="card-cat">'+esc(a.category)+"</div>"
      + '<div class="card-hl">'+esc(a.headline)+"</div>"
      + '<div class="card-lede">'+esc(a.lede)+"</div>"
      + '<div class="card-meta"><span>'+timeAgo(a.pubDate)+"</span>"
      + urgBadge(a.urgency)
      + (a.wordCount?'<span class="word-count">~'+a.wordCount+" words</span>":"")
      + "</div></div></div>";
  });
  return html+"</div>";
}

// ── LIST ─────────────────────────────────────────────────────
function buildList(arts) {
  var html = '<div class="list-view">';
  arts.forEach(function(a,i){
    html += '<div class="list-item" data-art="'+a.id+'" onclick="openArticle(this.dataset.art)">'
      + '<div class="li-num">'+String(i+1).padStart(2,"0")+"</div>"
      + '<div class="li-body">'
      + (a.source?'<div class="li-src">'+esc(a.source)+"</div>":"")
      + '<div class="li-cat">'+esc(a.category)+"</div>"
      + '<div class="li-hl">'+esc(a.headline)+"</div>"
      + '<div class="li-lede">'+esc(a.lede)+"</div>"
      + (a.wordCount?'<div style="margin-top:5px;font-size:9.5px;color:#15803D;font-family:monospace">~'+a.wordCount+" words · "+timeAgo(a.pubDate)+"</div>":"")
      + "</div>"
      + '<div class="li-side">'
      + imgWrap(a.image,"li-img","li-img-el",a.headline)
      + urgBadge(a.urgency)+"<br/>"
      + (a.link?'<a style="color:var(--ink5);font-size:10px;text-decoration:underline" href="'+esc(a.link)+'" target="_blank" onclick="event.stopPropagation()">Source ↗</a>':"")
      + "</div></div>";
  });
  return html+"</div>";
}

// ── ARTICLE READER ────────────────────────────────────────────
function openArticle(id) {
  var art = null;
  var secs = STORE.sections||{};
  for (var k in secs) {
    for (var i=0; i<secs[k].length; i++) {
      if (secs[k][i].id === id) { art = secs[k][i]; break; }
    }
    if (art) break;
  }
  if (!art) return;
  curArticleId = id;
  renderReader(art);
  document.getElementById("reader").classList.add("open");
  document.body.style.overflow = "hidden";
  var inner = document.getElementById("reader-inner");
  if (inner) inner.scrollTop = 0;
}

function renderReader(art) {
  var cfg = SECTION_CFG[art.section]||{};
  var img = art.image;
  var imgHTML = "";
  if (img && img.url) {
    imgHTML = '<div class="reader-hero-img">'
      + '<img src="'+esc(img.url)+'" alt="'+esc(img.title||art.headline)+'" loading="lazy" onerror="imgErr(this)"/>'
      + '<div class="reader-img-caption">'
      + (img.title ? "<span>"+esc(img.title.slice(0,60))+"</span>" : "<span></span>")
      + "<span>"+esc(img.source||"")+(img.license?" · "+esc(img.license):"")+"</span>"
      + "</div></div>";
  }

  var dateStr = new Date(art.pubDate||Date.now()).toLocaleString("en-IN",
    {day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});

  var metaHTML = (art.source?'<strong style="color:var(--red)">'+esc(art.source)+"</strong>":"")
    + "<span>"+dateStr+"</span>"
    + urgBadge(art.urgency)
    + (art.wordCount?'<span class="reader-wc">~'+art.wordCount+" words</span>":"")
    + (art.readTime?'<span style="color:var(--ink5)">'+art.readTime+" min read</span>":"")
    + (art.aiExpanded?'<span class="reader-ai-badge">AI EXPANDED</span>':"");

  var bodyHTML = (art.body||[]).map(function(p){
    return '<p class="reader-p">'+esc(p)+"</p>";
  }).join("");

  var tagsHTML = "";
  if ((art.tags||[]).length) {
    tagsHTML = '<div class="reader-tags">'
      + art.tags.map(function(t){ return '<span class="reader-tag">'+esc(t)+"</span>"; }).join("")
      + "</div>";
  }

  document.getElementById("reader-body").innerHTML =
    imgHTML
    + '<div class="reader-content-wrap">'
    + (art._translated?'<div class="reader-translate-notice">🌐 Translated to '+esc(curLang.native)+" by AI</div>":"")
    + '<div class="reader-sec">'+esc(cfg.icon||"")+" "+esc(cfg.label||art.section)+"</div>"
    + '<h1 class="reader-hl">'+esc(art.headline)+"</h1>"
    + '<div class="reader-meta">'+metaHTML+"</div>"
    + '<p class="reader-lede">'+esc(art.lede)+"</p>"
    + bodyHTML
    + '<div class="reader-footer">'
    + (art.link?'<a class="reader-orig" href="'+esc(art.link)+'" target="_blank">Read original ↗</a>':"")
    + (art.source?"<span>Source: <strong>"+esc(art.source)+"</strong></span>":"")
    + "</div>"+tagsHTML+"</div>";

  var tb = document.getElementById("reader-trans-btn");
  if (tb) tb.textContent = curLang.code!=="en" ? "🌐 "+curLang.native : "🌐 Translate";
}

function closeReaderBg(e){ if(e.target===document.getElementById("reader"))closeReader(); }
function closeReader(){
  document.getElementById("reader").classList.remove("open");
  document.body.style.overflow="";
  curArticleId=null;
}

// ── TRANSLATION ───────────────────────────────────────────────
async function translateCurrentArticle() {
  if (!curArticleId) return;
  if (curLang.code==="en") { openLangPicker(); return; }

  var art = findArticleById(curArticleId);
  if (!art) return;

  var ck = curArticleId + "-" + curLang.code;
  if (artCache[ck]) { renderReader(artCache[ck]); return; }

  var tb = document.getElementById("reader-trans-btn");
  if (tb) tb.textContent = "⏳ Translating...";

  var translated = await doTranslate(art);
  if (translated) { artCache[ck] = translated; renderReader(translated); }
  if (tb) tb.textContent = "🌐 " + curLang.native;
}

// Translate every article in the current section
// Translate EVERY article across ALL sections into curLang
async function translateAllSections() {
  if (curLang.code === "en") return;
  var banner = document.getElementById("translate-banner");
  var msg    = document.getElementById("translate-msg");
  if (banner) banner.classList.add("show");

  // Build flat list of all articles across all sections
  var allArts = [];
  var secs = STORE.sections || {};
  Object.keys(secs).forEach(function(k) {
    (secs[k] || []).forEach(function(a) { allArts.push(a); });
  });

  var total = allArts.length, done = 0;
  for (var i = 0; i < allArts.length; i++) {
    var art = allArts[i];
    var ck  = art.id + "-" + curLang.code;
    if (artCache[ck]) { done++; continue; }
    if (msg) msg.textContent = "Translating " + (i+1) + " / " + total + " articles to " + curLang.native + "...";
    var t = await doTranslate(art);
    if (t) { artCache[ck] = t; done++; }
    // Re-render current section every 5 articles so user sees progress
    if (i % 5 === 4) renderSection();
    await new Promise(function(r){ setTimeout(r, 60); });
  }

  if (banner) banner.classList.remove("show");
  renderSection();
  updateNavCounts();
  showToast("✓ " + done + " / " + total + " articles translated to " + curLang.native, "ok");
}

// Translate only the current section (for the section header button)
async function translateSection() {
  if (curLang.code === "en") return;
  var sectionArts = (STORE.sections[curSec] || []);
  if (!sectionArts.length) return;

  var banner = document.getElementById("translate-banner");
  var msg    = document.getElementById("translate-msg");
  if (banner) banner.classList.add("show");

  var done = 0;
  for (var i = 0; i < sectionArts.length; i++) {
    var art = sectionArts[i];
    var ck  = art.id + "-" + curLang.code;
    if (artCache[ck]) { done++; continue; }
    if (msg) msg.textContent = "Translating " + (i+1) + " / " + sectionArts.length + " — " + curLang.native;
    var t = await doTranslate(art);
    if (t) { artCache[ck] = t; done++; }
    if (i % 3 === 2) renderSection();
    await new Promise(function(r){ setTimeout(r, 60); });
  }

  if (banner) banner.classList.remove("show");
  renderSection();
  showToast("✓ " + done + " articles translated to " + curLang.native, "ok");
}

async function doTranslate(art) {
  try {
    var r = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ article: art, targetLang: curLang.code, langName: curLang.native })
    });
    var d = await r.json();
    if (d.ok) return Object.assign({}, art, d.article, { _translated: true });
  } catch(e) {}
  return null;
}

function findArticleById(id) {
  var secs = STORE.sections || {};
  for (var k in secs) {
    for (var i = 0; i < secs[k].length; i++) {
      if (secs[k][i].id === id) return secs[k][i];
    }
  }
  return null;
}

// ── LANGUAGE PICKER ───────────────────────────────────────────
function buildLangGrid() {
  var html="";
  LANGS.forEach(function(l){
    html += '<div class="lang-opt'+(l.code==="en"?" active":"")+'" data-code="'+l.code
      +'" onclick="selectLang(this.dataset.code)">'
      +"<span>"+l.name+"</span>"
      +'<span class="lang-opt-native">'+l.native+"</span></div>";
  });
  var g = document.getElementById("lang-grid");
  if(g) g.innerHTML=html;
}

function toggleLang(){
  var dd=document.getElementById("lang-dropdown");
  dd.classList.toggle("open");
  if(dd.classList.contains("open")) setTimeout(function(){
    var s=document.getElementById("lang-search"); if(s)s.focus();
  },50);
}

function filterLangs(){
  var q=(document.getElementById("lang-search").value||"").toLowerCase();
  document.querySelectorAll(".lang-opt").forEach(function(el){
    var txt=(el.querySelector("span")||{}).textContent||"";
    el.style.display=(!q||txt.toLowerCase().includes(q))?"":"none";
  });
}

function selectLang(code){
  var lang=null;
  for(var i=0;i<LANGS.length;i++){if(LANGS[i].code===code){lang=LANGS[i];break;}}
  if(!lang)lang=LANGS[0];
  curLang=lang;
  var lbl=document.getElementById("lang-label");
  if(lbl)lbl.textContent=lang.native;
  document.querySelectorAll(".lang-opt").forEach(function(el){
    el.classList.toggle("active",el.dataset.code===code);
  });
  document.getElementById("lang-dropdown").classList.remove("open");
  var rtl=["ar","he","ur","fa"].includes(code);
  document.documentElement.dir=rtl?"rtl":"ltr";
  if (code === "en") {
    renderSection();
    if (curArticleId) { var a = findArticleById(curArticleId); if (a) renderReader(a); }
  } else {
    // Start translating ALL sections in background
    translateAllSections();
    // Immediately translate open article if any
    if (curArticleId) translateCurrentArticle();
  }
}

function openLangPicker(){
  document.getElementById("lang-dropdown").classList.add("open");
}

// ── AI SETTINGS MODAL ────────────────────────────────────────
function buildProviderGrid(){
  var html="";
  Object.keys(PROV_CFG).forEach(function(k){
    var p=PROV_CFG[k];
    html+='<div class="provider-card'+(k===aiCfg.provider?" active":"")+'" data-prov="'+k
      +'" onclick="selectProvider(this.dataset.prov)">'
      +'<div class="provider-name">'+p.name+"</div>"
      +'<div class="provider-hint">'+p.keyHint+"</div></div>";
  });
  var g=document.getElementById("provider-grid");
  if(g)g.innerHTML=html;
}

function selectProvider(key){
  aiCfg.provider=key;
  document.querySelectorAll(".provider-card").forEach(function(c){
    c.classList.toggle("active",c.dataset.prov===key);
  });
  updateModelSelect();
  var p=PROV_CFG[key]||{};
  var hint=document.getElementById("modal-hint");
  if(hint)hint.textContent=p.keyHint||"";
}

function updateModelSelect(){
  var p=PROV_CFG[aiCfg.provider]||{};
  var models=p.models||[];
  var sel=document.getElementById("model-select");
  if(!sel)return;
  sel.innerHTML=models.map(function(m){
    return '<option value="'+m+'"'+(m===aiCfg.model?" selected":"")+">"+m+"</option>";
  }).join("");
}

function openAISettings(){
  document.getElementById("ai-modal").classList.add("open");
  buildProviderGrid(); updateModelSelect();
  var mk=document.getElementById("modal-key"); if(mk)mk.value="";
  var ms=document.getElementById("modal-status"); if(ms)ms.textContent="";
}
function closeAIModal(){ document.getElementById("ai-modal").classList.remove("open"); }
function closeAIModalBg(e){ if(e.target===document.getElementById("ai-modal"))closeAIModal(); }

async function saveAISettings(){
  var provider=aiCfg.provider;
  var model=document.getElementById("model-select").value;
  var key=(document.getElementById("modal-key").value||"").trim();
  var st=document.getElementById("modal-status");
  if(!key){st.className="modal-status err";st.textContent="Please paste your API key.";return;}
  st.className="modal-status";st.textContent="Saving…";
  try{
    var r=await fetch("/api/set-ai",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({provider:provider,model:model,apiKey:key})
    });
    var d=await r.json();
    if(d.ok){
      aiCfg={provider:provider,model:model,hasKey:true};
      updateAIBadge();
      st.className="modal-status ok";
      st.textContent="✓ Saved! Click ⚡ Fetch News to load articles.";
      hideBanner();
      setTimeout(closeAIModal,1800);
    }else{
      st.className="modal-status err";
      st.textContent=d.error||"Save failed. Check your key.";
    }
  }catch(e){
    st.className="modal-status err";
    st.textContent="Network error: "+e.message;
  }
}

// ── AI NEWS PREFERENCES ───────────────────────────────────────
function renderPrefsSection(area){
  var saved=userPrefs.prompt||"";
  var examples=[
    "Focus on Indian politics and economy",
    "Only cricket and football news",
    "Technology and AI news only, no entertainment",
    "Business and finance, include global markets",
    "Climate and environment stories",
    "All India news: politics, business, sports, culture"
  ];
  var chips=examples.map(function(ex){
    return '<span class="prefs-chip" onclick="setPrefsEx(this)">'+esc(ex)+"</span>";
  }).join("");

  area.innerHTML='<div class="sec-hdr">'
    +'<span class="sec-hdr-icon">🤖</span>'
    +'<span class="sec-hdr-title">AI News Preferences</span></div>'
    +'<div class="prefs-panel">'
    +'<div class="prefs-desc">Tell the AI what kind of news you want to see. It will filter and prioritise articles across all sections based on your instructions when you next click <b>⚡ Fetch News</b>.</div>'
    +'<div class="prefs-examples">'+chips+"</div>"
    +'<textarea id="prefs-input" class="prefs-textarea" placeholder="e.g. Focus on Indian politics, cricket, and technology news…">'
    +esc(saved)+"</textarea>"
    +'<div class="prefs-actions">'
    +'<button class="prefs-save-btn" onclick="savePrefs()">💾 Save Preferences</button>'
    +(userPrefs.active?'<button class="prefs-clear-btn" onclick="clearPrefs()">✕ Clear</button>':"")
    +"</div>"
    +(userPrefs.active
      ?'<div class="prefs-status active">✓ AI preferences active — click ⚡ Fetch News to apply</div>'
      :'<div class="prefs-status">No preferences set — showing all news</div>')
    +"</div>";
}

function setPrefsEx(el){
  var inp=document.getElementById("prefs-input");
  if(inp)inp.value=el.textContent;
}

function savePrefs(){
  var inp=document.getElementById("prefs-input");
  var val=inp?(inp.value||"").trim():"";
  userPrefs.prompt=val;
  userPrefs.active=!!val;
  showToast(val?"✓ Saved! Click ⚡ Fetch News to apply.":"Preferences cleared.","ok");
  renderPrefsSection(document.getElementById("content"));
}

function clearPrefs(){
  userPrefs={prompt:"",active:false};
  renderPrefsSection(document.getElementById("content"));
  showToast("Preferences cleared.","ok");
}

// ── WAF ───────────────────────────────────────────────────────
async function renderWafSection(area){
  var s={};
  try{s=await fetch("/api/waf-stats").then(function(r){return r.json();});}catch(e){}
  var SEV={critical:"sv-c",high:"sv-h",medium:"sv-m",low:"sv-l",info:"sv-i"};
  var kpis=[["Total Requests",s.totalRequests||0,"b"],["Blocked",s.totalBlocked||0,"r"],
    ["Blocked IPs",s.blockedIPCount||0,"r"],["Allowed",Math.max(0,(s.totalRequests||0)-(s.totalBlocked||0)),"g"]];
  var kpiH=kpis.map(function(r){
    return '<div class="waf-kpi"><div class="waf-kpi-val '+r[2]+'">'+r[1].toLocaleString()
      +'</div><div class="waf-kpi-label">'+r[0]+"</div></div>";
  }).join("");
  var evH=(s.recentEvents||[]).slice(0,80).map(function(e){
    return '<div class="waf-row">'
      +'<span style="color:#999;font-size:9.5px">'+esc((e.tsStr||"").slice(11,19))+"</span>"
      +'<span class="sv '+(SEV[e.sev]||"sv-i")+'">'+esc((e.sev||"").toUpperCase())+"</span>"
      +'<span style="color:#555;font-size:9.5px;font-family:monospace">'+esc(e.ip||"")+"</span>"
      +'<span style="color:#333;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px">'+esc(e.detail||"")+"</span>"
      +'<span style="font-weight:700;font-size:10px;color:'+(e.action==="BLOCK"?"var(--red)":"#15803D")+'">'+esc(e.action||"")+"</span></div>";
  }).join("");
  area.innerHTML='<div class="sec-hdr"><span class="sec-hdr-title">🛡 AI Web Application Firewall</span></div>'
    +'<div class="waf-panel fadein"><div class="waf-kpis">'+kpiH+"</div>"
    +'<div class="waf-log-hdr">Security Event Log</div>'
    +'<div class="waf-log">'+evH+"</div></div>";
}

function startWafPoll(){
  setInterval(async function(){
    try{var s=await fetch("/api/waf-stats").then(function(r){return r.json();});
    var el=document.getElementById("waf-ct");
    if(el&&s.totalBlocked>0)el.textContent="· "+s.totalBlocked+" blocked";}catch(e){}
  },12000);
}


// ── PREFS DRAWER ─────────────────────────────────────────────
var PREFS_EXAMPLES = [
  "Focus on Indian politics and national affairs",
  "Cricket, football and Indian sports only",
  "Technology, AI and startups",
  "Business, economy and stock markets",
  "International news and geopolitics",
  "Climate, environment and science",
  "No entertainment or celebrity news",
  "Only breaking and high urgency news",
  "India and South Asia focus",
  "Finance: banking, RBI, markets"
];

function openPrefsDrawer() {
  fillDrawerBody();
  document.getElementById("prefs-drawer").classList.add("open");
  document.getElementById("prefs-overlay").classList.add("open");
  document.body.style.overflow = "hidden";
  setTimeout(function() {
    var t = document.getElementById("drawer-textarea");
    if (t) t.focus();
  }, 320);
}

function closePrefsDrawer() {
  document.getElementById("prefs-drawer").classList.remove("open");
  document.getElementById("prefs-overlay").classList.remove("open");
  document.body.style.overflow = "";
}

function fillDrawerBody() {
  var chips = PREFS_EXAMPLES.map(function(ex) {
    return '<span class="prefs-chip" onclick="setDrawerEx(this)">' + esc(ex) + '</span>';
  }).join("");

  var body = document.getElementById("prefs-drawer-body");
  body.innerHTML =
    '<div class="prefs-drawer-desc">'
    + 'Tell the AI what news you want to see. It will <b>filter, rank, and angle</b> articles '
    + 'based on your instructions every time you fetch news.'
    + '</div>'
    + (userPrefs.active
      ? '<div style="margin-bottom:14px;padding:10px 14px;background:#F0FDF4;border:1px solid #86EFAC;border-radius:3px;font-size:12px;color:#15803D;font-weight:600">'
        + '✓ Active: &ldquo;' + esc(userPrefs.prompt.slice(0,80)) + (userPrefs.prompt.length>80?"…":"") + '&rdquo;'
        + ' <span style="font-weight:400;color:#166534;cursor:pointer;text-decoration:underline" onclick="clearPrefsDrawer()">Clear</span>'
        + '</div>'
      : '')
    + '<div class="prefs-section-label">Quick picks — click to use</div>'
    + '<div class="prefs-examples">' + chips + '</div>'
    + '<div class="prefs-section-label" style="margin-top:16px">Or write your own instruction</div>'
    + '<textarea id="drawer-textarea" class="prefs-textarea" rows="5" '
    + 'placeholder="e.g. Show me Indian politics, cricket scores, and technology news. Avoid entertainment and celebrity stories.">'
    + esc(userPrefs.prompt) + '</textarea>'
    + '<div style="font-size:11px;color:var(--ink4);margin-top:8px">Tip: Be specific. The more detail you give, the better the AI filters.</div>';
}

function setDrawerEx(el) {
  var t = document.getElementById("drawer-textarea");
  if (t) { t.value = el.textContent.trim(); t.focus(); }
}

function savePrefsDrawer() {
  var t   = document.getElementById("drawer-textarea");
  var val = t ? t.value.trim() : "";
  userPrefs.prompt = val;
  userPrefs.active = !!val;
  updateFab();
  fillDrawerBody();
  showToast(val ? "✓ Preferences saved! Click ⚡ Fetch News to apply." : "Preferences cleared.", "ok");
}

function saveAndFetch() {
  var t   = document.getElementById("drawer-textarea");
  var val = t ? t.value.trim() : "";
  userPrefs.prompt = val;
  userPrefs.active = !!val;
  updateFab();
  closePrefsDrawer();
  startGenerate();
}

function clearPrefsDrawer() {
  userPrefs = { prompt: "", active: false };
  updateFab();
  fillDrawerBody();
  showToast("Preferences cleared.", "ok");
}

function updateFab() {
  var fab = document.getElementById("prefs-fab");
  if (!fab) return;
  if (userPrefs.active) {
    fab.innerHTML = '<span class="fab-dot"></span> AI Prefs: ON';
    fab.classList.add("active");
  } else {
    fab.innerHTML = '🤖 Customise News';
    fab.classList.remove("active");
  }
}
// ── TOAST ─────────────────────────────────────────────────────
function showToast(msg,type){
  var t=document.getElementById("toast");
  if(!t){t=document.createElement("div");t.id="toast";document.body.appendChild(t);}
  t.textContent=msg;
  t.style.background=type==="ok"?"#15803D":"#C41E3A";
  t.style.color="#fff";
  t.className="show";
  clearTimeout(t._tid);
  t._tid=setTimeout(function(){t.className="";},3500);
}

// ── UTILS ─────────────────────────────────────────────────────
function imgErr(img) {
  // onerror handler for <img> tags - hides broken images cleanly
  try { if (img && img.parentElement) img.parentElement.style.display = "none"; } catch(e) {}
}
function esc(s){
  return String(s||"")
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function timeAgo(ts){
  var d=Date.now()-(ts||0);
  if(d<60000)return"Just now";
  if(d<3600000)return Math.floor(d/60000)+"m ago";
  if(d<86400000)return Math.floor(d/3600000)+"h ago";
  return Math.floor(d/86400000)+"d ago";
}
</script>
</body>
</html>`;
}

// ═══════════════════════════════════════════════════════════════
//  HTTP SERVER
// ═══════════════════════════════════════════════════════════════
const server = http.createServer(async (req, res) => {
  const url      = new URL(req.url, "http://localhost");
  const pathname = url.pathname;

  if (pathname.startsWith("/api/")) {
    const ok = await waf(req, res);
    if (!ok) return;
  }

  // ── /api/health ──
  if (pathname === "/api/health") {
    return sendJSON(res, 200, { ok:true, hasKey:!!AI_CONFIG.apiKey, provider:AI_CONFIG.provider, model:AI_CONFIG.model,
      articles:Object.values(STORE.sections).reduce((n,s)=>n+s.length,0), isGenerating:STORE.isGenerating });
  }

  // ── /api/set-ai ──
  if (pathname === "/api/set-ai" && req.method === "POST") {
    const body = await readBody(req);
    const { provider, model, apiKey } = body;
    if (!apiKey || apiKey.length < 10) return sendJSON(res, 400, { error:"Invalid API key" });
    const prov = AI_PROVIDERS[provider];
    if (!prov) return sendJSON(res, 400, { error:"Unknown provider" });
    AI_CONFIG.provider = provider;
    AI_CONFIG.model    = model || prov.defaultModel;
    AI_CONFIG.apiKey   = apiKey.trim();
    saveConfig({ provider:AI_CONFIG.provider, model:AI_CONFIG.model, apiKey:AI_CONFIG.apiKey });
    return sendJSON(res, 200, { ok:true, provider, model:AI_CONFIG.model });
  }

  // ── /api/test-ai ── (validate key after saving)
  if (pathname === "/api/test-ai" && req.method === "POST") {
    try {
      const result = await aiCall("You are a minimal test assistant.", "Reply with exactly one word: OK", 50);
      return sendJSON(res, 200, { ok:true, reply: result.trim().slice(0,20) });
    } catch(e) {
      const msg = e.message || "Test failed";
      console.error("[test-ai]", msg);
      return sendJSON(res, 200, { ok:false, error: msg });
    }
  }

  // ── /api/store ──
  if (pathname === "/api/store") {
    return sendJSON(res, 200, { ok:true, sections:STORE.sections, breaking:STORE.breaking, updatedAt:STORE.updatedAt });
  }

  // ── /api/generate ── (SSE)
  if (pathname === "/api/generate") {
    res.writeHead(200, { "Content-Type":"text/event-stream","Cache-Control":"no-cache","Connection":"keep-alive","X-Accel-Buffering":"no" });
    res.write(`data: {"type":"connected"}\n\n`);
    SSE.add(res);
    req.on("close", () => SSE.delete(res));
    const userPrefs = url.searchParams.get("prefs") || "";
    if (!STORE.isGenerating) runPipeline(userPrefs);
    return;
  }

  // ── /api/translate ──
  if (pathname === "/api/translate" && req.method === "POST") {
    const { article, targetLang, langName } = await readBody(req);
    if (!article || !targetLang) return sendJSON(res, 400, { error:"Missing params" });
    try {
      const { translateArticle } = await import("./enhancer.js");
      const translated = await translateArticle(article, targetLang, langName);
      return sendJSON(res, 200, { ok:true, article:translated });
    } catch(e) {
      return sendJSON(res, 500, { error:e.message });
    }
  }

  // ── /api/waf-stats ──
  if (pathname === "/api/waf-stats") {
    return sendJSON(res, 200, { ok:true, ...getStats(), ts:Date.now() });
  }

  // ── HTML ──
  res.writeHead(200, { "Content-Type":"text/html; charset=utf-8" });
  res.end(buildHTML());
});

server.listen(PORT, () => {
  console.log("\n╔══════════════════════════════════════════════════════════════╗");
  console.log("║   🇮🇳  GLOBAL NEWSWIRE v6 — INDIA PRIORITY EDITION           ║");
  console.log("╠══════════════════════════════════════════════════════════════╣");
  console.log(`║   🌐  http://localhost:${PORT}                                    ║`);
  console.log(`║   🔑  AI Key: ${AI_CONFIG.apiKey?"✓ Loaded ("+AI_CONFIG.provider+")":"✗ Enter in browser (⚙ AI button)"}   ║`);
  console.log("║   📡  50+ RSS feeds — NDTV, Times of India, BBC, Reuters...  ║");
  console.log("║   📝  500+ word AI-expanded articles on every story           ║");
  console.log("║   🤖  Groq / Claude / OpenAI / Gemini — switchable           ║");
  console.log("║   🌐  30+ languages with live AI translation                  ║");
  console.log("║   🇮🇳  India tab FIRST — 10 dedicated Indian RSS feeds        ║");
  console.log("║   🛡  AI-WAF protection on all routes                        ║");
  console.log("╚══════════════════════════════════════════════════════════════╝");
  console.log(`\n   👉  Open: http://localhost:${PORT}\n`);
  console.log("   Click ⚙ AI in top bar to configure your preferred AI provider\n");
});

server.on("error", err => {
  if (err.code==="EADDRINUSE") console.error(`\n❌  Port ${PORT} busy. Try: PORT=3002 node server.js\n`);
  else console.error(err);
  process.exit(1);
});

