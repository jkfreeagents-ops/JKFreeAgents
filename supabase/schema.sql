-- ============================================================================
-- JK Free Agents — Fantasy Football Waiver Auction
-- Database schema
--
-- Run this against a fresh Supabase Postgres project (SQL Editor, or via
-- `supabase db push` / psql). Idempotent: safe to re-run.
--
-- Auth model note: manager login is a custom name+PIN scheme (not Supabase
-- Auth / auth.users), because managers need a shared, low-friction login
-- without email verification flows. That means RLS policies here can't rely
-- on auth.uid(). Row Level Security is enabled on every table below as a
-- default-deny baseline; actual read/write policies will be layered in
-- feature-by-feature (most importantly: sealed bids must stay hidden from
-- other managers until resolution, and pin_hash must never be readable by
-- anon/public clients). Until policies are added, all access happens via
-- the service role key from server-side code (Vercel functions).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from pg_type where typname = 'bid_status') then
    create type bid_status as enum ('open', 'won', 'lost', 'cancelled');
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- seasons
-- ----------------------------------------------------------------------------

create table if not exists seasons (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  cap        numeric not null,
  active     boolean not null default false,
  created_at timestamptz not null default now()
);

-- Only one season can be active at a time.
create unique index if not exists seasons_one_active
  on seasons (active)
  where active;

-- ----------------------------------------------------------------------------
-- managers
-- ----------------------------------------------------------------------------

create table if not exists managers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  email      text not null unique,
  pin_hash   text not null,
  color      text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- rosters
-- Live roster state per season — one row per player currently held by a
-- manager. A trade updates manager_id in place; a drop deletes the row
-- entirely and records it in dropped_players instead, which is the source
-- of truth for players no longer on any roster.
-- ----------------------------------------------------------------------------

create table if not exists rosters (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references seasons(id) on delete cascade,
  manager_id     uuid not null references managers(id) on delete cascade,
  player_name    text not null,
  position       text,
  salary         numeric not null,
  kept_count     integer not null default 0,
  traded         boolean not null default false,
  -- For traded players: the manager who originally paid for the player.
  -- Cap hit stays with orig_owner_id per league rules; orig_salary preserves
  -- the pre-trade salary so a later drop by the new owner refunds correctly.
  orig_owner_id  uuid references managers(id) on delete set null,
  orig_salary    numeric
);

create index if not exists idx_rosters_season_manager
  on rosters (season_id, manager_id);

-- ----------------------------------------------------------------------------
-- caps
-- Remaining cap space per manager per season.
-- ----------------------------------------------------------------------------

create table if not exists caps (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references seasons(id) on delete cascade,
  manager_id uuid not null references managers(id) on delete cascade,
  amount     numeric not null default 0,
  unique (season_id, manager_id)
);

-- ----------------------------------------------------------------------------
-- dropped_players
-- Waiver pool. A player enters here when dropped; picked_up flips true once
-- a winning/consolation bid claims them.
-- ----------------------------------------------------------------------------

create table if not exists dropped_players (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references seasons(id) on delete cascade,
  player_name    text not null,
  position       text,
  orig_salary    numeric not null,
  orig_owner_id  uuid not null references managers(id) on delete cascade,
  dropped_by_id  uuid not null references managers(id) on delete cascade,
  dropped_at     timestamptz not null default now(),
  picked_up      boolean not null default false,
  -- The roster row this player was removed from, kept for audit trail.
  roster_id      uuid references rosters(id) on delete set null
);

create index if not exists idx_dropped_players_season_picked
  on dropped_players (season_id, picked_up);

-- ----------------------------------------------------------------------------
-- bids
-- Sealed blind bids submitted against the waiver pool.
-- ----------------------------------------------------------------------------

create table if not exists bids (
  id                 uuid primary key default gen_random_uuid(),
  season_id          uuid not null references seasons(id) on delete cascade,
  manager_id         uuid not null references managers(id) on delete cascade,
  player_name        text not null,
  position           text,
  amount             numeric not null,
  -- Original salary of the dropped player at bid time, used for refund math.
  orig_salary        numeric,
  dropped_player_id  uuid references dropped_players(id) on delete set null,
  submitted_at       timestamptz not null default now(),
  status             bid_status not null default 'open',
  -- Set (once, by resolveAuction) when a bid transitions to 'won'/'lost' —
  -- lets later tooling identify "everything from the most recent
  -- resolution" without a separate batch/run table. Null for open/cancelled.
  resolved_at        timestamptz,
  -- Only meaningful for status='lost': null (not yet decided), 'pending',
  -- 'claimed', or 'waived' — tracks the $2 consolation pickup per manager
  -- per resolution. Not DB-constrained; validated in application code,
  -- consistent with how the rest of this schema handles small enums.
  consolation_status text
);

