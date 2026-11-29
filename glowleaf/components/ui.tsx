"use client";
// Small shared visual pieces for the campaign room.

export const inr = (n: number | null | undefined) => (n === null || n === undefined ? "–" : "₹" + Number(n).toLocaleString("en-IN"));

export const STATUS: Record<string, { label: string; dot: string; chip: string; col: string }> = {
  INVITED: { label: "Invited", dot: "bg-lilac", chip: "bg-lavender text-[#5b55a8]", col: "play" },
  CLARIFYING: { label: "Clarifying", dot: "bg-lilac", chip: "bg-lavender text-[#5b55a8]", col: "play" },
  COUNTERED: { label: "Negotiating", dot: "bg-peach", chip: "bg-blush text-clay", col: "play" },
  CONFIRMED: { label: "Confirmed", dot: "bg-moss", chip: "bg-mint text-moss", col: "CONFIRMED" },
  ESCALATED: { label: "Escalated", dot: "bg-gold", chip: "bg-honey text-[#9a6b12]", col: "ESCALATED" },
  DECLINED: { label: "Declined", dot: "bg-clay", chip: "bg-rose text-clay", col: "DECLINED" },
  NO_RESPONSE: { label: "No response", dot: "bg-stone", chip: "bg-mist text-stone", col: "NO_RESPONSE" },
};

export function StatusChip({ s }: { s: string }) {
  const m = STATUS[s] || STATUS.INVITED;
  return <span className={`chip ${m.chip}`}><span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />{m.label}</span>;
}

const GRADS = [
  ["#f4b69c", "#e2b65b"], ["#a9c4a5", "#2f5d50"], ["#b9b4e6", "#f4b69c"], ["#e3efdf", "#a9c4a5"], ["#fbe3d8", "#c97b63"], ["#fbf0d4", "#e2b65b"], ["#a9c4a5", "#b9b4e6"],
];
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const h = [...(name || "?")].reduce((a, c) => a + c.charCodeAt(0), 0);
  const [a, b] = GRADS[h % GRADS.length];
  const initials = (name || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="grid shrink-0 place-items-center rounded-full font-display font-semibold text-forest shadow-inner ring-2 ring-paper" style={{ width: size, height: size, background: `linear-gradient(135deg, ${a}, ${b})`, fontSize: size * 0.38 }}>
      {initials}
    </div>
  );
}

// Fee meter: standard tick, approved-max cap, what they asked, what was agreed.
export function FeeMeter({ std, max, asked, agreed, offer }: { std: number; max: number; asked?: number | null; agreed?: number | null; offer?: number | null }) {
  const top = Math.max(max * 1.25, (asked || 0) * 1.05);
  const pct = (n: number) => `${Math.min(100, (n / top) * 100)}%`;
  const over = asked && asked > max;
  return (
    <div className="mt-3">
      <div className="relative h-2 rounded-full bg-mist">
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-mint to-sage" style={{ width: pct(max) }} />
        {offer && !agreed && <div className="absolute inset-y-0 left-0 rounded-full bg-sage/80" style={{ width: pct(offer) }} />}
        {agreed ? <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sage to-moss" style={{ width: pct(agreed) }} /> : null}
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-forest/50" style={{ left: pct(std) }} title={`Standard ${inr(std)}`} />
        <div className="absolute -top-1.5 h-5 w-[3px] rounded bg-clay" style={{ left: pct(max) }} title={`Approved max ${inr(max)}`} />
        {asked ? <div className={`absolute -top-[3px] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-paper ${over ? "bg-clay" : "bg-gold"}`} style={{ left: pct(asked) }} title={`Asked ${inr(asked)}`} /> : null}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] tabular-nums text-stone">
        <span>std {inr(std)}</span>
        {asked ? <span className={over ? "font-semibold text-clay" : "text-[#9a6b12]"}>asked {inr(asked)}</span> : null}
        <span>max {inr(max)}</span>
      </div>
    </div>
  );
}

// Two-hour window ring
export function SlaRing({ minutes, total = 120, done }: { minutes: number; total?: number; done: boolean }) {
  const r = 34, c = 2 * Math.PI * r;
  const p = Math.min(1, minutes / total);
  const color = done ? "#2f5d50" : p > 0.8 ? "#c97b63" : p > 0.5 ? "#e2b65b" : "#2f5d50";
  return (
    <div className="relative h-24 w-24">
      <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="#eef0ec" strokeWidth="7" />
        <circle cx="40" cy="40" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: "stroke-dashoffset .8s ease" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-display text-xl leading-none tabular-nums text-forest">{done ? "✓" : `${Math.floor(minutes)}′`}</div>
          <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-stone">{done ? "reported" : "of 120′"}</div>
        </div>
      </div>
    </div>
  );
}

export function ago(iso: string, now: string) {
  const m = Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)}h ${m % 60}m ago`;
}
