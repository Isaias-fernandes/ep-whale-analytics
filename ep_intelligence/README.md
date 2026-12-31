# EP Intelligence — experimental only

XGBoost V1 and LightGBM V2. No production integration or order execution.
Legacy score experiment only: the former export_training.sql references the old database structure. Do not run it against Supabase under the EP TiDB-only historical policy. Never commit the CSV, credentials or database connection strings to this public repository.

Python 3.11:
```sh
python -m venv .venv
. .venv/bin/activate
pip install -r ep_intelligence/requirements.txt
python ep_intelligence/run_benchmarks.py /private/training.csv --output /private/results.json
```

Current baseline uses contemporaneous buy/sell scores, not individual motor signals. Targets are observed favorable excursions, not realized profits or stop-first outcomes. A chronological 24h embargo separates training from testing. Incomplete windows and gaps over one hour are excluded. Observations may overlap; report effective sample sizes before promotion. New trial indicators need longer history.

Before production: verify runtime, data coverage, feature timestamps, fees, stop-first outcomes, calibration, walk-forward stability, and comparison with each official motor. No paid resources or automatic orders without explicit approval.

## TiDB-only H1 retrospective baseline (2026-12-30)

Separate candle-only experiment: `read_tidb_h1.py` retrieves up to three bounded H1 pages per nine configured assets from the EP TiDB read API. `h1_retro_benchmark.py` trains XGBoost and LightGBM on 15 candle features, six favorable-excursion thresholds, BUY and SELL separately. It excludes gapped/duplicate/invalid candles, requires at least 48 prior contiguous bars and 24 subsequent ones, and uses the next H1 open for entry. Train/calibration/test are chronological with a 24h purge. Brier score and average precision are compared against an empirical constant; a non-overlapping daily subsample is separately measured. Same-bar stop/target order remains ambiguous. H1 venue provenance is not confirmed, and this is not official motor signal or real fill data. No live predictions, leverage, exchange orders or production changes are authorized by this benchmark.

```sh
python ep_intelligence/read_tidb_h1.py /private/h1_input.json
python ep_intelligence/h1_retro_benchmark.py /private/h1_input.json /private/h1_metrics.json
(cd ep_intelligence && python -m unittest h1_retro_benchmark_test.py)
```

The output is a private temporary evaluation; never commit raw H1 data, results, fitted models, credentials or historical records. Persist any operational experiment history only in TiDB. The workflow is not automatically invoked. Do not promote unless future, independent evidence supports improvement and source/timestamp coverage is sufficient.
