// Experimental read-only display. No I/O, credentials, persistence or scheduling.
export const SCHEMA='EP_IGNITION_DISPLAY_V1';
const statuses=['WATCH','PRE_ALERT','NO_ALERT','ABSTAIN'];
const contexts=['AVAILABLE','UNKNOWN'];
const coverageKeys=['flow','vpin','btc','m5','m15','events'];
const choose=(v,values,fallback='UNKNOWN')=>values.includes(v)?v:fallback;
function stamp(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value))return null;
 const n=Date.parse(value);return Number.isFinite(n)&&new Date(n).toISOString()===value?n:null;
}
const code=(s,pattern)=>typeof s==='string'&&pattern.test(s)?s:null;
const knownReason=['COMPRESSED_ACCELERATION_WITH_CUSUM','BREAKOUT_VOLUME','BREAKOUT_ACCELERATION','NO_BREAKOUT','VOLUME_NOT_CONFIRMED','COOLDOWN','MISSING_DATA','INSUFFICIENT_HISTORY','STALE','GAP','INVALID_OHLCV','INVALID_TIME','DUPLICATE_CANDLE','OUT_OF_ORDER','INVALID_INPUT','INVALID_STATE','INVALID_SCANNER_ROW'];
const rowId=/^[A-Z0-9]{2,24}$/;
const sourceId=/^[A-Z0-9_]{1,32}$/;
export function normalizeDisplay(envelope,now=Date.now()){
 const absent={available:false,reason:'UNAVAILABLE',rows:[]};
 if(!Number.isFinite(now)||!envelope||envelope.schema!==SCHEMA||envelope.mode!=='SHADOW_ONLY'||!Array.isArray(envelope.rows)||envelope.rows.length>100)return absent;
 const gen=stamp(envelope.generatedAt);
 const cadence=envelope.hostCadenceMinutes;
 if(gen===null||gen>now||!Number.isSafeInteger(cadence)||cadence<1||cadence>1440)return {...absent,reason:'INVALID_ENVELOPE'};
 const valid=[],seen=new Set();let rejected=0;
 for(const r of envelope.rows){
  if(!r||!code(r.symbol,rowId)||!code(r.source,sourceId)||!statuses.includes(r.status)||seen.has(r.symbol)){rejected++;continue}
  const active=['WATCH','PRE_ALERT'].includes(r.status),dir=r.direction;
  if((r.status==='PRE_ALERT'?!['BUY','SELL'].includes(dir):dir!==null)){rejected++;continue}
  const obs=stamp(r.observedAt),close=stamp(r.candleCloseAt);
  if(obs===null||obs>gen||close!==null&&(close>obs||close%60000!==0)||active&&close===null){rejected++;continue}
  const covered=Object.fromEntries(coverageKeys.map(k=>[k,choose(r.quality?.coverage?.[k],contexts)]));
  const coverageAll=Object.values(covered).every(v=>v==='AVAILABLE');
  const elapsedMs=now-obs,delayMs=close===null?null:obs-close;
  const stale=elapsedMs>(cadence+1)*60000||now-gen>(cadence+1)*60000;
  const priceAdvance=typeof r.features?.traveledPct==='number'&&Number.isFinite(r.features.traveledPct)?r.features.traveledPct:null;
  valid.push({symbol:r.symbol,source:r.source,status:r.status,direction:dir,observedAt:obs,candleCloseAt:close,elapsedMs,delayMs,stale,
    reason:choose(r.reason,knownReason),coverage:covered,coverageCompleteness:coverageAll?'COMPLETE':'PARTIAL',
    quality:choose(r.quality?.classification,['BOTH_ALIGNED','OPPOSED','INCOMPLETE','MIXED']),
    m5:choose(r.quality?.m5?.status,['ALIGNED','OPPOSED','MIXED','UNAVAILABLE']),
    m15:choose(r.quality?.m15?.status,['ALIGNED','OPPOSED','MIXED','UNAVAILABLE']),
    btc:choose(r.quality?.btc,['RANGE','ALIGNED','OPPOSED']),
    eventRisk:choose(r.quality?.eventRisk?.status,['EVENT_WINDOW','NO_KNOWN_ACTIVE_WINDOW']),
    exhaustion:choose(r.features?.exhaustion,['HIGH','WATCH','LOW']),traveledPct:priceAdvance});
  seen.add(r.symbol);
 }
 return {available:true,generatedAt:gen,hostCadenceMinutes:cadence,rows:valid,rejected,stale:now-gen>(cadence+1)*60000};
}
const LABEL={WATCH:'OBSERVAÇÃO · sem direção',PRE_ALERT:'PRÉ-ALERTA experimental',NO_ALERT:'Sem alerta',ABSTAIN:'Abstenção',UNKNOWN:'Desconhecido',AVAILABLE:'Disponível',COMPLETE:'Completa',PARTIAL:'Parcial',BOTH_ALIGNED:'M5 e M15 alinhados',OPPOSED:'Contrário',INCOMPLETE:'Incompleta',MIXED:'Misto',ALIGNED:'Alinhado',UNAVAILABLE:'Indisponível',RANGE:'Lateral',EVENT_WINDOW:'Janela de evento conhecida',NO_KNOWN_ACTIVE_WINDOW:'Sem janela conhecida (cobertura não garantida)',HIGH:'Alta',LOW:'Baixa',BUY:'Pressão de alta',SELL:'Pressão de baixa'};
const lbl=v=>LABEL[v]??LABEL.UNKNOWN;
const formatDate=v=>v===null?'—':new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'}).format(new Date(v));
const minutes=v=>v===null?'—':(v/60000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' min';
function node(d,tag,s){const e=d.createElement(tag);if(s!==undefined)e.textContent=s;return e;}
export function renderIgnition(container,envelope=null,now=Date.now()){
 if(!container)return;
 const d=container.ownerDocument,m=normalizeDisplay(envelope,now);
 container.replaceChildren();
 container.append(node(d,'p','Módulo experimental · leitura somente · não altera motores, decisões, sinais ou ordens.'));
 if(!m.available){
  container.append(node(d,'p',m.reason==='INVALID_ENVELOPE'?'Dados indisponíveis: formato ou relógio inválido.':'Dados indisponíveis: adaptador de leitura autorizado ainda não conectado.'));
  return;
 }
 container.append(node(d,'p','Último lote informado: '+formatDate(m.generatedAt)+' (Brasília). Cadência do coletor informada: '+m.hostCadenceMinutes+' min. Referência M1 não significa entrega M1.'+(m.stale?' Lote desatualizado.':'')));
 container.append(node(d,'p','Registros válidos: '+m.rows.length+'; descartados: '+m.rejected+'. Cobertura de ativos esperados não informada; não presumir cobertura total.'));
 if(!m.rows.length){container.append(node(d,'p','Nenhum registro válido recebido.'));return;}
 const wrapper=node(d,'div');wrapper.className='ignition-display-scroll';const table=node(d,'table'),body=node(d,'tbody'),head=node(d,'thead'),hr=node(d,'tr');
 table.append(node(d,'caption','Estado reportado de cada ativo; horários em Brasília. Não é previsão.'));for(const title of ['Ativo / origem','Estado','Observação e vela','Atraso e idade','Cobertura','Qualidade / exaustão / eventos']){let th=node(d,'th',title);th.scope='col';hr.append(th)}head.append(hr);table.append(head,body);
 for(const r of m.rows){
  let tr=node(d,'tr'),sym=node(d,'th',r.symbol+' · '+r.source);sym.scope='row';tr.append(sym);
  const parts=[
   (r.stale?'DESATUALIZADO · ':'')+lbl(r.status)+(r.direction?' · '+lbl(r.direction):''),
   'Observado '+formatDate(r.observedAt)+' · fechamento '+formatDate(r.candleCloseAt),
   'Atraso observado − fechamento: '+minutes(r.delayMs)+' · idade: '+minutes(r.elapsedMs),
   lbl(r.coverageCompleteness)+' · '+coverageKeys.map(k=>k+' '+lbl(r.coverage[k])).join(' / '),
   lbl(r.quality)+' · M5 '+lbl(r.m5)+' · M15 '+lbl(r.m15)+' · BTC '+lbl(r.btc)+' · Exaustão '+(r.exhaustion==='WATCH'?'Atenção':lbl(r.exhaustion))+' · '+lbl(r.eventRisk)+(r.traveledPct===null?'':' · avanço desde extremo causal: '+r.traveledPct.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%')
  ];
  for(const t of parts)tr.append(node(d,'td',t));body.append(tr);
 }
 wrapper.append(table);container.append(wrapper);
}
