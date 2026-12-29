import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
function context(){const urls=[];const ctx={window:{},document:{querySelector(){}},console:{warn(){}},Date,AbortController,setTimeout,clearTimeout,CustomEvent:class{},setInterval(){},fetch:async url=>{
  urls.push(url);assert.equal(typeof url,'string');let data;
  if(url.includes('/klines'))data=Array.from({length:96},(_,i)=>[i*3600000,100,101,99,100,100,0,10000,0,60]);
  else if(url.includes('/ticker/24hr'))data={lastPrice:'100',lowPrice:'99',highPrice:'101',priceChangePercent:'0'};
  else if(url.includes('/depth'))data={bids:[['100','30']],asks:[['101','10']]};
  else throw Error('optional derivative source unavailable');
  return{ok:true,json:async()=>data};
}};vm.createContext(ctx);vm.runInContext(source.slice(0,source.indexOf('function top4()')),ctx);return {ctx,urls};}
test('order book promise is awaited once, never fetched as [object Promise]',async()=>{const {ctx,urls}=context();const x=await ctx.loadPair('BTCUSDT','BTC','1h');assert.equal(x.bookImbalance,.5);assert.equal(x.dataQuality.orderBook,true);assert.ok(!urls.some(u=>u.includes('[object Promise]')));assert.equal(urls.filter(u=>u.includes('/depth')).length,1);});
test('missing derivatives remain unavailable instead of numeric zero',async()=>{const {ctx}=context();const x=await ctx.loadPair('BTCUSDT','BTC','1h');assert.equal(x.oi,null);assert.equal(x.oiChange,null);assert.equal(x.funding,null);assert.equal(ctx.fmt(x.funding),'Indisponível');});

function batchContext(respond){
  const urls=[];const ctx={window:{},document:{querySelector(){}},console:{warn(){}},Date,AbortController,setTimeout,clearTimeout,CustomEvent:class{},setInterval(){},fetch:async url=>{
    urls.push(url);const u=new URL(url);let value;
    if(u.searchParams.has('symbols'))value=await respond(JSON.parse(u.searchParams.get('symbols')));
    else if(u.pathname.includes('/klines'))value=Array.from({length:96},(_,i)=>[i*3600000,100,101,99,100,100,0,10000,0,60]);
    else if(u.pathname.includes('/ticker/24hr'))value=ticker(u.searchParams.get('symbol'));
    else if(u.pathname.includes('/depth'))value={bids:[['100','30']],asks:[['101','10']]};
    else if(u.pathname.includes('/openInterestHist'))value=[{sumOpenInterest:'100'},{sumOpenInterest:'102'}];
    else if(u.pathname.includes('/openInterest'))value={openInterest:'102'};
    else if(u.pathname.includes('/premiumIndex'))value={lastFundingRate:'0.0001'};
    else throw Error('unexpected URL');
    return{ok:true,json:async()=>value};
  }};vm.createContext(ctx);vm.runInContext(source.slice(0,source.indexOf('function top4()')),ctx);return{ctx,urls};
}
const pairs=['BTC','ETH','ZEC','AAVE','UNI','XLM'].map(k=>[k+'USDT',k]);
function ticker(symbol){return{symbol,lastPrice:'100',lowPrice:'99',highPrice:'101',priceChangePercent:'0'}}
test('one grouped ticker supplies six pairs without changing calculated data or score',async()=>{
  const b=batchContext(names=>names.map(ticker)),a=batchContext(names=>names.map(ticker));
  const batch=b.ctx.createTickerBatchReader()(pairs);
  const results=await Promise.all(pairs.map(([s,k])=>b.ctx.loadPair(s,k,'15m',batch)));
  const old=await Promise.all(pairs.map(([s,k])=>a.ctx.loadPair(s,k,'15m')));
  assert.equal(b.urls.filter(u=>u.includes('/ticker/24hr')).length,1);
  assert.equal(a.urls.filter(u=>u.includes('/ticker/24hr')).length,6);
  const clean=x=>{const {observedAt,...rest}=JSON.parse(JSON.stringify(x));return rest};
  assert.deepEqual(results.map(clean),old.map(clean));
});
test('missing or malformed symbol falls back to individual ticker rather than inventing prices',async()=>{
  const b=batchContext(names=>[ticker(names[0]),{...ticker(names[1]),lastPrice:'invalid'}]);
  const batch=b.ctx.createTickerBatchReader()(pairs.slice(0,3));
  const results=await Promise.all(pairs.slice(0,3).map(([s,k])=>b.ctx.loadPair(s,k,'15m',batch)));
  assert.ok(results.every(r=>r.price===100));
  assert.equal(b.urls.filter(u=>u.includes('/ticker/24hr?symbol=')).length,2);
});
test('failed grouped ticker uses original individual retrieval and is disabled for remainder of cycle',async()=>{
  const b=batchContext(()=>{throw Error('network unavailable')});
  const read=b.ctx.createTickerBatchReader();
  const batch=read(pairs);
  const results=await Promise.all(pairs.map(([s,k])=>b.ctx.loadPair(s,k,'15m',batch)));
  assert.equal(results.length,6);assert.equal(await read(pairs),null);
  assert.equal(b.urls.filter(u=>u.includes('/ticker/24hr?symbols=')).length,1);
  assert.equal(b.urls.filter(u=>u.includes('/ticker/24hr?symbol=')).length,6);
});
