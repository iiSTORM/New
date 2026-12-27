#!/usr/bin/env python3
"""What the sources publish about a season before its first match.

Rosters from the LoL Esports API (what a team page lists after the transfer
window), and how vlr.gg dates its events -- the two things the season-rollover
code needs and nothing had looked at. Read-only; run it from Actions.
"""
import collections
import json
import re
import sys

import requests

sys.path.insert(0, "scripts")
import scrape_schedule as ss

leagues = ss.get_all_leagues()
r = requests.get(f"{ss.API}/getTeams", headers=ss.HEADERS, params={"hl": "en-US"}, timeout=60)
teams = r.json()["data"]["teams"]
print("getTeams", r.status_code, len(teams), "keys", sorted(teams[0]))
data = json.load(open("data.json"))
for key in ss.REGION_KEYS:
    region = data["regions"][key]
    ours = {t: {p["name"]: p["role"] for p in v["players"]} for t, v in region["teams"].items()}
    names = set(ours) | {s for m in region.get("upcoming_matches") or [] for s in (m["teamA"], m["teamB"])}
    print(f"\n== {key}")
    lid = ss.find_league_id(leagues, key)
    for t in ss.get_tournaments(lid)[:3]:
        print("  tournament", t.get("slug"), t.get("startDate"), t.get("endDate"))
    for name in sorted(names):
        hits = [t for t in teams if t["name"].lower() == name.lower()]
        for t in hits:
            print(f"  {name} [{t.get('status')}] api:",
                  [f"{p['summonerName']}/{p.get('role')}" for p in t.get("players") or []],
                  "| ours:", sorted((ours.get(name) or {}).items(), key=lambda x: str(x[1])))
        if not hits:
            print(f"  {name}: NOT in getTeams")

for path in ("vct-2027", "event/3176/vct-2027-emea-kickoff", "event/matches/3176/x/?series_id=all",
             "event/3178/vct-2027-americas-kickoff"):
    t = requests.get(f"https://www.vlr.gg/{path}", headers={"User-Agent": "Mozilla/5.0"}, timeout=20).text
    print("\n== vlr", path, len(t))
    if path == "vct-2027":
        for m in list(re.finditer(r'<a[^>]*href="/event/\d+/vct-2027-(?:emea|americas|pacific|china)-kickoff"', t))[:4]:
            print(re.sub(r"\s+", " ", t[m.start():m.start() + 1500]), "\n--")
    else:
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t))
        print(text[:1800])
