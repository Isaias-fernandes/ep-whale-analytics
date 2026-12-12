(()=>{const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;const sma=(a,p)=>a.length>=p?avg(a.slice(-p)):NaN;const stdev=(a,p)=>{if(a.length<p)return NaN;let w=a.slice(-p),m=avg(w);return Math.sqrt(avg(w.map(x=>(x-m)**2)))};const atr=(c,p=20)=>{if(c.length<p+1)return NaN;let a=[];for(let i=1;i<c.length;i++)a.push(Math.max(c[i].h-c[i].l,Math.abs(c[i].h-c[i-1].c),Math.abs(c[i].l-c[i-1].c)));return avg(a.slice(-p))};function linSlope(a,p=12){if(a.length<p)return 0;let w=a.slice(-p),mx=(p-1)/2,my=avg(w),num=0,den=0;for(let i=0;i<p;i++){let dx=i-mx;num+=dx*(w[i]-my);den+=dx*dx}return den?num/den:0}function technical(asset,dir){let sig=asset.signal||{},sameDir=sig.dir===dir,s=sameDir?+(sig.score||0):0,macd=+(asset.macd?.h||0),p=+asset.price,vw=+asset.vwap,rsi=+(asset.rsi||50),cci=+(asset.cci||0),aligned=(dir==='BUY'?macd>0:macd<0)&&(dir==='BUY'?p>vw:p<vw),mom=dir==='BUY'?(rsi>=50||cci>0):(rsi<=50||cci<0);let strength=(s>=85?3:s>=75?2:s>=65?1:0)+(aligned?2:0)+(mom?1:0);return{name:'Técnico principal',dir:aligned&&mom&&sameDir?dir:'NEUTRAL',ok:aligned&&mom&&sameDir&&s>=70,strength,detail:sameDir?`score ${Math.round(s)} • MACD/VWAP ${aligned?'alinhados':'mistos'}`:`direção principal ${sig.dir||'NEUTRAL'} diverge de ${dir}`}}
// Motor 2 V2. Binance includes the forming candle at the end of each snapshot.
function structure(c,dir){
  const result=(d,detail)=>({name:'Motor 2 V2 · '+detail,dir:d,ok:d!=='NEUTRAL'&&d===dir,strength:d==='NEUTRAL'?0:3,detail});
  const bars=(c||[]).slice(-37,-1);
  if(bars.length<36||bars.some((x,i)=>![x.o,x.h,x.l,x.c,x.v,x.t].every(Number.isFinite)||
    x.l<=0||x.v<0||x.h<Math.max(x.o,x.c)||x.l>Math.min(x.o,x.c)||
    (i>0&&x.t-bars[i-1].t!==bars[1].t-bars[0].t)||bars[1].t<=bars[0].t))
    return result('NEUTRAL','histórico insuficiente ou inválido');
  const b=bars[35], a=bars[34], prev=bars.slice(0,35), base=prev.slice(-20);
  const high=xs=>Math.max(...xs.map(x=>x.h)), low=xs=>Math.min(...xs.map(x=>x.l));
  const atr=prev.slice(-14).reduce((s,x,i)=>s+Math.max(x.h-x.l,Math.abs(x.h-bars[20+i].c),Math.abs(x.l-bars[20+i].c)),0)/14;
  const volume=base.reduce((s,x)=>s+x.v,0)/20;
  if(!atr||!volume||!b.v)return result('NEUTRAL','sem liquidez ou variação');
  const rising=b.c>b.o&&b.c>a.c, flow=b.v>=1.2*volume;
  const buys=[], sells=[];
  if(a.c>bars[29].c&&a.c-a.o>=atr&&b.c<b.o&&b.o<a.c&&b.c>a.o&&b.o-b.c<=(a.c-a.o)*0.5)
    sells.push('Harami de baixa');
  const flag=prev.slice(-5), top=bars[29].c;
  if(rising&&flow&&top>=1.06*bars[21].c&&low(flag)>=top*.95&&a.c<top&&high(flag)<=bars[29].h&&b.c>high(flag))
    buys.push('Bull Flag');
  const peaks=[], bottoms=[];
  for(let i=1;i<34;i++){
    if(prev[i].h>prev[i-1].h&&prev[i].h>prev[i+1].h)peaks.push(i);
    if(prev[i].l<prev[i-1].l&&prev[i].l<prev[i+1].l)bottoms.push(i);
  }
  if(peaks.length>=3){
    const [i,j,k]=peaks.slice(-3);
    const support=low(prev.slice(i+1,k));
    if(j-i>=3&&k-j>=3&&prev[i].h>prev[j].h&&prev[j].h>prev[k].h&&a.c>=support&&b.c<support&&b.c<b.o)
      sells.push('Three Falling Peaks');
  }
  const resistance=high(base);
  if(rising&&flow&&b.c>resistance)buys.push('Rompimento de compra');
  const obv=n=>bars.slice(-n).reduce((s,x,i)=>s+Math.sign(x.c-bars[35-n+i].c)*x.v,0);
  if(bottoms.length>=3){
    const [i,j,k]=bottoms.slice(-3);
    if(j-i>=3&&k-j>=3&&prev[i].l<prev[j].l&&prev[j].l<prev[k].l&&
       rising&&flow&&b.c>=resistance-.5*atr&&b.c<=resistance&&obv(3)>0&&obv(10)>0)
      buys.push('TRV antecipado');
  }
  if(buys.length&&sells.length)return result('NEUTRAL','conflito');
  return buys.length?result('BUY',buys.join(' + ')):sells.length?result('SELL',sells.join(' + ')):result('NEUTRAL','sem padrão');
}
function volatility(c,dir){if(!c||c.length<66)return{name:'Volatilidade / Supersinal',dir:'NEUTRAL',ok:false,strength:0,detail:'aguardando 66 candles'};let close=c.map(x=>x.c),m21=sma(close,21),sd=[];for(let i=55;i<close.length;i++)sd.push(stdev(close.slice(0,i+1),56));let sdNow=sd.at(-1),sdAvg=sma(sd,10),p=close.at(-1),d=p>m21&&sdNow<=sdAvg?'BUY':p<m21&&sdNow>=sdAvg?'SELL':'NEUTRAL',strength=d==='NEUTRAL'?0:Math.abs(sdNow-sdAvg)/(sdAvg||1)>.08?3:2;return{name:'Volatilidade / Supersinal',dir:d,ok:d===dir,strength,detail:`MMS21 ${p>m21?'acima':'abaixo'} • vol ${sdNow<=sdAvg?'estabiliza':'expande'}`}}function squeeze(c,dir){if(!c||c.length<30)return{name:'Bollinger / Keltner',dir:'NEUTRAL',ok:false,strength:0,detail:'histórico insuficiente'};let cl=c.map(x=>x.c),p=cl.at(-1),mid=sma(cl,20),sd=stdev(cl,20),at=atr(c,20);if(!Number.isFinite(mid)||!Number.isFinite(sd)||!Number.isFinite(at))return{name:'Bollinger / Keltner',dir:'NEUTRAL',ok:false,strength:0,detail:'sem cálculo'};let bu=mid+2*sd,bl=mid-2*sd,ku=mid+1.5*at,kl=mid-1.5*at,sq=bu<ku&&bl>kl;let prevCl=cl.slice(0,-1),pm=sma(prevCl,20),ps=stdev(prevCl,20),pc=c.slice(0,-1),pa=atr(pc,20),prevSq=Number.isFinite(pm)&&Number.isFinite(ps)&&Number.isFinite(pa)&&(pm+2*ps<pm+1.5*pa&&pm-2*ps>pm-1.5*pa),d=p>bu?'BUY':p<bl?'SELL':(!sq&&prevSq&&p>mid?'BUY':!sq&&prevSq&&p<mid?'SELL':'NEUTRAL'),strength=(p>bu||p<bl)?3:(prevSq&&!sq)?2:0;return{name:'Bollinger / Keltner',dir:d,ok:d===dir,strength,detail:sq?'compressão ativa':prevSq&&!sq?'saída de compressão':p>bu?'breakout banda superior':p<bl?'breakout banda inferior':'sem gatilho'}}function flow(asset,market,dir){let vol=+(asset.vol??asset.volRatio??1),d='NEUTRAL',strength=0,detail='';if(market==='crypto'){let f=+(asset.flow||0),book=+(asset.bookImbalance||0),oi=+(asset.oiChange||0),buy=(f>.02?1:0)+(book>.04?1:0)+(oi>.2&&+(asset.change||0)>0?1:0)+(vol>=1.2?1:0),sell=(f<-.02?1:0)+(book<-.04?1:0)+(oi>.2&&+(asset.change||0)<0?1:0)+(vol>=1.2?1:0);d=buy>sell&&buy>=2?'BUY':sell>buy&&sell>=2?'SELL':'NEUTRAL';strength=Math.max(buy,sell);detail=`fluxo ${(f*100).toFixed(1)}% • book ${(book*100).toFixed(1)}% • vol ${vol.toFixed(2)}x`}else{let ch=+(asset.change||0),trend=+(asset.trend||0),buy=(ch>0?1:0)+(trend>0?1:0)+(vol>=1.2?1:0),sell=(ch<0?1:0)+(trend<0?1:0)+(vol>=1.2?1:0);d=buy>sell&&buy>=2?'BUY':sell>buy&&sell>=2?'SELL':'NEUTRAL';strength=Math.max(buy,sell);detail=`variação ${ch.toFixed(2)}% • vol ${vol.toFixed(2)}x`}return{name:'Volume / fluxo',dir:d,ok:d===dir,strength,detail}}function analyze(asset,market='crypto',dir=(asset?.signal?.dir||'NEUTRAL')){let c=asset?.candles||[],motors=[technical(asset,dir),structure(c,dir),volatility(c,dir),squeeze(c,dir),flow(asset,market,dir)],agree=motors.filter(m=>m.ok).length,available=motors.filter(m=>m.dir!=='NEUTRAL'||!m.detail.includes('insuficiente')).length;return{dir,motors,agree,available,technical:motors[0],structure:motors[1],volatility:motors[2],squeeze:motors[3],flow:motors[4]}}window.EPConfluence={analyze}})();