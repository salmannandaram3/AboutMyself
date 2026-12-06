-- Portfolio content storage
create table if not exists public.portfolio_content (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.portfolio_content enable row level security;

-- Anyone can read the portfolio content
drop policy if exists "Public read portfolio content" on public.portfolio_content;
create policy "Public read portfolio content"
  on public.portfolio_content for select
  using (true);

-- Only the owner account can write (restrict by owner email).
-- Also disable email signup in Supabase Auth settings so no one else can create an account.
drop policy if exists "Owner write portfolio content" on public.portfolio_content;
create policy "Owner write portfolio content"
  on public.portfolio_content for all
  to authenticated
  using (auth.jwt() ->> 'email' = 'salmannandaram2@gmail.com')
  with check (auth.jwt() ->> 'email' = 'salmannandaram2@gmail.com');

-- Seed the single row used by the app
insert into public.portfolio_content (id, data)
values ('main', '{}'::jsonb)
on conflict (id) do nothing;
