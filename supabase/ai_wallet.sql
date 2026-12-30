-- AI costs and wallets. Every AI call is priced here from its tokens, and the person's wallet pays cost + margin.
-- Browsers can only read their own balance and statement. Only the app server (with its ledger secret) can record
-- AI use, and only the payment function (service role) can add money.
-- Accounts that never pay go in ng_free_accounts, added on the server and not in this file.
create table if not exists public.ng_ai_settings (id boolean primary key default true check (id), usd_inr numeric(10,4) not null check (usd_inr > 0), margin_pct numeric(6,2) not null check (margin_pct >= 0), ledger_hash text, updated_at timestamptz not null default now());
insert into public.ng_ai_settings (usd_inr, margin_pct) values (93.68, 200) on conflict do nothing;
create table if not exists public.ng_free_accounts (email text primary key check (email = lower(email)));

-- US dollars per million tokens, from each provider's price page. A price applies from its start date.
create table if not exists public.ng_ai_prices (model text not null, valid_from date not null, input_usd numeric not null, cached_usd numeric not null, output_usd numeric not null, image_usd numeric not null default 0, primary key (model, valid_from));
insert into public.ng_ai_prices values
  ('gemini-3.8-flash', '2026-01-01', 0.75, 0.075, 3.75, 0), ('gemini-3.8-flash', '2027-01-01', 1.50, 0.15, 7.50, 0),
  ('gemini-nano-banana-3', '2026-01-01', 1.50, 1.50, 7.50, 30),
  ('gpt-6.1-terra', '2026-01-01', 1.00, 0.05, 5.00, 0), ('gpt-6-luna', '2026-01-01', 0.10, 0.01, 0.50, 0),
  ('claude-opus-5-6', '2026-01-01', 4.00, 0.20, 20.00, 0), ('claude-opus-5-5', '2026-01-01', 4.00, 0.20, 20.00, 0),
  ('claude-opus-5', '2026-01-01', 5.00, 0.50, 25.00, 0), ('claude-opus-4-8', '2026-01-01', 5.00, 0.50, 25.00, 0),
  ('claude-haiku-5-5', '2026-01-01', 0.10, 0.10, 0.50, 0)
on conflict do nothing;

create table if not exists public.ng_wallets (user_id uuid primary key references auth.users(id) on delete cascade, balance_inr numeric(14,2) not null default 0, updated_at timestamptz not null default now());
create table if not exists public.ng_ai_requests (
  id uuid primary key, user_id uuid references auth.users(id) on delete set null, design_id uuid, design_name text, kind text not null,
  hold_inr numeric(14,2) not null default 0, free boolean not null, status text not null default 'open' check (status in ('open', 'done', 'failed')),
  cost_inr numeric(14,4) not null default 0, charged_inr numeric(14,2) not null default 0, margin_pct numeric(6,2) not null, usd_inr numeric(10,4) not null,
  created_at timestamptz not null default now(), ended_at timestamptz);
create index if not exists ng_ai_requests_design on public.ng_ai_requests (user_id, design_id, created_at);
create table if not exists public.ng_ai_usage (
  id bigint generated always as identity primary key, request_id uuid not null references public.ng_ai_requests(id) on delete cascade,
  provider text not null, model text not null, ok boolean not null, input_tokens integer not null, cached_tokens integer not null, output_tokens integer not null, image_tokens integer not null,
  cost_usd numeric(14,8) not null, cost_inr numeric(14,4) not null, priced boolean not null, ms integer, created_at timestamptz not null default now());
create index if not exists ng_ai_usage_request on public.ng_ai_usage (request_id);
create table if not exists public.ng_topups (
  id bigint generated always as identity primary key, user_id uuid references auth.users(id) on delete set null, inr_amount integer not null check (inr_amount between 100 and 10000),
  razorpay_order_id text not null unique, razorpay_payment_id text unique, status text not null default 'created' check (status in ('created', 'paid')), created_at timestamptz not null default now(), paid_at timestamptz);
create index if not exists ng_topups_user on public.ng_topups (user_id, created_at desc);
create table if not exists public.ng_wallet_entries (
  id bigint generated always as identity primary key, user_id uuid references auth.users(id) on delete set null, amount_inr numeric(14,2) not null, balance_inr numeric(14,2) not null,
  label text not null, request_id uuid unique references public.ng_ai_requests(id), topup_id bigint unique references public.ng_topups(id), created_at timestamptz not null default now());
create index if not exists ng_wallet_entries_user on public.ng_wallet_entries (user_id, id desc);

