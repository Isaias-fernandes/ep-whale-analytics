import {analyzeRadar,compatible,PERIODS,PRIORITY} from './btc-contagion-core.mjs';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const dt=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const prop=v=>typeof v==='number'&&Number.isFinite(v);
const pct=v=>prop(v)?(v>0?'+':'')+fmt.format(v)+'%':'—';
const pp=v=>prop(v)?(v>0?'+':'')+fmt.format(v)+' p.p.':'—';
const ratio=v=>prop(v)?fmt.format(v)+'×':'—';
const time=v=>prop(v)?dt.format(new Date(v)):'—';
const LABEL={ALTA_BTC:'Impulso de alta do BTC',BAIXA_BTC:'Impulso de baixa do BTC',BTC_SEM_IMPULSO:'BTC sem impulso forte',SEM_COBERTURA:'Sem cobertura recente',AMPLIFICA_ALTA:'Amplifica alta',AMPLIFICA_BAIXA:'Amplifica baixa',ACOMPANHA_ALTA:'Acompanha alta',ACOMPANHA_BAIXA:'Acompanha baixa','REAÇÃO_MENOR':'Reação menor à alta',RESISTENCIA_RELATIVA:'Resistência relativa',RESISTENCIA_CONTRARIA:'Resiste / diverge da baixa',DIVERGENCIA_BAIXISTA:'Diverge da alta',REFERENCIA_NAO_VOLATIL:'Referência (fora da amplitude)'};
const REASON={PERIODO_INCOMPATIVEL:'Escolha candles de período menor no controle Tempo gráfico.',BTC_FORA_DA_LISTA:'Inclua BTC na lista monitorada para comparar.',BTC_SEM_VELA_FECHADA_RECENTE:'BTC sem candle fechado e atualizado para esta janela; aguarde a coleta existente.'};
function node(tag,text='',cls=''){const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;}
function ptext(row){return LABEL[row.state]??row.state;}
function hist(v){return v?.n>=8?pct(v.btcMedian)+' BTC → '+pct(v.altMedian)+' ativo · '+ratio(v.ratioMedian)+' · n='+v.n:'amostra '+(v?.n??0)+'/8';}
function render(r){
 const summary=$('btcRadarCentral'),status=$('btcRadarStatus'),tbody=$('btcRadarRows'),sel=$('btcRadarPeriod');
 if(!summary||!status||!tbody||!sel)return;
 const sourceLabel='Spot Binance · '+r.source+' → '+r.period+' · leitura em tempo gráfico';
 const info=r.reason?REASON[r.reason]:(LABEL[r.mode]+' | BTC '+pct(r.btcRet)+' | mediana altcoins '+pct(r.medianAlt)+' | '+r.covered+'/'+r.expected+' com cobertura.');
 status.textContent=sourceLabel+' | fechamento '+time(r.end)+' (Brasília). '+info;
 summary.replaceChildren(node('p',info,'btc-radar-summary'));
 if(!r.reason){
  const direction=r.mode==='ALTA_BTC'||r.mode==='BAIXA_BTC';
  summary.append(node('p',direction?'Movimento simultâneo: '+r.aligned+'/'+r.covered+' acompanham; '+r.amplified+' amplificam (≥1,25×). Limite provisório de impulso BTC: '+pct(r.threshold)+'.':'Sem impulso no limite provisório '+pct(r.threshold)+'. Não forçar cenário.'));
  const valid=r.rows.filter(x=>!x.excluded&&prop(x.ret));
  const byFactor=valid.filter(x=>prop(x.factor)&&x.factor>0).sort((a,b)=>b.factor-a.factor).slice(0,3);
  if(direction&&byFactor.length)summary.append(node('p','Maiores reações: '+byFactor.map(x=>x.symbol.replace('USDT','')+' '+pct(x.ret)+' ('+ratio(x.factor)+')').join(' · ')));
  const priority=r.rows.filter(x=>x.priority);
  if(priority.length)summary.append(node('p',priority.map(x=>x.symbol.replace('USDT','')+' '+pct(x.ret)).join(' · '),'btc-radar-priority'));
 }
 const order=r.rows.slice().sort((a,b)=>Number(b.priority)-Number(a.priority)||(a.priority&&b.priority?PRIORITY.indexOf(a.symbol)-PRIORITY.indexOf(b.symbol):a.symbol.localeCompare(b.symbol)));
 tbody.replaceChildren(...order.map(x=>{
  const row=node('tr');const sym=node('th',x.symbol.replace('USDT','/USDT')+(x.priority?' ★':''));sym.scope='row';row.append(sym);
  for(const txt of [pct(x.ret),pp(x.relative),ratio(x.factor),ptext(x),hist(x.history?.up),hist(x.history?.down)])row.append(node('td',txt));
  return row;
 }));
}
let preferred='15m',queued=false;
function refresh(){
 const app=window.CryptoApp,tf=$('tf')?.value||'15m',sel=$('btcRadarPeriod');if(!sel)return;
 const allowed=Object.keys(PERIODS).filter(p=>compatible(tf,p));
 for(const o of sel.options)o.disabled=!allowed.includes(o.value);
 const period=allowed.includes(preferred)?preferred:(allowed[0]??tf);
 sel.value=period;
 render(analyzeRadar({data:app?.getData?.(),pairs:app?.getPairs?.()??[],source:tf,period,now:Date.now()}));
}
function queue(){if(queued)return;queued=true;setTimeout(()=>{queued=false;refresh()},150);}
$('btcRadarPeriod')?.addEventListener('change',e=>{preferred=e.target.value;queue()});
$('tf')?.addEventListener('change',queue);
window.addEventListener('crypto-data-updated',queue);
window.addEventListener('ep-watchlist-changed',queue);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue()});
setInterval(()=>{if(!document.hidden)queue()},30000);
refresh();
