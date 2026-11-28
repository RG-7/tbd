-- Run this entire file in the Supabase SQL editor before using cloud sync.
create table if not exists public.entries (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 240),
  kind text not null check (kind in ('work', 'purchase')),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  due text,
  amount text,
  note text
);

alter table public.entries enable row level security;
drop policy if exists "Users can view their own entries" on public.entries;
drop policy if exists "Users can add their own entries" on public.entries;
drop policy if exists "Users can update their own entries" on public.entries;
drop policy if exists "Users can delete their own entries" on public.entries;

create policy "Users can view their own entries" on public.entries
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Users can add their own entries" on public.entries
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Users can update their own entries" on public.entries
  for update to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "Users can delete their own entries" on public.entries
  for delete to authenticated using ((select auth.uid()) = owner_id);

create index if not exists entries_owner_created_idx on public.entries (owner_id, created_at desc);
grant select, insert, update, delete on public.entries to authenticated;
