"""Run independent target benchmarks on a local, private CSV."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

def main():
    p = argparse.ArgumentParser()
    p.add_argument("csv", type=Path)
    p.add_argument("--output", type=Path, default=Path("benchmark_results.json"))
    a = p.parse_args()
    if not a.csv.is_file():
        p.error("Export historical CSV first using export_training.sql")
    script = Path(__file__).with_name("benchmark.py")
    results = []
    for target in (.5, 1, 2, 3, 5, 10):
        run = subprocess.run([sys.executable, str(script), str(a.csv), "--target", str(target)], capture_output=True, text=True)
        if run.returncode:
            raise RuntimeError(f"Target {target}: {run.stderr}")
        results.append(json.loads(run.stdout))
    a.output.write_text(json.dumps(results, indent=2), encoding="utf-8")

if __name__ == "__main__":
    main()
