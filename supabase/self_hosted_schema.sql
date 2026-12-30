-- Database for the self-hosted demo (arqzen.astutebridge.in): tables, limits, access rules and functions,
-- matching the live schema. Run once on an empty self-hosted Supabase. Never run it on the cloud project.

do $$ begin
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname = 'ng_projects') then
    raise exception 'ng_ tables already exist here; stopping';
  end if;
end $$;

create table public.ng_firms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  seats int not null default 5,
  margin_rate numeric not null default 0.25,
  city text not null default 'Mumbai',
  created_at timestamptz not null default now()
);
create table public.ng_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  plan text not null default 'free' check (plan in ('free','pro','firm')),
  plan_expires_at timestamptz,
  firm_id uuid references public.ng_firms(id) on delete set null,
  referral_code text unique default substr(md5(random()::text),1,8),
  referred_by text,
  created_at timestamptz not null default now()
);
create table public.ng_firm_members (
  firm_id uuid not null references public.ng_firms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'designer' check (role in ('owner','admin','designer','viewer')),
  status text not null default 'invited' check (status in ('invited','active')),
  invited_at timestamptz not null default now(),
  primary key (firm_id, email)
);
create table public.ng_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  plan jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  firm_id uuid references public.ng_firms(id) on delete set null,
  status text not null default 'in-progress',
  city text,
  revision text not null default 'A',
  client_name text
);
create table public.ng_shares (
  token text primary key,
  name text not null,
  plan jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  approved_at timestamptz
);
create table public.ng_share_comments (
  id uuid primary key default gen_random_uuid(),
  token text not null,
  author_name text not null,
  body text not null,
  element_id text,
  created_at timestamptz not null default now(),
  resolved boolean not null default false
);
create table public.ng_approvals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.ng_projects(id) on delete cascade,
  share_token text,
  rev text not null,
  client_name text not null,
  approved_at timestamptz not null default now(),
  plan_sha256 text not null,
  ip_hash text
);
create table public.ng_drawing_revisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.ng_projects(id) on delete cascade,
  rev text not null,
  note text,
  plan jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, rev)
);
create table public.ng_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  api_key_hash text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.ng_catalogue_products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.ng_brands(id) on delete cascade,
  code text not null,
  kind text not null,
  name text not null,
  width_mm int not null,
  depth_mm int not null,
  height_mm int not null,
  price_inr int not null,
  lead_days int not null default 21,
  params jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  unique (brand_id, code)
);
create table public.ng_materials (
  id text primary key,
  category text not null,
  name text not null,
  hex text not null,
  price_low numeric not null,
  price_high numeric not null,
  tags text[] not null default '{}'
);
create table public.ng_rate_cards (
  city text primary key,
  labour jsonb not null,
  material_factor numeric not null,
  updated date not null default current_date,
  source text not null default 'Nightingale indicative rate card'
);
create table public.ng_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tier text not null check (tier in ('pro','firm')),
  cycle text not null check (cycle in ('monthly','yearly')),
  inr_amount int not null check (inr_amount > 0),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status text not null default 'created' check (status in ('created','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table public.ng_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('pro','firm')),
  cycle text not null check (cycle in ('monthly','yearly')),
  razorpay_subscription_id text unique,
  status text not null default 'created',
  extra_seats int not null default 0,
  current_end timestamptz,
  created_at timestamptz not null default now()
);
create table public.ng_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.ng_referral_events (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  kind text not null check (kind in ('share','visit','signup','upgrade')),
  created_at timestamptz not null default now()
);
create table public.ng_sample_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  project_id uuid references public.ng_projects(id) on delete set null,
  material_ids text[] not null,
  name text not null,
  phone text not null,
  address text not null,
  pincode text not null,
  status text not null default 'requested',
  created_at timestamptz not null default now()
);
create table public.ng_usage_events (
  id bigint generated by default as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
-- one row per AI design call; only the ng-design-ai function reads or writes it
create table public.ng_ai_calls (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null,
  project_id text,
  task text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  thinking_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  attempts integer not null default 1,
  latency_ms integer,
  ok boolean not null default true,
  finish_reason text
);
create index ng_ai_calls_user_day on public.ng_ai_calls (user_id, created_at);

-- Table permissions. Row security below decides which rows each person gets.
grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
revoke all on public.ng_ai_calls from anon, authenticated;

-- 1. Row security on every table. Tables with no policy below are closed to the app's keys.
do $$
declare t text;
begin
  for t in select c.relname from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- 2. Helper functions the rules use
create or replace function public.ng_is_admin() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.ng_admins where user_id = (select auth.uid()));
$$;

