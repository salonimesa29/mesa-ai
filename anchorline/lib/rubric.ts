// The stock screening rubric (stock_investment_screening_rubric.docx), applied to US companies.
// Data: the company's own audited annual numbers from SEC XBRL "companyfacts" (10-K filings) plus the
// live price from Alpaca. The rubric was written for Indian non-financial companies; the US adaptation
// is stated metric by metric, and the rubric's own caveats are kept: banks/financials use a different
// framework, high-growth firms may justify P/E above 25, and a breach is a prompt, not an automatic no.
import { getState, setState } from "./db";

export const SEC_UA = "AnchorlinePilot/1.0 (paper-trading research; anchorline@untiabfla.resend.app)";

type Check = { no: number; metric: string; benchmark: string; value: string; result: "pass" | "fail" | "info" | "n/a"; note?: string };
export type Rubric = {
  symbol: string; company?: string; sector?: string; isFinancial: boolean; marketCap?: number;
  checks: Check[]; passed: number; applicable: number; score: number; hardFail?: string; source: string; asOf?: string;
};

let tickerMap: Record<string, { cik: number; title: string }> | null = null;
let cikMap: Record<number, string> | null = null;
export async function tickers() {
  if (tickerMap) return { tickerMap, cikMap: cikMap! };
  const r = await fetch("https://www.sec.gov/files/company_tickers.json", { headers: { "User-Agent": SEC_UA }, cache: "no-store" });
  const j = await r.json();
  tickerMap = {};
  cikMap = {};
  for (const k of Object.keys(j)) {
    const e = j[k];
    tickerMap[e.ticker] = { cik: e.cik_str, title: e.title };
    if (!cikMap[e.cik_str]) cikMap[e.cik_str] = e.ticker; // first listed = primary class
  }
  return { tickerMap, cikMap: cikMap! };
}

type Fact = { start?: string; end: string; val: number; form: string; filed: string; fp?: string };
function series(facts: any, tags: string[], unit = "USD", duration = true): Record<string, number> {
  for (const tag of tags) {
    const units = facts?.["us-gaap"]?.[tag]?.units;
    const arr: Fact[] = units?.[unit] || [];
    const out: Record<string, { v: number; filed: string }> = {};
    for (const f of arr) {
      if (!/^10-K/.test(f.form)) continue;
      if (duration) {
        if (!f.start) continue;
        const days = (Date.parse(f.end) - Date.parse(f.start)) / 864e5;
        if (days < 340 || days > 390) continue;
      }
      const y = f.end.slice(0, 4);
      if (!out[y] || f.filed > out[y].filed) out[y] = { v: f.val, filed: f.filed };
    }
    const keys = Object.keys(out);
    if (keys.length) return Object.fromEntries(keys.sort().map((k) => [k, out[k].v]));
  }
  return {};
}
const lastN = (s: Record<string, number>, n: number) => Object.keys(s).sort().slice(-n).map((k) => s[k]);
const latest = (s: Record<string, number>) => { const v = lastN(s, 1); return v.length ? v[0] : undefined; };
function cagr(s: Record<string, number>, years = 5): number | undefined {
  const ks = Object.keys(s).sort();
  if (ks.length < 3) return undefined;
  const endK = ks[ks.length - 1];
  const startK = ks[Math.max(0, ks.length - 1 - years)];
  const n = Number(endK) - Number(startK);
  const a = s[startK], b = s[endK];
  if (!n || a <= 0 || b <= 0) return undefined;
  return Math.pow(b / a, 1 / n) - 1;
}
const pct = (x?: number) => (x === undefined || !isFinite(x) ? "—" : `${(x * 100).toFixed(1)}%`);
const num = (x?: number, d = 1) => (x === undefined || !isFinite(x) ? "—" : x.toFixed(d));
const usd = (x?: number) => (x === undefined ? "—" : x >= 1e9 ? `$${(x / 1e9).toFixed(1)}B` : `$${(x / 1e6).toFixed(0)}M`);

