import subprocess,json,urllib.parse,concurrent.futures,pathlib,argparse,os
base="https://ep-whale-api.isaiasf59.workers.dev/analytics/candles"
symbols=['BTCUSDT','ETHUSDT','ZECUSDT','AAVEUSDT','UNIUSDT','TIAUSDT','QNTUSDT','SANDUSDT','XLMUSDT']
def get(symbol):
    records=[];before=None;errors=[]
    for page in range(3):
        args={'symbol':symbol,'interval':'1h','limit':500}
        if before:args['before']=before
        url=base+'?'+urllib.parse.urlencode(args)
        try:
            p=subprocess.run(['curl','--fail','--silent','--show-error','--max-time','20',url],capture_output=True,text=True,timeout=22)
            if p.returncode: raise RuntimeError(p.stderr[:110])
            j=json.loads(p.stdout);rows=j.get('candles',[])
            if not j.get('ok') or not isinstance(rows,list):raise RuntimeError('invalid data')
            if not rows:break
            if any(x.get('symbol')!=symbol or x.get('interval')!='1h' for x in rows):raise RuntimeError('wrong source scope')
            first=rows[0]['candleTime']
            if before and first>=before:raise RuntimeError('cursor repeated')
            records.extend(rows);before=first
            if len(rows)<500:break
        except Exception as e:errors.append(str(e));break
    records.sort(key=lambda x:x['candleTime'])
    return symbol,records,errors
parser=argparse.ArgumentParser(description='Read bounded EP TiDB H1 data into a private temporary file')
parser.add_argument('output',help='Private absolute path outside the repo (do not commit raw data)')
args=parser.parse_args()
if not pathlib.Path(args.output).is_absolute():parser.error('Use private absolute output path')
os.umask(0o077)
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    result=dict()
    for symbol,rows,errors in pool.map(get,symbols):
        result[symbol]={'candles':rows,'errors':errors}
        print(symbol,len(rows),rows[0]['candleTime'] if rows else None,rows[-1]['candleTime'] if rows else None,errors,flush=True)
pathlib.Path(args.output).write_text(json.dumps(result))
