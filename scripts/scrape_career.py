#!/usr/bin/env python3
"""
Full-career player history for LoL, sourced from gol.gg — a genuinely
different scraper from scrape_lcs.py: that one tracks CURRENT/PRIOR split
snapshots per region; this one builds a properly decayed CROSS-SEASON
career baseline per player, incrementally cached since past seasons never
change once they're over.

Confirmed via live reconnaissance before writing any of this (not
guessed):
  - Team roster pages (gol.gg/teams/team-stats/{team_id}/split-ALL/tournament-ALL/)
    link each player's name directly to /players/player-stats/{player_id}/...
    -- this is how player IDs get resolved, reusing team IDs the existing
    scraper already has.
  - /players/player-stats/{id}/season-ALL/split-ALL/tournament-ALL/ gives a
    cheap CAREER AGGREGATE ("Record: 193W - 163L") -- used to decide
    whether per-season pagination is even needed, without an expensive
    fetch for every player.
  - /players/player-matchlist/{id}/season-ALL/... caps at "Last 200
    games" -- confirmed via a real veteran player's page (356 total
    career games; a single season-ALL fetch would silently truncate the
    older ~40%). Anyone whose aggregate game count exceeds 200 gets
    per-season fetches instead (season-S6 through CURRENT_SEASON), not
    the single season-ALL call.
  - Per-game rows give real KDA ("K/D/A" string), KP%, and date directly
    -- the actual granularity needed, not just a lifetime average.

Decay model: SEASON-level exponential decay, not per-game. Patches and
metas shift at season boundaries, not smoothly game-by-game, so a
player's 2019 season is meaningfully down-weighted relative to their
current one -- but every game WITHIN a season contributes equally to
that season's own aggregate (no re-decay within a season here; that's
what the model's existing recencyHalfLife already does for cur/hist).

Incremental by design: reads its own previous output, if present, and
only re-fetches:
  - the CURRENT season for every tracked player (the only season whose
    data can still change)
  - any season it has never fetched before for that player
Past, complete seasons are treated as immutable and never re-fetched --
faster, and considerably more polite to gol.gg than re-scraping a
player's whole history every run.

Usage:
    python scripts/scrape_career.py
Requires data.json (scrape_lcs.py's own output) to already exist in the
working directory -- that's where the set of tracked player names comes
from. Player IDs themselves are resolved automatically from gol.gg's
bulk players-list page (no team IDs or manual seeding needed at all);
see resolve_all_tracked_player_ids() below.
"""
import json
import re
import os
import sys
import time
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import requests
from bs4 import BeautifulSoup

BASE = "https://gol.gg"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"}
OUTPUT_PATH = "career_data.json"
# A run resolving fewer than this share of the cached players is treated as
# a source outage rather than a real change, and will not overwrite the cache.
MIN_RETAINED_FRACTION = 0.5
MATCHLIST_CAP = 200  # confirmed real cap on the season-ALL match list view
# How close to the cap a cached game count has to be before it is worth
# re-asking. Runs are 12 hours apart and no player plays 30 competitive
# games in a day, so a count this far below the cap cannot have crossed
# it since -- and one already above it cannot come back down.
COUNT_STALENESS_MARGIN = 30
CURRENT_SEASON = f"S{datetime.now(timezone.utc).year - 2010}"  # gol.gg's label: S16 is 2026. In the first days of January it has no games yet; last season's cached aggregates carry the baseline until it does.
CONCURRENCY = 6  # matches scrape_lcs.py's proven-safe concurrency level against this same site
_debug_sample_printed = {"done": False}  # shared across threads — see parse_matchlist_html's note on why this is printed only once
SEASON_HALF_LIFE = 1.5  # seasons — a season 1.5 back gets half weight, 3 back gets a quarter, etc. Not yet backtested; see note below.

# Real team IDs are no longer needed for player discovery — see
# fetch_bulk_player_list() below, which resolves every current player's ID
# directly from gol.gg's own players-list page in one fetch per split,
# confirmed via live reconnaissance to link straight to
# /players/player-stats/{id}/... for each of the ~85+ players listed.
CURRENT_SEASON_SPLITS = ["Pre-Season", "Winter", "Spring", "Summer"]  # scan all of the current season's splits to catch anyone active this year
EXISTING_LOL_DATA_PATH = "data.json"  # scrape_lcs.py's output — used as the filter for which bulk-list players we actually track


