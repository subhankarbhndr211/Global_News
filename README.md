# 🌏 Global Newswire v6 — India Priority Edition

A fully AI-powered newspaper web app that fetches **live RSS news**, expands articles to **500+ words**, translates into **30+ languages**, and displays them in a beautiful newspaper layout.

Built with pure **Node.js** — zero external dependencies, runs anywhere.

---

## ✨ Features

- 🇮🇳 **India-first** — dedicated tabs for India, India Business, India Sports, West Bengal
- 🔐 **Cyber Security** tab — live feeds from Reddit r/netsec, Bleeping Computer, Krebs, CISA and more
- 🌍 **World tabs** — Bangladesh, Pakistan, China, Middle East, USA, World News
- 🤖 **Multi-AI support** — Groq (free), OpenAI, Anthropic Claude, Google Gemini
- 📰 **500+ word articles** — AI expands every RSS item into a full independent article
- 🌐 **30+ language translation** — translate any section with one click
- 📡 **Breaking news ticker** — auto-generated from high-urgency stories
- 🖼️ **Relevant images** — headline-specific photos from Wikimedia Commons
- 🛡️ **AI WAF agent** — security layer for API routes
- ⚡ **Auto-refresh** — fetches fresh news every 30 minutes

---

## 🚀 Quick Start (Local)

