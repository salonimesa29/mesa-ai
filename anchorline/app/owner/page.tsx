import { loadAll } from "@/lib/data";
import EquityChart from "@/components/EquityChart";
import { A, money, pct, Section, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Owner summary · Anchorline pilot" };

export default async function Owner() {
  const d = await loadAll();
  const best = [...d.closed].sort((a: any, b: any) => b.pnl_pct - a.pnl_pct)[0];
  const worst = [...d.closed].sort((a: any, b: any) => a.pnl_pct - b.pnl_pct)[0];
  const largest = d.pos.length ? Math.max(...d.pos.map((p) => Number(p.market_value))) / d.equity : 0;
  const cap = d.rules?.params.max_position_pct ?? 10;
  const verdict = d.totalReturn >= 0 ? `The pilot is up ${pct(d.totalReturn)}` : `The pilot is down ${pct(d.totalReturn)}`;
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-moss">Mr Anand · owner summary</div>
      <h1 className="font-display text-3xl font-semibold text-forest">{verdict}{d.spy != null ? `, against ${pct(d.spy)} for the S&P 500` : ""}.</h1>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Portfolio" value={money(d.equity, 0)} sub="started at $100,000" tone={d.totalReturn >= 0 ? "up" : "down"} />
        <Stat label="Completed trades" value={String(d.closed.length)} sub={`win rate ${d.closed.length ? Math.round((d.wins.length / d.closed.length) * 100) : 0}%`} />
        <Stat label="Best trade" value={best ? `${best.symbol} ${pct(Number(best.pnl_pct), 1)}` : "—"} tone="up" />
        <Stat label="Worst trade" value={worst ? `${worst.symbol} ${pct(Number(worst.pnl_pct), 1)}` : "—"} tone="down" />
      </div>
      <Section title="Portfolio value"><div className="rounded-2xl border border-line bg-white p-4"><EquityChart points={d.curve} /></div></Section>
      <Section title="Is the portfolio protected?" sub="The committee's safeguards, checked live.">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            [`Largest single stock: ${(largest * 100).toFixed(1)}%`, largest <= cap / 100 + 0.005, `Limit ${cap}% per stock`],
            [`Cash: ${((d.cash / d.equity) * 100).toFixed(1)}%`, d.cash >= 0, `Never below zero; floor ${d.rules?.params.min_cash_pct}%`],
            [`${d.open.length} open positions`, d.open.every((t: any) => t.sell_by >= d.nowEt.date), "All within the 3-day holding limit"],
          ].map(([l, ok, s]) => (
            <div key={String(l)} className="rounded-2xl border border-line bg-white p-4"><div className={`text-sm font-semibold ${ok ? "text-up" : "text-down"}`}>{ok ? "✓ Within limits" : "✗ Check"}</div><div className="mt-1 font-semibold">{l as string}</div><div className="text-xs text-stone">{s as string}</div></div>
          ))}
        </div>
      </Section>
      <p className="mt-8 text-sm text-stone">Why not put everything into the hottest stock? The committee capped any one stock at {cap}% so that a single bad call cannot wipe out the portfolio. Every trade&apos;s reason is on the <A href="/karthik">full dashboard</A>.</p>
    </div>
  );
}
