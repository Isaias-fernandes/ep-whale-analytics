// Pure calculations; input candles from TiDB only. No persistence.
export const windows = {M1:1,M5:5,M15:15,M30:30,H1:60,H3:180,H6:360,H12:720,H24:1440,D7:10080,D14:20160,D30:43200};
export function variation(candles, asOf, intervalMinutes=1) {
  if (!Number.isFinite(asOf) || !Number.isFinite(intervalMinutes) || intervalMinutes<=0) throw new Error('Invalid time');
  const step=intervalMinutes*60000;
  const rows=new Map();
  for(const c of candles){
    const t=Date.parse(c.candle_time)+step, p=Number(c.close_price), low=Number(c.low_price), high=Number(c.high_price);
    if(t<=asOf && p>0 && low>0 && high>=low) rows.set(t,{p,low,high});
  }
  const end=Math.floor(asOf/step)*step, last=rows.get(end);
  return Object.fromEntries(Object.entries(windows).map(([key,m])=>{
    const start=end-m*60000, base=rows.get(start);
    if(m%intervalMinutes || !last || !base) return [key,null];
    let low=Infinity,high=-Infinity;
    for(let t=start+step;t<=end;t+=step){const r=rows.get(t);if(!r)return [key,null];low=Math.min(low,r.low);high=Math.max(high,r.high);}
    return [key,{asOf:new Date(end).toISOString(),changePct:100*(last.p/base.p-1),low,high,aboveLowPct:100*(last.p/low-1),belowHighPct:100*(last.p/high-1)}];
  }));
}
// Pass candles for a single symbol and interval, with UTC candle opening times.
// Missing or stale candles return null, never fabricated zero returns.