def fetch_bulk_player_list(season, split):
    """Returns {player_name: player_id} for every player listed on
    gol.gg's players-list page for one season+split — confirmed via live
    reconnaissance to link each name directly to
    /players/player-stats/{id}/..., the same pattern as team rosters, but
    without needing a team ID at all. Deliberately NOT filtered by
    tournament here (that dropdown's exact URL encoding wasn't confirmed
    for every entry) — instead this fetches broadly and relies on
    load_tracked_player_names() to filter down to players this project
    actually tracks."""
    html = fetch(f"{BASE}/players/list/season-{season}/split-{split}/tournament-ALL/")
    if not html:
        return {}
    soup = BeautifulSoup(html, "html.parser")
    players = {}
    # Matches "player-stats/" without requiring a "/players/" prefix —
    # gol.gg pages carry a <base href="https://gol.gg/players/"> tag
    # (confirmed present on every page fetched during reconnaissance),
    # meaning real hrefs are very likely relative (e.g.
    # "player-stats/48/...") rather than the absolute form assumed
    # originally, which matched zero real links on a live test despite
    # the underlying data being confirmed present.
    for a in soup.select('a[href*="player-stats/"]'):
        m = re.search(r"player-stats/(\d+)/", a.get("href", ""))
        if not m:
            continue
        name = a.get_text(strip=True)
        if name:
            players[name] = int(m.group(1))
    if not players:
        print(f"  [debug] 0 links matched — raw HTML sample (first 1500 chars):\n{html[:1500]}\n", file=sys.stderr)
    return players


def load_tracked_player_names():
    """Reads scrape_lcs.py's own output to get the set of player names
    already tracked across all 7 regions — this is what filters the
    broad bulk player list down to just the players this project cares
    about, rather than fetching career data for every pro player gol.gg
    has ever indexed."""
    p = Path(EXISTING_LOL_DATA_PATH)
    if not p.exists():
        print(f"! {EXISTING_LOL_DATA_PATH} not found — run scrape_lcs.py first, or this script "
              f"has no way to know which players to fetch career data for.", file=sys.stderr)
        return set()
    with open(p) as f:
        data = json.load(f)
    names = set()
    for region in data.get("regions", {}).values():
        for team in region.get("teams", {}).values():
            for player in team.get("players", []):
                if player.get("name"):
                    names.add(player["name"])
    return names


def resolve_all_tracked_player_ids():
    """Combines the bulk player list across all current-season splits
    with the tracked-name filter to produce {player_name: player_id} for
    exactly the players this project needs career data for."""
    tracked_names = load_tracked_player_names()
    if not tracked_names:
        return {}
    print(f"Loaded {len(tracked_names)} tracked player names from {EXISTING_LOL_DATA_PATH}")

    # Ids already on file first, then last season's lists, then this one's, so
    # the newest word wins and a season nobody has played in yet does not read
    # as every player having vanished (which main() would refuse to write).
    all_players = {r.get("name"): pid for pid, r in load_previous_output().items() if (r or {}).get("name")}
    unknown = tracked_names - set(all_players)
    last_season = f"S{int(CURRENT_SEASON.lstrip('S')) - 1}"
    for wanted in ([last_season] if unknown else []) + [CURRENT_SEASON]:
        for split in CURRENT_SEASON_SPLITS:
            print(f"Fetching bulk player list: season-{wanted} split-{split}...")
            found = fetch_bulk_player_list(wanted, split)
            print(f"  {len(found)} players found")
            all_players.update(found)
            time.sleep(0.5)

    resolved = {name: pid for name, pid in all_players.items() if name in tracked_names}
    missing = tracked_names - set(resolved.keys())
    if missing:
        print(f"! {len(missing)} tracked player(s) not found in this season's bulk list "
              f"(may be inactive, renamed, or only appear in a split not scanned): {sorted(missing)}",
              file=sys.stderr)
    print(f"Resolved {len(resolved)}/{len(tracked_names)} tracked players to real gol.gg IDs\n")
    return resolved


