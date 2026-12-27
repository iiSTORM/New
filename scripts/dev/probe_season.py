#!/usr/bin/env python3
"""Rehearse a season changeover against the live sources, writing nothing back.

Runs the real scrapers in a throwaway checkout (Actions) and prints what they
would commit next to what is committed now, plus which splits the picker would
have chosen on past dates, where the right answer is known.
"""
import collections
import json
import subprocess
import sys
from datetime import date

sys.path.insert(0, "scripts")
import scrape_lcs as lcs
import scrape_valorant as val
import season

rows = {c: lcs.golgg_tournament_rows(c) for c in ("S15", "S16", "S17")}
print({c: len(r) for c, r in rows.items()})
both = rows["S15"] + rows["S16"] + rows["S17"]
for r in both:
    if season.league_of(r.get("trname"), set(lcs.REGIONS)):
        print("  row", r["trname"], r["firstgame"], r["lastgame"], r["nbgames"])
for day in (date(2026, 1, 16), date(2026, 2, 10), date(2026, 4, 20), date(2026, 8, 5), date.today()):
    print("\n##", day)
    seen = [r for r in both if str(r.get("firstgame"))[:10] <= str(day)]
    for k, p in season.pick_lol_season(seen, set(lcs.REGIONS), day).items():
        print(f"  {k}: {p}")
        if day == date.today():
            f = lcs.REGIONS[k]
            print("     same as REGIONS:", (p["current"], p["historical"]) == (f["current"], f["historical"]))
events = []
for y in (2027, 2026, 2025):
    events += season.parse_vct_events(val.get(f"{val.BASE}/vct-{y}"))
for e in events:
    print("  vct", e["id"], e["slug"], e["start"])
for day in (date(2026, 1, 20), date(2026, 5, 1), date.today(), date(2027, 1, 12), date(2027, 3, 1)):
    print("\n##", day, json.dumps(season.pick_vct_season(events, day)))


def shape(path):
    out = {}
    for k, r in json.load(open(path))["regions"].items():
        out[k] = {"teams": len(r["teams"]), "past": len(r["past_matches"]), "hist": len(r.get("history_matches") or []),
                  "stages": dict(collections.Counter(m.get("tournament") for m in r["past_matches"]))}
    return out


jobs = {"data.json": ["scrape_lcs.py", "scrape_schedule.py", "merge.py"],
        "valorant_data.json": ["scrape_valorant.py"]}
before = {p: shape(p) for p in jobs}
procs = {p: subprocess.Popen(" && ".join(f"python scripts/{s}" for s in ss), shell=True, text=True,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT) for p, ss in jobs.items()}
for p, proc in procs.items():
    out = proc.communicate()[0]
    print(f"\n===== {p}: exit {proc.returncode}")
    print("\n".join(l for l in out.splitlines() if l.startswith(("!", "***", "Rosters")) or "is now" in l
                    or "keep their last" in l or "last season" in l or "Traceback" in l or "Error" in l))
    for k in sorted(set(before[p]) | set(shape(p))):
        a, b = before[p].get(k), shape(p).get(k)
        print(k, "SAME" if a == b else f"\n   was {a}\n   now {b}")
    game = {"data.json": "lol"}.get(p, "valorant")
    print(subprocess.run(["python", "scripts/check_data.py", game], capture_output=True, text=True))
