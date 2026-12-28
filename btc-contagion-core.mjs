// Independent observation only. Never imports, mutates or calls a motor.
export const RADAR_VERSION='EP_BTC_CONTAGION_RADAR_V1';
const M=60000;
export const PERIODS=Object.freeze({'1m':M,'5m':5*M,'15m':15*M,'30m':30*M,'1h':60*M,'4h':240*M});
export const THRESHOLDS=Object.freeze({'1m':0.15,'5m':0.30,'15m':0.50,'30m':0.75,'1h':1,'4h':2});
export const PRIORITY=Object.freeze(['ZECUSDT','AAVEUSDT','UNIUSDT','TIAUSDT','QNTUSDT','SANDUSDT','XLMUSDT']);
const NON_VOLATILE=new Set(['USDCUSDT','USDGUSDT','RLUSDUSDT','USDTUSDT','DAIUSDT','FDUSDUSDT','TUSDUSDT','PAXGUSDT','XAUTUSDT']);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const pct=(a,b)=>100*(b/a-1);
const median=a=>{const v=[...a].sort((x,y)=>x-y),i=v.length>>1;return v.length%2?v[i]:(v[i-1]+v[i])/2};
const symbolOf=x=>String(Array.isArray(x)?x[0]:x??'').toUpperCase();
export function compatible(source,period){return !!PERIODS[source]&&!!PERIODS[period]&&PERIODS[period]%PERIODS[source]===0;}
export function activeSymbols(pairs){return [...new Set((pairs??[]).map(symbolOf).filter(x=>/^[A-Z0-9]{2,20}USDT$/.test(x)))];}
// Map only closed, finite, correctly aligned bars from the single existing Binance spot source.
function bars(asset,width,now){
 if(!asset||!finite(asset.observedAt)||asset.observedAt>now+2000||now-asset.observedAt>180000||!Array.isArray(asset.candles))return {map:null,reason:'LEITURA_AUSENTE_OU_ANTIGA'};
 const map=new Map(),bad=new Set();
 // Source snapshot may be received just before a bar closes; the app stamps
 // observedAt after other requests. The trailing source bar is always withheld.
 const latest=Math.max(...asset.candles.map(x=>finite(x?.t)?x.t:-Infinity));
 for(const x of asset.candles){
  if(!x||!finite(x.t)||x.t%width||x.t>=latest||x.t+width>Math.min(now,asset.observedAt))continue;
  if(map.has(x.t)||bad.has(x.t)){map.delete(x.t);bad.add(x.t);continue;}
  if(![x.o,x.h,x.l,x.c].every(v=>finite(v)&&v>0)||x.h<Math.max(x.o,x.c)||x.l>Math.min(x.o,x.c)||x.h<x.l){bad.add(x.t);continue;}
  map.set(x.t,x);
 }
 return {map,reason:null};
}
function intervalReturn(map,end,width,period){
 if(!map||!finite(end))return null;
 const start=end-period,first=map.get(start),last=map.get(end-width);
 if(!first||!last)return null;
 for(let t=start;t<end;t+=width)if(!map.has(t))return null;
 return pct(first.o,last.c);
}
export function classify(btc,alt,threshold){
 if(!finite(btc)||!finite(alt))return {state:'SEM_COBERTURA',factor:null};
 if(Math.abs(btc)<threshold)return {state:'BTC_SEM_IMPULSO',factor:null};
 const factor=alt/btc;
 if(factor<0)return {state:btc>0?'DIVERGENCIA_BAIXISTA':'RESISTENCIA_CONTRARIA',factor};
 if(factor>=1.25)return {state:btc>0?'AMPLIFICA_ALTA':'AMPLIFICA_BAIXA',factor};
 if(factor>=0.50)return {state:btc>0?'ACOMPANHA_ALTA':'ACOMPANHA_BAIXA',factor};
 return {state:btc>0?'REAÇÃO_MENOR':'RESISTENCIA_RELATIVA',factor};
}
function history(btcMap,altMap,end,w,p,threshold){
 const upside=[],downside=[];
 // No overlapping windows, no current bar in reference, no look-ahead.
 for(let i=1;i<=96;i++){
  const t=end-i*p,a=intervalReturn(btcMap,t,w,p),b=intervalReturn(altMap,t,w,p);
  if(!finite(a)||!finite(b)||Math.abs(a)<threshold)continue;
  (a>0?upside:downside).push([a,b,b/a]);
 }
 const summarize=v=>({n:v.length,btcMedian:v.length>=8?median(v.map(x=>x[0])):null,altMedian:v.length>=8?median(v.map(x=>x[1])):null,ratioMedian:v.length>=8?median(v.map(x=>x[2])):null,aligned:v.length>=8?v.filter(x=>x[2]>0).length:null});
 return {up:summarize(upside),down:summarize(downside)};
}
export function analyzeRadar({data,pairs,source,period,now=Date.now()}){
 const symbols=activeSymbols(pairs),empty=symbols.filter(s=>s!=='BTCUSDT').map(symbol=>({symbol,priority:PRIORITY.includes(symbol),excluded:NON_VOLATILE.has(symbol),ret:null,relative:null,state:'SEM_COBERTURA',factor:null,history:null}));
 const result={version:RADAR_VERSION,period,source,end:null,btcRet:null,threshold:THRESHOLDS[period]??null,rows:empty,expected:empty.filter(x=>!x.excluded).length,covered:0,aligned:0,amplified:0,medianAlt:null,mode:'OBSERVACAO',reason:null};
 if(!finite(now)||!compatible(source,period)){result.reason='PERIODO_INCOMPATIVEL';return result;}
 if(!symbols.includes('BTCUSDT')){result.reason='BTC_FORA_DA_LISTA';return result;}
 const w=PERIODS[source],p=PERIODS[period],end=Math.floor(now/p)*p;
 result.end=end;
 const b=bars(data?.get?.('BTCUSDT'),w,now),btcRet=intervalReturn(b.map,end,w,p);
 if(!finite(btcRet)){result.reason='BTC_SEM_VELA_FECHADA_RECENTE';return result;}
 result.btcRet=btcRet;const threshold=result.threshold;
 result.mode=Math.abs(btcRet)<threshold?'BTC_SEM_IMPULSO':btcRet>0?'ALTA_BTC':'BAIXA_BTC';
 result.rows=empty.map(row=>{
  const a=bars(data?.get?.(row.symbol),w,now),ret=intervalReturn(a.map,end,w,p);
  if(!finite(ret))return {...row,reason:a.reason??'LACUNA_OU_VELA_NAO_FECHADA'};
  return {...row,ret,relative:ret-btcRet,...(row.excluded?{state:'REFERENCIA_NAO_VOLATIL',factor:null}:classify(btcRet,ret,threshold)),history:row.excluded?null:history(b.map,a.map,end,w,p,threshold)};
 });
 const valid=result.rows.filter(x=>!x.excluded&&finite(x.ret));
 result.covered=valid.length;result.medianAlt=valid.length?median(valid.map(x=>x.ret)):null;
 if(Math.abs(btcRet)>=threshold){result.aligned=valid.filter(x=>x.ret*btcRet>0).length;result.amplified=valid.filter(x=>x.factor>=1.25).length;}
 return result;
}
