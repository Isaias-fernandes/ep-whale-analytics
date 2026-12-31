"""Experimental H1 retrospective only. Never use prices as trade recommendations.
Input is private TiDB H1 closed candles (no raw data committed). Features are
strictly point-in-time (decision at prior bar close; entry next bar open).
A 24-hour chronological purge separates train/calibration/test blocks.
This is not the EP motor signal dataset and does not prove live performance.
"""
import json, argparse, math
import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.linear_model import LogisticRegression
from xgboost import XGBClassifier
from lightgbm import LGBMClassifier

TARGETS=(.5,1,2,3,5,10)
H=24
FEATURES=['ret1','ret3','ret6','ret12','ret24','ema12','ema24','ema48','rsi14','atr14','volratio','std24','bbw24','obv12','range24']
def features(d):
    c=d.close
    f=pd.DataFrame(index=d.index)
    for n in (1,3,6,12,24):f[f'ret{n}']=c.pct_change(n)*100
    for n in (12,24,48):f[f'ema{n}']=c/c.ewm(span=n,adjust=False,min_periods=n).mean()-1
    ch=c.diff(); up=ch.clip(lower=0).rolling(14).mean();dn=-ch.clip(upper=0).rolling(14).mean()
    f['rsi14']=np.where(up+dn>0,up/(up+dn),.5)
    tr=pd.concat([d.high-d.low,(d.high-c.shift()).abs(),(d.low-c.shift()).abs()],axis=1).max(axis=1)
    f['atr14']=tr.rolling(14).mean()/c
    vol=d.volume.rolling(24).median();f['volratio']=d.volume/(vol.where(vol>0))
    f['std24']=c.pct_change().rolling(24).std()
    f['bbw24']=4*c.rolling(24).std()/c.rolling(24).mean()
    f['obv12']=(np.sign(ch)*d.volume).rolling(12).sum()/d.volume.rolling(12).sum().where(lambda x:x>0)
    f['range24']=(d.high.rolling(24).max()-d.low.rolling(24).min())/c
    return f
def prepare(raw):
    samples=[];manifest={}
    for symbol,entry in raw.items():
        d=pd.DataFrame(entry['candles'])
        if d.empty:manifest[symbol]={'raw':0,'eligible':0,'errors':entry['errors']};continue
        d['t']=pd.to_datetime(d.candleTime,utc=True,errors='coerce')
        for c in ('open','high','low','close','volume'):d[c]=pd.to_numeric(d[c],errors='coerce')
        d=d.sort_values('t')
        duplicate=d.t.duplicated(keep=False); dup=int(duplicate.sum());d=d[~duplicate].copy()
        valid=d[['open','high','low','close','volume']].apply(np.isfinite).all(axis=1)&(d.low>0)&(d.open>0)&(d.close>0)&(d.high>=d[['open','close']].max(axis=1))&(d.low<=d[['open','close']].min(axis=1))&(d.volume>=0)&d.t.notna()&(d.t.dt.minute==0)&(d.t.dt.second==0)
        invalid=int((~valid).sum());d=d[valid].reset_index(drop=True)
        # Drop any incomplete current bar. Timestamps represent opens.
        d=d[d.t+pd.Timedelta(hours=1)<=pd.Timestamp.now(tz='UTC')].reset_index(drop=True)
        gap=d.t.diff().ne(pd.Timedelta(hours=1)); gaps=max(0,int(gap.sum())-1)
        d['segment']=gap.cumsum()
        eligible=0
        for _,seg in d.groupby('segment'):
            seg=seg.reset_index(drop=True)
            if len(seg)<48+H:continue
            f=features(seg)
            for i in range(47,len(seg)-H):
                vec=f.loc[i,FEATURES].to_numpy(float)
                if not np.isfinite(vec).all():continue
                entry_open=seg.open.iloc[i+1]
                future=seg.iloc[i+1:i+1+H]
                buy=100*(future.high.to_numpy()/entry_open-1);sell=100*(1-future.low.to_numpy()/entry_open)
                advbuy=100*(1-future.low.to_numpy()/entry_open);advsell=100*(future.high.to_numpy()/entry_open-1)
                for direction,fav,adv in [('BUY',buy,advbuy),('SELL',sell,advsell)]:
                    row={'symbol':symbol,'t':seg.t.iloc[i]+pd.Timedelta(hours=1),'direction':direction,'mfe':max(0.,float(fav.max())),**dict(zip(FEATURES,vec))}
                    for v in TARGETS:
                        hit=np.flatnonzero(fav>=v);stop=np.flatnonzero(adv>=2)
                        # 2% stop is illustrative only; same candle order is unknown.
                        row[f'stopfirst_{v}']='AMBIGUOUS' if len(hit) and len(stop) and hit[0]==stop[0] else ('TARGET_FIRST' if len(hit) and (not len(stop) or hit[0]<stop[0]) else ('STOP_FIRST' if len(stop) else 'NEITHER'))
                    samples.append(row)
                eligible+=1
        manifest[symbol]={'raw':len(entry['candles']),'valid':len(d),'duplicate_rows':dup,'invalid':invalid,'gaps':gaps,'eligible_both_sides':eligible*2,'first':str(d.t.min()),'last':str(d.t.max()),'errors':entry['errors']}
    return pd.DataFrame(samples),manifest

