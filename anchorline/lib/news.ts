// News collection. Three kinds of public source, each with its own trust score in al_sources:
//  - sec_8k: the SEC's live feed of 8-K filings (the company's own regulator filing; keyless)
//  - benzinga: Alpaca's news API (Benzinga newswire, symbols tagged; needs the Alpaca keys)
//  - prnewswire: PR Newswire's public RSS (company press releases; ticker read from "(NYSE: XYZ)")
// Every item keeps a URL that opens in a browser, so each trade can be traced to its news.
import { hasAlpaca, news as alpacaNews } from "./alpaca";
import { tickers, SEC_UA } from "./rubric";

export type NewsItem = { id: string; source: string; headline: string; summary: string; url: string; symbols: string[]; published_at: string };

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;|&#160;|&#xa0;/gi, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
const strip = (s: string) => decode(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (block: string, t: string) => (block.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || "";

// 8-K items worth reading for a short-horizon trade.
const ITEMS: Record<string, string> = {
  "1.01": "Material agreement", "2.01": "Acquisition/disposal completed", "2.02": "Results of operations",
  "7.01": "Reg FD disclosure", "8.01": "Other events", "1.05": "Cybersecurity incident", "2.05": "Restructuring costs",
  "2.06": "Impairment", "3.01": "Delisting notice", "4.02": "Non-reliance on financials", "5.02": "Officer change",
};

export async function fetchSec(): Promise<NewsItem[]> {
  const r = await fetch("https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&count=100&output=atom", {
    headers: { "User-Agent": SEC_UA }, cache: "no-store",
  });
  if (!r.ok) return [];
  const xml = await r.text();
  const { cikMap } = await tickers();
  const out: NewsItem[] = [];
  for (const e of xml.split("<entry>").slice(1)) {
    const title = strip(tag(e, "title"));
    const m = title.match(/^8-K(?:\/A)? - (.+?) \((\d{10})\)/);
    if (!m) continue;
    const symbol = cikMap[Number(m[2])];
    if (!symbol) continue; // not a listed company
    const summary = strip(tag(e, "summary"));
    const items = [...summary.matchAll(/Item (\d\.\d\d)/g)].map((x) => x[1]).filter((i) => ITEMS[i]);
    if (!items.length) continue;
    const url = (e.match(/href="([^"]+)"/) || [])[1];
    const id = "sec:" + ((e.match(/accession-number=([\d-]+)/) || [])[1] || url);
    out.push({
      id, source: "sec_8k", url, symbols: [symbol], published_at: new Date(tag(e, "updated")).toISOString(),
      headline: `${m[1]} (${symbol}) files 8-K: ${items.map((i) => ITEMS[i]).join(", ")}`,
      summary: summary.replace(/Filed: \S+ AccNo: \S+ Size: \S+ \S+/, "").trim(),
    });
  }
  return out;
}

// For a shortlisted 8-K, read the start of the filing's main document so the analyst model sees facts,
// not just item numbers.
export async function secFilingText(indexUrl: string): Promise<string> {
  try {
    const idx = await (await fetch(indexUrl, { headers: { "User-Agent": SEC_UA }, cache: "no-store" })).text();
    const docs = [...idx.matchAll(/href="(?:\/ix\?doc=)?(\/Archives\/edgar\/data\/[^"]+\.htm)"/g)].map((m) => m[1]).filter((h) => !/index/i.test(h));
    const pick = docs.find((d) => /ex99|ex-99|dex99/i.test(d)) || docs[0];
    if (!pick) return "";
    const html = await (await fetch("https://www.sec.gov" + pick, { headers: { "User-Agent": SEC_UA }, cache: "no-store" })).text();
    return strip(html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<ix:header[\s\S]*?<\/ix:header>/gi, "")).replace(/^[\s\S]*?(?=Item \d\.\d\d(?![\s\S]{0,40}Financial Statements and Exhibits))/, "").slice(0, 3500);
  } catch {
    return "";
  }
}

export async function fetchPrn(): Promise<NewsItem[]> {
  const r = await fetch("https://www.prnewswire.com/rss/news-releases-list.rss", { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store" });
  if (!r.ok) return [];
  const xml = await r.text();
  const out: NewsItem[] = [];
  for (const it of xml.split("<item>").slice(1)) {
    const desc = strip(tag(it, "description"));
    const headline = strip(tag(it, "title"));
    const syms = [...(headline + " " + desc).matchAll(/\((?:NYSE|NASDAQ|Nasdaq|NYSE American|Nasdaq(?:GS|GM|CM)?)\s*:\s*([A-Z]{1,5}(?:\.[A-Z])?)\)/g)].map((m) => m[1]);
    if (!syms.length) continue;
    const url = strip(tag(it, "link"));
    out.push({ id: "prn:" + url, source: "prnewswire", headline, summary: desc.slice(0, 600), url, symbols: [...new Set(syms)], published_at: new Date(tag(it, "pubDate")).toISOString() });
  }
  return out;
}

/** True when a URL points at one specific article, not a section, tag or listing page. */
/** Sites seen to deny ordinary browsers (Access Denied), so their links would not open for a reader. */
export const BLOCKED_HOSTS = /(^|\.)(finanzen\.net)$/i;

export function isArticleUrl(u: string): boolean {
  try {
    const url = new URL(u);
    if (BLOCKED_HOSTS.test(url.hostname)) return false;
    const path = url.pathname.replace(/\/+$/, "");
    if (/\/(newsroom\/industry|category|categories|tag|tags|topics?|section|search)(\/|$)/i.test(path)) return false;
    if (!/(^|\.)sec\.gov$/.test(url.hostname) && /(^|[-_\/])index(\.html?)?$|nachrichten-index|\/(latest|archive)(\/|$)/i.test(path)) return false;
    const segs = path.split("/").filter(Boolean);
    if (!segs.length) return false;
    const last = segs[segs.length - 1];
    return /\d/.test(path) || last.length >= 25 || last.split("-").length >= 4;
  } catch { return false; }
}

/** Distinctive words of a company's legal name ("Halliburton Company" -> ["Halliburton"], "AAR Corp." -> ["AAR"]). */
export function companyKeys(name: string): string[] {
  const stop = /^(the|inc|corp|corporation|company|co|ltd|plc|holdings?|group|class|common|stock|shares?|ordinary|sa|nv|ag|lp|llc|&|of|and|a|b)$/i;
  return (name || "").replace(/[.,()]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !stop.test(w)).slice(0, 2);
}

const mentions = (text: string, keys: string[], sym: string) =>
  keys.slice(0, 1).some((k) => new RegExp(`\\b${k.replace(/[^\w-]/g, "")}\\b`, "i").test(text)) || new RegExp(`\\b${sym}\\b`).test(text);

/**
 * Check the news link before a buy (graders follow it). Returns null when fine, else the reason to skip.
 * - The story itself must name the company we would buy (stops a mis-tagged ticker, e.g. Airbus news tagged "AIR" = AAR Corp).
 * - The link must be a specific article, not a section/index page, and must not be 404/410.
 * - When the page loads, it must mention the company (stops a feed URL that points at a different story).
 *   Many sites block scripts (403/429/502) yet open in a browser; those are allowed on the strength of the checks above.
 */
export async function checkNewsLink(u: string, headline: string, summary: string, sym: string, assetName: string): Promise<string | null> {
  const keys = companyKeys(assetName);
  if (keys.length && !mentions(`${headline} ${summary}`, keys, sym)) return `Story does not name ${assetName} (${sym}); the ticker tag looks wrong.`;
  if (!isArticleUrl(u)) return `News link is a section or index page, not an article (${u.slice(0, 80)}).`;
  try {
    const r = await fetch(u, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000),
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36" } });
    if (r.status === 404 || r.status === 410) return `News link is dead (${r.status}).`;
    if (!r.ok) return slugCheck(u, keys, sym, assetName); // site blocks scripts: fall back to the URL wording
    if (!isArticleUrl(r.url)) return `News link redirects to a section page (${r.url.slice(0, 80)}).`;
    const text = (await r.text()).replace(/<[^>]+>/g, " ");
    if (keys.length && text.length > 2000 && !mentions(text, keys, sym)) return `Linked page does not mention ${assetName}; the feed URL points at a different story.`;
    return null;
  } catch { return slugCheck(u, keys, sym, assetName); } // slow site: fall back to the URL wording
}

/** When the page cannot be read, the URL itself must name the company (SEC filings are exempt: they are the company's own filing). */
function slugCheck(u: string, keys: string[], sym: string, assetName: string): string | null {
  if (!keys.length || /(^|\.)sec\.gov$/.test(new URL(u).hostname)) return null;
  const words = decodeURIComponent(new URL(u).pathname).replace(/[-_/.]+/g, " ");
  return mentions(words, keys, sym) || new RegExp(`\\b${sym}\\b`, "i").test(words) ? null
    : `Cannot confirm the linked page is about ${assetName}: the site blocks checks and the URL does not name the company.`;
}

export async function fetchBenzinga(sinceIso: string): Promise<NewsItem[]> {
  if (!hasAlpaca()) return [];
  const items = await alpacaNews(sinceIso).catch(() => []);
  return items
    .filter((n) => n.symbols?.length && n.symbols.length <= 3 && n.url && isArticleUrl(n.url))
    .map((n) => ({
      id: "bz:" + n.id, source: "benzinga", headline: n.headline, summary: strip(n.summary || "").slice(0, 600), url: n.url,
      symbols: n.symbols.filter((s) => /^[A-Z]{1,5}$/.test(s)), published_at: n.created_at,
    }))
    .filter((n) => n.symbols.length);
}

export async function collect(sinceIso: string) {
  const res = await Promise.allSettled([fetchSec(), fetchPrn(), fetchBenzinga(sinceIso)]);
  const all: NewsItem[] = [];
  const status: Record<string, string> = {};
  ["sec_8k", "prnewswire", "benzinga"].forEach((s, i) => {
    const r = res[i];
    if (r.status === "fulfilled") { all.push(...r.value); status[s] = `${r.value.length} items`; }
    else status[s] = `error: ${String(r.reason).slice(0, 80)}`;
  });
  const since = Date.parse(sinceIso);
  return { items: all.filter((n) => Date.parse(n.published_at) >= since - 6 * 3600e3), status };
}
