// ═══════════════════════════════════════════════════════════════
//  IMAGE FETCHER v3 — Relevant News Images
//  Uses article headline keywords → Wikimedia Commons search
//  Falls back to Unsplash Source (topic-based, free, no key)
// ═══════════════════════════════════════════════════════════════
import https from "node:https";
import http  from "node:http";
import { URL } from "node:url";

// ── EXTRACT SEARCH KEYWORDS FROM HEADLINE ─────────────────────
// Pull the most meaningful words from the actual headline
// so Wikimedia returns a photo specific to THAT story
export function getImageKeywords(article) {
  const headline  = (article.headline || "").toLowerCase();
  const category  = (article.category || "").toLowerCase();
  const section   = (article.section  || "").toLowerCase();
  const combined  = headline + " " + category;

  // 1. Named entities / proper nouns from headline (capitalised words)
  const origWords = (article.headline || "").match(/\b[A-Z][a-zA-Z]{2,}\b/g) || [];
  const entities  = origWords
    .filter(w => !STOP_CAPS.has(w))
    .slice(0, 4);

  // 2. Strong topic keywords from headline
  const topicWords = extractTopicWords(headline);

  // 3. Build a targeted search query
  const parts = [...new Set([...entities, ...topicWords])].slice(0, 5);

  if (parts.length >= 2) {
    return parts.join(" ");
  }

  // 4. Section/category fallback
  return SECTION_FALLBACK[section] || SECTION_FALLBACK[category] || "world news current events";
}

// Words to ignore when extracting capitalised entities
const STOP_CAPS = new Set([
  "The","A","An","In","On","At","For","Of","To","And","But","Or","With",
  "From","By","As","Is","Are","Was","Were","Has","Have","Had","Will","Would",
  "Could","Should","That","This","These","Those","News","Report","Update",
  "Says","Said","India","New","After","Over","Under","About","More","First",
  "Last","Today","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday",
  "January","February","March","April","May","June","July","August","September",
  "October","November","December"
]);

// Extract strong nouns/topics from headline text
function extractTopicWords(text) {
  const keywords = [];

  // Specific events/topics — pick the most specific match
  const checks = [
    [/cricket|ipl|bcci|t20|test match|odi/,          "cricket match stadium"],
    [/football|soccer|premier league|fifa|champions/,  "football stadium match"],
    [/tennis|wimbledon|grand slam|atp|wta/,            "tennis court match"],
    [/formula.?1|f1|grand prix/,                       "Formula One racing"],
    [/nasa|rocket|satellite|mars|moon|orbit|astronaut/,"NASA space launch"],
    [/earthquake|seismic|tremor/,                      "earthquake disaster"],
    [/flood|tsunami|cyclone|hurricane/,                "flood disaster"],
    [/wildfire|forest fire|bushfire/,                  "wildfire firefighting"],
    [/protest|demonstration|march|strike/,             "protest demonstration crowd"],
    [/election|vote|ballot|polling|referendum/,        "election voting democracy"],
    [/war|conflict|military|troops|attack|bomb|missile/,"military conflict"],
    [/hospital|vaccine|disease|virus|pandemic|cancer/, "healthcare hospital medical"],
    [/climate|carbon|emission|solar|renewable/,        "climate change environment"],
    [/economy|gdp|inflation|recession|market|trade/,   "economy business finance"],
    [/parliament|minister|government|cabinet|policy/,  "parliament government politics"],
    [/court|trial|verdict|arrest|police|crime/,        "court justice law"],
    [/school|university|education|student/,            "education school students"],
    [/technology|ai|artificial intelligence|startup/,  "technology artificial intelligence"],
    [/bank|stock|investment|nasdaq|sensex|nifty/,      "stock market finance"],
    [/oil|gas|opec|energy|power plant/,                "energy oil industry"],
    [/cybersecurity|hacker|malware|ransomware|breach/, "cybersecurity hacking computer"],
    [/border|immigration|visa|refugee|asylum/,         "border immigration"],
    [/fire|explosion|accident|crash|disaster/,         "emergency disaster rescue"],
  ];

  for (const [rx, kw] of checks) {
    if (rx.test(text)) { keywords.push(kw); break; }
  }

  return keywords;
}

// Fallback images per section (used only when headline gives nothing)
const SECTION_FALLBACK = {
  india:         "New Delhi India politics",
  indianbiz:     "India stock market economy",
  indiansport:   "cricket India stadium",
  westbengal:    "Kolkata West Bengal India",
  cybersec:      "cybersecurity hacking computer",
  top:           "world news global politics",
  international: "international diplomacy summit",
  business:      "business economy finance",
  technology:    "technology innovation",
  science:       "science research laboratory",
  sports:        "sports athletics competition",
  us:            "Washington DC United States",
  middleeast:    "Middle East desert city",
  entertainment: "entertainment arts culture",
  bangladesh:    "Dhaka Bangladesh",
  pakistan:      "Islamabad Pakistan",
  china:         "Beijing China",
};