# Wall clock is not a usable measure of a change to these scrapers.
# Across three runs of IDENTICAL code, the gol.gg stats step took 4.6,
# 6.0 and 7.7 minutes -- a 67% spread that swamps any change worth
# making, and it is exactly what made the first attempt at speeding this
# up look like a regression when it was really a no-op.
#
# Requests are the thing this code controls, so they are what it reports.
# One number at the end of a run, comparable between runs regardless of
# how the site is feeling.
REQUEST_TOTAL = {"n": 0}
REQUEST_LOG_PATH = "request_counts.txt"  # read by the workflow's last step


def _count_request():
    REQUEST_TOTAL["n"] += 1


def report_requests(label):
    line = f"{label}: {REQUEST_TOTAL['n']} requests made this run"
    print(f"\n  {line}")
    _write_run_summary(f"- gol.gg {line}")

def _write_run_summary(line):
    """Put the number where it can actually be read.

    Fourth attempt, and the failures are worth recording because each one
    looked right:

      stdout mid-job -- unreachable, the log API returns a job's TAIL and
        the tail is always the git push.
      GITHUB_STEP_SUMMARY alone -- shows in the UI, but nothing fetches it.
      catting GITHUB_STEP_SUMMARY from a later step -- every step gets its
        OWN summary file, so the later step read an empty one and printed
        a header with nothing under it.

    So: a plain file in the workspace that every scraper appends to and
    the job's last step cats. The summary write stays as well, since it
    is genuinely nicer to read in the UI.
    """
    for path in (os.environ.get("GITHUB_STEP_SUMMARY"), REQUEST_LOG_PATH):
        if not path:
            continue
        try:
            with open(path, "a") as f:
                f.write(line + "\n")
        except OSError:
            pass  # never fail a scrape over a progress note



def fetch(url, retries=3):
    for attempt in range(retries):
        _count_request()
        try:
            resp = requests.get(url, headers=HEADERS, timeout=20)
            if resp.status_code == 200:
                return resp.text
            print(f"  ! {url} -> HTTP {resp.status_code}", file=sys.stderr)
        except Exception as e:
            print(f"  ! {url} attempt {attempt + 1}/{retries} failed: {e}", file=sys.stderr)
        time.sleep(1 + attempt)
    return None


def resolve_player_ids(team_id):
    """Superseded by resolve_all_tracked_player_ids() above, which uses
    gol.gg's bulk players-list page instead — no team ID needed at all.
    Kept here only as a documented fallback: if a tracked player is ever
    missing from the bulk list (e.g. gol.gg's split filters don't happen
    to cover the split they played in), their team's roster page is a
    reliable secondary lookup, confirmed via the same live reconnaissance
    ('Team WE stats' page had every player name hyperlinked directly to
    /players/player-stats/{id}/...)."""
    html = fetch(f"{BASE}/teams/team-stats/{team_id}/split-ALL/tournament-ALL/")
    if not html:
        return {}
    soup = BeautifulSoup(html, "html.parser")
    players = {}
    for a in soup.select('a[href*="player-stats/"]'):
        m = re.search(r"player-stats/(\d+)/", a.get("href", ""))
        if not m:
            continue
        name = a.get_text(strip=True)
        if name:
            players[name] = int(m.group(1))
    return players


def get_career_game_count(player_id):
    """Cheap check before deciding whether per-season pagination is
    needed — parses 'Record: 193W - 163L' from the career-aggregate
    page into a total game count. Matches against BeautifulSoup's
    tag-stripped text, not the raw HTML string directly — real markup
    between the number and "W"/"L" (spans, nested tags) would silently
    break a plain regex against raw HTML even though the rendered text
    looks clean."""
    html = fetch(f"{BASE}/players/player-stats/{player_id}/season-ALL/split-ALL/tournament-ALL/")
    if not html:
        return None
    text = BeautifulSoup(html, "html.parser").get_text()
    m = re.search(r"(\d+)W\s*-\s*(\d+)L", text)
    if not m:
        return None
    return int(m.group(1)) + int(m.group(2))


