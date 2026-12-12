// Run from repository root with Node 24
const fs=require('node:fs'), assert=require('node:assert/strict'),vm=require('node:vm');
const front=fs.readFileSync('confluence-engine.js','utf8');
const source=require('node:module').stripTypeScriptTypes(fs.readFileSync('supabase/functions/ep-24x7-monitor/index.ts','utf8'));
new vm.Script(front);
const panel=Function(front.slice(front.indexOf('function structure'),front.indexOf('function volatility'))+';return structure')();
const engine=s=>Function('const avg=a=>a.reduce((s,x)=>s+x,0)/a.length,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));'+s.slice(s.indexOf('function structure'),s.indexOf('\n}',s.indexOf('function motorFingerprint'))+2)+';return motorFingerprint')();
const fp=engine(source);
const old=process.env.BASELINE?engine(require('node:module').stripTypeScriptTypes(fs.readFileSync(process.env.BASELINE,'utf8'))):null;
let matches=0,prior=0;
function check(label,dir,setup){
 const c=Array.from({length:37},(_,t)=>({t,o:100,h:101,l:99,c:100,v:10}));
 const bar=(i,o,z,v=10)=>Object.assign(c[i],{o,c:z,h:Math.max(o,z)+.1,l:Math.min(o,z)-.1,v});
 setup(c,bar);
 const m=panel(c,dir);
 assert.equal(m.dir,dir,label); assert.ok(m.detail.includes(label),m.detail);
 for(const side of ['BUY','SELL']){
 const x={candles:c,price:100,vwap:99,macd:1,rsi:60,flow:.1,book:.1,vol:2};
 const f=fp(x,side,80);
 assert.equal(f.list[1].ok,side===dir);assert.equal(f.list[1].detail,m.detail);
 assert.equal(f.count,new Set(f.active).size);assert.equal(f.list.length,5);
 matches+=Number(f.list[1].ok);
 if(old){const before=old(x,side,80);prior+=Number(before.list[1].ok);for(const i of [0,2,3,4])assert.deepEqual(f.list[i],before.list[i]);}
 }
}
check('sem padrão','NEUTRAL',(c,b)=>b(36,100,120,50));
check('Harami','SELL',(c,b)=>{b(34,100,105);b(35,104,103)});
check('Rompimento','BUY',(c,b)=>b(35,100,102,12));
check('Bull Flag','BUY',(c,b)=>{b(29,100,107);for(let i=30;i<=34;i++)b(i,106,105);b(35,105,108,20)});
check('Three Falling','SELL',(c,b)=>{[20,25,30].forEach((i,j)=>c[i].h=108-j);b(35,100,98)});
check('TRV','BUY',(c,b)=>{[16,23,31].forEach((i,j)=>c[i].l=96+j);b(35,100,100.9,15)});
check('sem padrão','NEUTRAL',(c,b)=>b(35,100,105,11));
check('insuficiente','NEUTRAL',c=>c.pop());
check('inválido','NEUTRAL',c=>c[30].v=NaN);
console.log({matches,prior:old?prior:null});