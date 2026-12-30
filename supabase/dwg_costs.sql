-- DWG files are made by AutoCAD in Autodesk's cloud, which charges by time. Adds seconds beside tokens in the cost ledger,
-- so a DWG is recorded and charged (cost + margin) exactly like an AI request. Run after ai_wallet.sql. Safe to run again.
alter table public.ng_ai_prices add column if not exists second_usd numeric not null default 0;
alter table public.ng_ai_usage add column if not exists seconds integer not null default 0;
-- Autodesk Platform Services, AutoCAD Automation: $3.00 for 12 processing minutes
insert into public.ng_ai_prices (model, valid_from, input_usd, cached_usd, output_usd, image_usd, second_usd) values ('autocad-automation', '2026-01-01', 0, 0, 0, 0, 3.00 / 720) on conflict do nothing;

create or replace function public.ng_ai_end(p_secret text, p_request uuid, p_good boolean, p_name text, p_calls jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.ng_ai_requests; total numeric; pay numeric := 0; bal numeric;
begin
  if not public.ng_ledger_ok(p_secret) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into r from public.ng_ai_requests where id = p_request for update;
  if r.id is null or r.status <> 'open' then return jsonb_build_object('charged', coalesce(r.charged_inr, 0)); end if;
  insert into public.ng_ai_usage (request_id, provider, model, ok, input_tokens, cached_tokens, output_tokens, image_tokens, seconds, ms, cost_usd, cost_inr, priced)
    select r.id, left(c.provider, 40), left(c.model, 80), c.ok, c.input, c.cached, c.output, c.image, coalesce(c.seconds, 0), c.ms, u.usd, round(u.usd * r.usd_inr, 4), pr.model is not null
    from jsonb_to_recordset(p_calls) as c(provider text, model text, ok boolean, input int, cached int, output int, image int, seconds int, ms int)
    left join lateral (select * from public.ng_ai_prices q where c.model = q.model or c.model like q.model || '-20%' order by q.valid_from > current_date, q.valid_from desc limit 1) pr on true
    cross join lateral (select coalesce(((greatest(c.input - c.cached, 0)) * pr.input_usd + c.cached * pr.cached_usd + c.output * pr.output_usd + c.image * pr.image_usd) / 1000000 + coalesce(c.seconds, 0) * pr.second_usd, 0) as usd) u;
  select coalesce(sum(cost_inr), 0) into total from public.ng_ai_usage where request_id = r.id;
  if p_good and not r.free and r.user_id is not null then pay := round(total * (1 + r.margin_pct / 100), 2); end if;
  update public.ng_ai_requests set status = case when p_good then 'done' else 'failed' end, design_name = coalesce(left(p_name, 160), design_name), cost_inr = total, charged_inr = pay, ended_at = now() where id = r.id;
  if pay > 0 then
    update public.ng_wallets set balance_inr = balance_inr - pay, updated_at = now() where user_id = r.user_id returning balance_inr into bal;
    insert into public.ng_wallet_entries (user_id, amount_inr, balance_inr, label, request_id) values (r.user_id, -pay, bal,
      case r.kind when 'look' then 'Photo read' when 'fix' then 'Compared with photo' when 'picture' then 'Realistic picture' when 'voice' then 'Studio voice request' when 'dwg' then 'AutoCAD drawing (DWG)' else 'Change to design' end || coalesce(': ' || coalesce(left(p_name, 160), r.design_name), ''), r.id);
  end if;
  return jsonb_build_object('charged', pay);
end $$;

-- What one second of AutoCAD costs the person (rupees, with the margin), so the app can show the price before they agree.
create or replace function public.ng_dwg_rate() returns numeric language sql stable security definer set search_path = '' as $$
  select round(p.second_usd * s.usd_inr * (1 + s.margin_pct / 100), 6) from public.ng_ai_settings s, lateral (select second_usd from public.ng_ai_prices where model = 'autocad-automation' and valid_from <= current_date order by valid_from desc limit 1) p $$;
revoke all on function public.ng_dwg_rate() from public, anon;
grant execute on function public.ng_dwg_rate() to authenticated;
notify pgrst, 'reload schema';
