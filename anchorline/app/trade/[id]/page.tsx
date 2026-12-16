import { notFound } from "next/navigation";
import { read } from "@/lib/db";
import { A, money, Pnl, Section, Status, when } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Trade({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [t] = await read("al_trades", { id }).catch(() => []);
  if (!t) notFound();
  const [n] = t.news_id ? await read("al_news", { id: t.news_id }).catch(() => []) : [];
  const r = t.rubric || {};
  const a = n?.analysis || {};
  const badge = (res: string) => ({ pass: "bg-mint text-forest", fail: "bg-red-50 text-red-700", info: "bg-gray-100 text-gray-600", "n/a": "bg-gray-100 text-gray-500" } as any)[res];
  return (
    <div>
      <A href="/karthik">← All trades</A>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-semibold text-forest">{t.symbol}</h1>
        <Status s={t.status} />
        {r.company && <span className="text-stone">{r.company}{r.sector ? ` · ${r.sector}` : ""}</span>}
      </div>
      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-3"><div className="text-xs text-stone">Bought</div><b className="tnum">{t.qty} sh @ {money(Number(t.entry_price))}</b><div className="text-xs text-stone">{when(t.opened_at)}</div></div>
        <div className="rounded-xl border border-line bg-white p-3"><div className="text-xs text-stone">Sold</div><b className="tnum">{t.exit_price ? money(Number(t.exit_price)) : "not yet"}</b><div className="text-xs text-stone">{t.closed_at ? when(t.closed_at) : `must be sold by ${t.sell_by}`}</div></div>
        <div className="rounded-xl border border-line bg-white p-3"><div className="text-xs text-stone">Result</div>{t.status === "closed" ? <><Pnl v={Number(t.pnl_pct)} /> <span className="tnum text-xs">{money(Number(t.pnl))}</span></> : "open"}</div>
        <div className="rounded-xl border border-line bg-white p-3"><div className="text-xs text-stone">Exits planned</div>stop −{t.stop_pct}% · target +{t.target_pct}%<div className="text-xs text-stone">rules v{t.rules_version}</div></div>
      </div>

      <Section title="The news that triggered it">
        <div className="rounded-2xl border border-line bg-white p-4 text-sm">
          <div className="text-xs uppercase tracking-wider text-stone">{t.source}{n?.published_at ? ` · published ${when(n.published_at)}` : ""}</div>
          <div className="mt-1 text-base font-semibold"><A href={t.news_url}>{t.headline}</A></div>
          {n?.summary && <p className="mt-2 text-stone">{n.summary}</p>}
          <p className="mt-2 break-all text-xs text-stone">Link: <A href={t.news_url}>{t.news_url}</A></p>
        </div>
      </Section>

      <Section title="Why the system bought">
        <div className="rounded-2xl border border-line bg-white p-4 text-sm">
          <p>{t.thesis}</p>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-stone">
            <span>Event: <b className="text-ink">{t.event_type}</b></span>
            <span>Analyst confidence: <b className="text-ink">{t.confidence}</b></span>
            {a.materiality != null && <span>Materiality: <b className="text-ink">{a.materiality}</b></span>}
            {a.trust != null && <span>Source trust at the time: <b className="text-ink">{Number(a.trust).toFixed(2)}</b></span>}
            <span>Rubric: <b className="text-ink">{t.rubric_score}% ({r.passed}/{r.applicable} checks passed)</b></span>
          </div>
        </div>
      </Section>

      {t.exit_reason && <Section title="How it ended and what was learned"><div className="rounded-2xl border border-line bg-white p-4 text-sm"><p><b>Exit:</b> {t.exit_reason}</p>{t.lesson && <p className="mt-1"><b>Learned:</b> {t.lesson}</p>}</div></Section>}

      <Section title="Screening rubric (20 metrics)" sub={`From the company's audited 10-K numbers (${r.source || "SEC XBRL"}${r.asOf ? `, latest fiscal year ${r.asOf}` : ""}) and the price at purchase. Pass/fail on the scored metrics gives the rubric score; "info" and "n/a" are not scored.`}>
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full text-sm"><thead className="bg-sand"><tr>{["#", "Metric", "Benchmark", "Value", "Result"].map((h) => <th key={h} className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-stone">{h}</th>)}</tr></thead>
            <tbody>{(r.checks || []).map((c: any) => (
              <tr key={c.no} className="border-t border-line"><td className="px-3 py-2 text-stone">{c.no}</td><td className="px-3 py-2 font-medium">{c.metric}</td><td className="px-3 py-2 text-xs text-stone">{c.benchmark}</td><td className="px-3 py-2 tnum text-xs">{c.value}{c.note && <div className="text-stone">{c.note}</div>}</td><td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge(c.result)}`}>{c.result}</span></td></tr>
            ))}</tbody></table>
        </div>
      </Section>
      <p className="mt-6 text-xs text-stone">Alpaca order ids: buy {t.buy_order_id || "—"}{t.sell_order_id ? ` · sell ${t.sell_order_id}` : ""}. Trade id {t.id}.</p>
    </div>
  );
}