// ── WIKIMEDIA COMMONS SEARCH ──────────────────────────────────
async function fetchWikimediaImage(keywords, seed) {
  const q   = encodeURIComponent(keywords.trim());
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=900&format=json&origin=*`;

  try {
    const data  = await fetchJSON(url, 7000);
    const pages = Object.values(data?.query?.pages || {});
    const valid = pages.filter(p => {
      const info = p.imageinfo?.[0];
      if (!info?.url) return false;
      if (!/\.(jpe?g|png|webp)/i.test(info.url)) return false;
      if ((info.width  || 0) < 500) return false;
      if ((info.height || 0) < 250) return false;
      // Skip logos, icons, flags, diagrams, maps
      const t = (p.title || "").toLowerCase();
      if (/logo|icon|flag|seal|coat|emblem|symbol|map|diagram|chart|graph|cartoon|illustration/i.test(t)) return false;
      return true;
    });

    if (!valid.length) return null;

    const chosen = valid[seed % valid.length];
    const info   = chosen.imageinfo[0];
    const meta   = info.extmetadata || {};
    const license = (meta.LicenseShortName?.value || "CC / Public Domain").slice(0, 30);
    const author  = (meta.Artist?.value || "").replace(/<[^>]+>/g, "").trim().slice(0, 40);

    return {
      url:      info.thumburl || info.url,
      source:   "Wikimedia Commons",
      license,
      author:   author || undefined,
      title:    (chosen.title || "").replace("File:", "").replace(/_/g, " ").replace(/\.[a-z]+$/i, "").slice(0, 60),
      keywords,
    };
  } catch {
    return null;
  }
}

// ── UNSPLASH SOURCE — topic-based, free, no key ───────────────
// unsplash.com/photos/random redirects to a real photo by keyword
function unsplashUrl(keywords, seed) {
  // Pick 1-2 clean words for Unsplash topic
  const word = keywords.split(" ")
    .filter(w => w.length > 3 && !/news|current|world|india|global/i.test(w))
    .slice(0, 2).join(",") || "news";

  return {
    url:     `https://source.unsplash.com/900x500/?${encodeURIComponent(word)}&sig=${seed % 1000}`,
    source:  "Unsplash",
    license: "Unsplash License (free)",
    title:   keywords,
    keywords,
  };
}

// ── PICSUM — reliable random fallback ────────────────────────
function picsumUrl(seed) {
  const id = (seed % 900) + 10;
  return {
    url:     `https://picsum.photos/id/${id}/900/500`,
    source:  "Picsum Photos",
    license: "CC0",
    title:   "Stock Photography",
    keywords: "",
  };
}

// ── SEED FROM ARTICLE ─────────────────────────────────────────
function seedFrom(article) {
  const s = (article.id || article.headline || "");
  let h = 5381;
  for (const c of s) h = ((h << 5) + h) ^ c.charCodeAt(0);
  return Math.abs(h);
}

// ── MAIN RESOLVER ─────────────────────────────────────────────
export async function resolveImage(article) {
  const keywords = getImageKeywords(article);
  const seed     = seedFrom(article);

  // Try Wikimedia with headline-specific keywords
  const wiki = await fetchWikimediaImage(keywords, seed);
  if (wiki) return wiki;

  // Try Unsplash with topic keywords
  return unsplashUrl(keywords, seed);
}

// ── BATCH RESOLVER ────────────────────────────────────────────
export async function resolveImages(articles) {
  const BATCH = 5;
  const results = new Array(articles.length);

  for (let i = 0; i < articles.length; i += BATCH) {
    const batch   = articles.slice(i, i + BATCH);
    const settled = await Promise.allSettled(batch.map(a => resolveImage(a)));
    settled.forEach((r, j) => {
      const idx = i + j;
      if (r.status === "fulfilled" && r.value) {
        results[idx] = { ...articles[idx], image: r.value };
      } else {
        results[idx] = { ...articles[idx], image: picsumUrl(seedFrom(articles[idx])) };
      }
    });
    if (i + BATCH < articles.length) await new Promise(r => setTimeout(r, 200));
  }
  return results;
}

// ── HTTP/JSON FETCHER ─────────────────────────────────────────
function fetchJSON(urlStr, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    try {
      const u   = new URL(urlStr);
      const lib = u.protocol === "https:" ? https : http;
      const req = lib.request({
        hostname: u.hostname,
        path:     u.pathname + u.search,
        port:     u.port || (u.protocol === "https:" ? 443 : 80),
        method:   "GET",
        headers: {
          "User-Agent": "GlobalNewswire/6.0 (news aggregator)",
          "Accept":     "application/json",
        },
        timeout: timeoutMs,
      }, res => {
        if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
          return fetchJSON(res.headers.location, timeoutMs).then(resolve).catch(reject);
        }
        let data = "";
        res.setEncoding("utf8");
        res.on("data",  c => { data += c; if (data.length > 300_000) res.destroy(); });
        res.on("end",   () => { try { resolve(JSON.parse(data)); } catch { reject(new Error("JSON")); } });
        res.on("error", reject);
      });
      req.on("timeout", () => { req.destroy(); reject(new Error("Timeout")); });
      req.on("error", reject);
      req.end();
    } catch(e) { reject(e); }
  });
}