def prob(model,a,b,c,y_a,y_b):
    model.fit(a,y_a)
    pb=np.clip(model.predict_proba(b)[:,1],1e-6,1-1e-6)
    pc=np.clip(model.predict_proba(c)[:,1],1e-6,1-1e-6)
    logit=lambda x:np.log(x/(1-x)).reshape(-1,1)
    if min(np.bincount(y_b,minlength=2))<20:return pc,False
    calibration=LogisticRegression(C=1.,random_state=42).fit(logit(pb),y_b)
    return calibration.predict_proba(logit(pc))[:,1],True
def metrics(y,p,base):
    return {'brier':float(brier_score_loss(y,p)),'baseline_brier':float(brier_score_loss(y,np.full(len(y),base))), 'average_precision':float(average_precision_score(y,p)),'test_prevalence':float(y.mean()),'roc_auc':float(roc_auc_score(y,p))}
def main():
    p=argparse.ArgumentParser();p.add_argument('input');p.add_argument('output');a=p.parse_args()
    df,manifest=prepare(json.load(open(a.input)));print('coverage',json.dumps(manifest),flush=True)
    if df.empty:raise SystemExit('No eligible complete windows')
    df=df.sort_values(['t','symbol','direction']).reset_index(drop=True)
    times=np.sort(df.t.unique());cut1=pd.Timestamp(times[int(len(times)*.6)]);cut2=pd.Timestamp(times[int(len(times)*.8)])
    purge=pd.Timedelta(hours=24)
    train=df[df.t+purge<cut1];cal=df[(df.t>=cut1)&(df.t+purge<cut2)];test=df[df.t>=cut2]
    output={'mode':'H1_CANDLE_ONLY_RETROSPECTIVE_NO_MOTOR_SIGNALS_NO_REAL_ORDERS','source':'TiDB H1 history, original venue not verified','target':'maximum favorable excursion within next 24 completed H1 bars, NOT profit/stop-first','cutoffs':[str(cut1),str(cut2)],'coverage':manifest,'samples':{'train':len(train),'calibration':len(cal),'test':len(test),'test_days':int(test.t.dt.floor('D').nunique())},'results':[]}
    for direction in ('BUY','SELL'):
        tr=train[train.direction==direction];ca=cal[cal.direction==direction];te=test[test.direction==direction]
        for target in TARGETS:
            ya=(tr.mfe>=target).astype(int).to_numpy();yb=(ca.mfe>=target).astype(int).to_numpy();yc=(te.mfe>=target).astype(int).to_numpy()
            item={'direction':direction,'target':target,'train':len(ya),'cal':len(yb),'test':len(yc),'positive_train':int(ya.sum()),'positive_cal':int(yb.sum()),'positive_test':int(yc.sum()),'stop_order_counts':te[f'stopfirst_{target}'].value_counts().to_dict()}
            if len(ya)<100 or len(yb)<50 or len(yc)<50 or min(np.bincount(ya,minlength=2))<20 or min(np.bincount(yc,minlength=2))<10:
                item['status']='INSUFFICIENT_CLASS_COVERAGE';output['results'].append(item);continue
            for name,model in [('XGBoost',XGBClassifier(n_estimators=150,max_depth=3,learning_rate=.05,n_jobs=2,random_state=42,verbosity=0)),('LightGBM',LGBMClassifier(n_estimators=150,num_leaves=15,learning_rate=.05,n_jobs=2,random_state=42,verbosity=-1))]:
                pc,calibrated=prob(model,tr[FEATURES].to_numpy(),ca[FEATURES].to_numpy(),te[FEATURES].to_numpy(),ya,yb)
                base=float(yb.mean())
                v=metrics(yc,pc,base)
                # Untimed overlapping windows inflate nominal observations. Also test
                # one sample per asset every UTC day (24h stride, same date alignment).
                stride=(te.t.dt.hour==0).to_numpy();ys=yc[stride]
                if len(ys)>=20 and min(np.bincount(ys,minlength=2))>=5:v['nonoverlap']=metrics(ys,pc[stride],base)|{'n':len(ys)}
                item[name]={'calibrated':calibrated,**v}
            item['status']='TRAINED_AND_HELD_OUT_TESTED';output['results'].append(item)
            print(direction,target, item['status'], {n:round(item[n]['brier'],4) for n in ('XGBoost','LightGBM')},'baseline',round(item['XGBoost']['baseline_brier'],4),flush=True)
    json.dump(output,open(a.output,'w'),indent=2,allow_nan=False)
if __name__=='__main__':main()