def parse_matchlist_html(html):
    """Parses the per-game table on a player-matchlist page. Table
    columns confirmed via live reconnaissance: Champion | Result |
    Duration | KDA | CSM | DPM | KP% | Build | Date | Game | Tournament.
    Returns a list of {k, d, a, kp, date, opponent_context, tournament}.

    Tries EVERY <table> on the page and keeps whichever produces the most
    valid rows, rather than assuming the first <table> found is the data
    table — a real test run returned zero games for all 306 correctly-
    resolved players, a total/uniform failure consistent with grabbing
    the wrong table (gol.gg pages likely render filter/nav elements as
    their own small tables before the actual data table), not a
    per-player data issue."""
    soup = BeautifulSoup(html, "html.parser")
    best_rows = []
    for table in soup.find_all("table"):
        rows = []
        for tr in table.find_all("tr"):
            cells = tr.find_all("td")
            if len(cells) < 10:
                continue  # header row or malformed row — skip rather than guess
            kda_text = cells[3].get_text(strip=True)
            kda_match = re.match(r"(\d+)\s*/\s*(\d+)\s*/\s*(\d+)", kda_text)
            if not kda_match:
                continue
            k, d, a = (int(x) for x in kda_match.groups())
            kp_text = cells[6].get_text(strip=True).replace("%", "")
            try:
                kp = float(kp_text) / 100 if kp_text and kp_text != "-" else None
            except ValueError:
                kp = None
            date_text = cells[8].get_text(strip=True)
            game_text = cells[9].get_text(strip=True)
            tournament_text = cells[10].get_text(strip=True) if len(cells) > 10 else None
            rows.append({"k": k, "d": d, "a": a, "kp": kp, "date": date_text, "game": game_text, "tournament": tournament_text})
        if len(rows) > len(best_rows):
            best_rows = rows
    if not best_rows:
        # A zero-result season is often just correct — a player's
        # pre-career seasons genuinely have no games (e.g. checking S6
        # for a player who debuted in S11). Only dump the full raw HTML
        # ONCE per run as a representative sample; repeating a near-
        # identical 1500-char dump for every empty season buries any
        # real signal about whether parsing is actually broken.
        if not _debug_sample_printed["done"]:
            _debug_sample_printed["done"] = True
            print(f"  [debug] 0 games parsed from any table ({len(soup.find_all('table'))} tables on page) — "
                  f"raw HTML sample (first 1500 chars, printed once per run):\n{html[:1500]}\n", file=sys.stderr)
    return best_rows


def fetch_player_season(player_id, season):
    """The season's games, [] if the player played none, or None if the
    page could not be fetched at all.

    The distinction matters now that an empty season is REMEMBERED. It
    used to return [] for both, which is fine when every season is
    re-fetched every run and catastrophic when it is not: a single
    network blip would be recorded as "this player never played that
    season" and never looked at again.
    """
    html = fetch(f"{BASE}/players/player-matchlist/{player_id}/season-{season}/split-ALL/tournament-ALL/")
    if not html:
        return None
    return parse_matchlist_html(html)


def season_aggregate(games):
    """Collapses one season's per-game rows into a single {g, k, d, a, kp}
    rate — this is what gets season-decayed, not individual games, since
    within a season the existing model already handles recency via
    recencyHalfLife on cur/hist."""
    if not games:
        return None
    g = len(games)
    kp_values = [row["kp"] for row in games if row["kp"] is not None]
    return {
        "g": g,
        "k": sum(row["k"] for row in games) / g,
        "d": sum(row["d"] for row in games) / g,
        "a": sum(row["a"] for row in games) / g,
        "kp": (sum(kp_values) / len(kp_values)) if kp_values else 0,
    }


def all_seasons_back_to(current_season):
    """S6 through the current season, e.g. ['S6','S7',...,'S16']."""
    current_num = int(current_season.lstrip("S"))
    return [f"S{n}" for n in range(6, current_num + 1)]


