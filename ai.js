// ═══════════════════════════════════════════════════════════════
//  UNIVERSAL AI PROVIDER v2
//  Groq · OpenAI · Anthropic Claude · Google Gemini
// ═══════════════════════════════════════════════════════════════

export const AI_PROVIDERS = {
  groq: {
    name:         "Groq",
    models:       ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768", "gemma2-9b-it"],
    defaultModel: "llama-3.3-70b-versatile",
    keyHint:      "Get free key at console.groq.com — starts with gsk_",
    endpoint:     "openai-compat",
    baseUrl:      "https://api.groq.com/openai/v1/chat/completions",
    maxTokens:    8000,
  },
  openai: {
    name:         "OpenAI",
    models:       ["gpt-4o-mini", "gpt-4o", "gpt-4-turbo", "gpt-3.5-turbo"],
    defaultModel: "gpt-4o-mini",
    keyHint:      "Get key at platform.openai.com — starts with sk-",
    endpoint:     "openai-compat",
    baseUrl:      "https://api.openai.com/v1/chat/completions",
    maxTokens:    4096,
  },
  claude: {
    name:         "Anthropic Claude",
    models:       ["claude-haiku-4-5-20251001", "claude-sonnet-4-5", "claude-opus-4-5"],
    defaultModel: "claude-haiku-4-5-20251001",
    keyHint:      "Get key at console.anthropic.com — starts with sk-ant-",
    endpoint:     "anthropic",
    baseUrl:      "https://api.anthropic.com/v1/messages",
    maxTokens:    4096,
  },
  gemini: {
    name:         "Google Gemini",
    // Use only stable, confirmed model IDs from Google AI Studio
    models:       ["gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro", "gemini-1.0-pro"],
    defaultModel: "gemini-2.0-flash",
    keyHint:      "Get FREE key at aistudio.google.com — starts with AIza",
    endpoint:     "gemini",
    baseUrl:      "https://generativelanguage.googleapis.com/v1beta/models",
    maxTokens:    4096,
  },
};

// Active config — mutated by /api/set-ai
export const AI_CONFIG = {
  provider: "groq",
  model:    "llama-3.3-70b-versatile",
  apiKey:   "",
};

// ── MAIN CALL ─────────────────────────────────────────────────
export async function aiCall(systemPrompt, userPrompt, maxTokens = 1500) {
  const { provider, model, apiKey } = AI_CONFIG;
  if (!apiKey) throw new Error("No API key configured");

  const cfg = AI_PROVIDERS[provider];
  if (!cfg) throw new Error(`Unknown provider: ${provider}`);

  const clampedMax = Math.min(maxTokens, cfg.maxTokens);

  switch (cfg.endpoint) {
    case "openai-compat": return callOpenAICompat(cfg.baseUrl, apiKey, model, systemPrompt, userPrompt, clampedMax);
    case "anthropic":     return callAnthropic(apiKey, model, systemPrompt, userPrompt, clampedMax);
    case "gemini":        return callGemini(apiKey, model, systemPrompt, userPrompt, clampedMax);
    default: throw new Error(`Unknown endpoint: ${cfg.endpoint}`);
  }
}

// ── OPENAI-COMPATIBLE (Groq + OpenAI) ────────────────────────
async function callOpenAICompat(url, apiKey, model, sys, user, maxT) {
  const r = await fetch(url, {
    method:  "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify({
      model, max_tokens: maxT, temperature: 0.5,
      messages: [{ role: "system", content: sys }, { role: "user", content: user }],
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`${d.error?.message || d.error?.code || "API error"} (HTTP ${r.status})`);
  return d.choices?.[0]?.message?.content || "";
}

// ── ANTHROPIC CLAUDE ──────────────────────────────────────────
async function callAnthropic(apiKey, model, sys, user, maxT) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method:  "POST",
    headers: {
      "Content-Type":      "application/json",
      "x-api-key":         apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model, max_tokens: maxT,
      system:   sys,
      messages: [{ role: "user", content: user }],
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`${d.error?.message || "Anthropic error"} (HTTP ${r.status})`);
  return d.content?.[0]?.text || "";
}

// ── GOOGLE GEMINI ─────────────────────────────────────────────
// Gemini uses a completely different endpoint format:
//   POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={apiKey}
// Common 403 causes:
//   1. Model name wrong (must be exact: gemini-2.0-flash, NOT gemini-2-flash)
//   2. "Generative Language API" not enabled in Google Cloud project
//   3. API key has IP restrictions set in Google Cloud Console
async function callGemini(apiKey, model, sys, user, maxT) {
  // Use v1beta — supports all current Gemini models
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const r = await fetch(url, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      // Gemini uses 'contents' not 'messages', system goes as first user turn
      contents: [
        {
          role: "user",
          parts: [{ text: `${sys}\n\n${user}` }],
        },
      ],
      generationConfig: {
        maxOutputTokens: maxT,
        temperature:     0.5,
        topP:            0.95,
      },
      // Safety settings — set to minimum to avoid blocking news content
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT",        threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_HATE_SPEECH",       threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
      ],
    }),
  });

  const d = await r.json();

  if (!r.ok) {
    // Give a helpful error message for the most common Gemini failures
    const msg = d.error?.message || "";
    const code = d.error?.code || r.status;
    if (r.status === 403) {
      throw new Error(
        `Gemini 403 Forbidden — most likely cause: ` +
        `"Generative Language API" is not enabled for your Google Cloud project. ` +
        `Go to console.cloud.google.com → APIs & Services → Enable APIs → ` +
        `search "Generative Language API" → Enable. ` +
        `Also check your key has no IP restrictions set. (${msg})`
      );
    }
    if (r.status === 400) {
      throw new Error(`Gemini 400 Bad Request — model name "${model}" may not exist. Try gemini-2.0-flash or gemini-1.5-flash. (${msg})`);
    }
    throw new Error(`Gemini error ${code}: ${msg}`);
  }

  // Handle blocked responses
  const candidate = d.candidates?.[0];
  if (!candidate) {
    const blockReason = d.promptFeedback?.blockReason;
    if (blockReason) throw new Error(`Gemini blocked: ${blockReason}`);
    throw new Error("Gemini returned no candidates");
  }
  if (candidate.finishReason === "SAFETY") {
    throw new Error("Gemini blocked response due to safety filters");
  }

  return candidate.content?.parts?.[0]?.text || "";
}

// ── JSON PARSER ───────────────────────────────────────────────
export function safeJ(raw, fb = []) {
  if (!raw) return fb;
  try { return JSON.parse(raw.replace(/```json|```/g, "").trim()); }
  catch {
    try {
      const s2 = raw.indexOf("{"), e2 = raw.lastIndexOf("}");
      if (s2 !== -1 && e2 > s2) return JSON.parse(raw.slice(s2, e2 + 1));
      const s1 = raw.indexOf("["), e1 = raw.lastIndexOf("]");
      if (s1 !== -1 && e1 > s1) return JSON.parse(raw.slice(s1, e1 + 1));
    } catch {}
    return fb;
  }
}
