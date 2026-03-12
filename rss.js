// ═══════════════════════════════════════════════════════════════
//  LIVE RSS FETCHER
//  Pulls REAL current news from 40+ RSS feeds
//  Pure Node.js — zero external dependencies
// ═══════════════════════════════════════════════════════════════
import https from "node:https";
import http  from "node:http";
import { URL } from "node:url";

// ── ALL RSS FEED SOURCES ──────────────────────────────────────
export const RSS_SOURCES = {
  top: [
    "https://feeds.bbci.co.uk/news/rss.xml",
    "https://rss.cnn.com/rss/edition.rss",
    "https://feeds.reuters.com/reuters/topNews",
    "https://www.aljazeera.com/xml/rss/all.xml",
    "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml",
    "https://feeds.skynews.com/feeds/rss/home.xml",
  ],
  international: [
    "https://feeds.bbci.co.uk/news/world/rss.xml",
    "https://rss.cnn.com/rss/edition_world.rss",
    "https://feeds.reuters.com/Reuters/worldNews",
    "https://www.aljazeera.com/xml/rss/all.xml",
    "https://feeds.skynews.com/feeds/rss/world.xml",
    "https://www.theguardian.com/world/rss",
  ],
  sports: [
    "https://feeds.bbci.co.uk/sport/rss.xml",
    "https://rss.cnn.com/rss/edition_sport.rss",
    "https://feeds.skynews.com/feeds/rss/sports.xml",
    "https://www.espn.com/espn/rss/news",
    "https://www.theguardian.com/sport/rss",
    "https://feeds.feedburner.com/eurosport/en/news",
  ],
  business: [
    "https://feeds.bbci.co.uk/news/business/rss.xml",
    "https://rss.cnn.com/rss/money_latest.rss",
    "https://feeds.reuters.com/reuters/businessNews",
    "https://www.theguardian.com/business/rss",
    "https://feeds.skynews.com/feeds/rss/business.xml",
    "https://feeds.marketwatch.com/marketwatch/topstories/",
  ],
  technology: [
    "https://feeds.bbci.co.uk/news/technology/rss.xml",
    "https://rss.cnn.com/rss/edition_technology.rss",
    "https://feeds.reuters.com/reuters/technologyNews",
    "https://www.theguardian.com/uk/technology/rss",
    "https://feeds.arstechnica.com/arstechnica/index",
    "https://www.wired.com/feed/rss",
    "https://techcrunch.com/feed/",
  ],
  science: [
    "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
    "https://rss.cnn.com/rss/edition_health.rss",
    "https://feeds.reuters.com/reuters/scienceNews",
    "https://www.theguardian.com/science/rss",
    "https://www.newscientist.com/feed/home/",
    "https://feeds.nature.com/nature/rss/current",
  ],
  india: [
    "https://feeds.feedburner.com/ndtvnews-top-stories",
    "https://timesofindia.indiatimes.com/rssfeedstopstories.cms",
    "https://www.thehindu.com/feeder/default.rss",
    "https://indianexpress.com/feed/",
    "https://www.livemint.com/rss/news",
    "https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml",
    "https://feeds.feedburner.com/NDTV-LatestNews",
    "https://www.business-standard.com/rss/latest.rss",
    "https://economictimes.indiatimes.com/rssfeedstopstories.cms",
    "https://zeenews.india.com/rss/india-national-news.xml",
  ],
  indianbiz: [
    "https://economictimes.indiatimes.com/rssfeedstopstories.cms",
    "https://www.livemint.com/rss/news",
    "https://www.business-standard.com/rss/latest.rss",
    "https://feeds.feedburner.com/ndtvnews-business",
    "https://www.moneycontrol.com/rss/latestnews.xml",
    "https://feeds.bbci.co.uk/news/business/rss.xml",
  ],
  indiansport: [
    "https://feeds.feedburner.com/ndtvnews-sports",
    "https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms",
    "https://www.espncricinfo.com/rss/content/story/feeds/0.xml",
    "https://www.cricbuzz.com/rss-feeds/cricket-news",
    "https://www.sportskeeda.com/feed",
    "https://feeds.bbci.co.uk/sport/rss.xml",
  ],
  us: [
    "https://rss.nytimes.com/services/xml/rss/nyt/US.xml",
    "https://rss.cnn.com/rss/edition_us.rss",
    "https://feeds.washingtonpost.com/rss/national",
    "https://feeds.npr.org/1001/rss.xml",
    "https://abcnews.go.com/abcnews/usheadlines",
    "https://feeds.foxnews.com/foxnews/national",
  ],
  uk: [
    "https://feeds.bbci.co.uk/news/uk/rss.xml",
    "https://feeds.skynews.com/feeds/rss/uk.xml",
    "https://www.theguardian.com/uk/rss",
    "https://www.independent.co.uk/news/uk/rss",
    "https://www.telegraph.co.uk/rss.xml",
  ],
  middleeast: [
    "https://www.aljazeera.com/xml/rss/all.xml",
    "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml",
    "https://rss.cnn.com/rss/edition_meast.rss",
    "https://feeds.reuters.com/Reuters/worldNews",
  ],
  entertainment: [
    "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
    "https://rss.cnn.com/rss/edition_entertainment.rss",
    "https://feeds.skynews.com/feeds/rss/entertainment.xml",
    "https://www.theguardian.com/culture/rss",
    "https://variety.com/feed/",
    "https://deadline.com/feed/",
  ],
  // ── West Bengal ──
  westbengal: [
    "https://www.telegraphindia.com/rss",
    "https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms",
    "https://www.ndtv.com/west-bengal-news/rss",
    "https://indianexpress.com/section/cities/kolkata/feed/",
    "https://www.hindustantimes.com/feeds/rss/kolkata/rssfeed.xml",
    "https://zeenews.india.com/rss/west-bengal.xml",
    "https://www.sangbadpratidin.in/feed/",
    "https://eisamay.indiatimes.com/rssfeedstopstories.cms",
    "https://www.aajkaal.net/feed/",
    "https://www.millenniumpost.in/rss",
  ],
  // ── Cyber Security ──
  cybersec: [
    "https://feeds.feedburner.com/TheHackersNews",
    "https://www.bleepingcomputer.com/feed/",
    "https://krebsonsecurity.com/feed/",
    "https://www.darkreading.com/rss.xml",
    "https://www.securityweek.com/feed/",
    "https://www.infosecurity-magazine.com/rss/news/",
    "https://isc.sans.edu/rssfeed_full.xml",
    "https://www.cisa.gov/feeds/hse.xml",
    "https://www.reddit.com/r/netsec/.rss",
    "https://www.reddit.com/r/cybersecurity/.rss",
    "https://www.reddit.com/r/hacking/.rss",
    "https://www.reddit.com/r/ReverseEngineering/.rss",
    "https://www.reddit.com/r/malware/.rss",
    "https://www.schneier.com/feed/atom/",
    "https://grahamcluley.com/feed/",
    "https://www.troyhunt.com/rss/",
    "https://portswigger.net/daily-swig/rss",
    "https://research.checkpoint.com/feed/",
    "https://unit42.paloaltonetworks.com/feed/",
  ],
  // ── Bangladesh ──
  bangladesh: [
    "https://www.thedailystar.net/frontpage/rss.xml",
    "https://www.prothomalo.com/feed/",
    "https://bdnews24.com/rss/bangla/home",
    "https://www.daily-bangladesh.com/feed",
    "https://www.ittefaq.com.bd/feed",
    "https://en.prothomalo.com/feed/",
    "https://www.dhakatribune.com/feed",
    "https://tbsnews.net/feed",
    "https://thefinancialexpress.com.bd/feed",
    "https://www.newagebd.net/rss",
  ],
  // ── Pakistan ──
  pakistan: [
    "https://www.dawn.com/feeds/home",
    "https://www.thenews.com.pk/rss/1/1",
    "https://tribune.com.pk/feed/",
    "https://geo.tv/rss",
    "https://arynews.tv/feed/",
    "https://www.brecorder.com/feed",
    "https://www.samaa.tv/feed/",
    "https://dailytimes.com.pk/feed/",
    "https://www.nation.com.pk/feed",
    "https://dunyanews.tv/index.php/en/rss",
  ],
  // ── China ──
  china: [
    "https://www.chinadaily.com.cn/rss/cndy_rss.xml",
    "https://feeds.bbci.co.uk/news/world/asia/china/rss.xml",
    "https://rss.cnn.com/rss/edition_asia.rss",
    "https://feeds.reuters.com/reuters/CNtopNews",
    "https://www.scmp.com/rss/91/feed",
    "https://www.globaltimes.cn/rss/outbrain.xml",
    "https://www.theguardian.com/world/china/rss",
    "https://feeds.feedburner.com/onenewspage/english/world",
    "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
    "https://www.aljazeera.com/xml/rss/all.xml",
  ],
};