def decayed_career_baseline(season_aggregates, current_season, half_life_override=None):
    """Exponential decay across SEASONS (not games) — a season N seasons
    back gets weight 0.5^(N / half_life). Returns one {g,k,d,a,kp}
    baseline representing career history properly weighted toward recent
    seasons, or None if there's nothing to blend.

    half_life_override lets scripts/sweep_season_half_life.py test
    different decay rates against already-cached season_aggregates
    without needing to re-scrape — normal production usage (this
    function's only other caller) doesn't pass it, so it keeps using the
    module-level SEASON_HALF_LIFE default as before. SEASON_HALF_LIFE's
    own value (1.5) was a reasonable starting point, not yet backtested
    when first written — see sweep_season_half_life.py for that."""
    half_life = half_life_override if half_life_override is not None else SEASON_HALF_LIFE
    if not season_aggregates:
        return None
    current_num = int(current_season.lstrip("S"))
    total_weight = 0.0
    weighted = {"k": 0.0, "d": 0.0, "a": 0.0, "kp": 0.0}
    total_games = 0
    for season, agg in season_aggregates.items():
        if not agg:
            continue
        season_num = int(season.lstrip("S"))
        seasons_back = max(0, current_num - season_num)
        weight = 0.5 ** (seasons_back / half_life)
        total_weight += weight * agg["g"]
        total_games += agg["g"]
        for key in ("k", "d", "a", "kp"):
            weighted[key] += agg[key] * weight * agg["g"]
    if total_weight == 0:
        return None
    return {
        "g": total_games,
        **{key: weighted[key] / total_weight for key in ("k", "d", "a", "kp")},
    }


def load_previous_output():
    p = Path(OUTPUT_PATH)
    if not p.exists():
        return {}
    with open(p) as f:
        return json.load(f)


def process_one_player(player_name, player_id, previous, progress, total):
    """One player's full pipeline — pulled out into its own function so a
    ThreadPoolExecutor can run many of these concurrently, rather than
    the previous fully-sequential loop (one request at a time, with a
    0.5s sleep between each) that made a 320-player run genuinely slow,
    especially for veterans needing all 11 seasons (S6-S16) fetched
    individually."""
    prev_player = previous.get(str(player_id), {})
    prev_seasons = prev_player.get("season_aggregates", {})

    # The game-count request exists ONLY to decide needs_full_history, and
    # it was being made for every one of ~320 players on every run --
    # doubling this scraper's traffic to answer a question whose answer
    # was already known.
    #
    # A first attempt skipped it when every past season was cached. That
    # was correct and nearly useless: only 14 of 320 players qualified,
    # because a player only ACCUMULATES old seasons after crossing the cap
    # once, so the majority have just one cached season and never match.
    # Measured, it changed nothing. Caching the count itself is what
    # actually answers the question for everyone.
    seasons_needed = all_seasons_back_to(CURRENT_SEASON)
    known_count = prev_player.get("career_game_count")
    total_games = known_count

    if known_count is not None and known_count <= MATCHLIST_CAP - COUNT_STALENESS_MARGIN:
        pass  # comfortably under the cap, and cannot have crossed it since
    elif known_count is not None and known_count > MATCHLIST_CAP:
        pass  # already over it; more games cannot bring it back under
    else:
        # Either unknown, or close enough to the cap that a run's worth of
        # games could have crossed it. Ask.
        total_games = get_career_game_count(player_id)

    # Seasons already looked at, INCLUDING the ones that turned out to be
    # empty. Storing only the seasons that produced data meant a player
    # who simply did not play in S8 had S8 re-fetched on every run
    # forever -- measured at 1,063 such requests per run across 248
    # veterans, more than the entire rest of this scraper put together.
    prev_checked = set(prev_player.get("seasons_checked") or [])

    needs_full_history = total_games is not None and total_games > MATCHLIST_CAP
    seasons_to_fetch = [CURRENT_SEASON]
    if not prev_player:
        # New to the file: without last season he has no baseline at all in
        # January, which is when most new players turn up.
        seasons_to_fetch.append(f"S{int(CURRENT_SEASON.lstrip('S')) - 1}")
    if needs_full_history:
        seasons_to_fetch += [s for s in seasons_needed
                             if s not in seasons_to_fetch
                             and s not in prev_seasons
                             and s not in prev_checked]

    season_aggregates = dict(prev_seasons)  # reuse cached, immutable past seasons
    checked = set(prev_checked)
    for i, season in enumerate(seasons_to_fetch):
        games = fetch_player_season(player_id, season)
        if games is None:
            continue  # the fetch failed; do not record that as "no games"
        checked.add(season)
        agg = season_aggregate(games)
        if agg:
            season_aggregates[season] = agg
        # Between fetches, not after the last one. The trailing sleep was
        # pure wall clock: seasons_to_fetch is [CURRENT_SEASON] alone for
        # almost every player, so this was half a second per player spent
        # waiting for nothing, on every run.
        if i + 1 < len(seasons_to_fetch):
            time.sleep(0.5)

    career = decayed_career_baseline(season_aggregates, CURRENT_SEASON)
    progress["done"] += 1
    if progress["done"] % 10 == 0 or progress["done"] == total:
        print(f"  ...{progress['done']}/{total} players processed")
    return str(player_id), {"name": player_name, "season_aggregates": season_aggregates,
                            "career": career, "career_game_count": total_games,
                            "seasons_checked": sorted(checked)}


