"""Smoke test for the read-endpoint benchmark script."""
import os
import re
import subprocess
import sys
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
ENDPOINTS = ("/api/health", "/api/inventory", "/api/alerts", "/api/inventory/lots")
RESULT_LINE = re.compile(
    r"^(?P<path>/\S+) "
    r"p50=(?P<p50>\d+(?:\.\d+)?)ms "
    r"p95=(?P<p95>\d+(?:\.\d+)?)ms "
    r"max=(?P<max>\d+(?:\.\d+)?)ms$"
)


def test_benchmark_script_prints_latency_for_all_endpoints():
    env = os.environ.copy()
    env["PYTHONPATH"] = "src"
    result = subprocess.run(
        [sys.executable, "scripts/benchmark_api.py"],
        cwd=API_ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, (
        f"benchmark failed (exit {result.returncode}):\n{result.stdout}\n{result.stderr}"
    )

    parsed = {}
    for line in result.stdout.splitlines():
        match = RESULT_LINE.match(line.strip())
        if match:
            parsed[match.group("path")] = {
                key: float(match.group(key)) for key in ("p50", "p95", "max")
            }

    assert set(parsed) == set(ENDPOINTS)
    for endpoint in ENDPOINTS:
        stats = parsed[endpoint]
        assert 0 <= stats["p50"] <= stats["p95"] <= stats["max"], (endpoint, stats)
