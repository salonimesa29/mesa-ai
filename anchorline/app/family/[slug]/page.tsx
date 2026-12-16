import { notFound } from "next/navigation";
import { loadAll } from "@/lib/data";
import { family, START_CAPITAL } from "@/lib/families";
import EquityChart from "@/components/EquityChart";
import { money, pct, Pnl, Section, Stat, when } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function FamilyView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const f = family(slug);
  if (!f) notFound();
  const d = await loadAll();
  const s = f.sharePct / 100;
  const mine = d.equity * s;
  const posBy: Record<string, any> = Object.fromEntries(d.pos.map((p) => [p.symbol, p]));
  const recent = d.closed.slice(0, 12);
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-moss">Family view · {f.contact}</div>
      <h1 className="font-display text-3xl font-semibold text-forest">{f.name}: your share of the pilot</h1>
      <p className="mt-1 text-sm text-stone">You hold {f.sharePct}% of the $100,000 pilot pool ({money(START_CAPITAL * s, 0)} at the start). Figures below are your slice only.</p>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Your share today" value={money(mine)} tone={mine >= START_CAPITAL * s ? "up" : "down"} sub={`started at ${money(START_CAPITAL * s, 0)}`} />
        <Stat label="Gain / loss" value={money(mine - START_CAPITAL * s)} sub={pct(d.totalReturn)} tone={d.totalReturn >= 0 ? "up" : "down"} />
        <Stat label="Held in cash" value={money(d.cash * s)} sub="safe, not invested" />
        <Stat label="Completed trades" value={String(d.closed.length)} sub={`${d.wins.length} made money`} />
      </div>
      <Section title="Your share over time"><div className="rounded-2xl border border-line bg-white p-4"><EquityChart points={d.curve} scale={s} label="Your share" /></div></Section>
      <Section title="What your share is invested in now" sub="Your slice of each position. Every position is sold within three trading days.">
        <div className="rounded-2xl border border-line bg-white">
          {d.open.length ? d.open.map((t: any) => { const p = posBy[t.symbol]; return (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm last:border-0">
              <div><b>{t.symbol}</b> <span className="text-stone">· {t.headline}</span></div>
              <div className="flex gap-4"><span className="tnum">{money((p ? Number(p.market_value) : Number(t.notional)) * s)}</span><Pnl v={p ? Number(p.unrealized_plpc) : null} /></div>
            </div>); }) : <p className="p-4 text-sm text-stone">Nothing invested right now; your share is fully in cash.</p>}
        </div>
      </Section>
      <Section title="Recent completed trades" sub="Your slice of the profit or loss on each.">
        <div className="rounded-2xl border border-line bg-white">
          {recent.length ? recent.map((t: any) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-sm last:border-0">
              <div><b>{t.symbol}</b> <span className="text-xs text-stone">sold {when(t.closed_at)} · {t.exit_reason}</span></div>
              <div className="flex gap-4"><span className={`tnum ${Number(t.pnl) >= 0 ? "text-up" : "text-down"}`}>{money(Number(t.pnl) * s)}</span><Pnl v={Number(t.pnl_pct)} /></div>
            </div>)) : <p className="p-4 text-sm text-stone">No completed trades yet.</p>}
        </div>
      </Section>
    </div>
  );
}
