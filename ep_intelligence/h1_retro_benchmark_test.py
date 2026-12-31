import unittest
import numpy as np
import pandas as pd
from h1_retro_benchmark import features, prepare, FEATURES

def fixture(n=100):
    times=pd.date_range('2025-01-01',periods=n,freq='h',tz='UTC')
    return {'BTCUSDT':{'errors':[],'candles':[{'symbol':'BTCUSDT','interval':'1h','candleTime':str(t),'open':100+i*.1,'high':101+i*.1,'low':99+i*.1,'close':100+i*.1,'volume':1000+i} for i,t in enumerate(times)]}}
class TestH1(unittest.TestCase):
    def test_features_never_use_future(self):
        raw=fixture()['BTCUSDT']['candles']
        a=pd.DataFrame(raw); b=a.copy();b.loc[65:,['open','high','low','close']]*=10
        np.testing.assert_allclose(features(a).loc[:64,FEATURES],features(b).loc[:64,FEATURES],equal_nan=True)
    def test_windows_exclude_gaps_and_duplicate_times(self):
        clean=fixture(); d,m=prepare(clean);self.assertEqual(len(d),2*(100-47-24))
        dirty=fixture();dirty['BTCUSDT']['candles'].pop(50);d2,m2=prepare(dirty)
        self.assertTrue(d2.empty); self.assertEqual(m2['BTCUSDT']['gaps'],1)
    def test_labels_follow_entry_open_after_decision(self):
        d,_=prepare(fixture());r=d.iloc[0]
        self.assertEqual(r.direction,'BUY');self.assertEqual(str(r.t),'2025-01-03 00:00:00+00:00')
        self.assertAlmostEqual(r.mfe,100*((101+71*.1)/(100+48*.1)-1))
if __name__=='__main__':unittest.main()
