import { isArticleUrl } from "@/lib/news";
import { loadAll } from "@/lib/data";
import { describeRules } from "@/lib/rules";
import EquityChart from "@/components/EquityChart";
import { A, money, NoKeys, pct, Pnl, Section, Stat, Status, when } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Investment head · Anchorline pilot" };

export default async function Karthik() {
  const d = await loadAll();
  const posBy: Record<string, any> = Object.fromEntries(d.pos.map((p) => [p.symbol, p]));
  const days = Object.entries(d.costByDay).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const decided = d.news.filter((n: any) => n.decision !== "new").slice(0, 40);
  const th = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-stone";
  const td = "px-3 py-2.5 align-top text-sm";
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-moss">Karthik · investment head · full picture</div>
          <h1 className="font-display text-3xl font-semibold text-forest">Every trade, its reason, and what it costs to run</h1>
        </div>
        <div className="text-xs text-stone">Market time {d.nowEt.date} {d.nowEt.hm} ET · refreshes on reload</div>
      </div>
      {!d.hasAlpaca && <div className="mt-4"><NoKeys /></div>}

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Portfolio" value={money(d.equity, 0)} sub={`${pct(d.totalReturn)} since $100k`} tone={d.totalReturn >= 0 ? "up" : "down"} />
        <Stat label="S&P 500, same days" value={pct(d.spy)} sub="SPY benchmark" />
        <Stat label="Last session" value={pct(d.dayChange)} tone={d.dayChange >= 0 ? "up" : "down"} />
        <Stat label="Cash" value={money(d.cash, 0)} sub={`${((d.cash / d.equity) * 100).toFixed(1)}% · floor ${d.rules?.params.min_cash_pct}%`} />
        <Stat label="Completed trades" value={`${d.closed.length}`} sub={`${d.wins.length} winners · target 20+`} />
        <Stat label="Realised P&L" value={money(d.realized)} tone={d.realized >= 0 ? "up" : "down"} sub={`${d.open.length} open now`} />
      </div>

      <Section title="Portfolio value" sub="Recorded every 10 minutes while the US market is open. Dashed line: the $100,000 start.">
        <div className="rounded-2xl border border-line bg-white p-4"><EquityChart points={d.curve} /></div>
      </Section>

      <Section title="Open positions" sub="Each must be sold by its sell-by date (three trading days, entry day counted), or earlier at its stop-loss or take-profit.">
        {d.open.length ? (
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full"><thead className="bg-sand"><tr><th className={th}>Stock</th><th className={th}>Value</th><th className={th}>% of portfolio</th><th className={th}>P&L</th><th className={th}>Sell by</th><th className={th}>Why</th></tr></thead>
              <tbody>{d.open.map((t: any) => { const p = posBy[t.symbol]; return (
                <tr key={t.id} className="border-t border-line">
                  <td className={td}><A href={`/trade/${t.id}`}><b>{t.symbol}</b></A> <Status s={t.status} /><div className="text-xs text-stone">{t.qty} sh @ {money(Number(t.entry_price))}</div></td>
                  <td className={`${td} tnum`}>{p ? money(Number(p.market_value)) : money(Number(t.notional))}</td>
                  <td className={`${td} tnum`}>{p ? ((Number(p.market_value) / d.equity) * 100).toFixed(1) + "%" : "—"}</td>
                  <td className={td}><Pnl v={p ? Number(p.unrealized_plpc) : null} /></td>
                  <td className={td}>{t.sell_by}</td>
                  <td className={`${td} max-w-md text-xs`}>{t.thesis}<div className="mt-1"><A href={t.news_url}>{t.headline}</A></div></td>
                </tr>); })}</tbody></table>
          </div>
        ) : <p className="text-sm text-stone">No open positions.</p>}
      </Section>

      <Section title="Every trade" sub="Each one was opened because of a specific news event. Click a stock for the full record: the news, the analysis, the 20-point rubric, the exit and what was learned.">
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full"><thead className="bg-sand"><tr><th className={th}>Opened</th><th className={th}>Stock</th><th className={th}>Event · source</th><th className={th}>Reason</th><th className={th}>Rubric</th><th className={th}>Result</th><th className={th}>Exit</th></tr></thead>
            <tbody>{d.trades.length ? d.trades.map((t: any) => (
              <tr key={t.id} className="border-t border-line">
                <td className={`${td} whitespace-nowrap text-xs`}>{when(t.opened_at)}</td>
                <td className={td}><A href={`/trade/${t.id}`}><b>{t.symbol}</b></A><div><Status s={t.status} /></div></td>
                <td className={`${td} text-xs`}>{t.event_type}<div className="text-stone">{t.source} · conf {t.confidence}</div></td>
                <td className={`${td} max-w-md text-xs`}>{t.thesis}<div className="mt-1"><A href={t.news_url}>{t.headline}</A></div></td>
                <td className={`${td} tnum`}>{t.rubric_score != null ? `${t.rubric_score}%` : "—"}</td>
                <td className={td}>{t.status === "closed" ? <><Pnl v={Number(t.pnl_pct)} /><div className="text-xs tnum text-stone">{money(Number(t.pnl))}</div></> : <Pnl v={posBy[t.symbol] && t.status === "open" ? Number(posBy[t.symbol].unrealized_plpc) : null} />}</td>
                <td className={`${td} text-xs`}>{t.exit_reason || "—"}{t.closed_at && <div className="text-stone">{when(t.closed_at)}</div>}</td>
              </tr>)) : <tr><td className={td} colSpan={7}><span className="text-stone">No trades yet. The system trades only when a news event passes every rule.</span></td></tr>}</tbody></table>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Cost of running the system, by day" sub="AI calls at list price (Gemini). Hosting (Vercel), database (Supabase), email (Brevo/Resend) and broker (Alpaca paper) are free tiers: $0.">
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full"><thead className="bg-sand"><tr><th className={th}>Day (ET)</th><th className={th}>AI calls</th><th className={th}>Tokens in / out</th><th className={th}>AI cost</th><th className={th}>Infra</th><th className={th}>Total</th></tr></thead>
              <tbody>{days.length ? days.map(([day, c]) => (
                <tr key={day} className="border-t border-line"><td className={td}>{day}</td><td className={`${td} tnum`}>{c.calls}</td><td className={`${td} tnum text-xs`}>{c.tin.toLocaleString()} / {c.tout.toLocaleString()}</td><td className={`${td} tnum`}>{money(c.usd, 4)}</td><td className={`${td} tnum`}>$0.00</td><td className={`${td} tnum font-semibold`}>{money(c.usd, 4)}</td></tr>
              )) : <tr><td className={td} colSpan={6}><span className="text-stone">No AI calls yet.</span></td></tr>}</tbody></table>
          </div>
        </Section>

        <Section title="News sources and how far they are trusted" sub="Trust starts at a prior and is re-scored after every closed trade: (prior × 4 + wins) ÷ (4 + trades). Below 0.30 a source can no longer open trades.">
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full"><thead className="bg-sand"><tr><th className={th}>Source</th><th className={th}>Trust</th><th className={th}>Record</th><th className={th}>Last pull</th></tr></thead>
              <tbody>{d.sources.map((s: any) => (
                <tr key={s.source} className="border-t border-line">
                  <td className={td}><A href={s.url}>{s.label}</A><div className="text-xs text-stone">{s.notes}</div></td>
                  <td className={td}><div className="flex items-center gap-2"><div className="h-2 w-20 rounded-full bg-sand"><div className="h-2 rounded-full bg-moss" style={{ width: `${Number(s.trust) * 100}%` }} /></div><span className="tnum text-sm">{Number(s.trust).toFixed(2)}</span></div><div className="text-xs text-stone">prior {Number(s.prior).toFixed(2)}</div></td>
                  <td className={`${td} tnum text-xs`}>{s.wins}W / {s.losses}L</td>
                  <td className={`${td} text-xs text-stone`}>{(d.srcStatus as any)?.[s.source] || "—"}</td>
                </tr>))}</tbody></table>
          </div>
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={`Rules in force (version ${d.rules?.version})`} sub="Version 1 is the brief. Each change emailed by Karthik becomes a new version from the moment it is read.">
          <div className="rounded-2xl border border-line bg-white p-4">
            <ul className="list-disc space-y-1 pl-5 text-sm">{d.rules && describeRules(d.rules.params).map((l) => <li key={l}>{l}</li>)}</ul>
            <div className="mt-4 border-t border-line pt-3 text-xs">
              {d.rulesHistory.map((r: any) => <div key={r.version} className="py-1"><b>v{r.version}</b> · {when(r.created_at)} · {r.summary}</div>)}
            </div>
          </div>
        </Section>
        <Section title="Email" sub="Reports out to Karthik; instructions in. Only Karthik's address can change the rules.">
          <div className="max-h-[420px] overflow-y-auto rounded-2xl border border-line bg-white">
            {d.emails.length ? d.emails.map((e: any) => (
              <div key={e.id} className="border-b border-line px-4 py-2.5 text-sm">
                <div className="flex justify-between gap-2"><span className={`text-[11px] font-semibold uppercase ${e.direction === "in" ? "text-gold" : "text-moss"}`}>{e.direction === "in" ? `in · from ${e.from_addr}` : `out · to ${e.to_addr}`}</span><span className="text-xs text-stone">{when(e.at)}</span></div>
                <div className="font-medium">{e.subject}</div>
                <div className="text-xs text-stone">{e.kind}{e.action ? ` → ${e.action}` : ""}</div>
              </div>)) : <p className="p-4 text-sm text-stone">No email yet.</p>}
          </div>
        </Section>
      </div>

      <Section title="News screened and why it was or wasn't traded" sub="The most recent decisions. Most news is correctly passed over.">
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full"><thead className="bg-sand"><tr><th className={th}>Seen</th><th className={th}>Stock</th><th className={th}>Headline</th><th className={th}>Decision</th></tr></thead>
            <tbody>{decided.length ? decided.map((n: any) => (
              <tr key={n.id} className="border-t border-line">
                <td className={`${td} whitespace-nowrap text-xs`}>{when(n.seen_at)}</td>
                <td className={`${td} text-xs font-semibold`}>{(n.symbols || []).join(", ")}</td>
                <td className={`${td} max-w-lg text-xs`}>{isArticleUrl(n.url) ? <A href={n.url}>{n.headline}</A> : <span>{n.headline}</span>}<div className="text-stone">{n.source}{!isArticleUrl(n.url) && " · no openable article link"}</div></td>
                <td className={`${td} text-xs`}><span className={n.decision === "traded" ? "font-semibold text-up" : "text-stone"}>{n.decision}</span> · {n.decision_reason}</td>
              </tr>)) : <tr><td className={td} colSpan={4}><span className="text-stone">News is analysed from 09:35 ET on each trading day.</span></td></tr>}</tbody></table>
        </div>
      </Section>
    </div>
  );
}
