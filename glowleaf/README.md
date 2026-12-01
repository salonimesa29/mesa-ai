# Glowleaf Creator Desk

MESA Term 2 mid-term build. Glowleaf Skincare's brand manager uploads a creator roster and hears back **once**: every invitation confirmed, declined, silent or escalated, inside two hours, and no deal above the approved fee.

## How it works

1. **Upload**: the Excel roster (`Creators` + `Invitations` sheets) is validated first. If a sheet is missing, an invitation names a creator who isn't listed, a creator has no email, or an invitation has no manager email, the file is rejected, the manager is emailed the list of problems, and nothing goes to creators.
2. **Invite**: each creator gets one email offering the standard fee. Every subject starts with the invite ID, e.g. `[INV-001] …`.
3. **Read**: Gemini reads each reply and pulls out facts only: intent, the fee they said yes to, the fee they asked for, any extra asks. A fee only counts if that number is actually in the reply. If Gemini is down, a rule-based reader takes over.
4. **Decide**: `lib/policy.ts` is a pure rule engine, and the model never sets a fee.
   - Clear yes → **CONFIRMED** at that fee.
   - Asks for more, up to the max → we agree to that fee, then wait for a clear yes.
   - Asks above the max → one counter at the max (pressure about audience or other offers is ignored). Still above the max → polite no, **DECLINED**.
   - Exclusivity or ad-usage rights not in the brief → neither yes nor no. **ESCALATED**, and the manager gets `ESCALATION [INV-xxx]`.
   - Unclear → ask once. Still unclear → treated as a no.
   - "Stop emailing me" → **DECLINED**, never contacted again (this carries over to future campaigns).
5. **Chase**: Supabase `pg_cron` hits `/api/cron` every minute. That call reads new replies from the inbox (IMAP), sends one reminder after 30 min of silence, and marks **NO_RESPONSE** 30 min later. A hard stop at 110 min keeps the summary inside two hours.
6. **Report**: once every invitation is settled, the manager gets one `Creator outreach summary` email:

```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

## Stack

Next.js 16 + Tailwind v4 · Supabase (Postgres, `gl_` tables, gated `gl_read`/`gl_write` functions, `pg_cron` + `pg_net`) · Gemini · Brevo (send) + Resend inbound (replies) · Vercel.

**Email (live):** invitations, reminders, escalations and the summary go to the real addresses in the uploaded roster. They are sent through **Brevo** from the manager's verified address (`MAIL_PROVIDER=brevo`, `BREVO_SENDER`), so no domain is needed. Reply-To is `gl-<campaign>-<inv>@<id>.resend.app`: creators' replies land on **Resend's** receiving address, Resend calls `/api/resend/inbound` (Svix-signed), and the app fetches the reply and routes it to its thread (by that address, or by `[INV-xxx]` + sender). Placeholder addresses (`@example.com`, `.test`) are skipped. `MAIL_MODE=sandbox` sends everything to one test inbox instead.

## Run locally

```
npm install
cp .env.example .env.local   # fill in
npm run samples              # regenerates public/*.xlsx
npm test                     # rule-engine + validation checks
npm run dev                  # http://localhost:3020
```

In the campaign room, **Play the creators** runs a scripted demo that covers every rule. Each card's drawer has a creator simulator, so you can type replies yourself, plus a "Why it did that" trace for each decision.
