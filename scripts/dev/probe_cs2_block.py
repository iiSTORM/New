#!/usr/bin/env python3
"""Run the CS2 scrape as the workflow does and show how it ends.

With bo3.gg refusing (2026-12-05 on) it must stop after one request, exit 1 and
leave the data files alone. Writes nothing back; run it from Actions.
"""
import hashlib
import subprocess
import sys
import time

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "cs2api"], check=True)
FILES = ("cs2_data.json", "cs2_career_data.json")


def digests():
    return [hashlib.sha256(open(f, "rb").read()).hexdigest()[:12] for f in FILES]


for script in ("scrape_cs2_career.py", "scrape_cs2.py"):
    before, start = digests(), time.time()
    done = subprocess.run([sys.executable, f"scripts/{script}"], capture_output=True, text=True)
    print(f"=== {script}: exit {done.returncode}, {time.time() - start:.0f}s, "
          f"files untouched: {digests() == before}")
    print((done.stdout + done.stderr)[-1800:])
