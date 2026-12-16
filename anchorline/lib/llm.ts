// Gemini calls, with every call's tokens and list-price cost written to al_costs so the dashboard can
// show what the system costs to run each day. Models are tried in order; on 429/5xx the next one runs.
import { insert } from "./db";

// USD per 1M tokens (input, output), list prices used for the cost view even on the free tier.
const PRICE: Record<string, [number, number]> = {
  "gemini-3.5-flash": [0.3, 2.5],
  "gemini-3-flash-preview": [0.5, 3.0],
  "gemini-3.5-flash-lite": [0.1, 0.4],
  "gemini-3.1-flash-lite": [0.1, 0.4],
};

let last = 0;
async function throttle() {
  const wait = last + 4000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

export async function askJSON<T = any>(prompt: string, purpose: string, timeoutMs = 25000): Promise<T | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const models = (process.env.GEMINI_MODELS || "gemini-3.5-flash-lite").split(",").map((s) => s.trim()).filter(Boolean);
  for (const model of [...models, ...models]) { // second pass retries after transient 503s
    await throttle();
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } },
        }),
        signal: ctrl.signal,
      }).finally(() => clearTimeout(t));
      if (!r.ok) {
        console.warn(`[llm] ${model} ${r.status}`);
        continue;
      }
      const d = await r.json();
      const raw = (d.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || "").join("");
      const u = d.usageMetadata || {};
      const [pi, po] = PRICE[model] || [0.3, 2.5];
      const tin = u.promptTokenCount || 0;
      const tout = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
      await insert("al_costs", { kind: "llm", model, tokens_in: tin, tokens_out: tout, usd: (tin * pi + tout * po) / 1e6, note: purpose }).catch(() => null);
      return JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim());
    } catch (e: any) {
      console.warn(`[llm] ${model} failed: ${e?.message}`);
    }
  }
  return null;
}
