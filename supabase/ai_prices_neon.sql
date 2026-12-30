-- Prices for the model that reads photos (dollars per million tokens). Safe to run again.
insert into public.ng_ai_prices values ('gemini-4-neon', '2026-01-01', 3.00, 0.15, 15.00, 0) on conflict do nothing;
