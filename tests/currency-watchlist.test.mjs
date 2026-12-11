import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../currency-watchlist.js',import.meta.url),'utf8');
const key='ep_currency_watchlist_v1';
function boot(saved){const store=new Map(saved===undefined?[]:[[key,JSON.stringify(saved)]]);const window={};vm.runInNewContext(source,{window,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}});return {read:()=>JSON.parse(JSON.stringify(window.EPCurrencyWatchlist.getPairs(['BTC','ETH']))),store};}
test('explicitly empty watchlist survives reload',()=>{assert.deepEqual(boot([]).read(),[]);});
test('custom watchlist does not restore removed defaults',()=>{assert.deepEqual(boot([['ETHUSDT','ETH']]).read(),[['ETHUSDT','ETH']]);});
test('first visit uses defaults',()=>{assert.deepEqual(boot().read(),[['BTCUSDT','BTC'],['ETHUSDT','ETH']]);});
test('duplicates and retired TON are normalized',()=>{assert.deepEqual(boot(['ETH','ETHUSDT','TON']).read(),[['ETHUSDT','ETH']]);});
