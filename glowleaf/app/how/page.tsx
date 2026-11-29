const STEPS = [
  ["Upload", "The manager drops the roster (Creators + Invitations). It's checked first: a missing sheet, an invitation for a creator who isn't listed, a creator with no email or an invitation with no manager email stops everything — the manager gets the list of problems and nothing goes to creators."],
  ["Invite", "Each creator gets one email, subject starting with their invite ID (e.g. [INV-001]), offering the standard fee on file."],
  ["Read", "Replies arrive by email (or the in-app simulator). Gemini reads each one and extracts facts only — yes/no, any fee named, any extra asks. A rule-based reader takes over if the model is unavailable. A fee only counts if that number is actually in the reply."],
  ["Decide", "A fixed rule engine — not the model — decides. Ask ≤ max: agreed, but only a clear yes to a specific fee makes a deal. Ask > max: one counter at the max, then a polite no, whatever they say about audience or other offers. Exclusivity or ad-usage not in the brief: neither yes nor no; ESCALATION [INV-xxx] to the manager. Unclear: ask once, then treat as no. ‘Stop emailing me’: never contacted again."],
  ["Chase", "Silence gets one reminder after 30 minutes; 30 more minutes of silence is NO_RESPONSE. Supabase pg_cron runs this clock every minute, and a hard stop at 110 minutes guarantees the manager hears back inside two hours."],
  ["Report", "When every invitation is CONFIRMED, DECLINED, NO_RESPONSE or ESCALATED, the manager gets one email — Creator outreach summary — one line per invitation: INV-001 | CONFIRMED | 12000."],
];

export default function How() {
  return (
    <main className="relative mx-auto max-w-4xl px-4 sm:px-8">
      <div className="glow-orb right-0 top-0 h-64 w-64 bg-peach/70" />
      <h1 className="font-display text-5xl text-forest">How it works</h1>
      <p className="mt-2 max-w-2xl text-ink/70">The model reads. The rules decide. The fee can never exceed what the brand approved.</p>
      <ol className="mt-8 space-y-4">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="card fade-up flex gap-4 p-5" style={{ animationDelay: `${i * 60}ms` }}>
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sage to-moss font-display text-lg text-cream">{i + 1}</div>
            <div><div className="font-display text-2xl text-forest">{t}</div><p className="mt-1 text-sm leading-relaxed text-ink/75">{d}</p></div>
          </li>
        ))}
      </ol>
    </main>
  );
}
