# Anchorline Capital: news-driven pilot

Autonomous US-stock trading system on an **Alpaca paper account** ($100,000, no real money), built for the MESA Term 2 end-term case. Test window 14–18 Dec 2026.

- **Live dashboard:** https://anchorline-pilot-delta.vercel.app (investment head: `/karthik` · families: `/family` (representative: `/family/ramaswamy`) · owner: `/owner` · trade records: `/trade/<id>` · `/how`)
- **System email (sends and reads):** `anchorline@untiabfla.resend.app`. Reports go to `squad_1@pg27.mesaschool.co`, and only that address can change the pilot's rules.

## Loop (Supabase pg_cron → `POST /api/tick` every minute)
1. **Inbox** (every 90 s): Resend received-mail API. Rule changes from Karthik become a new rules version (`al_rules`) and get a reply restating what was understood. Mail from other senders changes nothing.
2. **Evening report** at 09:00 ET (19:30 IST) every trading day, plus a final report after the pilot. Covers buys and sells with reasons and news links, earlier trades, open positions and their sell-by dates, rule changes, and cost. On a quiet day it says why nothing was traded.
3. **News scan** (every 4 min): SEC EDGAR 8-K live feed (with filing text), Alpaca/Benzinga news, PR Newswire.
4. **Entries** (09:35 ET → 20 min before close): Gemini analyst (strict, long-only) → 20-metric screening rubric from SEC XBRL 10-K data (`lib/rubric.ts`, US adaptation of the rubric docx) → risk checks → market order. Size ≈ 8% × trust × rubric × confidence, capped at 10% per stock with a 10% cash floor and no margin.
5. **Exits** (every minute): stop −4%, target +8%, trim above the cap, and a forced sale on the last allowed day (3 trading days, entry day counted) at 15:45 ET. Everything is closed at the end of the pilot.
6. **Learning:** after each close, the source's trust is set to (prior·4 + wins)/(4 + trades). Trust scales size, and below 0.30 a source cannot open trades.

## Stack
Next.js 16 on Vercel · Supabase (`al_` tables, gated `al_read`/`al_write` functions) · Gemini (flash-lite, low thinking; every call costed in `al_costs`) · Brevo (send) + Resend (receive) · Alpaca paper API (hard-coded paper endpoint).

Env: see `.env.example`. Manual run: `POST /api/tick?force=report|scan|entries|inbox` with header `x-cron-secret`.