def build_career_data():
    previous = load_previous_output()
    output = {}

    tracked_players = resolve_all_tracked_player_ids()
    total = len(tracked_players)
    progress = {"done": 0}

    print(f"Processing {total} players ({CONCURRENCY} at a time)...")
    with ThreadPoolExecutor(max_workers=CONCURRENCY) as executor:
        futures = [
            executor.submit(process_one_player, name, pid, previous, progress, total)
            for name, pid in tracked_players.items()
        ]
        for future in as_completed(futures):
            try:
                player_id_str, record = future.result()
                output[player_id_str] = record
            except Exception as e:
                print(f"  ! a player failed to process: {e}", file=sys.stderr)

    return output


def main():
    if not Path(EXISTING_LOL_DATA_PATH).exists():
        print(f"! {EXISTING_LOL_DATA_PATH} not found — run scrape_lcs.py first. This script needs "
              f"it to know which players to fetch career data for.", file=sys.stderr)
        sys.exit(1)

    data = build_career_data()
    report_requests("career scrape")

    # Never overwrite a good cache with a collapsed one.
    #
    # When gol.gg is unreachable, every bulk player-list request times out,
    # 0 of the tracked players resolve to IDs, and build_career_data()
    # returns {} — which this then wrote over a working 359KB cache and
    # exited 0, so the step counted as a success and nothing warned. That
    # is exactly what happened on run 116: 320 players to 0, committed.
    #
    # Career data is expensive to rebuild (it walks every past season for
    # every player) and the model degrades gracefully when it is stale, so
    # keeping yesterday's copy is strictly better than replacing it with
    # nothing. Exiting non-zero lets the workflow's continue-on-error carry
    # on while still marking the step degraded.
    existing = {}
    if Path(OUTPUT_PATH).exists():
        try:
            with open(OUTPUT_PATH) as f:
                existing = json.load(f)
        except (json.JSONDecodeError, OSError):
            existing = {}  # unreadable cache is no reason to refuse to write

    if existing and len(data) < len(existing) * MIN_RETAINED_FRACTION:
        print(f"\n! REFUSING TO WRITE {OUTPUT_PATH}: this run resolved {len(data)} player(s) "
              f"but the existing file holds {len(existing)}. That is a collapse, not an update "
              f"— almost always gol.gg being unreachable rather than players genuinely "
              f"disappearing. Keeping the existing file; the career tier will be one run "
              f"stale, which the model already handles.", file=sys.stderr)
        sys.exit(1)

    with open(OUTPUT_PATH, "w") as f:
        # Written minified: these files are machine-generated and never read
        # by hand, and indent=2 was about two thirds of the bytes
        # (data.json: 7.5MB -> 2.4MB). GitHub serves them gzipped, so the
        # win on the wire is smaller (~535KB -> ~340KB), but the browser
        # still parses the full decompressed text, and every run commits a
        # whole fresh copy.
        json.dump(data, f, separators=(",", ":"))
    print(f"\nWrote {OUTPUT_PATH}: {len(data)} players")


if __name__ == "__main__":
    main()