do $$ declare t text; begin
  foreach t in array array['ng_ai_settings','ng_free_accounts','ng_ai_prices','ng_wallets','ng_ai_requests','ng_ai_usage','ng_topups','ng_wallet_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
  end loop; end $$;
drop policy if exists "own statement" on public.ng_wallet_entries;
create policy "own statement" on public.ng_wallet_entries for select to authenticated using (user_id = (select auth.uid()));
grant select on public.ng_wallet_entries to authenticated;

-- only a confirmed email counts, so nobody gets free use by typing someone else's address
create or replace function public.ng_is_free(p_user uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u join public.ng_free_accounts f on f.email = lower(u.email) where u.id = p_user and u.email_confirmed_at is not null) $$;
create or replace function public.ng_ledger_ok(p_secret text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select ledger_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex') from public.ng_ai_settings), false) $$;

create or replace function public.ng_my_wallet() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('balance', coalesce((select balance_inr from public.ng_wallets where user_id = auth.uid()), 0), 'free', public.ng_is_free(auth.uid())) $$;

-- Before the AI is called: checks the wallet can cover it, and sets that much aside so two requests can't spend the same money.
create or replace function public.ng_ai_begin(p_secret text, p_request uuid, p_user uuid, p_kind text, p_design uuid, p_name text, p_hold_usd numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.ng_ai_settings; fr boolean; bal numeric; held numeric; need numeric;
begin
  if not public.ng_ledger_ok(p_secret) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.ng_ai_settings; fr := public.ng_is_free(p_user); need := round(greatest(p_hold_usd, 0) * s.usd_inr * (1 + s.margin_pct / 100), 2);
  insert into public.ng_wallets (user_id) values (p_user) on conflict do nothing;
  select balance_inr into bal from public.ng_wallets where user_id = p_user for update;
  if not fr then
    select coalesce(sum(hold_inr), 0) into held from public.ng_ai_requests where user_id = p_user and status = 'open' and created_at > now() - interval '10 minutes';
    if bal - held < need then return jsonb_build_object('ok', false, 'balance', bal, 'need', need); end if;
  end if;
  insert into public.ng_ai_requests (id, user_id, design_id, design_name, kind, hold_inr, free, margin_pct, usd_inr) values (p_request, p_user, p_design, left(p_name, 160), left(p_kind, 20), case when fr then 0 else need end, fr, s.margin_pct, s.usd_inr);
  return jsonb_build_object('ok', true, 'free', fr);
end $$;

-- After: records every call with its tokens and real cost, then charges cost + margin once. Nothing is charged if the person got nothing.
create or replace function public.ng_ai_end(p_secret text, p_request uuid, p_good boolean, p_name text, p_calls jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.ng_ai_requests; total numeric; pay numeric := 0; bal numeric;
begin
  if not public.ng_ledger_ok(p_secret) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into r from public.ng_ai_requests where id = p_request for update;
  if r.id is null or r.status <> 'open' then return jsonb_build_object('charged', coalesce(r.charged_inr, 0)); end if;
  insert into public.ng_ai_usage (request_id, provider, model, ok, input_tokens, cached_tokens, output_tokens, image_tokens, ms, cost_usd, cost_inr, priced)
    select r.id, left(c.provider, 40), left(c.model, 80), c.ok, c.input, c.cached, c.output, c.image, c.ms, u.usd, round(u.usd * r.usd_inr, 4), pr.model is not null
    from jsonb_to_recordset(p_calls) as c(provider text, model text, ok boolean, input int, cached int, output int, image int, ms int)
    left join lateral (select * from public.ng_ai_prices q where c.model = q.model or c.model like q.model || '-20%' order by q.valid_from > current_date, q.valid_from desc limit 1) pr on true
    cross join lateral (select coalesce(((greatest(c.input - c.cached, 0)) * pr.input_usd + c.cached * pr.cached_usd + c.output * pr.output_usd + c.image * pr.image_usd) / 1000000, 0) as usd) u;
  select coalesce(sum(cost_inr), 0) into total from public.ng_ai_usage where request_id = r.id;
  if p_good and not r.free and r.user_id is not null then pay := round(total * (1 + r.margin_pct / 100), 2); end if;
  update public.ng_ai_requests set status = case when p_good then 'done' else 'failed' end, design_name = coalesce(left(p_name, 160), design_name), cost_inr = total, charged_inr = pay, ended_at = now() where id = r.id;
  if pay > 0 then
    update public.ng_wallets set balance_inr = balance_inr - pay, updated_at = now() where user_id = r.user_id returning balance_inr into bal;
    insert into public.ng_wallet_entries (user_id, amount_inr, balance_inr, label, request_id) values (r.user_id, -pay, bal,
      case r.kind when 'look' then 'Photo read' when 'fix' then 'Compared with photo' when 'picture' then 'Realistic picture' when 'voice' then 'Studio voice request' else 'Change to design' end || coalesce(': ' || coalesce(left(p_name, 160), r.design_name), ''), r.id);
  end if;
  return jsonb_build_object('charged', pay);
end $$;

-- Called by the payment function once Razorpay confirms the money. A payment can only be added once.
create or replace function public.ng_topup_paid(p_order text, p_payment text) returns boolean language plpgsql security definer set search_path = '' as $$
declare t public.ng_topups; bal numeric;
begin
  update public.ng_topups set status = 'paid', razorpay_payment_id = p_payment, paid_at = now() where razorpay_order_id = p_order and status = 'created' returning * into t;
  if t.id is null or t.user_id is null then return false; end if;
  insert into public.ng_wallets (user_id, balance_inr) values (t.user_id, t.inr_amount) on conflict (user_id) do update set balance_inr = public.ng_wallets.balance_inr + excluded.balance_inr, updated_at = now() returning balance_inr into bal;
  insert into public.ng_wallet_entries (user_id, amount_inr, balance_inr, label, topup_id) values (t.user_id, t.inr_amount, bal, 'Money added', t.id);
  return true;
end $$;

-- Admin: every design with who made it, what the AI cost and what was charged.
create or replace function public.ng_admin_ai() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ng_is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'settings', (select jsonb_build_object('usd_inr', usd_inr, 'margin_pct', margin_pct) from public.ng_ai_settings),
    'totals', (select jsonb_build_object('cost_inr', coalesce(sum(cost_inr), 0), 'charged_inr', coalesce(sum(charged_inr), 0), 'free_cost_inr', coalesce(sum(cost_inr) filter (where free), 0),
        'tokens', (select coalesce(sum(input_tokens::bigint + output_tokens + image_tokens), 0) from public.ng_ai_usage), 'calls', (select count(*) from public.ng_ai_usage), 'unpriced', (select count(*) from public.ng_ai_usage where not priced),
        'topups_inr', (select coalesce(sum(inr_amount), 0) from public.ng_topups where status = 'paid'), 'wallets_inr', (select coalesce(sum(balance_inr), 0) from public.ng_wallets)) from public.ng_ai_requests),
    'designs', (select coalesce(jsonb_agg(x order by x.last_at desc), '[]'::jsonb) from (
      select coalesce(d.user_id, a.user_id) as user_id, coalesce(d.id, a.design_id) as design_id, au.email, coalesce(d.name, a.name) as name, (d.id is null) as unsaved,
        coalesce(d.created_at, a.first_at) as created_at, greatest(d.updated_at, a.last_at) as last_at, coalesce(a.calls, 0) as calls, coalesce(a.tokens, 0) as tokens, coalesce(a.apis, '') as apis,
        coalesce(a.cost, 0) as cost_inr, coalesce(a.charged, 0) as charged_inr, public.ng_is_free(coalesce(d.user_id, a.user_id)) as free
      from public.ng_maker_designs d full join (
        select r.user_id, r.design_id, (array_agg(r.design_name order by r.created_at desc) filter (where r.design_name is not null))[1] as name, min(r.created_at) as first_at, max(r.created_at) as last_at, sum(r.cost_inr) as cost, sum(r.charged_inr) as charged, sum(u.calls) as calls, sum(u.tokens) as tokens,
          (select string_agg(distinct g.provider, ', ') from public.ng_ai_usage g join public.ng_ai_requests h on h.id = g.request_id where h.user_id is not distinct from r.user_id and h.design_id is not distinct from r.design_id) as apis
        from public.ng_ai_requests r left join lateral (select count(*) as calls, sum(input_tokens + output_tokens + image_tokens) as tokens from public.ng_ai_usage where request_id = r.id) u on true group by r.user_id, r.design_id) a
        on a.user_id = d.user_id and a.design_id = d.id
      left join auth.users au on au.id = coalesce(d.user_id, a.user_id) order by greatest(d.updated_at, a.last_at) desc limit 500) x));
end $$;
create or replace function public.ng_admin_ai_calls(p_user uuid, p_design uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ng_is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'free', r.free, 'created_at', r.created_at, 'cost_inr', r.cost_inr, 'charged_inr', r.charged_inr, 'margin_pct', r.margin_pct, 'usd_inr', r.usd_inr,
      'calls', (select coalesce(jsonb_agg(to_jsonb(u) - 'request_id' order by u.id), '[]'::jsonb) from public.ng_ai_usage u where u.request_id = r.id)) order by r.created_at desc), '[]'::jsonb)
    from (select * from public.ng_ai_requests where user_id is not distinct from p_user and design_id is not distinct from p_design order by created_at desc limit 300) r);
end $$;

revoke all on function public.ng_is_free(uuid), public.ng_ledger_ok(text), public.ng_my_wallet(), public.ng_ai_begin(text, uuid, uuid, text, uuid, text, numeric), public.ng_ai_end(text, uuid, boolean, text, jsonb), public.ng_topup_paid(text, text), public.ng_admin_ai(), public.ng_admin_ai_calls(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ng_my_wallet(), public.ng_admin_ai(), public.ng_admin_ai_calls(uuid, uuid) to authenticated;
-- these two refuse anyone without the server's ledger secret
grant execute on function public.ng_ai_begin(text, uuid, uuid, text, uuid, text, numeric), public.ng_ai_end(text, uuid, boolean, text, jsonb) to anon;
grant execute on function public.ng_topup_paid(text, text) to service_role;
notify pgrst, 'reload schema';
