#!/usr/bin/env python3
"""Do team strength, the role pull and the year average help, measured honestly?

The LoL career and prior-split figures in data.json are totals that include
the matches a backtest scores, which flatters whatever leans on them (kills
2.72 per window as stored, 2.81 rebuilt). So for LoL this rebuilds both from
Oracle's Elixir games dated BEFORE each match: career = this year's games (or
the last 40 while there are under 10), prior split = games 60 to 200 days back.
CS2's career log is dated already and needs no rebuilding.

Each (game, stat) is projected with the shipped weights and with the layers
under test switched off, on the same rows. Reported: error per window for
both, the difference with a 95% interval clustered on the day and league (LoL)
or the match (CS2), and the same on the graded lines beside the line's own.

    python scripts/dev/strength_backtest.py --game lol
    python scripts/dev/strength_backtest.py --game cs2

RESULT, 2026-12-27, error per window, off -> on:

    lol kills 2.787 -> 2.738   deaths 2.319 -> 2.268   assists 5.080 -> 4.982
    cs2 kills 6.335 -> 6.312   headshots 4.034 -> 3.998
    graded lines: lol kills 2.814 -> 2.771 (578, line 2.730),
                  cs2 kills 4.993 -> 4.968, headshots 3.306 -> 3.294

ALSO TRIED THAT DAY AND NOT SHIPPED. A Poisson regression on about 20 inputs
(three recency windows, share, pace, opponent, Elo), refitted walk-forward:
  LoL       2.739 against 2.810 on kills. Two layers in the formula get most
            of that, stay explainable on the card, and need no weekly fit.
  CS2       better over every player (kills 6.18 against 6.26) but not on the
            posted ones: kills +0.02 (-0.04 to 0.08), headshots worse by 0.05.
  Valorant  worse on all three stats.      Dota  gains inside the noise.
Gradient boosting lost to the regression on kills and deaths in LoL, and on
kills in CS2. Re-tuning LoL's history, career, opponent and recency weights
beside the new layers did no better held out than leaving them alone.
"""
import argparse
import bisect
import collections
import csv
import gzip
import json
import os
import random
import sys
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import optimize_weights as ow  # noqa: E402

OFF = {"lol": {"shrink": 0, "strength": 0}, "cs2": {"anchor": 0}}
STATS = {"lol": ("kills", "deaths", "assists"), "cs2": ("kills", "headshots")}
FILES = {"lol": "data.json", "cs2": "cs2_data.json"}
BOOTSTRAP = 1000


def norm(name):
    return "".join(ch for ch in str(name or "").lower() if ch.isalnum())


def oracle_games():
    """{player: ([days], [(k, d, a)])} in date order."""
    rows = collections.defaultdict(list)
    folder = os.path.join(ROOT, "oracles_elixir")
    for name in sorted(os.listdir(folder)):
        with gzip.open(os.path.join(folder, name), "rt", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["position"] != "team" and r["kills"]:
                    rows[norm(r["playername"])].append(
                        (r["date"][:10], tuple(float(r[c]) for c in ("kills", "deaths", "assists"))))
    out = {}
    for player, games in rows.items():
        games.sort()
        out[player] = ([g[0] for g in games], [g[1] for g in games])
    return out


def averages(games):
    if len(games) < 5:
        return None
    return {k: sum(g[i] for g in games) / len(games) for i, k in enumerate("kda")}


def rebuilt(player, log, day):
    """The player as they stood that morning. Pure."""
    days, games = log.get(norm(player["name"]), ([], []))
    n = bisect.bisect_left(days, day)
    year = bisect.bisect_left(days, day[:4], 0, n)
    d = date.fromisoformat(day)
    lo, hi = (bisect.bisect_left(days, (d - timedelta(days=back)).isoformat(), 0, n) for back in (200, 60))
    return {**player, "cur": None, "hist": averages(games[lo:hi]),
            "career": averages(games[year:n] if n - year >= 10 else games[max(0, n - 40):n])}


def interval(diffs):
    """mean and 95% interval of [(cluster, difference)], resampling clusters."""
    sums = collections.defaultdict(lambda: [0.0, 0])
    for cluster, d in diffs:
        sums[cluster][0] += d
        sums[cluster][1] += 1
    groups, rng, means = list(sums.values()), random.Random(0), []
    for _ in range(BOOTSTRAP):
        pick = rng.choices(groups, k=len(groups))
        means.append(sum(g[0] for g in pick) / sum(g[1] for g in pick))
    means.sort()
    return sum(d for _, d in diffs) / len(diffs), means[int(.025 * BOOTSTRAP)], means[int(.975 * BOOTSTRAP)]


def report(label, rows):
    """rows: (cluster, actual, old, new, line or None)"""
    if not rows:
        return
    n = len(rows)
    err = [sum(abs(r[i] - r[1]) for r in rows) / n for i in (2, 3)]
    gain, lo, hi = interval([(r[0], abs(r[2] - r[1]) - abs(r[3] - r[1])) for r in rows])
    line = f"  line {sum(abs(r[4] - r[1]) for r in rows) / n:.4f}" if rows[0][4] is not None else ""
    print(f"  {label:<24} n={n:<6} off {err[0]:.4f}  on {err[1]:.4f}  "
          f"gain {gain:+.4f} [{lo:+.4f}, {hi:+.4f}]{line}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--game", choices=sorted(FILES), required=True)
    args = ap.parse_args()
    game = args.game
    with open(os.path.join(ROOT, FILES[game]), encoding="utf-8") as f:
        regions = json.load(f)["regions"]
    with open(os.path.join(ROOT, "props_results.json"), encoding="utf-8") as f:
        graded = [r for r in json.load(f)["graded"] if r["game"] == game and not r.get("map")
                  and r.get("odds_type") in (None, "standard")]
    lines = collections.defaultdict(list)
    for r in graded:
        lines[(norm(r["player"]), r["match_date"], r["stat"])].append(r)
    log = oracle_games() if game == "lol" else None

    for stat in STATS[game]:
        key = ow.STAT_TYPES[stat]["key"]
        shipped = ow.SHIPPED_WEIGHTS[game][stat]
        without = {**shipped, **OFF[game]}
        every, thin, on_lines = [], [], []
        for region, rd in regions.items():
            past, teams = rd["past_matches"], rd["teams"]
            for m in past:
                maps = ow.maps_counted_for(m)
                cluster = m["date"] + region if game == "lol" else m["date"] + m["teamA"] + m["teamB"]
                for team, opp in ((m["teamA"], m["teamB"]), (m["teamB"], m["teamA"])):
                    for player in (teams.get(team) or {}).get("players", []):
                        actual = ow.get_actual_stat(m, team, player["name"], key)
                        if not isinstance(actual, (int, float)):
                            continue
                        p = rebuilt(player, log, m["date"]) if log else player
                        made = [ow.project_point_in_time(past, teams, p, team, opp, 1, w, m["date"],
                                                         stat, m.get("patch")) for w in (without, shipped)]
                        if made[0][0] is None:
                            continue
                        old, new = made[0][0], made[1][0]
                        every.append((cluster, actual, old * maps, new * maps, None))
                        if (made[0][1] or 0) < 5:
                            thin.append(every[-1])
                        for r in lines.get((norm(player["name"]), m["date"], stat), ()):
                            on_lines.append((cluster, r["actual"], old * r["maps"], new * r["maps"], r["line"]))
        print(f"{game} {stat}")
        report("every match", every)
        report("first 5 with the team", thin)
        report("graded lines", on_lines)


if __name__ == "__main__":
    main()