create index if not exists idx_bids_season_status
  on bids (season_id, status);

create index if not exists idx_bids_manager
  on bids (manager_id);

create index if not exists idx_bids_dropped_player
  on bids (dropped_player_id);

-- ----------------------------------------------------------------------------
-- history
-- Append-only feed of league transactions (drops, trades, resolutions,
-- commissioner overrides, etc.) shown in the public transaction log.
-- ----------------------------------------------------------------------------

create table if not exists history (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references seasons(id) on delete cascade,
  manager_id  uuid references managers(id) on delete set null,
  type        text not null,
  description text not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_history_season
  on history (season_id, created_at desc);

-- ----------------------------------------------------------------------------
-- settings
-- Key/value store for commissioner PIN, resolution schedule, etc. Known
-- keys: 'commissioner_pin_hash' (bcrypt hash, string) — set via
-- scripts/set-commissioner-pin.js, read by api/auth/commissioner-login.js.
-- ----------------------------------------------------------------------------

create table if not exists settings (
  id    uuid primary key default gen_random_uuid(),
  key   text not null unique,
  value jsonb
);

-- ----------------------------------------------------------------------------
-- login_attempts
-- Server-side rate limiting for manager PIN login (api/auth/login.js).
-- One row per manager; failed_count resets to zero on a successful login;
-- locked_until is set once failed_count crosses the threshold and blocks
-- further attempts until it elapses.
-- ----------------------------------------------------------------------------

create table if not exists login_attempts (
  manager_id   uuid primary key references managers(id) on delete cascade,
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- commissioner_login_attempts
-- Same rate-limiting pattern as login_attempts, but for the single
-- commissioner PIN (api/auth/commissioner-login.js) rather than a manager.
-- Singleton row, always keyed 'commissioner'.
-- ----------------------------------------------------------------------------

create table if not exists commissioner_login_attempts (
  id           text primary key default 'commissioner' check (id = 'commissioner'),
  failed_count integer not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Row Level Security
--
-- service_role bypasses RLS entirely in Supabase, so all writes and any
-- sensitive reads (managers, bids, settings) happen through /api serverless
-- functions using the service role key — never the anon key. The browser
-- (anon/authenticated via the anon key) gets read-only access to exactly
-- the tables the public league view needs, and nothing else.
-- ----------------------------------------------------------------------------

alter table seasons                   enable row level security;
alter table managers                  enable row level security;
alter table rosters                   enable row level security;
alter table caps                      enable row level security;
alter table dropped_players           enable row level security;
alter table bids                      enable row level security;
alter table history                   enable row level security;
alter table settings                  enable row level security;
alter table login_attempts            enable row level security;
alter table commissioner_login_attempts enable row level security;

-- Explicit table privileges: only grant what the public view needs.
-- managers, bids, settings, and both login_attempts tables get no
-- anon/authenticated grants at all — combined with RLS enabled + zero
-- policies, that's a hard deny from the browser regardless of a given
-- project's default privileges.
revoke all on managers, bids, settings, login_attempts, commissioner_login_attempts
  from anon, authenticated;
grant select on seasons, rosters, caps, dropped_players, history to anon, authenticated;

create policy "public read seasons"
  on seasons for select to anon, authenticated using (true);

create policy "public read rosters"
  on rosters for select to anon, authenticated using (true);

create policy "public read caps"
  on caps for select to anon, authenticated using (true);

create policy "public read dropped_players"
  on dropped_players for select to anon, authenticated using (true);

create policy "public read history"
  on history for select to anon, authenticated using (true);

-- managers, bids, settings: no policies — fully locked to service_role.
-- bids especially must never be readable by anon/authenticated: sealed
-- blind bidding depends on managers being unable to see each other's bids.

-- ----------------------------------------------------------------------------
-- public_managers view
--
-- Safe, public-readable subset of managers (no email, no pin_hash) — used
-- by the login page's manager picker and to render manager names alongside
-- rosters/history on the public league view. Views run with the privileges
-- of their owner rather than the querying role, so this can read the
-- locked-down managers table underneath while only ever exposing these
-- three columns.
-- ----------------------------------------------------------------------------

create or replace view public_managers as
  select id, name, color from managers;

grant select on public_managers to anon, authenticated;

-- ----------------------------------------------------------------------------
-- public_active_bid_counts view
--
-- Exposes only a per-season count of distinct players with an open bid —
-- for the public league view's "N players under active auction" stat.
-- Never exposes bid amounts or manager identity; the underlying bids table
-- stays fully locked so sealed bidding can't be inferred from here.
-- ----------------------------------------------------------------------------

create or replace view public_active_bid_counts as
  select season_id, count(distinct player_name) as active_count
  from bids
  where status = 'open'
  group by season_id;

grant select on public_active_bid_counts to anon, authenticated;
