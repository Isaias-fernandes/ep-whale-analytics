"""Offline shadow benchmark. Input CSV: observed_at, asset, price, direction, numeric features prefixed f_.
Labels: first observed target within 24h; incomplete/gapped windows excluded.
No orders, database writes or production changes.
"""
import argparse
import json
import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score, brier_score_loss
from xgboost import XGBClassifier
from lightgbm import LGBMClassifier

def prepare(df, target):
    df = df.copy()
    df["observed_at"] = pd.to_datetime(df["observed_at"], utc=True)
    df = df.sort_values("observed_at").reset_index(drop=True)
    df["label"] = np.nan
    df["hit_minutes"] = np.nan
    for _, g in df.groupby(["asset"] + (["market"] if "market" in df else [])):
        t = g.observed_at.astype("int64").to_numpy() // 10**9
        p = g.price.to_numpy(dtype=float)
        for i, idx in enumerate(g.index):
            direction = str(df.at[idx, "direction"]).upper()
            if direction not in ("BUY", "SELL") or not np.isfinite(p[i]) or p[i] <= 0:
                continue
            end = np.searchsorted(t, t[i]+86400, side="right")
            if end <= i+1 or t[-1] < t[i]+86400:
                continue
            if t[i]+86400-t[end-1] > 3600 or np.diff(t[i:end]).max() > 3600:
                continue
            if not np.isfinite(p[i:end]).all() or (p[i:end] <= 0).any():
                continue
            ret = (p[i+1:end]/p[i]-1)*100*(1 if direction=="BUY" else -1)
            hits = np.flatnonzero(ret >= target)
            df.at[idx,"label"] = int(len(hits)>0)
            if len(hits):
                df.at[idx,"hit_minutes"] = (t[i+1+hits[0]]-t[i])/60
    return df.dropna(subset=["label"])

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--target", type=float, default=1)
    args = ap.parse_args()
    if args.target <= 0: raise ValueError("target must be positive")
    df = prepare(pd.read_csv(args.csv), args.target)
    features = [c for c in df if c.startswith("f_")]
    if not features or df.empty: raise ValueError("No eligible data/features")
    times = df.observed_at.sort_values().unique()
    cutoff = pd.Timestamp(times[int(len(times)*.8)])
    train = df[df.observed_at < cutoff-pd.Timedelta(hours=24)]
    test = df[df.observed_at >= cutoff]
    results = []
    for direction in ("BUY","SELL"):
        a = train[train.direction.str.upper()==direction]
        b = test[test.direction.str.upper()==direction]
        if len(a)<100 or len(b)<30 or a.label.nunique()<2 or b.label.nunique()<2:
            results.append({"direction":direction,"status":"insufficient data","train":len(a),"test":len(b)})
            continue
        for name, model in [("xgboost",XGBClassifier(n_estimators=150,max_depth=3,learning_rate=.05,n_jobs=2,random_state=42)),("lightgbm",LGBMClassifier(n_estimators=150,num_leaves=15,learning_rate=.05,n_jobs=2,random_state=42,verbosity=-1))]:
            model.fit(a[features],a.label.astype(int))
            prob=model.predict_proba(b[features])[:,1]
            results.append({"model":name,"direction":direction,"train":len(a),"test":len(b),"base_rate":float(b.label.mean()),"average_precision":float(average_precision_score(b.label,prob)),"brier":float(brier_score_loss(b.label,prob))})
    print(json.dumps({"target_pct":args.target,"cutoff":str(cutoff),"results":results},indent=2))

if __name__=="__main__":
    main()
