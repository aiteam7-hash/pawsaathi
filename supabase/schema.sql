-- PawSaathi database schema. Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Each table keeps readable columns for the Table Editor plus the full record in `data` (jsonb).
-- Row Level Security is ON with no policies: the browser (anon key) can read or write nothing.
-- Only the server, using the service-role key, can access these tables.

create table if not exists public.orgs (
  id text primary key,
  name text not null,
  status text not null default 'active',          -- pending | active | suspended | banned
  owner_email text,
  area text,
  is_demo boolean not null default false,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.incidents (
  id text primary key,
  code text unique not null,                        -- PS-1234, the case ID people see
  status text not null,
  created_at timestamptz not null,
  assigned_org_id text,
  reporter_email text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists incidents_created_idx on public.incidents (created_at desc);

create table if not exists public.org_accounts (
  id text primary key,
  email text unique not null,                       -- the organisation's Google email
  org_id text not null,
  code_version int not null default 1,              -- goes up each time the admin issues a new code
  code_issued_at timestamptz,
  has_sealed_code boolean not null default false,   -- code is hashed AND sealed with the admin vault key; never stored readable
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.blacklist (
  id text primary key,
  name text not null,
  email text,
  reason text,
  added_at timestamptz,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.legal_cases (
  id text primary key,
  ref text not null,                                -- LC-2026-001
  org_id text not null,
  title text,
  status text,                                      -- draft | ready | filed | closed
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id text primary key,
  at timestamptz not null,
  actor text,
  action text not null,
  target text,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists audit_at_idx on public.audit_log (at desc);

create table if not exists public.email_codes (
  id text primary key,
  email text not null,
  expires_at timestamptz,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (            -- one row: the admin vault (password hash + encrypted key)
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.orgs enable row level security;
alter table public.incidents enable row level security;
alter table public.org_accounts enable row level security;
alter table public.blacklist enable row level security;
alter table public.legal_cases enable row level security;
alter table public.audit_log enable row level security;
alter table public.email_codes enable row level security;
alter table public.settings enable row level security;

-- Photos (reports and organisation pictures). Public read so <img> tags work; only the server uploads.
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;

-- The server's service-role key needs explicit access (newer Supabase projects don't grant it automatically).
-- anon/authenticated get nothing: the browser never talks to these tables directly.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
revoke all on all tables in schema public from anon, authenticated;