create or replace function public.ng_is_firm_member(f uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.ng_firms where id = f and owner_id = auth.uid())
      or exists (select 1 from public.ng_firm_members where firm_id = f and user_id = auth.uid() and status = 'active');
$$;

-- 3. Access rules
create policy ng_admins_self_read on public.ng_admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy ng_approvals_read on public.ng_approvals for select to authenticated
  using (exists (select 1 from public.ng_projects p where p.id = ng_approvals.project_id
    and (p.user_id = (select auth.uid()) or (p.firm_id is not null and public.ng_is_firm_member(p.firm_id)))));

create policy ng_catalogue_read on public.ng_catalogue_products for select to anon, authenticated using (true);
create policy ng_materials_read on public.ng_materials for select to anon, authenticated using (true);
create policy ng_rate_cards_read on public.ng_rate_cards for select to anon, authenticated using (true);

create policy ng_revisions_rw on public.ng_drawing_revisions for all to authenticated
  using (exists (select 1 from public.ng_projects p where p.id = ng_drawing_revisions.project_id
    and (p.user_id = (select auth.uid()) or (p.firm_id is not null and public.ng_is_firm_member(p.firm_id)))))
  with check (exists (select 1 from public.ng_projects p where p.id = ng_drawing_revisions.project_id
    and (p.user_id = (select auth.uid()) or (p.firm_id is not null and public.ng_is_firm_member(p.firm_id)))));

create policy ng_members_owner on public.ng_firm_members for all to authenticated
  using (exists (select 1 from public.ng_firms f where f.id = ng_firm_members.firm_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.ng_firms f where f.id = ng_firm_members.firm_id and f.owner_id = (select auth.uid())));
create policy ng_members_read on public.ng_firm_members for select to authenticated
  using (public.ng_is_firm_member(firm_id));

create policy ng_firms_rw on public.ng_firms for all to authenticated
  using (owner_id = (select auth.uid()) or public.ng_is_firm_member(id))
  with check (owner_id = (select auth.uid()));

create policy ng_payments_own_read on public.ng_payments for select to authenticated using (user_id = (select auth.uid()));
create policy ng_subs_own on public.ng_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy ng_usage_own on public.ng_usage_events for select to authenticated using (user_id = (select auth.uid()));

create policy ng_profiles_self on public.ng_profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()) and plan = 'free');

create policy "ng_projects firm select" on public.ng_projects for select to authenticated
  using (firm_id is not null and public.ng_is_firm_member(firm_id));
create policy "ng_projects firm update" on public.ng_projects for update to authenticated
  using (firm_id is not null and public.ng_is_firm_member(firm_id))
  with check (firm_id is not null and public.ng_is_firm_member(firm_id));
create policy "ng_projects owner delete" on public.ng_projects for delete to authenticated using (user_id = (select auth.uid()));
create policy "ng_projects owner insert" on public.ng_projects for insert to authenticated with check (user_id = (select auth.uid()));
create policy "ng_projects owner select" on public.ng_projects for select to authenticated using (user_id = (select auth.uid()));
create policy "ng_projects owner update" on public.ng_projects for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy ng_samples_own on public.ng_sample_requests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 4. Sharing. Anyone with a link can write comments, so keep the live length limits.
alter table public.ng_share_comments
  add constraint ng_share_comments_author_name_check check (char_length(author_name) between 1 and 60),
  add constraint ng_share_comments_body_check check (char_length(body) between 1 and 1000),
  add constraint ng_share_comments_element_id_check check (element_id is null or char_length(element_id) <= 80),
  add constraint ng_share_comments_token_fkey foreign key (token) references public.ng_shares(token) on delete cascade;

