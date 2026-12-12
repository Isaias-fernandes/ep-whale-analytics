// Node 24, run at repository root
const assert=require('node:assert/strict');
const src=require('node:module').stripTypeScriptTypes(require('node:fs').readFileSync('supabase/functions/ep-24x7-monitor/index.ts','utf8'));
const {safeTrials,trialInterest}=Function(src.slice(src.indexOf('const ema ='),src.indexOf('const rsi ='))+
src.slice(src.indexOf('function motorTrials'),src.indexOf('async function saveShadowV3'))+
src.slice(src.indexOf('function earlyLegMacd'),src.indexOf('function earlyLegAtr'))+';return {safeTrials,trialInterest}')();
for(const sign of [1,-1]){
 const direction=sign===1?'BUY':'SELL';
 const candles=Array.from({length:220},(_,i)=>{
 const c=1000+sign*i*i/150;
 return {c,h:c+1,l:c-1,t:(i+9)*300000,v:100,tb:50+sign*15};
 });
 const x={direction,candles,trialOi:{pct:.6,lag:0},motorFingerprint:{count:2,list:['technical','structure','volatility','squeeze','flow'].map((id,i)=>({id,ok:i<2}))}};
 const before=structuredClone(x),r=safeTrials(x);
 assert.deepEqual(x,before);
 for(const k of ['m1','m3','m5'])assert.equal(r[k].signal,direction);
 assert.deepEqual([r.m1.count,r.m3.count,r.m5.count],[2,3,3]);
 candles.at(-1).c=1;assert.deepEqual(safeTrials(x),r);
 x.trialOi=null;assert.equal(safeTrials(x).m5.count,null);
 x.trialOi={pct:.6,lag:0};candles.slice(-7,-1).forEach(b=>b.tb=50);assert.equal(safeTrials(x).m5.signal,'NEUTRAL');
 candles.at(-2).c=candles.at(-3).c; candles.at(-2).h=candles.at(-3).h;candles.at(-2).l=candles.at(-3).l;
 assert.equal(safeTrials(x).m3.signal,'NEUTRAL');
 candles[11].t++;assert.equal(safeTrials(x).error,'invalid_candles');
}
const h=[{timestamp:300000,sumOpenInterest:100},{timestamp:2100000,sumOpenInterest:101}];
assert.ok(Math.abs(trialInterest(h,2400000).pct-1)<1e-8);
assert.equal(trialInterest(h,2400000).lag,1);
assert.equal(trialInterest(h,2700000),null);
assert.equal(trialInterest([],2400000),null);
console.log('M1/M3/M5 paired shadow checks passed');