// ── HTTP/HTTPS FETCH WITH TIMEOUT ─────────────────────────────
function fetchUrl(urlStr, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    try {
      const u    = new URL(urlStr);
      const lib  = u.protocol === "https:" ? https : http;
      const opts = {
        hostname: u.hostname,
        path:     u.pathname + u.search,
        port:     u.port || (u.protocol === "https:" ? 443 : 80),
        method:   "GET",
        headers: {
          "User-Agent":      "Mozilla/5.0 (compatible; GlobalNewswire/5.0; RSS Reader)",
          "Accept":          "application/rss+xml, application/xml, text/xml, */*",
          "Accept-Language": "en-US,en;q=0.9",
          "Cache-Control":   "no-cache",
        },
        timeout: timeoutMs,
      };
      const req = lib.request(opts, (res) => {
        // follow redirects
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          return fetchUrl(res.headers.location, timeoutMs).then(resolve).catch(reject);
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        let data = "";
        res.setEncoding("utf8");
        res.on("data",  c  => { data += c; if (data.length > 1_000_000) res.destroy(); });
        res.on("end",   ()  => resolve(data));
        res.on("error", reject);
      });
      req.on("timeout", () => { req.destroy(); reject(new Error("Timeout")); });
      req.on("error",   reject);
      req.end();
    } catch (e) { reject(e); }
  });
}

