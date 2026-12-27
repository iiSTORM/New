#!/usr/bin/env python3
"""One polite look at every source: is it answering, and what does it list?

Written for the 2026-12-05 bo3.gg outage, where three weeks of refusals hid
behind a green run. Makes ONE request to bo3.gg per path, never retries, and
prints the answer's status, headers and first bytes -- a rate limit, an
outright block and a moved endpoint all look like "0 matches" from the
scraper, and need different fixes.

Also lists what gol.gg and vlr.gg call the coming season's events, so the
season-rollover code is written against real names.

    Actions -> Run a dev probe -> probe_sources.py
"""
import datetime
import re
import sys
import time

import requests

sys.path.insert(0, "scripts")
import scrape_lcs

UA = scrape_lcs.HEADERS

print("== bo3.gg")
for path in ("/matches?page%5Boffset%5D=0&page%5Blimit%5D=1&sort=-start_date"
             "&filter%5Bmatches.status%5D%5Bin%5D=finished&filter%5Bmatches.discipline_id%5D%5Beq%5D=1",):
    try:
        r = requests.get("https://api.bo3.gg/api/v1" + path, headers=UA, timeout=20)
        print(r.status_code, {k: v for k, v in r.headers.items()
                              if re.search("retry|rate|limit|server|cf-|content-type|via", k, re.I)})
        print(r.text[:600])
    except requests.RequestException as e:
        print("failed", e)
    time.sleep(3)
try:
    r = requests.get("https://api.bo3.gg/robots.txt", headers=UA, timeout=20)
    print("robots", r.status_code, r.text[:500])
except requests.RequestException as e:
    print("failed", e)

year = datetime.date.today().year
print("\n== gol.gg")
for season in (f"S{year - 2010}", f"S{year - 2009}"):
    rows = scrape_lcs.golgg_tournament_rows(season)
    print(season, len(rows), "keys", sorted(rows[0]) if rows else None)
    for row in rows:
        if re.match(r"(LCS|LEC|LCK|LPL|LCP|CBLOL|TCL|LTA)\b", str(row.get("trname"))) or season.endswith(str(year - 2009)):
            print("  ", {k: v for k, v in row.items()})

print("\n== vlr.gg")
for url in ("https://www.vlr.gg/events", "https://www.vlr.gg/events/?tier=60",
            f"https://www.vlr.gg/vct-{year + 1}", f"https://www.vlr.gg/vct-{year}"):
    time.sleep(2)
    try:
        r = requests.get(url, headers=UA, timeout=20)
    except requests.RequestException as e:
        print(url, "failed", e)
        continue
    links = sorted(set(re.findall(r'href="(/event/\d+/[^"]+)"', r.text)))
    print(url, r.status_code, len(links))
    for h in links:
        if re.search(r"vct|valorant-champions|masters|kickoff|champions-tour", h):
            print("  ", h)
