(()=>{'use strict';
const KEY='ep_currency_watchlist_v1';
let defaults=[];
const isTon=value=>['TON','TONUSDT'].includes(String(value??'').trim().toUpperCase().replace(/[^A-Z0-9]/g,''));
const normalize=value=>{
 const raw=String(value||'').trim().toUpperCase().replace(/\s+/g,'');
 if(!raw)return '';
 const pair=raw.endsWith('USDT')?raw:raw+'USDT';
 return !isTon(pair)&&/^[A-Z0-9]{2,20}USDT$/.test(pair)?pair:'';
};
const clean=list=>[...new Set((Array.isArray(list)?list:[]).map(x=>normalize(Array.isArray(x)?x[0]:x)).filter(Boolean))].map(s=>[s,s.slice(0,-4)]);
function read(){
 try{
  const saved=JSON.parse(localStorage.getItem(KEY)||'null');
  if(Array.isArray(saved)){
   const normalized=clean(saved);
   {
    if(JSON.stringify(saved)!==JSON.stringify(normalized))localStorage.setItem(KEY,JSON.stringify(normalized));
    return normalized;
   }
  }
 }catch{}
 return defaults.length?defaults.map(x=>x.slice()):[];
}
function save(pairs){
 if(!Array.isArray(pairs))return false;
 const normalized=clean(pairs);
 
 try{localStorage.setItem(KEY,JSON.stringify(normalized));}catch{return false;}
 window.dispatchEvent(new CustomEvent('ep-watchlist-changed',{detail:{pairs:normalized.map(x=>x.slice())}}));
 return true;
}
function mount(fallback){
 defaults=clean(fallback);
 const pair=document.getElementById('pair');
 if(!pair||document.getElementById('epWatchlistManager'))return;
 const panel=document.createElement('section');panel.id='epWatchlistManager';panel.className='ep-watchlist-manager';
 panel.innerHTML='<div class="ep-watchlist-heading"><div><b>Moedas monitoradas</b><small id="epWatchlistCount"></small></div><button type="button" id="epWatchlistToggle" aria-expanded="false">Gerenciar lista</button></div><div id="epWatchlistEditor" hidden><div class="ep-watchlist-add"><input id="epWatchlistInput" type="text" autocomplete="off" placeholder="Adicionar moeda, ex.: GRT ou GRTUSDT" aria-label="Moeda para adicionar"><button type="button" id="epWatchlistAdd">Adicionar</button></div><div class="ep-watchlist-actions"><button type="button" id="epWatchlistSelectAll">Selecionar todas</button><button type="button" id="epWatchlistRemoveSelected">Excluir selecionadas</button></div><div id="epWatchlistTags" class="ep-watchlist-tags"></div><label class="ep-watchlist-bulk-label" for="epWatchlistBulk">Ou substitua a lista completa (moedas separadas por vírgula)</label><textarea id="epWatchlistBulk" rows="3" placeholder="BTC, ETH, SOL, GRT"></textarea><div class="ep-watchlist-actions"><button type="button" id="epWatchlistReplace">Salvar lista completa</button><button type="button" class="ep-watchlist-reset">Restaurar lista padrão</button></div><small class="ep-watchlist-note">A lista fica salva neste navegador e é usada ao reabrir o EP.</small><small id="epWatchlistStatus" role="status" aria-live="polite"></small></div>';
 pair.insertAdjacentElement('afterend',panel);
 const editor=panel.querySelector('#epWatchlistEditor'),tags=panel.querySelector('#epWatchlistTags'),input=panel.querySelector('#epWatchlistInput'),bulk=panel.querySelector('#epWatchlistBulk'),status=panel.querySelector('#epWatchlistStatus');
 const setStatus=t=>{status.textContent=t;};
 function render(){
  const pairs=read();panel.querySelector('#epWatchlistCount').textContent=' • '+pairs.length+' ativas';
  tags.replaceChildren();
  for(const [symbol,label] of pairs){
   const chip=document.createElement('span');chip.className='ep-watchlist-chip';const check=document.createElement('input');check.type='checkbox';check.value=symbol;check.setAttribute('aria-label','Selecionar '+label);chip.append(check,document.createTextNode(label));
   const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remover '+label);remove.title='Remover '+label;
   remove.onclick=()=>{const next=read().filter(x=>x[0]!==symbol);if(!save(next))setStatus('Não foi possível salvar a lista neste navegador.');else{render();setStatus(label+' removida e salva.');}};
   chip.append(remove);tags.append(chip);
  }
 }
 panel.querySelector('#epWatchlistToggle').onclick=e=>{const opening=editor.hidden;editor.hidden=!opening;e.currentTarget.setAttribute('aria-expanded',String(opening));e.currentTarget.textContent=opening?'Fechar gerenciamento':'Gerenciar lista';};
 panel.querySelector('#epWatchlistSelectAll').onclick=()=>{const boxes=[...tags.querySelectorAll('input[type=checkbox]')];const next=boxes.some(b=>!b.checked);boxes.forEach(b=>{b.checked=next;});};
 panel.querySelector('#epWatchlistRemoveSelected').onclick=()=>{const selected=new Set([...tags.querySelectorAll('input[type=checkbox]:checked')].map(b=>b.value));if(!selected.size){setStatus('Selecione as moedas que deseja excluir.');return;}if(save(read().filter(x=>!selected.has(x[0])))){render();setStatus(selected.size+' moedas removidas e salvas.');}else setStatus('Não foi possível salvar a lista neste navegador.');};
 panel.querySelector('#epWatchlistAdd').onclick=()=>{
  if(isTon(input.value)){setStatus('TON foi retirada do EP e não pode ser adicionada novamente.');return;}
  const pairValue=normalize(input.value);if(!pairValue){setStatus('Informe um ticker válido, como BTC ou GRT.');return;}
  const current=read();if(current.some(x=>x[0]===pairValue)){setStatus(pairValue.slice(0,-4)+' já está na lista.');return;}
  if(save([...current,[pairValue,pairValue.slice(0,-4)]])){input.value='';render();setStatus(pairValue.slice(0,-4)+' adicionada e salva.');}
 };
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();panel.querySelector('#epWatchlistAdd').click();}};
 panel.querySelector('#epWatchlistReplace').onclick=()=>{
  const rawValues=bulk.value.split(/[\s,;]+/),removedTon=rawValues.some(isTon);
  const values=rawValues.map(x=>normalize(x)).filter(Boolean),next=clean(values);
  if(!next.length){setStatus(removedTon?'TON foi retirada; informe outras moedas para salvar a lista.':'Digite ao menos um ticker válido.');return;}
  if(save(next)){bulk.value='';render();setStatus(removedTon?'Lista salva; TON foi removida.':'Lista substituída e salva neste navegador.');}
 };
 panel.querySelector('.ep-watchlist-reset').onclick=()=>{
  try{localStorage.removeItem(KEY);}catch{}
  const pairs=defaults.map(x=>x.slice());window.dispatchEvent(new CustomEvent('ep-watchlist-changed',{detail:{pairs}}));render();setStatus('Lista padrão restaurada.');
 };
 render();
}
window.EPCurrencyWatchlist={getPairs:fallback=>{if(fallback)defaults=clean(fallback);return read().map(x=>x.slice());},mount};
})();