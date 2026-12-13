# EP Intelligence — experimental only

XGBoost V1 and LightGBM V2. No production integration or order execution.
Export the result of export_training.sql to a private local CSV. Never commit the CSV, credentials or database connection strings to this public repository.

Python 3.11:
```sh
python -m venv .venv
. .venv/bin/activate
pip install -r ep_intelligence/requirements.txt
python ep_intelligence/run_benchmarks.py /private/training.csv --output /private/results.json
```

Current baseline uses contemporaneous buy/sell scores, not individual motor signals. Targets are observed favorable excursions, not realized profits or stop-first outcomes. A chronological 24h embargo separates training from testing. Incomplete windows and gaps over one hour are excluded. Observations may overlap; report effective sample sizes before promotion. New trial indicators need longer history.

Before production: verify runtime, data coverage, feature timestamps, fees, stop-first outcomes, calibration, walk-forward stability, and comparison with each official motor. No paid resources or automatic orders without explicit approval.
