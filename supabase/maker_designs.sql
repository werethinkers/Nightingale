-- Furniture designs made at /create. Each person sees, changes and deletes only their own.
create table if not exists public.ng_maker_designs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  template text not null check (char_length(template) between 1 and 40),
  params jsonb not null check (length(params::text) < 400000),
  order_info jsonb not null default '{}'::jsonb check (length(order_info::text) < 40000),
  photo jsonb check (length(photo::text) < 3000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ng_maker_designs_mine on public.ng_maker_designs (user_id, updated_at desc);

alter table public.ng_maker_designs enable row level security;
drop policy if exists "ng_maker_designs own select" on public.ng_maker_designs;
drop policy if exists "ng_maker_designs own insert" on public.ng_maker_designs;
drop policy if exists "ng_maker_designs own update" on public.ng_maker_designs;
drop policy if exists "ng_maker_designs own delete" on public.ng_maker_designs;
create policy "ng_maker_designs own select" on public.ng_maker_designs for select to authenticated using (user_id = (select auth.uid()));
create policy "ng_maker_designs own insert" on public.ng_maker_designs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "ng_maker_designs own update" on public.ng_maker_designs for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ng_maker_designs own delete" on public.ng_maker_designs for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.ng_maker_designs from anon, public, authenticated;
grant select, insert, update, delete on public.ng_maker_designs to authenticated, service_role;

create or replace function public.ng_maker_designs_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); new.user_id := old.user_id; new.created_at := old.created_at; return new; end $$;
revoke all on function public.ng_maker_designs_touch() from public, anon, authenticated;
drop trigger if exists ng_maker_designs_touch on public.ng_maker_designs;
create trigger ng_maker_designs_touch before update on public.ng_maker_designs for each row execute function public.ng_maker_designs_touch();
notify pgrst, 'reload schema';
