import Link from "next/link";
import { loadAll } from "@/lib/data";
import { money, pct, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Home() {
  const d = await loadAll();
  const views = [
    ["/karthik", "Investment head (Karthik)", "Every trade, the news and reasoning behind it, the 20-point rubric, rules history, email, and the cost of running the system each day."],
    ["/family/ramaswamy", "Family point of contact", "One family's own share of the portfolio: its value, gain or loss, and what it is invested in. (All 14 families: /family)"],
    ["/owner", "Owner (Mr Anand)", "A one-screen summary of how the portfolio is doing and whether the safeguards are holding."],
  ];
  return (
    <div>
      <h1 className="max-w-3xl font-display text-4xl font-semibold leading-tight text-forest">An AI system that reads the news before the US open and trades on its own, within the committee&apos;s rules.</h1>
      <p className="mt-3 max-w-3xl text-stone">$100,000 Alpaca paper account · test window 14–18 December 2026 · every position opened on a specific news event, sold within three trading days, max 10% per stock, never out of cash. Reports go to Karthik every evening before the open; instructions come back by email.</p>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Portfolio" value={money(d.equity, 0)} sub={pct(d.totalReturn) + " since start"} tone={d.totalReturn >= 0 ? "up" : "down"} />
        <Stat label="Completed trades" value={String(d.closed.length)} sub={`${d.open.length} open`} />
        <Stat label="Rules version" value={`v${d.rules?.version ?? 1}`} sub="changes by email from Karthik" />
        <Stat label="System email" value="anchorline@" sub="untiabfla.resend.app" />
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {views.map(([h, t, s]) => (
          <Link key={h} href={h} className="group rounded-2xl border border-line bg-white p-5 hover:border-moss">
            <div className="font-display text-lg font-semibold text-forest group-hover:underline">{t} →</div>
            <p className="mt-1 text-sm text-stone">{s}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
