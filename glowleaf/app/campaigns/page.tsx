"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

const inr = (n: number) => "₹" + Number(n).toLocaleString("en-IN");

export default function Campaigns() {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { fetch("/api/campaigns").then((r) => r.json()).then(setRows); }, []);
  return (
    <main className="mx-auto max-w-5xl px-4 sm:px-8">
      <h1 className="font-display text-4xl text-forest">Campaign history</h1>
      <p className="mt-1 text-stone">Every roster uploaded, and how each one ended.</p>
      <div className="mt-6 space-y-3">
        {!rows && Array.from({ length: 3 }).map((_, i) => <div key={i} className="card h-20 animate-pulse" />)}
        {rows?.length === 0 && <div className="card p-8 text-center text-stone">No campaigns yet. <Link className="font-semibold text-moss" href="/">Upload a roster</Link></div>}
        {rows?.map((c) => (
          <Link key={c.id} href={`/c/${c.id}`} className="card fade-up flex flex-wrap items-center gap-4 p-4 transition hover:-translate-y-0.5">
            <div className={`grid h-11 w-11 place-items-center rounded-full text-lg ${c.status === "complete" ? "bg-mint" : c.status === "rejected" ? "bg-rose" : "bg-lavender"}`}>{c.status === "complete" ? "🌿" : c.status === "rejected" ? "✋" : "⏳"}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-xl text-forest">{c.name}</div>
              <div className="text-xs text-stone">{new Date(c.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {c.file_name}</div>
            </div>
            {c.status === "rejected" ? (
              <span className="chip bg-rose text-clay">Rejected · {c.errors.filter((e: any) => e.level === "error").length} issues</span>
            ) : (
              <div className="flex gap-4 text-center text-xs">
                <div><div className="font-display text-lg text-moss">{c.confirmed}</div><div className="text-stone">confirmed</div></div>
                <div><div className="font-display text-lg text-[#9a6b12]">{c.escalated}</div><div className="text-stone">escalated</div></div>
                <div><div className="font-display text-lg text-clay">{c.declined}</div><div className="text-stone">declined</div></div>
                <div><div className="font-display text-lg text-stone">{c.no_response}</div><div className="text-stone">silent</div></div>
                <div><div className="font-display text-lg text-forest">{inr(c.spend)}</div><div className="text-stone">committed</div></div>
              </div>
            )}
          </Link>
        ))}
      </div>
    </main>
  );
}
