-- Portfolio content storage
create table if not exists public.portfolio_content (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.portfolio_content enable row level security;

-- Anyone can read the portfolio content
create policy "Public read portfolio content"
  on public.portfolio_content for select
  using (true);

-- Only authenticated users (the owner) can write
create policy "Owner write portfolio content"
  on public.portfolio_content for all
  to authenticated
  using (true)
  with check (true);

-- Seed the single row used by the app
insert into public.portfolio_content (id, data)
values ('main', '{}'::jsonb)
on conflict (id) do nothing;
