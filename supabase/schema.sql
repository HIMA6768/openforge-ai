-- OpenForge AI — Stage 7 Zero-Cost Supabase Free Tier Schema (RLS Enforced)
-- Paste into Supabase Dashboard -> SQL Editor -> Run

create table if not exists public.openforge_receipts (
  receipt_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  arena text not null,
  challenge_id text not null,
  challenge_title text not null,
  score integer not null check (score >= 0 and score <= 100),
  grade text not null,
  workspace_hash text not null,
  vault_key_id text not null,
  signature text not null,
  claim_json jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_openforge_receipts_user_created
  on public.openforge_receipts (user_id, created_at desc);

alter table public.openforge_receipts enable row level security;

drop policy if exists "Users read own receipts" on public.openforge_receipts;
create policy "Users read own receipts"
  on public.openforge_receipts
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own receipts" on public.openforge_receipts;
create policy "Users insert own receipts"
  on public.openforge_receipts
  for insert
  with check (auth.uid() = user_id);

create table if not exists public.openforge_telemetry_snapshots (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  event_count integer not null default 0,
  pass_rate integer not null default 100,
  top_weakness text,
  events_json jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_openforge_telemetry_user_updated
  on public.openforge_telemetry_snapshots (user_id, updated_at desc);

alter table public.openforge_telemetry_snapshots enable row level security;

drop policy if exists "Users read own telemetry snapshots" on public.openforge_telemetry_snapshots;
create policy "Users read own telemetry snapshots"
  on public.openforge_telemetry_snapshots
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users upsert own telemetry snapshots" on public.openforge_telemetry_snapshots;
create policy "Users upsert own telemetry snapshots"
  on public.openforge_telemetry_snapshots
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own telemetry snapshots" on public.openforge_telemetry_snapshots;
create policy "Users update own telemetry snapshots"
  on public.openforge_telemetry_snapshots
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant usage on schema public to authenticated;

grant select, insert on table public.openforge_receipts to authenticated;
grant select, insert, update on table public.openforge_telemetry_snapshots to authenticated;