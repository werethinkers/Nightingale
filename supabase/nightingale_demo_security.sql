-- Access rules, sharing and admin functions for the demo schema, matching the live (public) schema.
-- Touches nightingale_demo only.

-- 1. Row security on every demo table. Tables with no policy below are closed to the app's keys.
do $$
declare t text;
begin
  for t in select c.relname from pg_class c
           where c.relnamespace = 'nightingale_demo'::regnamespace and c.relkind = 'r' loop
    execute format('alter table nightingale_demo.%I enable row level security', t);
    execute format('revoke truncate, references, trigger on nightingale_demo.%I from anon, authenticated', t);
  end loop;
end $$;

-- 2. Helper functions the rules use
create or replace function nightingale_demo.ng_is_admin() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from nightingale_demo.ng_admins where user_id = (select auth.uid()));
$$;

create or replace function nightingale_demo.ng_is_firm_member(f uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from nightingale_demo.ng_firms where id = f and owner_id = auth.uid())
      or exists (select 1 from nightingale_demo.ng_firm_members where firm_id = f and user_id = auth.uid() and status = 'active');
$$;

-- 3. Access rules
create policy ng_admins_self_read on nightingale_demo.ng_admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy ng_approvals_read on nightingale_demo.ng_approvals for select to authenticated
  using (exists (select 1 from nightingale_demo.ng_projects p where p.id = ng_approvals.project_id
    and (p.user_id = (select auth.uid()) or (p.firm_id is not null and nightingale_demo.ng_is_firm_member(p.firm_id)))));

create policy ng_catalogue_read on nightingale_demo.ng_catalogue_products for select to anon, authenticated using (true);
create policy ng_materials_read on nightingale_demo.ng_materials for select to anon, authenticated using (true);
create policy ng_rate_cards_read on nightingale_demo.ng_rate_cards for select to anon, authenticated using (true);

create policy ng_revisions_rw on nightingale_demo.ng_drawing_revisions for all to authenticated
  using (exists (select 1 from nightingale_demo.ng_projects p where p.id = ng_drawing_revisions.project_id
    and (p.user_id = (select auth.uid()) or (p.firm_id is not null and nightingale_demo.ng_is_firm_member(p.firm_id)))))
  with check (exists (select 1 from nightingale_demo.ng_projects p where p.id = ng_drawing_revisions.project_id
    and (p.user_id = (select auth.uid()) or (p.firm_id is not null and nightingale_demo.ng_is_firm_member(p.firm_id)))));

create policy ng_members_owner on nightingale_demo.ng_firm_members for all to authenticated
  using (exists (select 1 from nightingale_demo.ng_firms f where f.id = ng_firm_members.firm_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from nightingale_demo.ng_firms f where f.id = ng_firm_members.firm_id and f.owner_id = (select auth.uid())));
create policy ng_members_read on nightingale_demo.ng_firm_members for select to authenticated
  using (nightingale_demo.ng_is_firm_member(firm_id));

create policy ng_firms_rw on nightingale_demo.ng_firms for all to authenticated
  using (owner_id = (select auth.uid()) or nightingale_demo.ng_is_firm_member(id))
  with check (owner_id = (select auth.uid()));

create policy ng_payments_own_read on nightingale_demo.ng_payments for select to authenticated using (user_id = (select auth.uid()));
create policy ng_subs_own on nightingale_demo.ng_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy ng_usage_own on nightingale_demo.ng_usage_events for select to authenticated using (user_id = (select auth.uid()));

create policy ng_profiles_self on nightingale_demo.ng_profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()) and plan = 'free');

create policy "ng_projects firm select" on nightingale_demo.ng_projects for select to authenticated
  using (firm_id is not null and nightingale_demo.ng_is_firm_member(firm_id));
create policy "ng_projects firm update" on nightingale_demo.ng_projects for update to authenticated
  using (firm_id is not null and nightingale_demo.ng_is_firm_member(firm_id))
  with check (firm_id is not null and nightingale_demo.ng_is_firm_member(firm_id));
create policy "ng_projects owner delete" on nightingale_demo.ng_projects for delete to authenticated using (user_id = (select auth.uid()));
create policy "ng_projects owner insert" on nightingale_demo.ng_projects for insert to authenticated with check (user_id = (select auth.uid()));
create policy "ng_projects owner select" on nightingale_demo.ng_projects for select to authenticated using (user_id = (select auth.uid()));
create policy "ng_projects owner update" on nightingale_demo.ng_projects for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy ng_samples_own on nightingale_demo.ng_sample_requests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 4. Sharing. Anyone with a link can write comments, so keep the live length limits.
alter table nightingale_demo.ng_share_comments
  add constraint ng_share_comments_author_name_check check (char_length(author_name) between 1 and 60),
  add constraint ng_share_comments_body_check check (char_length(body) between 1 and 1000),
  add constraint ng_share_comments_element_id_check check (element_id is null or char_length(element_id) <= 80),
  add constraint ng_share_comments_token_fkey foreign key (token) references nightingale_demo.ng_shares(token) on delete cascade;

