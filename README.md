# JK Free Agents

Fantasy football waiver auction app.

**Stack:** React (Vite) · Supabase (Postgres + auth) · Vercel (hosting + serverless functions) · Resend (email)

## Project structure

```
src/
  lib/supabaseClient.js   Browser Supabase client (anon key)
  pages/                  Route-level components
  components/             Shared UI components
api/                      Vercel serverless functions (service-role DB access, Resend emails, cron resolution)
supabase/schema.sql       Full Postgres schema — run in Supabase SQL editor
```

## Setup

1. Install dependencies:
   ```
   npm install
   ```
2. Create a Supabase project, then run [`supabase/schema.sql`](supabase/schema.sql) in the SQL editor.
3. Copy `.env.example` to `.env` and fill in:
   - `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` — from Supabase project settings → API
   - `SUPABASE_URL` — same URL, no `VITE_` prefix (read by `/api` functions, which run as plain Node and don't see Vite-prefixed vars)
   - `SUPABASE_SERVICE_ROLE_KEY` — same page (server-side only, used by `/api` functions)
   - `SESSION_SECRET` — random string used to sign manager session tokens; generate with `openssl rand -base64 32`
   - `RESEND_API_KEY` — from Resend dashboard
   - `RESEND_FROM_EMAIL` — must be on a domain verified in Resend (or `onboarding@resend.dev` for testing)
   - `CRON_SECRET` — random string; set it in Vercel project settings too, and Vercel automatically authenticates its own cron requests with it. Generate with `openssl rand -base64 32`
4. Seed your managers (see Scripts below), then run the dev server:
   ```
   npm run dev
   ```

Note: `npm run dev` only serves the Vite frontend. To exercise `/api` routes (login, and everything that follows) locally, use the [Vercel CLI](https://vercel.com/docs/cli)'s `vercel dev` instead, which serves both together.

## Scripts

- `npm run hash-pin -- 1234` — bcrypt-hash a single PIN, printed to stdout. Useful for spot-checking or hand-editing one manager's PIN in the SQL editor.
- `npm run seed-managers` — bulk create/update managers with hashed PINs in one shot. Copy [`scripts/managers.seed.example.js`](scripts/managers.seed.example.js) to `scripts/managers.seed.js` (gitignored — it holds real emails and plaintext PINs), fill in your managers, then run the script. Re-running it is safe; managers are upserted by name.
- `npm run set-commissioner-pin -- 1234` — sets (or rotates) the single commissioner PIN, stored hashed in `settings.commissioner_pin_hash`. Must be run at least once before commissioner login works.

## Deployment

Deployed on Vercel: [jkfreeagents.com](https://jkfreeagents.com) (`www.jkfreeagents.com` is canonical; the apex 308-redirects to it; `jk-free-agents.vercel.app` still works too). Set the same environment variables in the Vercel project settings (Production + Preview). `/api` routes deploy automatically as serverless functions.

Sending domain for Resend is `jkfreeagents.com`, verified via DNS (MX/TXT records) at the registrar — `RESEND_FROM_EMAIL` is `noreply@jkfreeagents.com`.

**Vite is pinned to the 7.x line** (`^7.3.6`, plain Rollup/esbuild pipeline). Vite 8's default bundler (rolldown/oxc) was silently dropping most of the app from `vite build`'s output in this environment — the dev server rendered everything correctly, but the production bundle was missing entire pages, with no build error or warning. If you ever bump Vite past 8.0, rebuild and grep `dist/assets/*.js` for a string unique to a deep component (not just `npm run build` succeeding) before trusting it.

**Scheduled resolution** ([`vercel.json`](vercel.json)) runs `api/cron/resolve.js` Thursdays at `0 15 * * 4` (15:00 UTC). Vercel Cron schedules are fixed UTC — there's no per-job timezone or DST awareness — so `15:00 UTC` is exactly 10am ET during EST (early November through early March, i.e. the bulk of a fantasy season including playoffs) but 11am ET during EDT (roughly mid-March to early November, i.e. early-season weeks). If that hour drift during EDT matters, update `vercel.json` to `0 14 * * 4` for that stretch and back to `0 15 * * 4` once DST ends, then redeploy. Vercel's Hobby plan also limits cron jobs to once/day and doesn't guarantee exact-minute timing.

## Status

Manager PIN login (with self-service PIN change at `/change-pin`); the commissioner dashboard — now organized as a sticky Weekly Checklist (misspelling check, open-bid review, one-click resolve, consolation processing, Yahoo-drop entry) above Auction/Teams & Caps/Season tabs — covering roster add/edit/delete/trade, cap adjustment, keeper rollover, typo'd-bid merging, resolution reversal, and $2 consolation tracking; sealed blind bid submission/cancellation; auction resolution (highest bid wins, timestamp tiebreaker, dropper refunds, Resend result emails naming the winner and total bid count per player), both commissioner-triggered and on the Thursday cron; and the public league view (rosters, cap balances, waiver pool, transaction history, active-auction count) are all in place. Deployed and live.

Notes on judgment calls made along the way:
- **"$2 consolation pickup"** is now tracked properly: `bids.consolation_status` (`pending`/`claimed`/`waived`) scoped to the most recent resolution batch via `bids.resolved_at`, set once per resolveAuction() run. The commissioner dashboard's Consolation tool is the only way to record a claim/waive; a consolation award is otherwise just a normal $2 roster add, not specially enforced.
- **Reverse Award** matches sibling bids by `(season_id, player_name, resolved_at)` — the same resolution batch — so reopening one mis-resolved player's bids never touches a different week's bids for a same-named player.
- **Keeper rollover**: players not selected as keepers are inserted into the *new* season's `dropped_players` (waiver pool) rather than discarded, so the new season starts with a browsable, biddable pool instead of an empty one. `kept_count` isn't explicitly "reset" anywhere — a returned-to-pool player simply has no roster row in the new season, so if a manager re-acquires and later keeps them, their keeper count starts fresh at 0 by construction.
- **Public active-auction count**: `public_active_bid_counts` (a Postgres view, see schema) exposes only `count(distinct player_name)` of open bids per season — never bid amounts or bidder identity. The underlying `bids` table stays fully locked to service-role.
