"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Issue = { level: "error" | "warning"; where: string; message: string };
type Preview = { ok: boolean; creators: any[]; invitations: any[]; issues: Issue[]; managerEmails: string[]; campaignName: string; fileName: string; mail?: "live" | "sandbox" | "log"; placeholders?: string[] };

function MailNote({ mode, count, placeholders }: { mode?: string; count: number; placeholders: string[] }) {
  if (mode === "live")
    return (
      <div className="mt-4 rounded-2xl bg-blush/70 px-4 py-3 text-sm text-ink/80">
        <b className="text-clay">Live email.</b> Launching sends {count} real invitation{count === 1 ? "" : "s"} to the creators' addresses in this file, and reports go to the manager email.
        {placeholders.length > 0 && <div className="mt-1 text-xs text-stone">{placeholders.length} placeholder address{placeholders.length === 1 ? "" : "es"} (e.g. {placeholders[0]}) can't receive mail and will be skipped — reply for them with the simulator.</div>}
      </div>
    );
  return (
    <div className="mt-4 rounded-2xl bg-lavender/70 px-4 py-3 text-sm text-ink/75">
      <b className="text-[#5b55a8]">{mode === "log" ? "Log only." : "Sandbox email."}</b> {mode === "log" ? "Nothing is delivered; every email is recorded in the app." : "Every email goes to our own test inbox, not to the creators."}
    </div>
  );
}

const inr = (n: number) => "₹" + Number(n).toLocaleString("en-IN");

export default function Uploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<"" | "reading" | "launching">("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [rejected, setRejected] = useState<{ id: string; managers: string[] } | null>(null);
  const [error, setError] = useState("");

  async function take(f: File) {
    setFile(f);
    setPreview(null);
    setRejected(null);
    setError("");
    setBusy("reading");
    const fd = new FormData();
    fd.append("file", f);
    try {
      const r = await fetch("/api/validate", { method: "POST", body: fd });
      const p: Preview = await r.json();
      setPreview(p);
      if (!p.ok) {
        // A broken roster is recorded and the manager gets the list of problems. Nothing goes to creators.
        const fd2 = new FormData();
        fd2.append("file", f);
        const lr = await fetch("/api/launch", { method: "POST", body: fd2 }).then((x) => x.json());
        if (lr.id) setRejected({ id: lr.id, managers: lr.managerEmails || [] });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function sample(path: string) {
    const blob = await fetch(path).then((r) => r.blob());
    take(new File([blob], path.split("/").pop()!, { type: blob.type }));
  }

  async function launch() {
    if (!file) return;
    setBusy("launching");
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/api/launch", { method: "POST", body: fd }).then((x) => x.json());
    if (r.id) router.push(`/c/${r.id}`);
    else {
      setError(r.error || "Launch failed");
      setBusy("");
    }
  }

  const errors = preview?.issues.filter((i) => i.level === "error") || [];
  const warnings = preview?.issues.filter((i) => i.level === "warning") || [];
  const band = preview?.creators.reduce((a, c) => ({ std: a.std + c.standard_fee, max: a.max + c.max_fee }), { std: 0, max: 0 });

  return (
    <div className="card relative overflow-hidden p-5 sm:p-7">
      {!preview && (
        <>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) take(f); }}
            onClick={() => input.current?.click()}
            className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-[18px] border-2 border-dashed px-6 py-12 text-center transition ${drag ? "border-moss bg-mint" : "border-sage/70 bg-paper/60 hover:border-moss hover:bg-mint/50"}`}
          >
            <div className="mb-4 grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-mint to-blush shadow-inner transition group-hover:scale-105">
              {busy ? (
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-moss border-t-transparent" />
              ) : (
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-moss" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              )}
            </div>
            <div className="font-display text-xl text-forest">{busy ? "Reading your roster…" : "Drop the creator roster here"}</div>
            <div className="mt-1 text-sm text-stone">.xlsx with a Creators sheet and an Invitations sheet</div>
            <input ref={input} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => e.target.files?.[0] && take(e.target.files[0])} />
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-1 text-stone">No file handy?</span>
            <button className="ghost-btn" onClick={() => sample("/glowleaf-demo-roster.xlsx")}>🌿 Demo roster · 12 creators</button>
            <button className="ghost-btn" onClick={() => sample("/glowleaf-broken-roster.xlsx")}>🥀 A broken roster</button>
            <a className="ml-auto text-xs font-semibold text-moss underline-offset-4 hover:underline" href="/glowleaf-roster-template.xlsx" download>Download template</a>
          </div>
        </>
      )}

      {preview && (
        <div className="fade-up">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-stone">{preview.fileName}</div>
              <div className="font-display text-2xl text-forest">{preview.ok ? preview.campaignName : "This roster can't go out yet"}</div>
            </div>
            <button className="text-xs font-semibold text-moss hover:underline" onClick={() => { setPreview(null); setFile(null); setRejected(null); }}>Choose another file</button>
          </div>

          {preview.ok ? (
            <>
              <div className="mt-5 grid grid-cols-3 gap-3">
                <Stat label="Invitations" value={String(preview.invitations.length)} />
                <Stat label="Standard spend" value={inr(band!.std)} />
                <Stat label="Approved ceiling" value={inr(band!.max)} />
              </div>
              <div className="scroll-soft mt-4 max-h-56 overflow-auto rounded-2xl border border-ink/5 bg-paper/70">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-paper text-[11px] uppercase tracking-wider text-stone">
                    <tr><th className="px-3 py-2">Invite</th><th className="px-3 py-2">Creator</th><th className="hidden px-3 py-2 sm:table-cell">Niche</th><th className="px-3 py-2 text-right">Offer → max</th></tr>
                  </thead>
                  <tbody>
                    {preview.invitations.map((i) => {
                      const c = preview.creators.find((x) => x.creator_id === i.creator_id);
                      return (
                        <tr key={i.invite_id} className="border-t border-ink/5">
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-moss">{i.invite_id}</td>
                          <td className="px-3 py-2">{c?.name}</td>
                          <td className="hidden px-3 py-2 text-stone sm:table-cell">{c?.niche}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{inr(c?.standard_fee)} <span className="text-stone">→ {inr(c?.max_fee)}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {warnings.length > 0 && <IssueList issues={warnings} tone="warn" />}
              <MailNote mode={preview.mail} count={preview.invitations.length} placeholders={preview.placeholders || []} />
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button className="leaf-btn" onClick={launch} disabled={!!busy}>
                  {busy === "launching" ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : "✦"}
                  {busy === "launching" ? `Sending ${preview.invitations.length} invitations…` : `Launch outreach to ${preview.invitations.length} creators`}
                </button>
                <span className="text-xs text-stone">Reports to {preview.managerEmails.join(", ")}</span>
              </div>
            </>
          ) : (
            <>
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-rose px-4 py-3 text-sm text-clay">
                <span className="text-lg">✋</span>
                <div><b>Nothing was sent to any creator.</b> {errors.length} problem{errors.length === 1 ? "" : "s"} to fix first.</div>
              </div>
              <IssueList issues={errors} tone="error" />
              {warnings.length > 0 && <IssueList issues={warnings} tone="warn" />}
              <div className="mt-4 rounded-2xl bg-mint/70 px-4 py-3 text-sm text-forest">
                {busy ? "Notifying the manager…" : rejected ? (rejected.managers.length ? <>📨 The manager was emailed this list at <b>{rejected.managers.join(", ")}</b>.</> : <>No valid manager email in the file, so this list is shown here only.</>) : null}
              </div>
            </>
          )}
        </div>
      )}
      {error && <div className="mt-3 rounded-xl bg-rose px-3 py-2 text-sm text-clay">{error}</div>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-mint/80 to-paper px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-stone">{label}</div>
      <div className="font-display text-xl tabular-nums text-forest">{value}</div>
    </div>
  );
}

function IssueList({ issues, tone }: { issues: Issue[]; tone: "error" | "warn" }) {
  return (
    <ul className="mt-3 space-y-2">
      {issues.map((i, k) => (
        <li key={k} className={`fade-up flex gap-3 rounded-xl border px-3 py-2 text-sm ${tone === "error" ? "border-clay/25 bg-paper" : "border-gold/30 bg-honey/60"}`} style={{ animationDelay: `${k * 50}ms` }}>
          <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${tone === "error" ? "bg-clay" : "bg-gold"}`} />
          <div><span className="font-semibold text-ink">{i.where}</span> <span className="text-ink/75">— {i.message}</span></div>
        </li>
      ))}
    </ul>
  );
}