### 1. Requirements
- [Node.js](https://nodejs.org) v18 or higher (LTS recommended)
- A free AI API key (see below)

### 2. Clone & Run

```bash
git clone https://github.com/subhankarbhndr211/Global_News.git
cd Global_News
node server.js
```

Open your browser at: **http://localhost:3001**

### 3. Get a Free API Key

The app works best with an AI key for 500-word article expansion and translation.
**Groq is recommended — it's completely free.**

| Provider | Free? | Get Key At | Key Format |
|---|---|---|---|
| **Groq** ⭐ | ✅ Free | [console.groq.com](https://console.groq.com) | `gsk_...` |
| Google Gemini | ✅ Free | [aistudio.google.com](https://aistudio.google.com) | `AIza...` |
| OpenAI | ❌ Paid | [platform.openai.com](https://platform.openai.com) | `sk-...` |
| Anthropic Claude | ❌ Paid | [console.anthropic.com](https://console.anthropic.com) | `sk-ant-...` |

### 4. Enter Your API Key

Once the app is running, paste your key in the **banner at the top** of the page and click **Save Key**.

The app auto-detects which provider your key belongs to. **Your key is never saved to disk** — it stays in memory only.

---

## 🌐 Hosting on Render (Free)

### Step 1 — Push to GitHub
```bash
git add .
git commit -m "deploy"
git push
```

### Step 2 — Deploy on Render
1. Go to [render.com](https://render.com) → Sign up free
2. **New +** → **Web Service**
3. Connect your GitHub repo `Global_News`
4. Fill in settings:

| Setting | Value |
|---|---|
| Runtime | `Node` |
| Build Command | `npm install` |
| Start Command | `node server.js` |
| Instance Type | `Free` |

### Step 3 — Add Your API Key as Environment Variable

In Render dashboard → your service → **Environment** → **Add Environment Variable**:

| Variable Name | Your Value |
|---|---|
| `GROQ_API_KEY` | `gsk_your_key_here` |

Or use whichever provider you prefer:

```
GROQ_API_KEY      = gsk_...        ← Groq (recommended, free)
OPENAI_API_KEY    = sk-...         ← OpenAI
ANTHROPIC_KEY     = sk-ant-...     ← Claude
GEMINI_API_KEY    = AIza...        ← Gemini
```

> ⚠️ **Never paste your API key into code or commit it to GitHub.**  
> Always use environment variables on hosting platforms.

### Step 4 — Keep it Awake (Optional)

Free Render tier sleeps after 15 minutes of inactivity. To prevent this:
1. Sign up at [uptimerobot.com](https://uptimerobot.com) (free)
2. Add HTTP monitor → paste your Render URL
3. Set interval: **every 14 minutes**

---

## 🏗️ Architecture

```
Global_News/
├── server.js        ← HTTP server + all routes + full HTML UI
├── rss.js           ← Live RSS fetcher (50+ feeds, pure Node.js)
├── enhancer.js      ← AI article expander (500+ words) + translator
├── images.js        ← Headline-specific image resolver (Wikimedia + Unsplash)
├── ai.js            ← Universal AI provider (Groq / Claude / OpenAI / Gemini)
├── api/
│   └── middleware/
│       └── waf.js   ← AI Web Application Firewall agent
├── .gitignore       ← Keeps secrets and node_modules out of git
└── README.md
```

### How It Works

```
User clicks ⚡ Fetch News
        │
        ▼
   rss.js — fetches 50+ live RSS feeds across all tabs
        │
        ▼
   enhancer.js — AI expands each item to 500+ word article
        │         (skips expansion if no API key — shows raw RSS)
        ▼
   images.js — finds relevant photo from headline keywords
        │       (Wikimedia Commons → Unsplash fallback)
        ▼
   server.js — stores articles, broadcasts via SSE
        │
        ▼
   Browser — renders newspaper layout, breaking ticker, tabs
```

### News Tabs

| Tab | Row | Sources |
|---|---|---|
| 🇮🇳 India | 1 | NDTV, Times of India, The Hindu, Indian Express, Hindustan Times, Zee News |
| 📈 India Business | 1 | Economic Times, LiveMint, Business Standard, Moneycontrol |
| 🏏 India Sports | 1 | NDTV Sports, ESPNcricinfo, Cricbuzz, Sportskeeda |
| 🐯 West Bengal | 1 | Telegraph India, Anandabazar, Sangbad Pratidin, Ei Samay, Aajkaal |
| 🔐 Cyber Security | 1 | Hacker News, Bleeping Computer, Krebs, SANS, CISA, Reddit r/netsec r/cybersecurity |
| 💻 Technology | 1 | BBC Tech, Ars Technica, Wired, TechCrunch |
| 🔬 Science & Health | 1 | BBC Science, Reuters Science, New Scientist, Nature |
| 🎬 Entertainment | 1 | BBC Entertainment, Variety, Deadline |
| 🌍 World News | 2 | BBC, CNN, Reuters, Al Jazeera, NYT |
| 🇧🇩 Bangladesh | 2 | Daily Star, Prothom Alo, Dhaka Tribune, bdnews24 |
| 🇵🇰 Pakistan | 2 | Dawn, The News, Express Tribune, Geo TV |
| 🇨🇳 China | 2 | China Daily, SCMP, BBC Asia, Reuters CN |
| 💼 Business | 2 | BBC Business, Reuters Business, MarketWatch |
| ⚽ Sports | 2 | BBC Sport, ESPN, Guardian Sport |
| 🇺🇸 United States | 2 | NYT, CNN, Washington Post, NPR |
| 🕌 Middle East | 2 | Al Jazeera, BBC Middle East, Reuters |

### AI Providers

```
ai.js detects provider from key format:
  gsk_...    → Groq      (llama-3.3-70b — fast, free)
  AIza...    → Gemini    (gemini-2.0-flash — free)
  sk-ant-... → Claude    (claude-haiku — paid)
  sk-...     → OpenAI    (gpt-4o-mini — paid)
```

### API Routes

| Route | Method | Description |
|---|---|---|
| `GET /` | GET | Full newspaper UI |
| `GET /api/health` | GET | Server status + article count |
| `POST /api/set-ai` | POST | Save provider + model preference |
| `POST /api/test-ai` | POST | Test if current API key works |
| `GET /api/generate` | GET (SSE) | Fetch + process all news (streaming) |
| `GET /api/store` | GET | Get all cached articles |
| `POST /api/translate` | POST | Translate an article to target language |
| `GET /api/waf-stats` | GET | WAF security dashboard |

---

## 🔑 API Key Security

- Keys entered via browser UI are **held in memory only** — never written to disk
- Keys set via environment variables are **read at startup** — never logged or stored
- `.gnw_config.json` saves only provider/model preference — **never the key**
- `.gitignore` blocks all secret files from being committed

---

## 🛠️ Local Development Tips

**Run on a different port:**
```bash
PORT=8080 node server.js        # Linux/Mac
$env:PORT=8080; node server.js  # Windows PowerShell
```

**Without an AI key:**
The app still works — it shows real RSS articles in their original form (short summaries). AI expansion, translation, and breaking news generation are skipped.

**Change default AI model:**
Go to ⚙ AI Settings in the top-right of the UI → select your preferred model.

---

## 📄 License

MIT — free to use, modify, and deploy.