// ── XML → ITEMS PARSER (no external lib) ─────────────────────
function parseRSS(xml) {
  const items = [];
  // Extract all <item> or <entry> blocks
  const itemRx = /<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/gi;
  let m;
  while ((m = itemRx.exec(xml)) !== null) {
    const block = m[1];
    const get   = (tag) => {
      // Try CDATA first
      const cd = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`, "i").exec(block);
      if (cd) return cd[1].trim();
      // Plain text
      const pt = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(block);
      if (pt) return pt[1].replace(/<[^>]+>/g, "").trim();
      return "";
    };
    const title   = get("title");
    const desc    = get("description") || get("summary") || get("content");
    const link    = get("link") || ((/<link[^>]*href=["']([^"']+)["']/i.exec(block)||[])[1]) || "";
    const pubDate = get("pubDate") || get("published") || get("updated") || get("dc:date") || "";
    if (!title) continue;
    // Parse and validate date
    let ts = pubDate ? new Date(pubDate).getTime() : 0;
    if (isNaN(ts)) ts = Date.now();
    items.push({
      title:   decodeHTMLEntities(title),
      desc:    decodeHTMLEntities(desc.slice(0, 600)),
      link,
      pubDate: ts || Date.now(),
    });
  }
  return items;
}

function decodeHTMLEntities(str) {
  return str
    .replace(/&amp;/g,  "&")
    .replace(/&lt;/g,   "<")
    .replace(/&gt;/g,   ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g,  "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<[^>]+>/g, "")
    .trim();
}

// ── FETCH ONE FEED ────────────────────────────────────────────
async function fetchFeed(url) {
  const xml   = await fetchUrl(url);
  const items = parseRSS(xml);
  return items;
}

// ── FETCH ALL FEEDS FOR A SECTION ────────────────────────────
// Returns up to `limit` unique, deduplicated articles
export async function fetchSection(sectionKey, limit = 15) {
  const urls   = RSS_SOURCES[sectionKey] || [];
  const results = await Promise.allSettled(urls.map(fetchFeed));

  const all = [];
  results.forEach(r => {
    if (r.status === "fulfilled") all.push(...r.value);
  });

  // Deduplicate by title similarity
  const seen    = new Set();
  const unique  = [];
  for (const item of all) {
    const key = item.title.toLowerCase().slice(0, 40).replace(/\W/g, "");
    if (!seen.has(key)) { seen.add(key); unique.push(item); }
  }

  // Sort newest first
  unique.sort((a, b) => b.pubDate - a.pubDate);

  return unique.slice(0, limit);
}

// ── FETCH ALL SECTIONS IN PARALLEL ───────────────────────────
export async function fetchAllSections(onProgress) {
  const sections = Object.keys(RSS_SOURCES);
  const results  = {};

  // Fetch concurrently in small batches of 3
  for (let i = 0; i < sections.length; i += 3) {
    const batch = sections.slice(i, i + 3);
    await Promise.all(batch.map(async (key) => {
      onProgress?.(key, "fetching");
      try {
        results[key] = await fetchSection(key, 20);
        onProgress?.(key, "done", results[key].length);
      } catch (e) {
        results[key] = [];
        onProgress?.(key, "error", 0, e.message);
      }
    }));
  }

  return results;
}
