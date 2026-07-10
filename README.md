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
4. Seed your managers (see Scripts below), then run the dev server:
   ```
   npm run dev
   ```

Note: `npm run dev` only serves the Vite frontend. To exercise `/api` routes (login, and everything that follows) locally, use the [Vercel CLI](https://vercel.com/docs/cli)'s `vercel dev` instead, which serves both together.

## Scripts

- `npm run hash-pin -- 1234` — bcrypt-hash a single PIN, printed to stdout. Useful for spot-checking or hand-editing one manager's PIN in the SQL editor.
- `npm run seed-managers` — bulk create/update managers with hashed PINs in one shot. Copy [`scripts/managers.seed.example.js`](scripts/managers.seed.example.js) to `scripts/managers.seed.js` (gitignored — it holds real emails and plaintext PINs), fill in your managers, then run the script. Re-running it is safe; managers are upserted by name.

## Deployment

Deployed on Vercel. Set the same environment variables in the Vercel project settings (Production + Preview). `/api` routes deploy automatically as serverless functions.

## Status

Manager PIN login is in place (bcrypt + signed session tokens + rate limiting after repeated failed attempts). Remaining business logic (blind bidding, auction resolution, keeper rollover, etc.) is being built out feature by feature.
