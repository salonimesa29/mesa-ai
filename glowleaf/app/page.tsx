import Uploader from "@/components/Uploader";

export default function Home() {
  return (
    <main className="relative mx-auto max-w-7xl px-4 pb-8 sm:px-8">
      <div className="glow-orb left-[-80px] top-10 h-72 w-72 bg-peach" />
      <div className="glow-orb right-10 top-64 h-80 w-80 bg-sage" style={{ animationDelay: "-6s" }} />
      <div className="glow-orb left-1/3 top-[420px] h-56 w-56 bg-gold/70" style={{ animationDelay: "-11s" }} />

      <section className="relative grid items-center gap-10 pt-6 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
        <div className="fade-up">
          <span className="chip bg-mint text-moss"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-moss" /> Creator outreach on autopilot</span>
          <h1 className="mt-5 font-display text-5xl leading-[1.02] tracking-tight text-forest sm:text-6xl lg:text-7xl">
            Lock every creator <em className="shimmer-text font-medium">before lunch.</em>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink/70">
            Upload the campaign roster. Glowleaf emails each creator, reads their replies, negotiates inside the approved fee, and
            reports back <b className="text-forest">once</b> — every creator confirmed or clearly accounted for.
          </p>

          <div className="mt-8 grid max-w-xl grid-cols-3 gap-3">
            {[
              ["9 days", "→ under 2 hours", "to lock a campaign"],
              ["1 in 4", "→ 0", "deals above the approved rate"],
              ["15", "threads", "chased without the manager"],
            ].map(([a, b, c]) => (
              <div key={c} className="card px-4 py-4">
                <div className="font-display text-2xl text-forest">{a}</div>
                <div className="text-sm font-semibold text-moss">{b}</div>
                <div className="mt-1 text-xs text-stone">{c}</div>
              </div>
            ))}
          </div>

          <ol className="mt-8 grid max-w-xl gap-2 text-sm text-ink/75 sm:grid-cols-2">
            {[
              "Standard fee offered first, always",
              "Up to the approved max if they ask",
              "Above max: one counter at max, then a polite no",
              "Exclusivity & ad-usage asks go to the manager",
              "One clarification, one reminder, then closed",
              "“Stop emailing me” is final",
            ].map((t, i) => (
              <li key={t} className="flex items-start gap-2">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-forest text-[10px] font-bold text-cream">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
        </div>

        <div className="fade-up" style={{ animationDelay: "120ms" }}>
          <Uploader />
        </div>
      </section>
    </main>
  );
}
