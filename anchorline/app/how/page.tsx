import { A, Section } from "@/components/ui";
export const metadata = { title: "How it works · Anchorline pilot" };

const steps = [
  ["Every minute", "Supabase pg_cron calls the system (/api/tick). Nobody needs to be awake: each call does whatever is due."],
  ["Inbox (every 90 s)", "Reads anchorline@untiabfla.resend.app. Only Karthik's address (squad_1@pg27.mesaschool.co) can change the pilot's conditions. A change becomes a new rules version at once and Karthik gets a reply restating what was understood. Questions get answered from live data. Mail from anyone else changes nothing."],
  ["Evening report (09:00 ET = 19:30 IST)", "Before each US open: what was bought and sold and why (with news links), what happened to earlier trades, what is still open and its sell-by date, rule changes, emails handled, and the running cost. On a quiet day: that nothing was done, and why."],
  ["News scan (every 4 min, 06:00–16:00 ET)", "SEC EDGAR 8-K filings (the company's own regulator filing), Alpaca/Benzinga newswire and PR Newswire releases. Every item keeps its link."],
  ["Analysis (from 09:35 ET, every 3 min)", "Gemini reads up to 12 new items at a time (with the 8-K filing text) and calls each: is this a specific, new company event likely to lift the stock in 1–3 days? It is told to be strict: a trade without a good reason is worse than no trade."],
  ["Screening rubric", "The 20-metric fundamentals rubric, applied to US companies from their audited 10-K data on SEC XBRL: market cap, P/E (with the growth exception), P/B, dividend yield, ROCE, ROE, revenue/profit/EPS growth, debt-to-equity, operating and free cash flow, interest cover, current ratio. Banks skip ROCE/leverage checks, as the rubric's caveat says. Hard fails: market cap under $2B, too little data, burning cash with negative equity."],
  ["Risk rules before every order", "Price ≥ $5, not already up >12% (no chasing), not already held, daily trade cap. Size ≈ 8% of the portfolio, scaled by source trust, rubric score and confidence, never above 10% of the portfolio and never taking cash below the 10% floor (no margin)."],
  ["Exits (every minute while open)", "Stop-loss −4%, take-profit +8%, and a hard sell on the last allowed day (three trading days counting the entry day) at 15:45 ET. Positions that grow past 10% are trimmed. Everything is closed by the end of the pilot."],
  ["Learning", "When a trade closes, its source is re-scored: trust = (prior × 4 + wins) ÷ (4 + trades). Trust scales the size of later trades; a source below 0.30 can no longer open trades at all."],
];

export default function How() {
  return (
    <div className="max-w-4xl">
      <h1 className="font-display text-3xl font-semibold text-forest">How the system works</h1>
      <p className="mt-1 text-stone">Hosted on Vercel, data in Supabase, trades on Alpaca&apos;s paper API only (the code points at the paper endpoint and cannot reach a live account).</p>
      <Section title="The loop">
        <ol className="space-y-3">{steps.map(([t, s], i) => (
          <li key={t} className="rounded-2xl border border-line bg-white p-4"><div className="font-semibold text-forest">{i + 1}. {t}</div><p className="mt-1 text-sm text-stone">{s}</p></li>
        ))}</ol>
      </Section>
      <Section title="Links"><ul className="list-disc pl-5 text-sm"><li><A href="https://github.com/salonimesa29/mesa-ai/tree/anchorline/anchorline">Source code on GitHub</A></li><li><A href="/karthik">Full dashboard</A></li></ul></Section>
    </div>
  );
}
