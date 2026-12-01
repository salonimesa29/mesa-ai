"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Campaign, Ev, Invitation, Message } from "@/lib/types";
import { PRESETS, SCRIPT } from "@/lib/demo";
import { Avatar, FeeMeter, SlaRing, STATUS, StatusChip, ago, inr } from "./ui";

type Snap = { campaign: Campaign; invitations: Invitation[]; messages: Message[]; events: Ev[]; now: string; timers: { reminderMin: number; closeMin: number; slaMin: number }; mail?: "live" | "sandbox" | "log" };

const COLUMNS = [
  { key: "play", title: "In play", hint: "Waiting on the creator" },
  { key: "CONFIRMED", title: "Confirmed", hint: "Clear yes to a fee" },
  { key: "ESCALATED", title: "Your call", hint: "Escalated to the manager" },
  { key: "DECLINED", title: "Declined", hint: "No, over max, unclear or opted out" },
  { key: "NO_RESPONSE", title: "No response", hint: "Silent after one reminder" },
];

export default function CampaignRoom({ id }: { id: string }) {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"activity" | "mailbox">("activity");
  const [busy, setBusy] = useState("");
  const [play, setPlay] = useState<{ step: number; label: string } | null>(null);
  const stopRef = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/campaign/${id}`, { cache: "no-store" });
    const d = await r.json();
    if (d.error) setErr(d.error);
    else setSnap(d);
    return d as Snap;
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 3500);
    return () => clearInterval(t);
  }, [load]);

  const act = async (label: string, url: string, body?: any) => {
    setBusy(label);
    try {
      await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
      await load();
    } finally {
      setBusy("");
    }
  };

  async function autoplay() {
    if (!snap) return;
    stopRef.current = false;
    const byInv = new Map(snap.invitations.map((i) => [i.invite_id, i]));
    for (let k = 0; k < SCRIPT.length; k++) {
      if (stopRef.current) break;
      const s = SCRIPT[k];
      setPlay({ step: k + 1, label: s.label });
      if ("ff" in s) {
        await fetch(`/api/campaign/${id}/fastforward`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minutes: s.ff }) });
      } else {
        const inv = byInv.get(s.invite);
        if (!inv) continue;
        await fetch(`/api/campaign/${id}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invitationId: inv.id, text: s.text }) });
      }
      await load();
      await new Promise((r) => setTimeout(r, 700));
    }
    setPlay(null);
  }

  if (err) return <div className="mx-auto max-w-3xl px-4 py-20 text-center"><div className="font-display text-3xl text-forest">Campaign not found</div><Link href="/" className="leaf-btn mt-6">Back home</Link></div>;
  if (!snap) return <Skeleton />;

  const { campaign: c, invitations: invs, messages, events, now } = snap;
  const minutes = (new Date(c.summary_sent_at || now).getTime() - new Date(c.created_at).getTime()) / 60000;
  const count = (s: string) => invs.filter((i) => (STATUS[i.status]?.col || "play") === s).length;
  const confirmed = invs.filter((i) => i.status === "CONFIRMED");
  const spend = confirmed.reduce((a, i) => a + Number(i.agreed_fee || 0), 0);
  const ceiling = confirmed.reduce((a, i) => a + Number(i.max_fee), 0);
  const stdOfConfirmed = confirmed.reduce((a, i) => a + Number(i.standard_fee), 0);
  const accounted = invs.length - count("play");
  // The scripted demo only ever runs on the demo roster: 12 invites, all to placeholder addresses.
  // On a real roster it would email real people, so the button never appears there.
  const isDemo = invs.length === 12 && invs.every((i, k) => i.invite_id === `INV-${String(k + 1).padStart(3, "0")}` && /@example\.com$/i.test(i.creator_email));
  const managerMail = messages.filter((m) => m.direction === "out" && ["escalation", "summary", "validation"].includes(m.kind));
  const selected = invs.find((i) => i.id === open) || null;

  if (c.status === "rejected") return <Rejected c={c} mail={managerMail} />;

  return (
    <main className="relative mx-auto max-w-7xl px-4 sm:px-8">
      <div className="glow-orb -left-20 top-0 h-64 w-64 bg-peach/80" />
      <div className="glow-orb right-0 top-40 h-72 w-72 bg-sage/70" style={{ animationDelay: "-8s" }} />

      {/* header */}
      <section className="card fade-up relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
        <SlaRing minutes={minutes} done={c.status === "complete"} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {c.status === "complete" ? <span className="chip bg-mint text-moss">✓ Summary sent</span> : <span className="chip bg-lavender text-[#5b55a8]"><span className="pulse-dot h-1.5 w-1.5 rounded-full bg-[#5b55a8]" /> Running</span>}
            {snap.mail === "live" ? <span className="chip bg-blush text-clay">✉ Live email</span> : <span className="chip bg-mist text-stone">✉ {snap.mail === "log" ? "Log only" : "Sandbox email"}</span>}
            <span className="text-xs text-stone">{c.file_name} · reports to {c.manager_emails.join(", ")}</span>
          </div>
          <h1 className="mt-1 truncate font-display text-3xl text-forest sm:text-4xl">{c.name}</h1>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-mist">
            {(["CONFIRMED", "ESCALATED", "DECLINED", "NO_RESPONSE"] as const).map((s) => (
              <div key={s} className={`${STATUS[s].dot} transition-all duration-700`} style={{ width: `${(count(s) / Math.max(1, invs.length)) * 100}%` }} title={STATUS[s].label} />
            ))}
          </div>
          <div className="mt-1.5 text-xs text-stone"><b className="text-forest">{accounted}</b> of {invs.length} accounted for{count("play") ? ` · ${count("play")} still in play` : " · nobody left to chase"}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:w-[380px]">
          <Kpi label="Confirmed" value={`${confirmed.length}`} sub={`of ${invs.length}`} />
          <Kpi label="Committed" value={inr(spend)} sub={stdOfConfirmed ? `${spend > stdOfConfirmed ? "+" : ""}${inr(spend - stdOfConfirmed)} vs std` : "—"} />
          <Kpi label="Under ceiling" value={inr(ceiling - spend)} sub="0 deals above max" good />
        </div>
      </section>

      {/* controls */}
      <section className="mt-4 flex flex-wrap items-center gap-2">
        {isDemo && c.status === "running" && (
          play ? (
            <button className="leaf-btn" onClick={() => (stopRef.current = true)}><span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" /> {play.step}/{SCRIPT.length} · {play.label} — stop</button>
          ) : (
            <button className="leaf-btn" onClick={autoplay}>▶ Play the creators</button>
          )
        )}
        <button className="ghost-btn" disabled={!!busy || c.status !== "running"} onClick={() => act("ff", `/api/campaign/${id}/fastforward`, { minutes: 30 })}>⏩ Skip 30 min</button>
        <button className="ghost-btn" disabled={!!busy || c.status !== "running"} onClick={() => act("tick", `/api/campaign/${id}/tick`)}>⏱ Run the clock</button>
        <button className="ghost-btn" disabled={!!busy} onClick={() => act("inbox", `/api/inbox`)}>📥 Check inbox</button>
        {busy && <span className="text-xs text-stone">working…</span>}
        <span className="ml-auto text-xs text-stone">Reminder after {snap.timers.reminderMin}′ silence · closed {snap.timers.closeMin}′ after · hard stop {snap.timers.slaMin}′{c.time_shift_min ? ` · demo clock +${c.time_shift_min}′` : ""}</span>
      </section>

      {c.status === "complete" && <SummaryBanner c={c} minutes={minutes} />}

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_340px]">
        {/* board */}
        <section className="scroll-soft -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          <div className="grid min-w-[1000px] grid-cols-5 gap-3">
            {COLUMNS.map((col) => {
              const list = invs.filter((i) => (STATUS[i.status]?.col || "play") === col.key);
              return (
                <div key={col.key} className="rounded-[20px] bg-paper/50 p-2.5 ring-1 ring-ink/5">
                  <div className="flex items-baseline justify-between px-1.5 pb-2 pt-1">
                    <div>
                      <div className="font-display text-lg text-forest">{col.title}</div>
                      <div className="text-[10px] text-stone">{col.hint}</div>
                    </div>
                    <span className="font-display text-2xl tabular-nums text-forest/40">{list.length}</span>
                  </div>
                  <div className="space-y-2.5">
                    {list.map((i) => <DealCard key={i.id} inv={i} now={now} onClick={() => setOpen(i.id)} msgs={messages.filter((m) => m.invitation_id === i.id).length} />)}
                    {!list.length && <div className="rounded-2xl border border-dashed border-ink/10 px-3 py-6 text-center text-xs text-stone/70">—</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* right rail */}
        <aside className="card flex max-h-[760px] flex-col overflow-hidden">
          <div className="flex gap-1 border-b border-ink/5 p-2">
            {(["activity", "mailbox"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-full px-3 py-1.5 text-sm font-semibold transition ${tab === t ? "bg-forest text-cream" : "text-forest/70 hover:bg-mint"}`}>
                {t === "activity" ? "Activity" : `Manager inbox${managerMail.length ? ` · ${managerMail.length}` : ""}`}
              </button>
            ))}
          </div>
          <div className="scroll-soft flex-1 overflow-y-auto p-3">
            {tab === "activity" ? <Activity events={events} invs={invs} now={now} onOpen={setOpen} /> : <Mailbox mail={managerMail} now={now} />}
          </div>
        </aside>
      </div>

      {selected && <Drawer inv={selected} messages={messages.filter((m) => m.invitation_id === selected.id)} events={events.filter((e) => e.invitation_id === selected.id)} now={now} onClose={() => setOpen(null)} onSent={load} campaignId={id} />}
    </main>
  );
}

function Kpi({ label, value, sub, good }: { label: string; value: string; sub: string; good?: boolean }) {
  return (
    <div className="rounded-2xl bg-gradient-to-br from-paper to-mint/60 px-3 py-2.5 ring-1 ring-ink/5">
      <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-stone">{label}</div>
      <div className="font-display text-lg leading-tight tabular-nums text-forest">{value}</div>
      <div className={`text-[10px] ${good ? "font-semibold text-moss" : "text-stone"}`}>{sub}</div>
    </div>
  );
}

function DealCard({ inv, now, onClick, msgs }: { inv: Invitation; now: string; onClick: () => void; msgs: number }) {
  const sub =
    inv.status === "INVITED" ? (inv.reminder_sent ? "Reminder sent" : "Invitation sent") :
    inv.status === "CLARIFYING" ? "Asked to clarify" :
    inv.status === "COUNTERED" ? (inv.max_offered ? `Final offer ${inr(inv.max_fee)}` : `Offered ${inr(inv.current_offer)} — awaiting yes`) :
    inv.status === "CONFIRMED" ? `Locked at ${inr(inv.agreed_fee)}` :
    inv.status === "ESCALATED" ? (inv.escalation_reason || "").split(" — ")[0].replace(/\.$/, "") :
    inv.outcome_note || "";
  return (
    <button onClick={onClick} className="fade-up group block w-full rounded-2xl bg-paper p-3 text-left shadow-[0_6px_18px_-14px_rgba(31,63,54,.6)] ring-1 ring-ink/5 transition hover:-translate-y-0.5 hover:ring-moss/30">
      <div className="flex items-center gap-2.5">
        <Avatar name={inv.creator_name} size={34} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink">{inv.creator_name}</div>
          <div className="flex items-center gap-1.5 text-[10px] text-stone"><span className="font-mono text-moss">{inv.invite_id}</span>·<span className="truncate">{inv.niche}</span></div>
        </div>
        {inv.status === "CONFIRMED" && <span className="text-lg">🌿</span>}
        {inv.status === "ESCALATED" && <span className="text-lg">⚑</span>}
        {inv.opted_out && <span title="Do not contact" className="text-sm">🔕</span>}
      </div>
      <div className="mt-2 line-clamp-2 text-[11px] leading-snug text-ink/70">{sub}</div>
      <FeeMeter std={Number(inv.standard_fee)} max={Number(inv.max_fee)} asked={inv.asked_fee ? Number(inv.asked_fee) : null} agreed={inv.agreed_fee ? Number(inv.agreed_fee) : null} offer={inv.current_offer ? Number(inv.current_offer) : null} />
      <div className="mt-2 flex items-center justify-between text-[10px] text-stone">
        <span>✉ {msgs}</span>
        <span>{ago(inv.updated_at, now)}</span>
      </div>
    </button>
  );
}

const EV_ICON: Record<string, string> = { email_sent: "✉", manager_email: "📨", reply_read: "👀", decision: "⚖", campaign_launched: "🚀", summary_sent: "🌿", time_skip: "⏩", late_reply: "↩", skipped_dnc: "🔕", roster_rejected: "✋" };

function evText(e: Ev, inv?: Invitation) {
  const who = inv ? `${inv.invite_id} ${inv.creator_name.split(" ")[0]}` : "";
  switch (e.type) {
    case "email_sent": return <><b>{who}</b> · sent {String(e.detail.kind).replace(/_/g, " ")}</>;
    case "manager_email": return <><b>Manager</b> · {e.detail.subject}</>;
    case "reply_read": return <><b>{who}</b> replied · <i className="text-ink/60">{e.detail.summary}</i> <span className="text-[10px] text-stone">({e.detail.source === "llm" ? "Gemini" : "rules"})</span></>;
    case "decision": return <><b>{who}</b> · {e.detail.rule}</>;
    case "campaign_launched": return <>Campaign launched · {e.detail.invitations} invitations</>;
    case "summary_sent": return <><b>Summary sent</b> after {e.detail.minutes} min</>;
    case "time_skip": return <>Demo clock +{e.detail.minutes} min</>;
    case "late_reply": return <><b>{who}</b> · {e.detail.rule}</>;
    case "skipped_dnc": return <><b>{who}</b> · {e.detail.rule}</>;
    default: return <>{e.type}</>;
  }
}

function Activity({ events, invs, now, onOpen }: { events: Ev[]; invs: Invitation[]; now: string; onOpen: (id: string) => void }) {
  const byId = new Map(invs.map((i) => [i.id, i]));
  return (
    <ol className="relative space-y-2.5 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-ink/10">
      {events.filter((e) => e.type !== "llm_call").slice(0, 120).map((e) => (
        <li key={e.id} className="relative flex gap-2.5 pl-0">
          <span className={`z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs ring-4 ring-paper ${e.type === "decision" ? "bg-mint" : e.type === "manager_email" ? "bg-honey" : "bg-mist"}`}>{EV_ICON[e.type] || "•"}</span>
          <button className="min-w-0 pt-0.5 text-left text-[12px] leading-snug text-ink/85 hover:text-forest" onClick={() => e.invitation_id && onOpen(e.invitation_id)}>
            {evText(e, e.invitation_id ? byId.get(e.invitation_id) : undefined)}
            <div className="text-[10px] text-stone">{ago(e.at, now)}</div>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Mailbox({ mail, now }: { mail: Message[]; now: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!mail.length) return <div className="px-3 py-10 text-center text-sm text-stone">Nothing for the manager yet.<br />She only hears about escalations — and the one summary.</div>;
  return (
    <div className="space-y-2">
      {[...mail].reverse().map((m) => (
        <button key={m.id} onClick={() => setOpen(open === m.id ? null : m.id)} className={`block w-full rounded-2xl p-3 text-left ring-1 transition ${m.kind === "summary" ? "bg-mint/70 ring-moss/20" : m.kind === "escalation" ? "bg-honey/70 ring-gold/30" : "bg-rose ring-clay/20"}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="truncate font-mono text-[12px] font-semibold text-ink">{m.subject}</div>
            <div className="shrink-0 text-[10px] text-stone">{ago(m.created_at, now)}</div>
          </div>
          <div className="text-[10px] text-stone">to {m.to_addr} · {m.delivered ? "delivered" : m.delivery_note}</div>
          {(open === m.id || m.kind === "summary") && <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-paper/80 p-2.5 font-mono text-[11px] leading-relaxed text-ink/85">{m.body}</pre>}
        </button>
      ))}
    </div>
  );
}

function SummaryBanner({ c, minutes }: { c: Campaign; minutes: number }) {
  return (
    <section className="fade-up relative mt-5 overflow-hidden rounded-[24px] bg-gradient-to-br from-forest to-moss p-6 text-cream shadow-xl">
      <div className="glow-orb -right-10 -top-10 h-48 w-48 bg-gold/60" />
      <div className="relative grid gap-5 md:grid-cols-[1fr_1.1fr] md:items-center">
        <div>
          <div className="chip bg-cream/15 text-cream">📨 Creator outreach summary · sent</div>
          <div className="mt-3 font-display text-3xl leading-tight">Every creator accounted for in {Math.round(minutes)} minutes.</div>
          <p className="mt-2 text-sm text-cream/75">One email to the manager — one line per invitation — exactly as the owner asked.</p>
        </div>
        <pre className="rounded-2xl bg-black/20 p-4 font-mono text-[12.5px] leading-relaxed text-cream ring-1 ring-cream/10">{c.summary_text}</pre>
      </div>
    </section>
  );
}

function Drawer({ inv, messages, events, now, onClose, onSent, campaignId }: { inv: Invitation; messages: Message[]; events: Ev[]; now: string; onClose: () => void; onSent: () => Promise<any>; campaignId: string }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [view, setView] = useState<"thread" | "trace">("thread");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, view]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const fill = (t: string) =>
    t.replace("{std120}", inr(Math.round((Number(inv.standard_fee) * 1.2) / 500) * 500).replace("₹", "₹"))
      .replace("{big}", inr(Math.round((Number(inv.max_fee) * 1.6) / 1000) * 1000))
      .replace("{max}", inr(Number(inv.max_fee)));

  async function send() {
    if (!text.trim()) return;
    setSending(true);
    await fetch(`/api/campaign/${campaignId}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invitationId: inv.id, text }) });
    setText("");
    await onSent();
    setSending(false);
  }

  const trace = [...events].reverse().filter((e) => ["decision", "reply_read", "late_reply", "skipped_dnc"].includes(e.type));

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-forest/25 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-xl flex-col bg-cream shadow-2xl" style={{ animation: "fadeUp .3s ease both" }}>
        <div className="flex items-center gap-3 border-b border-ink/5 bg-paper/80 p-4">
          <Avatar name={inv.creator_name} size={46} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><div className="truncate font-display text-xl text-forest">{inv.creator_name}</div><StatusChip s={inv.status} /></div>
            <div className="truncate text-xs text-stone"><span className="font-mono text-moss">{inv.invite_id}</span> · {inv.creator_email} · {inv.niche}</div>
          </div>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-xl text-stone hover:bg-mint">×</button>
        </div>
        <div className="grid grid-cols-3 gap-2 border-b border-ink/5 px-4 py-3 text-center text-[11px]">
          <div><div className="text-stone">Standard</div><div className="font-display text-base text-forest">{inr(inv.standard_fee)}</div></div>
          <div><div className="text-stone">Approved max</div><div className="font-display text-base text-clay">{inr(inv.max_fee)}</div></div>
          <div><div className="text-stone">{inv.status === "CONFIRMED" ? "Agreed" : "On the table"}</div><div className="font-display text-base text-moss">{inr(inv.status === "CONFIRMED" ? inv.agreed_fee : inv.max_offered ? inv.max_fee : inv.current_offer)}</div></div>
        </div>
        <div className="px-4 pt-3 text-xs text-ink/70"><b>{inv.campaign}</b> · {inv.deliverables} · post by {inv.post_deadline}</div>
        {inv.escalation_reason && <div className="mx-4 mt-2 rounded-xl bg-honey px-3 py-2 text-xs text-[#7a5410]">⚑ {inv.escalation_reason}</div>}
        <div className="mx-4 mt-3 flex gap-1 rounded-full bg-mist p-1 text-xs font-semibold">
          {(["thread", "trace"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`flex-1 rounded-full py-1.5 ${view === v ? "bg-paper text-forest shadow" : "text-stone"}`}>{v === "thread" ? `Email thread · ${messages.length}` : "Why it did that"}</button>)}
        </div>

        <div className="scroll-soft flex-1 space-y-3 overflow-y-auto p-4">
          {view === "thread" ? (
            messages.map((m) => (
              <div key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] shadow-sm ${m.direction === "out" ? "rounded-br-md bg-forest text-cream" : "rounded-bl-md bg-paper text-ink ring-1 ring-ink/5"}`}>
                  <div className={`mb-1 font-mono text-[10.5px] ${m.direction === "out" ? "text-cream/70" : "text-moss"}`}>{m.subject}</div>
                  <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>
                  <div className={`mt-1.5 text-[10px] ${m.direction === "out" ? "text-cream/55" : "text-stone"}`}>{m.direction === "out" ? `${m.kind.replace(/_/g, " ")} · ${m.delivered ? "✓ delivered" : m.delivery_note}` : `from creator · via ${m.delivery_note}`} · {ago(m.created_at, now)}</div>
                </div>
              </div>
            ))
          ) : (
            <ol className="space-y-2">
              {trace.map((e) => (
                <li key={e.id} className={`rounded-2xl p-3 text-[12.5px] ring-1 ${e.type === "decision" ? "bg-mint/60 ring-moss/15" : "bg-paper ring-ink/5"}`}>
                  {e.type === "reply_read" ? (
                    <>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone">Read by {e.detail.source === "llm" ? `Gemini (${e.detail.model})` : "rule reader"}</div>
                      <div className="mt-1">Intent <b>{e.detail.intent}</b>{e.detail.accepts_fee ? <> · yes to <b>{inr(e.detail.accepts_fee)}</b></> : null}{e.detail.asked_fee ? <> · asked <b>{inr(e.detail.asked_fee)}</b></> : null}{e.detail.extra_asks?.length ? <> · extra: <b>{e.detail.extra_asks.join(", ")}</b></> : null}{e.detail.pressure ? " · pressure tactics" : ""}</div>
                      <div className="text-ink/60">{e.detail.summary}</div>
                    </>
                  ) : (
                    <>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-moss">{e.actor === "clock" ? "Clock rule" : "Policy rule"} {e.detail.from ? `· ${e.detail.from} → ${e.detail.to}` : ""}</div>
                      <div className="mt-1 text-ink/85">{e.detail.rule}</div>
                    </>
                  )}
                  <div className="mt-1 text-[10px] text-stone">{ago(e.at, now)}</div>
                </li>
              ))}
              {!trace.length && <div className="py-8 text-center text-sm text-stone">No decisions yet — waiting for the creator.</div>}
            </ol>
          )}
          <div ref={end} />
        </div>

        <div className="border-t border-ink/5 bg-paper/90 p-3">
          {inv.opted_out ? (
            <div className="rounded-xl bg-mist px-3 py-2 text-center text-xs text-stone">🔕 {inv.creator_name.split(" ")[0]} asked not to be emailed. Glowleaf will never contact them again.</div>
          ) : (
            <>
              <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-stone">Reply as {inv.creator_name.split(" ")[0]} (creator simulator)</div>
              {!/@example\.com$/i.test(inv.creator_email) && <div className="mb-2 rounded-lg bg-blush/70 px-2.5 py-1.5 text-[11px] text-clay">Real address: the app's answer to this reply is emailed to {inv.creator_email}. Real email replies arrive here automatically.</div>}
              <div className="scroll-soft mb-2 flex gap-1.5 overflow-x-auto pb-1">
                {PRESETS.map((p) => <button key={p.label} onClick={() => setText(fill(p.text))} className="shrink-0 rounded-full bg-mint/70 px-2.5 py-1 text-[11px] font-semibold text-moss hover:bg-mint">{p.label}</button>)}
              </div>
              <div className="flex gap-2">
                <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey) && send()} rows={2} placeholder="Type the creator's reply in their own words…" className="flex-1 resize-none rounded-2xl border border-ink/10 bg-cream px-3 py-2 text-sm outline-none focus:border-moss" />
                <button className="leaf-btn self-end" disabled={sending || !text.trim()} onClick={send}>{sending ? "…" : "Send"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Rejected({ c, mail }: { c: Campaign; mail: Message[] }) {
  const errors = c.errors.filter((e) => e.level === "error");
  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-8">
      <div className="card fade-up p-6 sm:p-8">
        <span className="chip bg-rose text-clay">✋ Roster rejected</span>
        <h1 className="mt-3 font-display text-3xl text-forest">{c.file_name}</h1>
        <p className="mt-2 text-ink/70"><b>Nothing went out to creators.</b> The manager was told what's wrong{c.manager_emails.length ? ` at ${c.manager_emails.join(", ")}` : " (no valid manager email in the file, so only here)"}.</p>
        <ul className="mt-5 space-y-2">
          {errors.map((e, k) => <li key={k} className="flex gap-3 rounded-xl border border-clay/20 bg-paper px-3 py-2 text-sm"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-clay" /><div><b>{e.where}</b> — {e.message}</div></li>)}
        </ul>
        {mail.map((m) => <pre key={m.id} className="mt-5 whitespace-pre-wrap rounded-2xl bg-mist p-4 font-mono text-[12px] text-ink/80"><b>{m.subject}</b>{"\n\n"}{m.body}</pre>)}
        <Link href="/" className="leaf-btn mt-6">Upload a fixed roster</Link>
      </div>
    </main>
  );
}

function Skeleton() {
  return (
    <main className="mx-auto max-w-7xl px-4 sm:px-8">
      <div className="card h-36 animate-pulse" />
      <div className="mt-5 grid grid-cols-5 gap-3">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-80 animate-pulse rounded-[20px] bg-paper/60" />)}</div>
    </main>
  );
}
