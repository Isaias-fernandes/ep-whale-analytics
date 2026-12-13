-- Export query result as CSV locally; do not commit raw data or credentials.
-- Scores are contemporaneous; no future-derived features.
WITH snapshots AS (
 SELECT DISTINCT ON (market,asset,observed_at)
 observed_at, market, asset, price::double precision AS price,
 (metrics->>'buy')::double precision AS f_buy,
 (metrics->>'sell')::double precision AS f_sell
 FROM public.ep_shadow_v3_history
 WHERE price > 0 AND metrics->>'buy' ~ '^-?[0-9]+([.][0-9]+)?$'
 AND metrics->>'sell' ~ '^-?[0-9]+([.][0-9]+)?$'
 ORDER BY market,asset,observed_at,candle_time DESC
)
SELECT *, CASE WHEN f_buy>f_sell THEN 'BUY' WHEN f_sell>f_buy THEN 'SELL' ELSE 'NEUTRAL' END AS direction
FROM snapshots ORDER BY observed_at,market,asset;
