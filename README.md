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
   - `SUPABASE_SERVICE_ROLE_KEY` — same page (server-side only, used by `/api` functions)
   - `RESEND_API_KEY` — from Resend dashboard
4. Run the dev server:
   ```
   npm run dev
   ```

## Deployment

Deployed on Vercel. Set the same environment variables in the Vercel project settings (Production + Preview). `/api` routes deploy automatically as serverless functions.

## Status

Scaffold stage — schema and project structure are in place. Business logic (blind bidding, auction resolution, keeper rollover, etc.) is being built out feature by feature.
