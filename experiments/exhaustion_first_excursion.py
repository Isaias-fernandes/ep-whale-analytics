"""Read-only exploratory signal timing benchmark. Public Binance spot M5 data
in memory; no historical files, database writes, orders, or official EP signals.
Breakout proxy, not official five-motor replay. Fixed filters: six ATR extension,
one ATR obstacle clearance, wick exhaustion. Confirmed 2-bar swing pivots only.
All entries at next open, 0.20% round-trip cost, ambiguous intrabar first hits
reported separately. Requires pandas/numpy. H4 windows may overlap.
"""
import io,zipfile,urllib.request,concurrent.futures,datetime as dt
import pandas as pd,numpy as np
ASSETS='BTC ETH ZEC AAVE UNI NEAR'.split()
MONTHS=[(y,m) for y in (2025,2026) for m in (10,11)]
def fetch(item):
 sym,y,m=item; name=f'{sym}USDT-5m-{y}-{m:02d}'
 url=f'https://data.binance.vision/data/spot/monthly/klines/{sym}USDT/5m/{name}.zip'
 try:
  with urllib.request.urlopen(url,timeout=40) as r: raw=r.read()
  with zipfile.ZipFile(io.BytesIO(raw)) as z:
   d=pd.read_csv(z.open(z.namelist()[0]),header=None,usecols=[0,1,2,3,4,7],names=['t','o','h','l','c','v'])
  d['t']=pd.to_numeric(d['t']); d['t']=np.where(d.t>10**14,d.t//1000,d.t)
  d=d.astype({'t':'int64','o':'float64','h':'float64','l':'float64','c':'float64','v':'float64'})
  start=int(dt.datetime(y,m,1,tzinfo=dt.timezone.utc).timestamp()*1000); end=int(dt.datetime(y,m+1,1,tzinfo=dt.timezone.utc).timestamp()*1000)
  assert np.array_equal(d.t.values,np.arange(start,end,300000)),f'gap or timestamp {len(d)}'
  assert (d.l<=d[['o','c']].min(axis=1)).all() and (d.h>=d[['o','c']].max(axis=1)).all() and (d.l>0).all()
  return item,d,None
 except Exception as e:return item,None,str(e)
def first(a,p,side,threshold=.005):
 for k,(o,h,l,c) in enumerate(a,1):
  op=(o/p-1)*side
  if op>=threshold: return 'F',k*5
  if op<=-threshold: return 'A',k*5
  high=(h/p-1)*side; low=(l/p-1)*side; f=max(high,low)>=threshold; adv=min(high,low)<=-threshold
  if f or adv:return ('X' if f and adv else 'F' if f else 'A'),k*5
 return 'OPEN',None
def metrics(a,p,side):
 h=(a[:,1]/p-1)*side;l=(a[:,2]/p-1)*side
 f=max(0,np.max(np.maximum(h,l)))*100; adv=max(0,-np.min(np.minimum(h,l)))*100
 outcome,minutes=first(a,p,side)
 return f,adv,(a[-1,3]/p-1)*side*100-.20,outcome,minutes
def scan(d,sym,year):
 o,h,l,c,v=[d[x].to_numpy() for x in ['o','h','l','c','v']]
 prev=np.r_[c[0],c[:-1]];tr=np.maximum(h-l,np.maximum(abs(h-prev),abs(l-prev)))
 atr=pd.Series(tr).rolling(14).mean().to_numpy()
 rhi=pd.Series(h).shift().rolling(20).max().to_numpy();rlo=pd.Series(l).shift().rolling(20).min().to_numpy()
 vol=pd.Series(v).shift().rolling(20).mean().to_numpy()
 min60=pd.Series(l).rolling(60).min().to_numpy();max60=pd.Series(h).rolling(60).max().to_numpy()
 ph=np.zeros(len(d),bool);pl=np.zeros(len(d),bool)
 for i in range(2,len(d)-2):
  ph[i]=h[i]>max(h[i-2],h[i-1],h[i+1],h[i+2])
  pl[i]=l[i]<min(l[i-2],l[i-1],l[i+1],l[i+2])
 a=np.c_[o,h,l,c]; out=[];last=-99
 for i in range(2016,len(d)-49):
  if i-last<12 or not atr[i]>0 or not vol[i]>0 or v[i]<1.5*vol[i]:continue
  side=1 if c[i]>rhi[i] else -1 if c[i]<rlo[i] else 0
  if not side:continue
  last=i
  ext=(c[i]-min60[i] if side==1 else max60[i]-c[i])/atr[i]
  lo=max(2,i-2016);hi=i-1 # at i close, pivots through i-2 confirmed
  piv=h[lo:hi][ph[lo:hi]] if side==1 else l[lo:hi][pl[lo:hi]]
  dist=(piv-c[i])*side/atr[i];dist=dist[dist>0]; room=float(dist.min()) if dist.size else np.nan
  wick=(h[i]-max(o[i],c[i]) if side==1 else min(o[i],c[i])-l[i])/max(h[i]-l[i],1e-30)
  # fixed and independent of outcomes; unknown room is retained but not treated as proof of clearance
  filters={'base':True,'extension6':ext<=6,'room1':np.isnan(room) or room>=1,'combined':ext<=6 and (np.isnan(room) or room>=1),'exhaustion':not(ext>=4 and wick>=.35)}
  p=o[i+1]
  for n in [12,48]:
   m=metrics(a[i+1:i+1+n],p,side)
   out.append(dict(symbol=sym,year=year,horizon=n*5,side=side,extension=ext,room=room,wick=wick,mfe=m[0],mae=m[1],net=m[2],first=m[3],minutes=m[4],**filters))
 return out

def run():
 with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
  res=list(pool.map(fetch,[(s,y,m) for s in ASSETS for y,m in MONTHS]))
 valid={t:d for t,d,e in res if d is not None}
 print('FILES',len(valid),'of',len(res),'BARS',sum(len(x) for x in valid.values()),'ERRORS',[(t,e) for t,d,e in res if e],flush=True)
 rows=[]
 for sym in ASSETS:
  for year in (2025,2026):
   if (sym,year,10) not in valid or (sym,year,11) not in valid:continue
   d=pd.concat([valid[sym,year,10],valid[sym,year,11]],ignore_index=True)
   rows.extend(scan(d,sym,year))
 df=pd.DataFrame(rows)
 for year in (2025,2026):
  for hzn in (60,240):
   pool=df[(df.year==year)&(df.horizon==hzn)]
   for f in ['base','extension6','room1','combined','exhaustion']:
    z=pool[pool[f]]
    ct=z['first'].value_counts().to_dict()
    print(year,hzn,f,'n',len(z),'coverage',round(len(z)/len(pool)*100,2),'mae',round(z.mae.median(),4),'mfe',round(z.mfe.median(),4),'net',round(z.net.mean(),4),'first',ct,'Fpct',round((z['first']=='F').mean()*100,2),'p1',round((z.mfe>=1).mean()*100,2),'medMin',z.minutes.median(),flush=True)
   if hzn==60:
    for k,z in pool.groupby('side'):
     for f in ['base','combined']:
      zz=z[z[f]]
      print('SIDE',year,k,f,len(zz),round(zz.mae.median(),4),round(zz.mfe.median(),4),round(zz.net.mean(),4),zz['first'].value_counts().to_dict(),flush=True)
 print('DONE')

def self_check():
 assert first(np.array([[100,101,99,100]]),100,1)[0]=='X'
 assert first(np.array([[100,100.6,99.9,100.4]]),100,1)[0]=='F'
 assert first(np.array([[100,100.1,99.4,99.6]]),100,1)[0]=='A'
 assert first(np.array([[100,100.1,99.4,99.6]]),100,-1)[0]=='F'
 assert first(np.array([[100,100.1,99.9,100]]),100,1)[0]=='OPEN'
 assert first(np.array([[101,101,99,100]]),100,1)[0]=='F'

if __name__=='__main__':
 self_check()
 import sys
 if '--self-check' in sys.argv:
  print('6 logic checks passed')
 else:
  run()
