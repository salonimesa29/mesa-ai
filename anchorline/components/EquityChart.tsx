"use client";
import { useState } from "react";

// One series (portfolio value), so no legend: the title names it. Baseline = the $100k start, dashed.
export default function EquityChart({ points, base = 100000, scale = 1, label = "Portfolio value" }: { points: { at: string; equity: number }[]; base?: number; scale?: number; label?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 760, H = 220, L = 64, R = 16, T = 14, B = 28;
  const pts = points.map((p) => ({ t: Date.parse(p.at), v: p.equity * scale }));
  if (pts.length < 2) return <div className="flex h-[220px] items-center justify-center rounded-xl border border-dashed border-line text-sm text-stone">The chart fills in as the system records the portfolio every 10 minutes while the market is open.</div>;
  const b = base * scale;
  const vs = pts.map((p) => p.v).concat([b]);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = Math.max((hi - lo) * 0.15, b * 0.002);
  lo -= pad; hi += pad;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const fmt = (v: number) => "$" + Math.round(v).toLocaleString("en-US");
  const h = hover != null ? pts[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label} over the pilot`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const mx = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          pts.forEach((p, i) => { if (Math.abs(x(p.t) - mx) < Math.abs(x(pts[best].t) - mx)) best = i; });
          setHover(best);
        }}>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#eeebe4" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#6b7280">{fmt(v)}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(b)} y2={y(b)} stroke="#9ca3af" strokeDasharray="4 4" />
        <text x={W - R} y={y(b) - 5} textAnchor="end" fontSize="10" fill="#6b7280">start {fmt(b)}</text>
        <path d={path} fill="none" stroke="#14352c" strokeWidth="2" strokeLinejoin="round" />
        <text x={L} y={H - 8} fontSize="11" fill="#6b7280">{new Date(t0).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</text>
        <text x={W - R} y={H - 8} textAnchor="end" fontSize="11" fill="#6b7280">{new Date(t1).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET</text>
        {h && (
          <g>
            <line x1={x(h.t)} x2={x(h.t)} y1={T} y2={H - B} stroke="#9ca3af" />
            <circle cx={x(h.t)} cy={y(h.v)} r="5" fill="#14352c" stroke="#fff" strokeWidth="2" />
          </g>
        )}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-line bg-white px-3 py-2 text-xs shadow" style={{ left: `${Math.min(75, (x(h.t) / W) * 100)}%` }}>
          <div className="font-semibold text-ink tnum">{fmt(h.v)} <span className={h.v >= b ? "text-up" : "text-down"}>({h.v >= b ? "+" : ""}{(((h.v / b) - 1) * 100).toFixed(2)}%)</span></div>
          <div className="text-stone">{new Date(h.t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET</div>
        </div>
      )}
    </div>
  );
}
