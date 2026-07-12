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

Deployed on Vercel. Set the same environment variables in the Vercel project settings (Production + Preview). `/api` routes deploy automatically as serverless functions.

**Vite is pinned to the 7.x line** (`^7.3.6`, plain Rollup/esbuild pipeline). Vite 8's default bundler (rolldown/oxc) was silently dropping most of the app from `vite build`'s output in this environment — the dev server rendered everything correctly, but the production bundle was missing entire pages, with no build error or warning. If you ever bump Vite past 8.0, rebuild and grep `dist/assets/*.js` for a string unique to a deep component (not just `npm run build` succeeding) before trusting it.

## Status

Manager PIN login, the commissioner dashboard (roster add/edit/delete, cap adjustment, trades, drops), sealed blind bid submission/cancellation, and auction resolution (highest bid wins, timestamp tiebreaker, dropper refunds, Resend result emails) are all in place. Remaining: keeper rollover between seasons and scheduled (Thursday 10am ET) auto-resolution — resolution today is commissioner-triggered only, via the dashboard's "Resolve Auction Now" button.

Note on the "$2 consolation pickup" rule: losing bidders are told by email that they're eligible, but nothing in the code enforces the $2 price or gates who can bid — a consolation pickup is just a normal bid submission on a still-available waiver player. Flag it if you want that enforced (e.g. a special bid type, or blocking non-eligible managers from claiming at that price).
