import Link from "next/link";
export const money = (n: number, d = 2) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (x: number | null | undefined, d = 2) => (x == null || !isFinite(x) ? "—" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)}%`);
export const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET" : "—");

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone">{label}</div>
      <div className={`mt-1 font-display text-2xl font-semibold tnum ${tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-forest"}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-stone">{sub}</div>}
    </div>
  );
}
export function Pnl({ v, d = 2 }: { v: number | null | undefined; d?: number }) {
  if (v == null) return <span className="text-stone">—</span>;
  return <span className={`tnum font-semibold ${v >= 0 ? "text-up" : "text-down"}`}>{v >= 0 ? "▲" : "▼"} {pct(v, d)}</span>;
}
export function Section({ title, sub, children, id }: { title: string; sub?: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-8">
      <h2 className="font-display text-xl font-semibold text-forest">{title}</h2>
      {sub && <p className="mb-3 mt-0.5 text-sm text-stone">{sub}</p>}
      <div className={sub ? "" : "mt-3"}>{children}</div>
    </section>
  );
}
export function Status({ s }: { s: string }) {
  const c: Record<string, string> = { open: "bg-mint text-forest", pending: "bg-amber-50 text-amber-800", closing: "bg-amber-50 text-amber-800", closed: "bg-gray-100 text-gray-700", cancelled: "bg-red-50 text-red-700" };
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${c[s] || "bg-gray-100"}`}>{s}</span>;
}
export function NoKeys() {
  return <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The Alpaca paper account is being connected; live account numbers appear here as soon as it is.</div>;
}
export const A = ({ href, children }: { href: string; children: React.ReactNode }) =>
  href.startsWith("/") ? <Link href={href} className="text-moss underline decoration-moss/30 underline-offset-2 hover:decoration-moss">{children}</Link>
    : <a href={href} target="_blank" rel="noopener noreferrer" className="text-moss underline decoration-moss/30 underline-offset-2 hover:decoration-moss">{children}</a>;
