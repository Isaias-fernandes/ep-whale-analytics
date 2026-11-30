create table public.ep_tier1_shadow_v1 (
  signal_hour timestamptz not null,
  asset text not null,
  observed_at timestamptz not null,
  direction text not null check (direction in ('BUY','SELL')),
  reference_price numeric not null,
  aligned_motors text[] not null,
  lab_m4_buy_score integer,
  breadth_positive integer not null,
  breadth_covered integer not null,
  breadth_universe integer not null,
  pair_group text not null,
  early_leg_at timestamptz,
  early_leg_price numeric,
  motor6_at timestamptz,
  motor6_price numeric,
  primary key (signal_hour, asset)
);
alter table public.ep_tier1_shadow_v1 enable row level security;
revoke all on public.ep_tier1_shadow_v1 from public, anon, authenticated;
create index ep_tier1_shadow_v1_asset_hour on public.ep_tier1_shadow_v1(asset, signal_hour);

create function public.ep_tier1_collect_v1() returns integer
language sql security invoker set search_path = public, pg_temp as $$
with clock as (
  select date_trunc('hour', now(), 'UTC') as hour
), states as materialized (
  select s.*, c.hour,
    array(select distinct motor from jsonb_array_elements_text(
      case when jsonb_typeof(s.metrics#>'{motorFingerprint,active}')='array'
      then s.metrics#>'{motorFingerprint,active}' else '[]'::jsonb end
    ) as m(motor)
    where motor in ('technical','structure','volatility','squeeze','flow') order by motor) as official
  from clock c cross join ep_signal_state s
  where s.market='crypto'
), breadth as (
  select count(*)::int as universe,
    count(*) filter (where a.close_price>0 and b.close_price>0)::int as covered,
    count(*) filter (where a.close_price>b.close_price and b.close_price>0)::int as positive
  from states s
  left join ep_motor6_price_history a on a.asset=s.symbol and a.candle_at=s.hour-interval '1 hour' and a.source='binance-spot-1h'
  left join ep_motor6_price_history b on b.asset=s.symbol and b.candle_at=s.hour-interval '169 hours' and b.source='binance-spot-1h'
), inserted as (
  insert into ep_tier1_shadow_v1
  select s.hour,s.symbol,s.updated_at,s.direction,s.price,s.official,
    case when h.n=96 and h.previous_range>0 then
      case when h.last_close>=h.prev_close and h.recent_range/h.previous_range>=1.15 then
        round((64+least(20,(h.recent_range/h.previous_range-1)*40)
          +case when h.last_volume/greatest(h.previous_volume,1e-9)>=1.2 then 10 else 0 end)::numeric)::int
      else 0 end
    end,
    b.positive,b.covered,b.universe,
    case when s.asset in ('ENA','ZEC','FET','THETA','TIA','OP','STX','AVAX','DASH','VET','RENDER','SAND','QNT','GRT','SUI','UNI','SEI','DYDX','ADA','ALGO','ARB','ATOM','BONK','CRV','FIL','GALA','IMX','INJ','JUP','NEAR','ONDO','PYTH','RSR','WIF','WLD','XRP','XTZ') then 'PRIORITY'
         when s.asset in ('TRX','PAXG','BTC','BNB','ETH','LTC','SHIB') then 'REFERENCE'
         else 'UNCLASSIFIED' end,
    e.observed_at,e.entry_price,w.entry_at,w.entry_price
  from states s cross join breadth b
  cross join lateral (
    select count(*) as n,
      avg(p.high_price-p.low_price) filter(where p.candle_at>=s.hour-interval '20 hours') recent_range,
      avg(p.high_price-p.low_price) filter(where p.candle_at>=s.hour-interval '40 hours' and p.candle_at<s.hour-interval '20 hours') previous_range,
      max(p.close_price) filter(where p.candle_at=s.hour-interval '1 hour') last_close,
      max(p.close_price) filter(where p.candle_at=s.hour-interval '2 hours') prev_close,
      max(p.volume) filter(where p.candle_at=s.hour-interval '1 hour') last_volume,
      avg(p.volume) filter(where p.candle_at>=s.hour-interval '21 hours' and p.candle_at<s.hour-interval '1 hour') previous_volume
    from ep_motor6_price_history p
    where p.asset=s.symbol and p.source='binance-spot-1h'
      and p.candle_at>=s.hour-interval '96 hours' and p.candle_at<s.hour
      and p.candle_at=date_trunc('hour',p.candle_at,'UTC')
      and p.close_price>0 and p.high_price>=p.low_price and p.low_price>0 and p.volume>=0
  ) h
  left join lateral (
    select e.observed_at,e.entry_price from ep_early_leg_v2_events e
    where e.asset=s.symbol and e.direction=s.direction
      and e.observed_at between s.updated_at-interval '24 hours' and s.updated_at
      and e.phase in ('PRÉ-IGNIÇÃO','ROMPIMENTO')
    order by e.observed_at desc,e.id desc limit 1
  ) e on true
  left join lateral (
    select w.entry_at,w.entry_price from ep_motor6_watch w
    where w.asset=s.symbol and w.entry_dir=s.direction
      and w.entry_at between s.updated_at-interval '24 hours' and s.updated_at
    order by w.entry_at desc limit 1
  ) w on true
  where s.updated_at between s.hour and s.hour+interval '10 minutes'
    and s.direction in ('BUY','SELL') and s.price>0
    and s.metrics#>>'{motorFingerprint,direction}'=s.direction
    and cardinality(s.official)>=2 and cardinality(s.official)=s.motors
  on conflict do nothing returning 1
)
select count(*)::int from inserted;
$$;
revoke all on function public.ep_tier1_collect_v1() from public, anon, authenticated;

create view public.ep_tier1_audit_v1 with (security_invoker=true) as
with classified as (
  select s.*, cardinality(aligned_motors)>=4 as confluence,
    lab_m4_buy_score>=85 as lab_m4,
    case
      when breadth_universe>0 and breadth_positive*5>=breadth_universe then false
      when breadth_universe>0 and (breadth_positive+breadth_universe-breadth_covered)*5<breadth_universe then true
    end as weak_market
  from public.ep_tier1_shadow_v1 s
), evaluated as (
  select s.*, a.samples, a.last_close, a.target_at, a.stop_at, a.mae_pct, a.mfe_pct,
    a.entry, a.stop_open, a.target_open
  from classified s
  left join lateral (
    with bars as (
      select p.*, first_value(open_price) over(order by candle_at) as entry
      from ep_motor6_price_history p
      where s.direction='BUY' and p.asset=s.asset and p.source='binance-spot-1h'
        and p.candle_at>=s.signal_hour+interval '1 hour'
        and p.candle_at<s.signal_hour+interval '25 hours'
        and p.candle_at=date_trunc('hour',p.candle_at,'UTC')
        and p.candle_at+interval '1 hour'<=now()
        and p.open_price>0 and p.close_price>0 and p.high_price>=p.open_price
        and p.low_price<=p.open_price and p.low_price>0
    ), summary as (
      select count(*) as samples,min(entry) as entry,
        max(close_price) filter(where candle_at=s.signal_hour+interval '24 hours') as last_close,
        min(candle_at) filter(where high_price>=entry*1.03) as target_at,
        min(candle_at) filter(where low_price<=entry*.98) as stop_at,
        100*(min(low_price)/min(entry)-1) as mae_pct,
        100*(max(high_price)/min(entry)-1) as mfe_pct
      from bars
    )
    select summary.*, stop_bar.open_price as stop_open, target_bar.open_price as target_open
    from summary left join bars stop_bar on stop_bar.candle_at=summary.stop_at
    left join bars target_bar on target_bar.candle_at=summary.target_at
  ) a on s.direction='BUY'
), resolved as (
  select e.*, case when direction='SELL' then 'ALERTA_SAIDA'
    when now()<signal_hour+interval '25 hours' then 'PENDENTE'
    when samples<>24 then 'DADOS_INCOMPLETOS'
    when target_at=stop_at and target_open>=entry*1.03 then 'ALVO'

    when target_at=stop_at and stop_open>entry*.98 then 'INDETERMINADO'
    when stop_at is not null and (target_at is null or stop_at<=target_at) then 'STOP'
    when target_at is not null then 'ALVO'
    else 'VENCIMENTO' end as outcome
  from evaluated e
), priced as (
  select r.*, case outcome
    when 'ALVO' then 3.0
    when 'STOP' then least(-2.0,100*(stop_open/entry-1))
    when 'VENCIMENTO' then 100*(last_close/entry-1) end as gross_pct
  from resolved r
)
select p.*, direction='BUY' and confluence and lab_m4 as combined,
  direction='BUY' and confluence and lab_m4 and
    (not weak_market or cardinality(aligned_motors)=5) and weak_market is not null
    as combined_regime,
  gross_pct-.20 as net_pct, gross_pct-.30 as net_stress_pct,
  extract(epoch from (observed_at-early_leg_at))/3600 as early_leg_lead_hours,
  100*(reference_price/nullif(early_leg_price,0)-1) as move_since_early_leg_pct,
  extract(epoch from (observed_at-motor6_at))/3600 as motor6_lead_hours,
  100*(reference_price/nullif(motor6_price,0)-1) as move_since_motor6_pct
from priced p;
revoke all on public.ep_tier1_audit_v1 from public, anon, authenticated;

create view public.ep_tier1_summary_v1 with (security_invoker=true) as
select v.variant, coalesce(a.weak_market::text,'UNKNOWN') as weak_market,
  a.pair_group, count(*) as signals, count(distinct signal_hour) as signal_hours,
  count(*) filter(where outcome='PENDENTE') as pending,
  count(*) filter(where outcome='DADOS_INCOMPLETOS') as incomplete,
  count(*) filter(where outcome='INDETERMINADO') as ambiguous,
  count(*) filter(where outcome='ALVO') as target_first,
  count(*) filter(where outcome='STOP') as stop_first,
  count(*) filter(where outcome='VENCIMENTO') as expired,
  avg(net_pct) as mean_net_resolved_pct,
  avg(case when outcome='INDETERMINADO' then -2.2 else net_pct end) as mean_net_lower_pct,
  avg(case when outcome='INDETERMINADO' then 2.8 else net_pct end) as mean_net_upper_pct,
  avg(net_stress_pct) as mean_net_stress_pct,
  avg(mae_pct) filter(where samples=24) as mean_mae_pct,
  avg(mfe_pct) filter(where samples=24) as mean_mfe_pct,
  count(early_leg_at) as early_leg_matches,
  avg(early_leg_lead_hours) as mean_early_leg_lead_hours,
  avg(move_since_early_leg_pct) as mean_move_since_early_leg_pct,
  count(motor6_at) as motor6_matches,
  avg(motor6_lead_hours) as mean_motor6_lead_hours,
  avg(move_since_motor6_pct) as mean_move_since_motor6_pct
from public.ep_tier1_audit_v1 a
cross join lateral (values
  ('BASELINE',true),('CONFLUENCE',a.confluence),('LAB_M4',a.lab_m4),
  ('COMBINED',a.combined),('COMBINED_REGIME',a.combined_regime),
  ('PLAN_PRIORITY',a.combined_regime and a.pair_group='PRIORITY')
) v(variant, selected)
where a.direction='BUY' and a.lab_m4 is not null and v.selected
group by 1,2,3;
revoke all on public.ep_tier1_summary_v1 from public, anon, authenticated;

-- Wait for the existing H1 candle collector at :17.
select cron.schedule('ep-tier1-shadow-v1-hourly','32 * * * *','select public.ep_tier1_collect_v1()');
