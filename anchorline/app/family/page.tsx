import { loadAll } from "@/lib/data";
import { FAMILIES } from "@/lib/families";
import { A, money, pct } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Families · Anchorline pilot" };

export default async function Families() {
  const d = await loadAll();
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wider text-moss">Client families</div>
      <h1 className="font-display text-3xl font-semibold text-forest">Each family&apos;s share of the pilot</h1>
      <p className="mt-1 max-w-2xl text-sm text-stone">Each of the 14 families has a fixed share of the $100,000 pilot pool, so every family gains or loses the same percentage. Each point of contact opens their own page.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FAMILIES.map((f) => (
          <a key={f.slug} href={`/family/${f.slug}`} className="rounded-2xl border border-line bg-white p-4 hover:border-moss">
            <div className="font-display text-lg font-semibold text-forest">{f.name}</div>
            <div className="text-xs text-stone">Contact: {f.contact} · {f.sharePct}% of the pool</div>
            <div className="mt-2 flex items-baseline justify-between"><span className="tnum text-xl font-semibold">{money((d.equity * f.sharePct) / 100)}</span><span className={`tnum text-sm font-semibold ${d.totalReturn >= 0 ? "text-up" : "text-down"}`}>{pct(d.totalReturn)}</span></div>
          </a>
        ))}
      </div>
      <p className="mt-6 text-sm">Representative view: <A href="/family/ramaswamy">Ramaswamy family</A></p>
    </div>
  );
}
