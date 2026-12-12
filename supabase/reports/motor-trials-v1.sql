-- Paired comparisons at 3/5 votes. Costs are a sensitivity assumption.
-- Exact hourly snapshots only. Excursions use hourly observations, not intrabar extremes.
with samples as materialized (
 select asset,source,candle_time t,price,official_direction side,official_motor_count votes,metrics->'trials' trials
 from public.ep_shadow_v3_history
 where market='crypto' and source='shadow-v3.3-ema-stack-80'
 and candle_time >= greatest(now()-interval '30 days',timestamptz '2026-12-12 13:00:00+00') and price>0
), paths as (
 select s.*,horizon,step,100*(f.price/s.price-1)*case when s.side='BUY' then 1 else -1 end r
 from samples s cross join (values (1),(6),(24)) h(horizon)
 cross join lateral generate_series(1,horizon) g(step)
 join samples f on f.asset=s.asset and f.t=s.t+step*interval '1 hour'
 where s.trials->>'version'='1' and s.side in ('BUY','SELL')
), outcomes as (
 select asset,t,side,horizon,votes,trials,max(r) filter(where step=horizon) gross,
 greatest(0,max(r)) mfe,least(0,min(r)) mae,
 min(step) filter(where r>=3) hours_to_3
 from paths group by asset,t,side,horizon,votes,trials having count(*)=horizon
), comparisons as (
 select o.*,motor,arm,n from outcomes o cross join (values ('m1'),('m3'),('m5')) m(motor)
 cross join lateral (values ('official',votes),('trial',(trials->motor->>'count')::int)) a(arm,n)
 where trials->motor->>'count' is not null
)
select motor,side,horizon,arm,count(*) eligible,count(*) filter(where n>=3) entries,
 round(avg(gross-0.20) filter(where n>=3),4) net_pct,
 round(avg(case when n>=3 then gross-0.20 else 0 end),4) net_per_observation,
 round(avg(mfe) filter(where n>=3),3) mfe_pct,round(avg(mae) filter(where n>=3),3) mae_pct,
 count(hours_to_3) filter(where n>=3) reached_3,round(avg(hours_to_3) filter(where n>=3),2) hours_if_reached
 from comparisons group by motor,side,horizon,arm order by 1,2,3,4;