create or replace function nightingale_demo.ng_create_share(p_name text, p_plan jsonb) returns text
language plpgsql security definer set search_path to '' as $$
declare t text;
begin
  if p_name is null or char_length(p_name) not between 1 and 120 then raise exception 'invalid name'; end if;
  if p_plan is null or octet_length(p_plan::text) > 1500000 then raise exception 'plan too large'; end if;
  t := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  insert into nightingale_demo.ng_shares(token, name, plan) values (t, p_name, p_plan);
  return t;
end $$;

create or replace function nightingale_demo.ng_get_share(p_token text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('token', s.token, 'name', s.name, 'plan', s.plan, 'created_at', s.created_at, 'expires_at', s.expires_at,
    'approved_at', s.approved_at,
    'approval', (select jsonb_build_object('client_name', a.client_name, 'sha', a.plan_sha256, 'rev', a.rev, 'at', a.approved_at)
                 from nightingale_demo.ng_approvals a where a.share_token = s.token order by a.approved_at desc limit 1))
  from nightingale_demo.ng_shares s where s.token = p_token and s.expires_at > now();
$$;

create or replace function nightingale_demo.ng_list_comments(p_token text) returns setof nightingale_demo.ng_share_comments
language sql stable security definer set search_path to '' as $$
  select c.* from nightingale_demo.ng_share_comments c
  join nightingale_demo.ng_shares s on s.token = c.token and s.expires_at > now()
  where c.token = p_token order by c.created_at;
$$;

create or replace function nightingale_demo.ng_add_comment(p_token text, p_author text, p_body text, p_element text default null)
returns nightingale_demo.ng_share_comments
language plpgsql security definer set search_path to '' as $$
declare r nightingale_demo.ng_share_comments;
begin
  if not exists (select 1 from nightingale_demo.ng_shares where token = p_token and expires_at > now()) then raise exception 'share not found'; end if;
  insert into nightingale_demo.ng_share_comments(token, author_name, body, element_id)
  values (p_token, trim(p_author), trim(p_body), p_element) returning * into r;
  return r;
end $$;

create or replace function nightingale_demo.ng_resolve_comment(p_token text, p_id uuid) returns void
language sql security definer set search_path to '' as $$
  update nightingale_demo.ng_share_comments c set resolved = true where c.id = p_id and c.token = p_token
    and exists (select 1 from nightingale_demo.ng_shares s where s.token = p_token and s.created_by = auth.uid());
$$;

create or replace function nightingale_demo.ng_approve_share(p_token text, p_name text, p_sha text) returns timestamptz
language plpgsql security definer set search_path to '' as $$
declare t timestamptz := now(); pid uuid;
begin
  if length(coalesce(trim(p_name),'')) < 2 then raise exception 'name required'; end if;
  if p_sha is null or p_sha !~ '^[0-9a-f]{64}$' then raise exception 'bad hash'; end if;
  update nightingale_demo.ng_shares set approved_at = t where token = p_token and approved_at is null and (expires_at is null or expires_at > now());
  if not found then raise exception 'share not found, expired or already approved'; end if;
  select case when plan->>'projectId' ~ '^[0-9a-f-]{36}$' then (plan->>'projectId')::uuid end into pid from nightingale_demo.ng_shares where token = p_token;
  if pid is not null and not exists (select 1 from nightingale_demo.ng_projects where id = pid) then pid := null; end if;
  insert into nightingale_demo.ng_approvals (share_token, project_id, rev, client_name, plan_sha256, approved_at)
    select p_token, pid, coalesce(plan->>'revision','A'), left(trim(p_name), 80), p_sha, t from nightingale_demo.ng_shares where token = p_token;
  if pid is not null then update nightingale_demo.ng_projects set status = 'approved' where id = pid; end if;
  return t;
end $$;

-- 5. Invites, referrals and admin
create or replace function nightingale_demo.ng_accept_invites() returns integer
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  update nightingale_demo.ng_firm_members set user_id = auth.uid(), status = 'active'
   where status = 'invited' and lower(email) = lower(coalesce(auth.jwt()->>'email','')) and auth.uid() is not null;
  get diagnostics n = row_count;
  if n > 0 then
    update nightingale_demo.ng_profiles set firm_id = (select firm_id from nightingale_demo.ng_firm_members where user_id = auth.uid() and status = 'active' limit 1) where id = auth.uid();
  end if;
  return n;
end $$;

create or replace function nightingale_demo.ng_log_referral(p_code text, p_kind text) returns void
language sql security definer set search_path to '' as $$
  insert into nightingale_demo.ng_referral_events (code, kind) select left(p_code, 16), p_kind where p_kind in ('share','visit');
$$;

create or replace function nightingale_demo.ng_admin_overview() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare uids uuid[];
begin
  if not nightingale_demo.ng_is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  select array_agg(distinct x) into uids from (
    select id as x from nightingale_demo.ng_profiles union select user_id from nightingale_demo.ng_projects
    union select user_id from nightingale_demo.ng_payments union select owner_id from nightingale_demo.ng_firms
    union select created_by from nightingale_demo.ng_shares where created_by is not null) s;
  return jsonb_build_object(
    'stats', jsonb_build_object(
      'users', coalesce(array_length(uids, 1), 0),
      'projects', (select count(*) from nightingale_demo.ng_projects),
      'shares', (select count(*) from nightingale_demo.ng_shares),
      'approvals', (select count(*) from nightingale_demo.ng_approvals),
      'firms', (select count(*) from nightingale_demo.ng_firms),
      'paid_users', (select count(*) from nightingale_demo.ng_profiles where plan <> 'free' and (plan_expires_at is null or plan_expires_at > now())),
      'revenue_inr', (select coalesce(sum(inr_amount), 0) from nightingale_demo.ng_payments where status = 'paid'),
      'revenue_30d_inr', (select coalesce(sum(inr_amount), 0) from nightingale_demo.ng_payments where status = 'paid' and paid_at > now() - interval '30 days'),
      'samples', (select count(*) from nightingale_demo.ng_sample_requests),
      'referrals', (select count(*) from nightingale_demo.ng_referral_events)),
    'users', (select coalesce(jsonb_agg(u order by u.created_at desc), '[]'::jsonb) from (
      select au.id, au.email, coalesce(p.name, au.raw_user_meta_data->>'full_name') as name,
        au.raw_app_meta_data->>'provider' as provider, au.created_at, au.last_sign_in_at,
        coalesce(p.plan, 'free') as plan, p.plan_expires_at,
        (select count(*) from nightingale_demo.ng_projects x where x.user_id = au.id) as projects,
        (select coalesce(sum(inr_amount), 0) from nightingale_demo.ng_payments y where y.user_id = au.id and y.status = 'paid') as paid_inr
      from auth.users au left join nightingale_demo.ng_profiles p on p.id = au.id where au.id = any(uids)) u),
    'payments', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select pm.*, au.email from nightingale_demo.ng_payments pm left join auth.users au on au.id = pm.user_id order by pm.created_at desc limit 500) x),
    'projects', (select coalesce(jsonb_agg(x order by x.updated_at desc), '[]'::jsonb) from (
      select pr.id, pr.name, pr.status, pr.revision, pr.city, pr.client_name, pr.updated_at, pr.created_at, au.email,
        jsonb_array_length(coalesce(pr.plan->'rooms', '[]'::jsonb)) as rooms
      from nightingale_demo.ng_projects pr left join auth.users au on au.id = pr.user_id order by pr.updated_at desc limit 500) x),
    'shares', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select s.token, s.name, s.created_at, s.expires_at, s.approved_at, au.email,
        (select count(*) from nightingale_demo.ng_share_comments c where c.token = s.token) as comments
      from nightingale_demo.ng_shares s left join auth.users au on au.id = s.created_by order by s.created_at desc limit 500) x),
    'firms', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select f.id, f.name, f.seats, f.city, f.created_at, au.email as owner,
        (select count(*) from nightingale_demo.ng_firm_members m where m.firm_id = f.id and m.status <> 'removed') as members
      from nightingale_demo.ng_firms f left join auth.users au on au.id = f.owner_id) x),
    'samples', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select id, name, phone, pincode, status, material_ids, created_at from nightingale_demo.ng_sample_requests order by created_at desc limit 500) x),
    'subscriptions', (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
      select sb.plan, sb.cycle, sb.status, sb.current_end, sb.created_at, au.email
      from nightingale_demo.ng_subscriptions sb left join auth.users au on au.id = sb.user_id order by sb.created_at desc limit 500) x)
  );
end $$;

-- 6. Who may call what: signed-in users everything, visitors only what a share link or referral needs
revoke execute on all functions in schema nightingale_demo from public, anon, authenticated;
grant execute on all functions in schema nightingale_demo to authenticated, service_role;
grant execute on function
  nightingale_demo.ng_create_share(text, jsonb), nightingale_demo.ng_get_share(text), nightingale_demo.ng_list_comments(text),
  nightingale_demo.ng_add_comment(text, text, text, text), nightingale_demo.ng_approve_share(text, text, text),
  nightingale_demo.ng_log_referral(text, text) to anon;

notify pgrst, 'reload schema';