create or replace function public.ng_create_share(p_name text, p_plan jsonb) returns text
language plpgsql security definer set search_path to '' as $$
declare t text;
begin
  if p_name is null or char_length(p_name) not between 1 and 120 then raise exception 'invalid name'; end if;
  if p_plan is null or octet_length(p_plan::text) > 1500000 then raise exception 'plan too large'; end if;
  t := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  insert into public.ng_shares(token, name, plan) values (t, p_name, p_plan);
  return t;
end $$;

create or replace function public.ng_get_share(p_token text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('token', s.token, 'name', s.name, 'plan', s.plan, 'created_at', s.created_at, 'expires_at', s.expires_at,
    'approved_at', s.approved_at,
    'approval', (select jsonb_build_object('client_name', a.client_name, 'sha', a.plan_sha256, 'rev', a.rev, 'at', a.approved_at)
                 from public.ng_approvals a where a.share_token = s.token order by a.approved_at desc limit 1))
  from public.ng_shares s where s.token = p_token and s.expires_at > now();
$$;

create or replace function public.ng_list_comments(p_token text) returns setof public.ng_share_comments
language sql stable security definer set search_path to '' as $$
  select c.* from public.ng_share_comments c
  join public.ng_shares s on s.token = c.token and s.expires_at > now()
  where c.token = p_token order by c.created_at;
$$;

create or replace function public.ng_add_comment(p_token text, p_author text, p_body text, p_element text default null)
returns public.ng_share_comments
language plpgsql security definer set search_path to '' as $$
declare r public.ng_share_comments;
begin
  if not exists (select 1 from public.ng_shares where token = p_token and expires_at > now()) then raise exception 'share not found'; end if;
  insert into public.ng_share_comments(token, author_name, body, element_id)
  values (p_token, trim(p_author), trim(p_body), p_element) returning * into r;
  return r;
end $$;

create or replace function public.ng_resolve_comment(p_token text, p_id uuid) returns void
language sql security definer set search_path to '' as $$
  update public.ng_share_comments c set resolved = true where c.id = p_id and c.token = p_token
    and exists (select 1 from public.ng_shares s where s.token = p_token and s.created_by = auth.uid());
$$;

create or replace function public.ng_approve_share(p_token text, p_name text, p_sha text) returns timestamptz
language plpgsql security definer set search_path to '' as $$
declare t timestamptz := now(); pid uuid;
begin
  if length(coalesce(trim(p_name),'')) < 2 then raise exception 'name required'; end if;
  if p_sha is null or p_sha !~ '^[0-9a-f]{64}$' then raise exception 'bad hash'; end if;
  update public.ng_shares set approved_at = t where token = p_token and approved_at is null and (expires_at is null or expires_at > now());
  if not found then raise exception 'share not found, expired or already approved'; end if;
  select case when plan->>'projectId' ~ '^[0-9a-f-]{36}$' then (plan->>'projectId')::uuid end into pid from public.ng_shares where token = p_token;
  if pid is not null and not exists (select 1 from public.ng_projects where id = pid) then pid := null; end if;
  insert into public.ng_approvals (share_token, project_id, rev, client_name, plan_sha256, approved_at)
    select p_token, pid, coalesce(plan->>'revision','A'), left(trim(p_name), 80), p_sha, t from public.ng_shares where token = p_token;
  if pid is not null then update public.ng_projects set status = 'approved' where id = pid; end if;
  return t;
end $$;

-- 5. Invites, referrals and admin
create or replace function public.ng_accept_invites() returns integer
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  update public.ng_firm_members set user_id = auth.uid(), status = 'active'
   where status = 'invited' and lower(email) = lower(coalesce(auth.jwt()->>'email','')) and auth.uid() is not null;
  get diagnostics n = row_count;
  if n > 0 then
    update public.ng_profiles set firm_id = (select firm_id from public.ng_firm_members where user_id = auth.uid() and status = 'active' limit 1) where id = auth.uid();
  end if;
  return n;
end $$;

create or replace function public.ng_log_referral(p_code text, p_kind text) returns void
language sql security definer set search_path to '' as $$
  insert into public.ng_referral_events (code, kind) select left(p_code, 16), p_kind where p_kind in ('share','visit');
$$;

create or replace function public.ng_admin_overview() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare uids uuid[];
begin
  if not public.ng_is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  select array_agg(distinct x) into uids from (
    select id as x from public.ng_profiles union select user_id from public.ng_projects
    union select user_id from public.ng_payments union select owner_id from public.ng_firms
    union select created_by from public.ng_shares where created_by is not null) s;
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'users', coalesce(array_length(uids, 1), 0),
      'projects', (select count(*) from public.ng_projects),
      'shares', (select count(*) from public.ng_shares),
      'approvals', (select count(*) from public.ng_approvals),
      'firms', (select count(*) from public.ng_firms),
      'paid_users', (select count(*) from public.ng_profiles where plan <> 'free' and (plan_expires_at is null or plan_expires_at > now())),
      'revenue_inr', (select coalesce(sum(inr_amount), 0) from public.ng_payments where status = 'paid'),
      'revenue_30d_inr', (select coalesce(sum(inr_amount), 0) from public.ng_payments where status = 'paid' and paid_at > now() - interval '30 days'),
      'samples', (select count(*) from public.ng_sample_requests),
      'referrals', (select count(*) from public.ng_referral_events)),
    'users', (select coalesce(jsonb_agg(u order by u.created_at desc), '[]'::jsonb) from (
      select au.id, au.email, coalesce(p.name, au.raw_user_meta_data->>'full_name') as name,
        au.raw_app_meta_data->>'provider' as provider, au.created_at, au.last_sign_in_at,
        coalesce(p.plan, 'free') as plan, p.plan_expires_at,
        (select count(*) from public.ng_projects x where x.user_id = au.id) as projects,
        (select coalesce(sum(inr_amount), 0) from public.ng_payments y where y.user_id = au.id and y.status = 'paid') as paid_inr
      from auth.users au left join public.ng_profiles p on p.id = au.id where au.id = any(uids)) u),
    'payments', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select pm.*, au.email from public.ng_payments pm left join auth.users au on au.id = pm.user_id order by pm.created_at desc limit 500) x),
    'projects', (select coalesce(jsonb_agg(x order by x.updated_at desc), '[]'::jsonb) from (
      select pr.id, pr.name, pr.status, pr.revision, pr.city, pr.client_name, pr.updated_at, pr.created_at, au.email,
        jsonb_array_length(coalesce(pr.plan->'rooms', '[]'::jsonb)) as rooms
      from public.ng_projects pr left join auth.users au on au.id = pr.user_id order by pr.updated_at desc limit 500) x),
    'shares', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select s.token, s.name, s.created_at, s.expires_at, s.approved_at, au.email,
        (select count(*) from public.ng_share_comments c where c.token = s.token) as comments
      from public.ng_shares s left join auth.users au on au.id = s.created_by order by s.created_at desc limit 500) x),
    'firms', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select f.id, f.name, f.seats, f.city, f.created_at, au.email as owner,
        (select count(*) from public.ng_firm_members m where m.firm_id = f.id and m.status <> 'removed') as members
      from public.ng_firms f left join auth.users au on au.id = f.owner_id) x),
    'samples', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select id, name, phone, pincode, status, material_ids, created_at from public.ng_sample_requests order by created_at desc limit 500) x),
    'subscriptions', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select sb.plan, sb.cycle, sb.status, sb.current_end, sb.created_at, au.email
      from public.ng_subscriptions sb left join auth.users au on au.id = sb.user_id order by sb.created_at desc limit 500) x)
  );
end $$;

-- 6. Who may call what: signed-in users everything, visitors only what a share link or referral needs
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function
  public.ng_create_share(text, jsonb), public.ng_get_share(text), public.ng_list_comments(text),
  public.ng_add_comment(text, text, text, text), public.ng_approve_share(text, text, text),
  public.ng_log_referral(text, text) to anon;

notify pgrst, 'reload schema';
