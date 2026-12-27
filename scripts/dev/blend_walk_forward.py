#!/usr/bin/env python3
"""Does mixing the line into the model hold up on lines it has not seen?

can_we_beat_the_line.py finds the best model/line mix over the whole record,
which is the in-sample answer: the weight was chosen on the rows it is scored
on. This chooses it only from matches before each one and scores it there.

Two questions per cell, since they are different claims:
  vs the model   would a blended projection be closer than the one we show
  vs the line    does the model add anything to the line

Errors are clustered by match (props off one match share its pace), and the
interval is a match-level bootstrap.

    python scripts/dev/blend_walk_forward.py
"""
import collections
import json
import os
import random
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

import optimize_weights as ow              # noqa: E402
import search_weights_by_outcome as sw     # noqa: E402

GRID = [i / 20 for i in range(21)]
FOLDS = 5
MIN_ROWS = 200


def interval(pairs):
    """(mean, low, high) of per-row error differences, resampling matches."""
    by = collections.defaultdict(list)
    for match, d in pairs:
        by[match].append(d)
    groups, rng = [(sum(v), len(v)) for v in by.values()], random.Random(7)
    draws = []
    for _ in range(2000):
        pick = rng.choices(groups, k=len(groups))
        draws.append(sum(s for s, _ in pick) / sum(n for _, n in pick))
    draws.sort()
    return statistics.mean(d for _, d in pairs), draws[50], draws[1949]


def cell(rows):
    """Walk forward over match dates. rows: (date, match, model, line, actual)."""
    dates = sorted({r[0] for r in rows})
    cuts = [dates[len(dates) * i // (FOLDS + 1)] for i in range(1, FOLDS + 1)] + ["9999"]
    held, chosen = [], []
    for start, stop in zip(cuts, cuts[1:]):
        train = [r for r in rows if r[0] < start]
        test = [r for r in rows if start <= r[0] < stop]
        if len(train) < 50 or not test:
            continue
        w = min(GRID, key=lambda g: sum(abs(g * m + (1 - g) * ln - a) for _, _, m, ln, a in train))
        chosen.append(w)
        held += [(match, abs(w * m + (1 - w) * ln - a), abs(m - a), abs(ln - a))
                 for _, match, m, ln, a in test]
    return held, chosen


def main():
    graded = json.load(open("props_results.json"))["graded"]
    for game in ("cs2", "valorant", "lol", "dota2"):
        data, index = sw.load(game)
        if not data:
            continue
        for stat in ow.STAT_TYPES:
            if not ow.stat_applies_to(stat, game) or stat not in ow.SHIPPED_WEIGHTS.get(game, {}):
                continue
            by_maps = collections.defaultdict(list)
            for row, mu, _ in sw.project_all(sw.cell_rows(graded, game, stat), data, index, game,
                                             stat, ow.SHIPPED_WEIGHTS[game][stat]):
                if row.get("actual") is None:
                    continue
                day = str(row.get("match_date") or "")
                match = (day, tuple(sorted((str(row.get("team")), str(row.get("opponent"))))))
                by_maps[row.get("maps")].append((day, match, mu, row["line"], row["actual"]))
            for maps, rows in sorted(by_maps.items(), key=str):
                if len(rows) < MIN_ROWS:
                    continue
                held, chosen = cell(rows)
                if not held:
                    continue
                n = len(held)
                blend, model, line = (sum(h[i] for h in held) / n for i in (1, 2, 3))
                vm = interval([(h[0], h[1] - h[2]) for h in held])
                vl = interval([(h[0], h[1] - h[3]) for h in held])
                print(f"{game} {stat} maps {maps}: n={n} blend {blend:.3f} model {model:.3f} line {line:.3f}"
                      f" | vs model {vm[0]:+.3f} [{vm[1]:+.3f},{vm[2]:+.3f}]"
                      f" | vs line {vl[0]:+.3f} [{vl[1]:+.3f},{vl[2]:+.3f}] | weights {chosen}", flush=True)


if __name__ == "__main__":
    main()
