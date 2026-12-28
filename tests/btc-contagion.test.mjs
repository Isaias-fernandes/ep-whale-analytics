import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyzeRadar,classify,compatible,PERIODS} from '../btc-contagion-core.mjs';
const w=PERIODS['1m'],now=1798455600000+1000,end=Math.floor(now/w)*w;
function asset(returns,{at=now,gap,unfinished=9999}={}){
 const c=returns.map((r,i)=>{const t=end-(returns.length-i)*w,o=100,v=o*(1+r/100);return {t,o,c:v,h:Math.max(o,v),l:Math.min(o,v)}});
 if(gap!==undefined)c.splice(gap,1);
 c.push({t:end,o:100,c:unfinished,h:unfinished,l:100});
 return {observedAt:at,candles:c};
}
const pairs=['BTCUSDT','ZECUSDT','AAVEUSDT','USDCUSDT','UNIUSDT'].map(v=>[v,v.slice(0,-4)]);
const sample={pairs,source:'1m',period:'1m',now};
test('upward and downward amplification, resistance and no tiny denominator',()=>{
 assert.equal(classify(1,2,.15).state,'AMPLIFICA_ALTA');assert.equal(classify(-1,-2,.15).state,'AMPLIFICA_BAIXA');
 assert.equal(classify(-1,.2,.15).state,'RESISTENCIA_CONTRARIA');assert.equal(classify(1,-.2,.15).state,'DIVERGENCIA_BAIXISTA');
 assert.equal(classify(.01,5,.15).factor,null);assert.equal(classify(-1,-.1,.15).state,'RESISTENCIA_RELATIVA');
});
test('same closed window, priority, breadth excluding stablecoins and unavailable assets',()=>{
 const data=new Map([['BTCUSDT',asset([1])],['ZECUSDT',asset([2])],['AAVEUSDT',asset([-.2])],['USDCUSDT',asset([0])]]);
 const x=analyzeRadar({...sample,data});
 assert.equal(x.expected,3);assert.equal(x.covered,2);assert.equal(x.aligned,1);assert.equal(x.amplified,1);
 assert.ok(Math.abs(x.btcRet-1)<1e-10);assert.equal(x.rows.find(r=>r.symbol==='ZECUSDT').priority,true);
 assert.equal(x.rows.find(r=>r.symbol==='USDCUSDT').state,'REFERENCIA_NAO_VOLATIL');assert.equal(x.rows.find(r=>r.symbol==='UNIUSDT').ret,null);
});
test('does not count trailing forming candle even if observedAt passes close',()=>{
 const a=asset([1]);a.candles.pop(); // final returned source bar might have been forming at acquisition
 const x=analyzeRadar({...sample,data:new Map([['BTCUSDT',a]])});
 assert.equal(x.btcRet,null);assert.equal(x.reason,'BTC_SEM_VELA_FECHADA_RECENTE');
});
test('staleness and missing BTC produce explicit abstention',()=>{
 const a=asset([1],{at:now-181000});
 assert.equal(analyzeRadar({...sample,data:new Map([['BTCUSDT',a]])}).reason,'BTC_SEM_VELA_FECHADA_RECENTE');
 assert.equal(analyzeRadar({...sample,pairs:pairs.slice(1),data:new Map()}).reason,'BTC_FORA_DA_LISTA');
});
test('aggregated windows must be exact and contiguous; incompatible source cannot fabricate M1',()=>{
 const aligned=Math.floor(now/(5*w))*5*w+1000;
 const oldEnd=end; const data=new Map(); 
 const shift=aligned-1000-oldEnd;
 for(const [s,a] of [['BTCUSDT',asset([1,1,1,1,1])],['ZECUSDT',asset([1,1,1,1,1],{gap:2})]]){
  a.candles.forEach(c=>c.t+=shift);a.observedAt=aligned;data.set(s,a);
 }
 const x=analyzeRadar({...sample,data,now:aligned,period:'5m'});
 assert.notEqual(x.btcRet,null);assert.equal(x.rows.find(r=>r.symbol==='ZECUSDT').ret,null);
 assert.equal(compatible('15m','30m'),true); assert.equal(compatible('15m','1m'),false);
 assert.equal(analyzeRadar({...sample,source:'15m',data}).reason,'PERIODO_INCOMPATIVEL');
});
test('scenario history uses prior non-overlapping windows, no current bar and minimum sample',()=>{
 const b=asset([...Array(9).fill(1),8]),a=asset([...Array(9).fill(2),30]);
 const data=new Map([['BTCUSDT',b],['ZECUSDT',a]]);
 const x=analyzeRadar({...sample,data});
 const up=x.rows.find(r=>r.symbol==='ZECUSDT').history.up;
 assert.equal(up.n,9);assert.ok(Math.abs(up.btcMedian-1)<1e-10);assert.ok(Math.abs(up.altMedian-2)<1e-10);assert.equal(x.rows.find(r=>r.symbol==='ZECUSDT').history.down.n,0);
 assert.equal(x.rows.find(r=>r.symbol==='ZECUSDT').history.down.ratioMedian,null);
});
test('input objects unchanged; no network or storage dependencies; both panels mounted separately',()=>{
 const b=asset([1]),a=asset([2]),data=new Map([['BTCUSDT',b],['ZECUSDT',a]]);
 const before=JSON.stringify([...data]);analyzeRadar({...sample,data});assert.equal(JSON.stringify([...data]),before);
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'); 
 assert.equal((html.match(/id="btcRadarCentral"/g)||[]).length,1);assert.equal((html.match(/id="btcRadarMonitor"/g)||[]).length,1);
 const js=fs.readFileSync(new URL('../btc-contagion-panel.mjs',import.meta.url),'utf8');assert.doesNotMatch(js,/\bfetch\s*\(|localStorage|sessionStorage|EPDecision|EPReversalGate/);
});
