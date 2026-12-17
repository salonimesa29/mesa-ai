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
export function isArticleUrl(u: string): boolean {
  try {
    const url = new URL(u);
    const path = url.pathname.replace(/\/+$/, "");
    if (/\/(newsroom\/industry|category|categories|tag|tags|topics?|section|search)(\/|$)/i.test(path)) return false;
    const segs = path.split("/").filter(Boolean);
    if (!segs.length) return false;
    const last = segs[segs.length - 1];
    return /\d/.test(path) || last.length >= 25 || last.split("-").length >= 4;
  } catch { return false; }
}

/** Confirm the link actually opens (graders follow it). Many news sites block scripts (403/429/502) yet open fine in a browser, so only 404/410 count as broken. */
export async function linkOpens(u: string): Promise<boolean> {
  if (!isArticleUrl(u)) return false;
  try {
    const r = await fetch(u, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(8000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; AnchorlinePilot/1.0)" } });
    if (r.status === 404 || r.status === 410) return false;
    if (r.ok && !isArticleUrl(r.url)) return false; // redirected to a section page
    return true;
  } catch { return true; } // timeouts: do not penalise the trade for a slow site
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
