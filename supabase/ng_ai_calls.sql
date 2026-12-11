-- One row per design-assistant call: who, which task and model, tokens, attempts, latency and outcome.
-- Written only by the ng-design-ai function (service role). RLS is on with no policies, so the app's keys can't read it.
-- Run once per schema that uses the assistant (public, nightingale_demo, nightingale_dev).
create table if not exists nightingale_dev.ng_ai_calls (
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
create index if not exists ng_ai_calls_user_day on nightingale_dev.ng_ai_calls (user_id, created_at);
alter table nightingale_dev.ng_ai_calls enable row level security;
grant select, insert on nightingale_dev.ng_ai_calls to service_role;
