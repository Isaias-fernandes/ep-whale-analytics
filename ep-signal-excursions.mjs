// Read-only experimental calculation. Supply TiDB candles for one symbol and interval.
export function excursions({signalTime,entryPrice,direction,candles,intervalMinutes,horizonMinutes,asOf=Date.now()}){
 const start=Date.parse(signalTime),entry=Number(entryPrice),step=intervalMinutes*60000,end=start+horizonMinutes*60000;
 if(!Number.isFinite(start)||!Number.isFinite(entry)||entry<=0||!['BUY','SELL'].includes(direction)||!Number.isInteger(intervalMinutes)||intervalMinutes<=0||!Number.isInteger(horizonMinutes)||horizonMinutes<=0||!Number.isFinite(asOf))throw Error('Invalid inputs');
 if(start%step||horizonMinutes%intervalMinutes)return {status:'UNALIGNED',mfe:null,mae:null};
 if(asOf<end)return {status:'PENDING',mfe:null,mae:null};
 const rows=new Map(candles.map(c=>[Date.parse(c.candle_time),c]));
 let mfe=0,mae=0,mfeMinutes=null,maeMinutes=null,firstPositiveCloseMinutes=null;
 for(let t=start;t<end;t+=step){
  const c=rows.get(t),h=Number(c?.high_price),l=Number(c?.low_price),p=Number(c?.close_price);
  if(!c||![h,l,p].every(Number.isFinite)||l<=0||h<l||p<l||p>h)return {status:'GAP',mfe:null,mae:null};
  const buy=direction==='BUY',fav=100*(buy?h/entry-1:1-l/entry),adv=100*(buy?1-l/entry:h/entry-1),minutes=(t+step-start)/60000;
  if(fav>mfe){mfe=fav;mfeMinutes=minutes}
  if(adv>mae){mae=adv;maeMinutes=minutes}
  if(firstPositiveCloseMinutes===null&&(buy?p>entry:p<entry))firstPositiveCloseMinutes=minutes;
 }
 return {status:'COMPLETE',mfe,mae,mfeMinutes,maeMinutes,firstPositiveCloseMinutes,timing:'CANDLE_CLOSE_BOUND'};
}
