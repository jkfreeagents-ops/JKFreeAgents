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
-- Current roster entries per season. A row is a player currently (or
-- formerly, if replaced by a trade/drop) held by a manager.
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
  status             bid_status not null default 'open'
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
-- Key/value store for commissioner PIN, resolution schedule, etc.
-- ----------------------------------------------------------------------------

create table if not exists settings (
  id    uuid primary key default gen_random_uuid(),
  key   text not null unique,
  value jsonb
);

-- ----------------------------------------------------------------------------
-- Row Level Security — default deny. Policies added per-feature.
-- ----------------------------------------------------------------------------

alter table seasons          enable row level security;
alter table managers         enable row level security;
alter table rosters          enable row level security;
alter table caps             enable row level security;
alter table dropped_players  enable row level security;
alter table bids             enable row level security;
alter table history          enable row level security;
alter table settings         enable row level security;