export async function screen(symbol: string, price: number, minCap: number): Promise<Rubric> {
  const cacheKey = `rubric:${symbol}:${new Date().toISOString().slice(0, 10)}`;
  const cached = await getState<Rubric>(cacheKey).catch(() => null);
  if (cached) return rescore(cached, price, minCap);

  const { tickerMap } = await tickers();
  const t = tickerMap[symbol.replace(".", "-")] || tickerMap[symbol];
  const base: Rubric = { symbol, isFinancial: false, checks: [], passed: 0, applicable: 0, score: 0, source: "SEC XBRL companyfacts" };
  if (!t) return { ...base, hardFail: "Not an SEC-registered US filer (no audited 10-K data to screen)." };
  const cik = String(t.cik).padStart(10, "0");
  const [factsR, subR] = await Promise.all([
    fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, { headers: { "User-Agent": SEC_UA }, cache: "no-store" }),
    fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, { headers: { "User-Agent": SEC_UA }, cache: "no-store" }),
  ]);
  if (!factsR.ok) return { ...base, company: t.title, hardFail: "No XBRL financial statements on file with the SEC." };
  const facts = (await factsR.json()).facts;
  const sub = subR.ok ? await subR.json() : {};
  const sic = Number(sub.sic || 0);
  const isFinancial = sic >= 6000 && sic < 6800;

  const rev = series(facts, ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet", "RevenueFromContractWithCustomerIncludingAssessedTax"]);
  const ni = series(facts, ["NetIncomeLoss", "ProfitLoss"]);
  const eps = series(facts, ["EarningsPerShareDiluted", "EarningsPerShareBasic"], "USD/shares");
  const opInc = series(facts, ["OperatingIncomeLoss"]);
  const intExp = series(facts, ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt"]);
  const equity = series(facts, ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"], "USD", false);
  const assets = series(facts, ["Assets"], "USD", false);
  const curA = series(facts, ["AssetsCurrent"], "USD", false);
  const curL = series(facts, ["LiabilitiesCurrent"], "USD", false);
  const ltd = series(facts, ["LongTermDebtNoncurrent", "LongTermDebt"], "USD", false);
  const std = series(facts, ["LongTermDebtCurrent", "DebtCurrent", "ShortTermBorrowings"], "USD", false);
  const ocf = series(facts, ["NetCashProvidedByUsedInOperatingActivities"]);
  const capex = series(facts, ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"]);
  const divPS = series(facts, ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"], "USD/shares");
  if (!Object.keys(rev).length && !Object.keys(ni).length)
    return { ...base, company: t.title, sector: sub.sicDescription, isFinancial, hardFail: "No audited 10-K financials (a foreign filer reporting on Form 20-F/40-F); the rubric cannot be applied, so no trade." };
  const sharesDei = facts?.dei?.EntityCommonStockSharesOutstanding?.units?.shares || [];
  const shares: number | undefined = sharesDei.length ? sharesDei.sort((a: any, b: any) => (a.end < b.end ? -1 : 1)).slice(-1)[0].val : undefined;

  const r: Rubric = {
    ...base, company: t.title, sector: sub.sicDescription, isFinancial,
    asOf: Object.keys(ni).sort().slice(-1)[0],
    // raw numbers kept so the price-dependent checks can be recomputed later in the day
    ...( { raw: {
      shares, eps: latest(eps), bvTotal: latest(equity), divPS: latest(divPS),
      roe: latest(ni) !== undefined && latest(equity) ? latest(ni)! / latest(equity)! : undefined,
      roce: latest(opInc) !== undefined && latest(assets) && latest(curL) !== undefined ? latest(opInc)! / (latest(assets)! - latest(curL)!) : undefined,
      bvSeries: lastN(equity, 3), revCagr: cagr(rev), niCagr: cagr(ni), epsCagr: cagr(eps),
      de: latest(equity) && latest(equity)! > 0 ? ((latest(ltd) || 0) + (latest(std) || 0)) / latest(equity)! : undefined,
      ocf3: lastN(ocf, 3), fcf3: lastN(ocf, 3).map((v, i) => v - (lastN(capex, 3)[i] || 0)),
      icr: latest(opInc) !== undefined && latest(intExp) ? latest(opInc)! / latest(intExp)! : undefined,
      cr: latest(curA) && latest(curL) ? latest(curA)! / latest(curL)! : undefined,
    } } as any),
  };
  await setState(cacheKey, r).catch(() => null);
  return rescore(r, price, minCap);
}

export function rescore(r0: Rubric, price: number, minCap: number): Rubric {
  const r: Rubric = { ...r0, checks: [], passed: 0, applicable: 0, score: 0 };
  if (r0.hardFail && !(r0 as any).raw) return r0;
  const x = (r0 as any).raw || {};
  const cap = x.shares && price ? x.shares * price : undefined;
  r.marketCap = cap;
  const pe = x.eps && x.eps > 0 ? price / x.eps : undefined;
  const bvps = x.bvTotal && x.shares ? x.bvTotal / x.shares : undefined;
  const pb = bvps && bvps > 0 ? price / bvps : undefined;
  const dy = x.divPS && price ? x.divPS / price : undefined;
  const fin = r0.isFinancial;
  const add = (no: number, metric: string, benchmark: string, value: string, ok: boolean | null, note?: string, info = false) =>
    r.checks.push({ no, metric, benchmark, value, result: info ? "info" : ok === null ? "n/a" : ok ? "pass" : "fail", note });

  add(1, "Market capitalisation", `≥ ${usd(minCap)} (US stand-in for ₹5,000 Cr: established, liquid)`, usd(cap), cap === undefined ? null : cap >= minCap);
  add(2, "Current share price", "Close to intrinsic value (PEG ≤ 2 used as the proxy)", `$${num(price, 2)}${pe && x.epsCagr ? ` · PEG ${num(pe / (x.epsCagr * 100), 2)}` : ""}`,
    pe && x.epsCagr && x.epsCagr > 0 ? pe / (x.epsCagr * 100) <= 2 : null);
  add(3, "52-week high / low", "No benchmark — never a buy/sell reason on its own", "not used", null, "Rubric says not to decide on this.", true);
  const growthy = (x.epsCagr ?? 0) > 0.2;
  add(4, "P/E ratio", growthy ? "15–25 (up to 40 allowed: EPS growing > 20%/yr)" : "15–25", num(pe), pe === undefined ? (x.eps !== undefined && x.eps <= 0 ? false : null) : pe >= 10 && pe <= (growthy ? 40 : 25),
    x.eps !== undefined && x.eps <= 0 ? "Loss-making: no meaningful P/E." : undefined);
  const bvs: number[] = x.bvSeries || [];
  add(5, "Book value", "Positive and growing", bvs.length ? bvs.map((v) => usd(v)).join(" → ") : "—", bvs.length < 2 ? null : bvs[bvs.length - 1] > 0 && bvs[bvs.length - 1] >= bvs[0]);
  add(6, "Price-to-book", "1–3", num(pb), pb === undefined ? null : pb >= 1 && pb <= 3, !fin && pb && pb > 3 ? "Asset-light US firms often sit above 3; weighed lightly." : undefined);
  add(7, "Dividend yield", "1–3%", pct(dy), dy === undefined ? null : dy >= 0.01 && dy <= 0.03, dy === undefined ? "No dividend declared." : undefined);
  add(8, "ROCE", "> 20%", pct(x.roce), fin || x.roce === undefined ? null : x.roce > 0.2, fin ? "Financial company: ROCE not meaningful (rubric caveat)." : undefined);
  add(9, "ROE", "> 15%", pct(x.roe), x.roe === undefined ? null : x.roe > 0.15);
  add(10, "Face value", "No benchmark", "not used", null, "Not a measure of quality.", true);
  add(11, "Revenue CAGR (5y)", "> 10%", pct(x.revCagr), x.revCagr === undefined ? null : x.revCagr > 0.1);
  add(12, "Profit CAGR (5y)", "> 15%", pct(x.niCagr), x.niCagr === undefined ? null : x.niCagr > 0.15);
  add(13, "Debt-to-equity", "< 0.5", num(x.de, 2), fin || x.de === undefined ? null : x.de < 0.5, fin ? "Bank/financial: leverage judged differently (rubric caveat)." : undefined);
  const o3: number[] = x.ocf3 || [];
  add(14, "Operating cash flow", "Positive every year (last 3)", o3.map((v) => usd(v)).join(", ") || "—", o3.length ? o3.every((v) => v > 0) : null);
  add(15, "Promoter pledging", "0% (US: no promoter pledging disclosure)", "n/a", null, "US filers have no promoter-pledge data; insider activity is not scored.", true);
  add(16, "Promoter holding", "Stable or rising (US: insiders)", "n/a", null, "Not available from XBRL; not scored.", true);
  add(17, "EPS growth (5y)", "> 15%", pct(x.epsCagr), x.epsCagr === undefined ? null : x.epsCagr > 0.15);
  add(18, "Interest coverage", "> 3", num(x.icr), x.icr === undefined ? null : x.icr > 3, x.icr === undefined ? "No interest expense reported (little or no debt)." : undefined);
  add(19, "Current ratio", "> 1.5", num(x.cr, 2), fin || x.cr === undefined ? null : x.cr > 1.5);
  const f3: number[] = x.fcf3 || [];
  add(20, "Free cash flow", "Positive every year (last 3)", f3.map((v) => usd(v)).join(", ") || "—", f3.length ? f3.every((v) => v > 0) : null);

  const scored = r.checks.filter((c) => c.result === "pass" || c.result === "fail");
  r.applicable = scored.length;
  r.passed = scored.filter((c) => c.result === "pass").length;
  r.score = r.applicable ? Math.round((r.passed / r.applicable) * 100) : 0;
  if (cap !== undefined && cap < minCap) r.hardFail = `Market cap ${usd(cap)} is below the ${usd(minCap)} floor.`;
  else if (o3.length && o3.every((v) => v < 0) && (x.bvTotal ?? 1) < 0) r.hardFail = "Burning cash every year with negative equity.";
  else if (r.applicable < 6) r.hardFail = "Too little audited data to screen.";
  else r.hardFail = undefined;
  return r;
}
