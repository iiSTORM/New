#!/usr/bin/env python3
"""Combines data.json (regions -> teams + past_matches) and schedule.json
(regions -> upcoming) into the final payload the app fetches.

Team-name spelling differs between gol.gg and the LoL Esports API in two
ways: pure capitalization (handled automatically via case-insensitive
matching below) and genuinely different names — e.g. the API includes a
city/sponsor prefix gol.gg drops ("Beijing JDG Esports" -> "JD Gaming"), or
the two sources just picked different official names ("Gen.G Esports" vs
"Gen.G"). Those need an explicit entry in TEAM_NAME_MAP (lowercase key ->
gol.gg's exact casing). Add more here as the logs report new mismatches —
"TBD vs TBD" entries are always correctly dropped (that match's teams
aren't determined yet, so it isn't projectable regardless)."""
import collections
import json
import os
import sys
from datetime import date, datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from team_aliases import alias_key
from international import (INTERNATIONAL_EVENTS, event_team_names, home_donors,
                           lend_home_rosters)

# Only the names the two sources genuinely SPELL DIFFERENTLY -- a sponsor or
# city word one carries and the other drops, or an abbreviation. Pure spelling
# (case, accents, punctuation, spacing) needs no entry: resolve_side below
# falls back to team_aliases.alias_key, which reduces both sides to the same
# key. Five entries came out when that was added and are recorded here rather
# than deleted, because the knowledge in them is what says the alias fallback
# is doing the right thing and not merely something:
#
#   "gen.g esports"       -> "Gen.G"              punctuation + a dropped word
#   "nongshim red force"  -> "Nongshim RedForce"  a space gol.gg does not have
#   "thunder talk gaming" -> "ThunderTalk Gaming" same
#   "anyone's legend"     -> "Anyone s Legend"    gol.gg drops the apostrophe
#   "leviatán"            -> "Leviatan"           the API keeps the accent
#
# That last one had a comment saying its gol.gg spelling was inferred from a
# page title rather than confirmed, and to double-check it resolved. The
# fallback resolves it whichever way gol.gg writes it, which is a better
# answer than a guess that happened to be right.
TEAM_NAME_MAP = {
    # LCS — sponsor suffixes
    "cloud9 kia": "Cloud9",
    "team liquid alienware": "Team Liquid",
    # LPL — API includes city/sponsor prefixes gol.gg doesn't use
    "xi'an team we": "Team WE",
    "shenzhen ninjas in pyjamas": "Ninjas in Pyjamas",
    "beijing jdg esports": "JD Gaming",
    # CBLOL — confirmed against a real gol.gg game page titled "RED Canids
    # vs Los Grandes": the API uses "RED Kalunga" (drops "Canids") while
    # gol.gg drops the sponsor "Kalunga" instead; "LOS" is API shorthand
    # for the full "Los Grandes".
    "red kalunga": "RED Canids",
    "los": "Los Grandes",
    # TCL — confirmed against a real current TCL 2026 Summer team list:
    # "PCIFIC Esports" (unusual spelling, genuinely correct on both sides,
    # not a typo) and "SU Esports" (API adds sponsor prefix "Avella" that
    # gol.gg drops, same pattern as the LPL entries above).
    "avella su esports": "SU Esports",
}


def normalize(name):
    mapped = TEAM_NAME_MAP.get(name.lower())
    return mapped if mapped else name


def build_lookup(known_teams):
    """Case-insensitive lookup: API casing (e.g. 'KIWOOM DRX') resolves to
    gol.gg's exact casing (e.g. 'Kiwoom DRX') as long as the letters match.

    Two tracked teams differing only in case are left out rather than one
    silently winning on dict order. The comprehension this replaced answered
    with whichever was iterated last, which is the arbitrary-winner problem
    the alias fold exists to remove -- rare in the LoL data, and free to not
    have.
    """
    by_key = collections.defaultdict(list)
    for team in known_teams:
        by_key[team.lower()].append(team)
    return {key: names[0] for key, names in by_key.items() if len(names) == 1}


def build_alias_lookup(known_teams):
    """{alias_key: the one team with that key, or None if several share it}.

    Punctuation, accents and spacing are spelling, not identity, and every
    entry TEAM_NAME_MAP used to hold for them was a line of hand-maintained
    knowledge that had to be added after a fixture had already been dropped.

    A shared key maps to None rather than being left out, so resolve_side can
    tell "several tracked teams look like this" -- which is a real thing to
    look at -- from "nothing here looks like it", which is not.
    """
    by_key = collections.defaultdict(list)
    for team in known_teams:
        key = alias_key(team)
        if key:
            by_key[key].append(team)
    return {key: (names[0] if len(names) == 1 else None)
            for key, names in by_key.items()}


def tracked_by_key(regions):
    """{alias_key: [(region, team)]} across every region in the file.

    So a name that resolves nowhere can be told apart from one that resolves
    in a DIFFERENT region. The two look identical in a log that only counts
    "unknown team", which is how eight qualifier and cross-league teams read
    as missing TEAM_NAME_MAP entries when they were nothing of the kind.
    """
    found = collections.defaultdict(list)
    for region_key, region_data in (regions or {}).items():
        for team in (region_data.get("teams") or {}):
            key = alias_key(team)
            if key:
                found[key].append((region_key, team))
    return found


# Why a named side could not be resolved. Only UNKNOWN_SPELLING is a bug in
# this file; the other two are facts about what the roster scrape covers.
ELSEWHERE = "tracked in another region"
UNCOVERED = "not tracked in any region"
AMBIGUOUS = "two tracked teams share its spelling"


def resolve_side(name, lookup, aliases, elsewhere=None):
    """(resolved name, None) or (None, why not).

    Three tries, narrowest first: the exact name, the name TEAM_NAME_MAP
    gives for it, then its spelling-insensitive key.

    The second and third overlap on every entry the map currently holds --
    "Cloud9 Kia" resolves either by the map pointing at "Cloud9" or by
    alias_key("Cloud9") finding it -- so removing the middle try changes no
    answer today. Both stay because they fail differently: the map is the
    only thing that can reach a genuinely different name, and the alias key
    is the only thing that still works when gol.gg respells the target the
    map points at. The overlap is the point, not an oversight.
    """
    for candidate in (name, normalize(name)):
        hit = lookup.get(str(candidate or "").lower())
        if hit:
            return hit, None
    key = alias_key(normalize(name))
    if not key:
        return None, UNCOVERED
    hit = aliases.get(key)
    if hit:
        return hit, None
    if key in aliases:
        # Present but shared. Picking one is the normalisation collision the
        # fallback exists to avoid, and calling it "not tracked" would send
        # you looking in the wrong place.
        return None, AMBIGUOUS
    where = (elsewhere or {}).get(key) or []
    if len(where) > 1:
        return None, AMBIGUOUS
    if where:
        return None, f"{ELSEWHERE} ({where[0][0]}/{where[0][1]})"
    return None, UNCOVERED


#: Roster corrections the scrape cannot make on its own. gol.gg builds a
#: roster from the current split's player list, so a player who sat out that
#: split and came back for an event is missing from it even though his games
#: for the team are all in past_matches. Top Esports started 369 over ZUIAN
#: in both Worlds Swiss games (2026-10-23 and 10-24) after 14 LPL matches for
#: them from January to March; without this every TES projection failed for
#: want of his. Applied before merge_international, which lends these league
#: rosters to the event.
ROSTER_OVERRIDES = [
    {"region": "LPL", "team": "Top Esports", "player": "369", "role": "TOP",
     "replaces": "ZUIAN"},
]


def _maps_counted(match):
    """Maps behind a match's `actual`, as mapsCountedFor in src/app.jsx."""
    for key in ("maps_counted", "games"):
        v = match.get(key)
        if isinstance(v, (int, float)) and v > 0:
            return v
    return 2


def _stat(row, key):
    if isinstance(row, dict):
        v = row.get(key)
        return v if isinstance(v, (int, float)) else 0
    return row if key == "k" and isinstance(row, (int, float)) else 0


def record_from_matches(past_matches, team, player, role):
    """A roster entry built from the player's own games for this team: per-map
    kills, deaths, assists and kill participation, the fields a projection
    reads. None when he has no games for them on record."""
    g = k = d = a = team_k = 0
    for m in past_matches:
        side = (m.get("actual") or {}).get(team) or {}
        if player not in side:
            continue
        maps = _maps_counted(m)
        g += maps
        k += _stat(side[player], "k")
        d += _stat(side[player], "d")
        a += _stat(side[player], "a")
        team_k += sum(_stat(v, "k") for v in side.values())
    if not g:
        return None
    cur = {"g": g, "k": round(k / g, 2), "d": round(d / g, 2), "a": round(a / g, 2),
           "kp": round(100 * (k + a) / team_k, 1) if team_k else None}
    # No previous split on record for him: null, as the scrape writes it
    # for any player without one.
    return {"name": player, "role": role, "cur": cur, "hist": None}


def apply_roster_overrides(data, overrides=ROSTER_OVERRIDES):
    """Put each override's player on his team, in place of the one he
    replaces. A no-op once the scrape lists him itself (beyond setting the
    role and dropping the replaced player)."""
    for o in overrides:
        region = (data.get("regions") or {}).get(o["region"]) or {}
        team = (region.get("teams") or {}).get(o["team"])
        if not team:
            continue
        players = team.setdefault("players", [])
        at = next((i for i, p in enumerate(players) if p.get("name") == o.get("replaces")), None)
        if at is not None:
            players.pop(at)
        mine = next((p for p in players if p.get("name") == o["player"]), None)
        if mine is not None:
            mine["role"] = o["role"]
            continue
        record = record_from_matches(region.get("past_matches") or [], o["team"], o["player"], o["role"])
        if record is None:
            print(f"! roster override: {o['player']} has no games for {o['team']} in {o['region']}")
            continue
        players.insert(at if at is not None else len(players), record)
        print(f"{o['region']}: {o['player']} on {o['team']} ({record['cur']['g']} maps)"
              + (f" in place of {o['replaces']}" if o.get("replaces") else ""))


LOL_ROLES = ("TOP", "JNG", "MID", "BOT", "SUP")


def _handle_key(name):
    return "".join(ch for ch in str(name or "").lower() if ch.isalnum())


def _when(match):
    return str(match.get("start_time") or match.get("date") or "")


def detect_substitutions(data, skip=(), settled=()):
    """Put a stand-in on his team's roster without anyone having to notice.

    gol.gg's roster is the current split's player list, so a player who sat
    the split out and came back (369 for Top Esports at Worlds, 2026-10-23)
    is missing from it, and every projection for his team fails. His team's
    most recent match, in its league or at an event, says who actually
    played. When exactly one player in that box score is not on the roster
    and exactly one of the five positions was played by nobody on it, he is
    filling that position: his entry is built from his own games for the
    team (record_from_matches) and the rostered players in that position who
    did not play make way. Re-derived every run from the fresh roster, so a
    one-off stand-in is gone again once the regular returns. Returns the
    changes made, for the run log."""
    regions = data.get("regions") or {}
    every = [m for r in regions.values() for m in (r.get("past_matches") or []) if m.get("actual")]
    latest = {}
    for m in every:
        for team in m["actual"]:
            if team not in latest or _when(m) > _when(latest[team]):
                latest[team] = m
    made = []
    for key, region in regions.items():
        if key in skip:
            continue
        for team, info in (region.get("teams") or {}).items():
            if (key, team) in settled or (None, team) in settled:
                continue
            m = latest.get(team)
            players = info.get("players") or []
            if not m or not players:
                continue
            played = set(m["actual"].get(team) or {})
            rostered = {p.get("name") for p in players}
            # A handle spelled two ways is one player, not a stand-in:
            # "Naak Nako" in a box score is Vitality's rostered "NaakNako".
            same = {_handle_key(p.get("name")) for p in players}
            new = sorted(n for n in played - rostered if _handle_key(n) not in same)
            played_keys = {_handle_key(n) for n in played}
            covered = {p.get("role") for p in players if _handle_key(p.get("name")) in played_keys}
            open_roles = [r for r in LOL_ROLES if r not in covered]
            if len(new) != 1 or len(open_roles) != 1:
                continue
            games = [g for g in every if new[0] in ((g.get("actual") or {}).get(team) or {})]
            record = record_from_matches(games, team, new[0], open_roles[0])
            if record is None:
                continue
            record["hist"] = None
            out = [p for p in players if p.get("role") == open_roles[0]
                   and _handle_key(p.get("name")) not in played_keys]
            info["players"] = [p for p in players if p not in out] + [record]
            made.append((key, team, new[0], open_roles[0], [p.get("name") for p in out]))
    return made


#: A team that has played this recently has shown who plays for it, and the
#: box scores are better evidence than a team page. Between splits they are
#: not: the last match is by the roster that has since broken up.
OFFSEASON_DAYS = 21


def _days_since(day, today):
    try:
        return (today - date.fromisoformat(str(day)[:10])).days
    except ValueError:
        return None


def apply_transfers(data, rosters, today):
    """Move players to the team their league now lists them for.

    Before a season's first match the rosters here are last season's, so
    every line on a player who moved has nobody to land on and his old team is
    projected with him in it. Only for a team that has not played in
    OFFSEASON_DAYS, and only where the page leaves no doubt: exactly one of
    the names it lists for the role is a player we track (academy players on
    the same page are not), nobody it lists is already on the team, and his
    present team's page has stopped listing him. Guessing is worse than being
    a match late.

    He brings his record: his rates, last split's and his career, which is
    what an early-season projection leans on. A player on nobody's roster here
    is skipped, having nothing to project from. Returns the moves made.
    """
    regions = data.get("regions") or {}
    known, last = {}, {}
    for key, region in regions.items():
        if key in INTERNATIONAL_EVENTS:
            continue
        for team, info in (region.get("teams") or {}).items():
            for p in info.get("players") or []:
                known.setdefault(_handle_key(p.get("name")), []).append((key, team, p))
    for region in regions.values():
        for m in (region.get("past_matches") or []) + (region.get("history_matches") or []):
            for side in (m.get("teamA"), m.get("teamB")):
                last[side] = max(last.get(side, ""), str(m.get("date") or "")[:10])

    pages = {}      # (region, our team name) -> the page's {role: names}
    for key, listed in (rosters or {}).items():
        teams = (regions.get(key) or {}).get("teams") or {}
        lookup, aliases = build_lookup(teams), build_alias_lookup(teams)
        for api_name, by_role in listed.items():
            team, _ = resolve_side(api_name, lookup, aliases)
            if team:
                pages[(key, team)] = by_role
    listed_on = {at: {_handle_key(n) for names in by_role.values() for n in names}
                 for at, by_role in pages.items()}

    moves = []
    for (key, team), by_role in pages.items():
        teams = regions[key]["teams"]
        quiet = _days_since(last.get(team), today)
        if quiet is None or quiet <= OFFSEASON_DAYS:
            continue
        for role, names in by_role.items():
            handles = {_handle_key(n) for n in names}
            here = teams[team].get("players") or []
            if any(_handle_key(p.get("name")) in handles for p in here):
                continue
            found = [f for h in handles for f in known.get(h) or []]
            if len(found) != 1:
                continue        # nobody we track, or no telling which
            from_key, from_team, player = found[0]
            if _handle_key(player.get("name")) in listed_on.get((from_key, from_team), ()):
                continue
            if player.get("role") != role:
                continue        # a different player with the same handle, or a role swap
            moves.append((key, team, role, player, from_key, from_team))
    claims = collections.Counter(id(m[3]) for m in moves)
    moves = [m for m in moves if claims[id(m[3])] == 1]      # two teams list him
    # Decided against the rosters as they stood, then applied together: two
    # teams swapping mid laners must not depend on which came first.
    for _, _, _, player, from_key, from_team in moves:
        old = regions[from_key]["teams"][from_team]
        old["players"] = [p for p in old["players"] if p is not player]
    for key, team, role, player, _, from_team in moves:
        info = regions[key]["teams"][team]
        info["players"] = [p for p in info["players"] if p.get("role") != role
                           or any(p is m[3] for m in moves)] + [{**player, "moved_from": from_team}]
    return [(key, team, role, p.get("name"), from_team) for key, team, role, p, _, from_team in moves]


#: gol.gg posts a series within a day or so of it ending.
RESULTS_LATE_DAYS = 3


def note_missing_results(data, completed, today):
    """Mark each league whose finished matches are not in our results.

    The failure this is for makes no noise: a scraper pointed at a split that
    ended goes on succeeding. The schedule comes from somewhere else, so it
    can say so. Returns {league: first missing day}."""
    out = {}
    for key, days in (completed or {}).items():
        region = (data.get("regions") or {}).get(key)
        if region is None:
            continue
        region.pop("results_missing_since", None)
        newest = max((str(m.get("date") or "")[:10] for m in region.get("past_matches") or []), default="")
        late = [d for d in days if d > newest and (_days_since(d, today) or 0) >= RESULTS_LATE_DAYS]
        if late:
            region["results_missing_since"] = out[key] = min(late)
    return out


def merge_career_data(data):
    """Folds each player's decayed career baseline (from scrape_career.py's
    output) into their existing record in data.json. career_data.json is
    keyed by gol.gg's numeric player ID, but data.json's players are keyed
    by name within each team — so this builds a name-based lookup rather
    than an ID-based one, since data.json has no gol.gg IDs stored at all.

    Gracefully optional: if career_data.json doesn't exist yet (career
    history hasn't been run, or isn't wired into this particular
    workflow), every player just gets career=None and the rest of the
    pipeline is unaffected — same pattern as schedule.json being missing
    above."""
    try:
        with open("career_data.json") as f:
            career_data = json.load(f)
    except FileNotFoundError:
        print("! career_data.json not found — skipping career merge (every player gets career=None; "
              "run scrape_career.py first if this wasn't intentional)", file=sys.stderr)
        career_data = {}

    # Multiple gol.gg player IDs sharing an identical short handle across
    # different currently-tracked players is possible in principle (two
    # different pros both going by the same short name) though rare —
    # logged rather than silently overwritten so it's visible if it
    # happens.
    career_by_name = {}
    for player_id, record in career_data.items():
        name = record.get("name")
        if not name:
            continue
        if name in career_by_name and career_by_name[name][0] != player_id:
            print(f"  ! duplicate career-data name '{name}' (ids {career_by_name[name][0]} and {player_id}) "
                  f"— keeping the later one", file=sys.stderr)
        career_by_name[name] = (player_id, record.get("career"))

    matched = 0
    unmatched = []
    for region_key, region_data in data.get("regions", {}).items():
        for team_name, team in region_data.get("teams", {}).items():
            for player in team.get("players", []):
                name = player.get("name")
                entry = career_by_name.get(name)
                if entry and entry[1]:
                    player["career"] = entry[1]
                    matched += 1
                else:
                    player["career"] = None
                    unmatched.append(f"{region_key}/{team_name}/{name}")

    total = matched + len(unmatched)
    print(f"Merged career data: {matched}/{total} player(s) matched")
    if unmatched:
        shown = unmatched[:20]
        more = f" ... (+{len(unmatched) - 20} more)" if len(unmatched) > 20 else ""
        print(f"  ! unmatched (no career data — career=None, falls back to cur/hist only): {shown}{more}",
              file=sys.stderr)


# scrape_schedule.py is continue-on-error in the workflow, so when it fails
# the schedule.json left on disk is whatever git checked out. Reusing a
# recent one is a reasonable fallback; reusing an old one is not, because
# every fixture in it has since been played and would be published as
# "upcoming". Past that age we drop upcoming matches entirely, which the
# frontend already renders as simply having no fixtures listed.
MAX_SCHEDULE_AGE_DAYS = 3


def load_schedule():
    """schedule.json, or an empty schedule if it is missing or too old."""
    try:
        with open("schedule.json") as f:
            schedule = json.load(f)
    except FileNotFoundError:
        print("No schedule.json — upcoming matches will be empty", file=sys.stderr)
        return {"regions": {}}

    stamp = schedule.get("generated_at")
    if not stamp:
        # Written before scrape_schedule.py stamped its output. Nothing to
        # judge it by, so use it, but say so.
        print("WARNING: schedule.json has no generated_at — using it, but its "
              "age is unknown", file=sys.stderr)
        return schedule

    try:
        generated = datetime.fromisoformat(stamp)
    except ValueError:
        print(f"WARNING: schedule.json has an unparseable generated_at ({stamp!r}) "
              f"— using it anyway", file=sys.stderr)
        return schedule

    if generated.tzinfo is None:
        generated = generated.replace(tzinfo=timezone.utc)
    age_days = (datetime.now(timezone.utc) - generated).total_seconds() / 86400
    if age_days > MAX_SCHEDULE_AGE_DAYS:
        print(f"WARNING: schedule.json is {age_days:.1f} days old (limit "
              f"{MAX_SCHEDULE_AGE_DAYS}) — the schedule scrape has been failing. "
              f"Dropping upcoming matches rather than publishing fixtures that "
              f"have already been played.", file=sys.stderr)
        return {"regions": {}}
    print(f"Schedule is {age_days:.1f} days old")
    return schedule


def _series_fields(m):
    """best_of and match_id, carried through when the schedule has them.

    Only present keys are copied, so a fixture from an older schedule.json
    comes out exactly as it did before these existed."""
    return {k: m[k] for k in ("best_of", "match_id") if m.get(k) is not None}


def resolve_upcoming(region_schedule, lookup, region_key="?", aliases=None,
                     elsewhere=None):
    """The fixtures a region can actually show, and why the rest cannot.

    Returns (upcoming, counts). Pure, and pulled out of main() for the
    reason absorb_results was in scrape_cs2: this is the part with the
    decision in it, the surrounding step is file I/O, and while it sat
    inline the only thing tests could reach was normalize(). A rule that
    discarded every playoff fixture with an undecided opponent lived here
    untested for as long as it took a real board to lose 26 lines to it.
    """
    if aliases is None:
        aliases = build_alias_lookup(lookup.values())
    upcoming = []
    dropped_tbd = 0        # expected: bracket slots whose teams aren't decided yet
    dropped_uncovered = 0  # expected too: a team the roster scrape does not cover
    dropped_unknown = 0    # real problem: a name we failed to resolve
    kept_half = 0          # one side decided, the other an undecided bracket slot
    for m in region_schedule:
        a, why_a = resolve_side(m["teamA"], lookup, aliases, elsewhere)
        b, why_b = resolve_side(m["teamB"], lookup, aliases, elsewhere)
        if a and b:
            upcoming.append({"date": m["date"], "teamA": a, "teamB": b, "block": m.get("block", ""),
                             **_series_fields(m)})
            continue
        # These two cases were previously summed into one "dropped"
        # count, which made the number impossible to act on: a
        # playoff bracket legitimately full of undecided slots looked
        # identical to the scraper silently failing to recognise real
        # teams. During playoffs the TBD count is expected to be
        # LARGE and is not a defect; the unknown count should be zero
        # and every entry is a genuine bug worth chasing.
        side_is_tbd = (
            m["teamA"] == "TBD" or m["teamB"] == "TBD"
            or not m["teamA"].strip() or not m["teamB"].strip()
        )
        # ONE side decided and the other a genuine placeholder is a
        # real fixture, and it was being thrown away.
        #
        # LYON played at 20:00 on 2026-09-26 against a bracket slot
        # that had not resolved yet, and the provider posted 13
        # maps 1-3 lines on their players. Every one of them had
        # nowhere to land, because this required BOTH sides to
        # resolve -- during playoffs, which is exactly when half a
        # bracket is undecided and when the lines are busiest.
        #
        # The app is already built for it: collectEdges needs only
        # the player's own team rostered and falls back to a neutral
        # opponent term, deliberately, because a CS2 board stranded
        # five lines this way. Kept with the undecided side left as
        # TBD so the projection carries that caveat rather than
        # disappearing.
        #
        # Still requires the unresolved side to be a LITERAL
        # placeholder. A named team this scraper failed to recognise
        # falls through to the unknown-team path below, where it is
        # reported as the bug it is rather than quietly relabelled
        # TBD and hidden.
        if (a or b) and side_is_tbd:
            upcoming.append({"date": m["date"], "teamA": a or "TBD",
                             "teamB": b or "TBD", "block": m.get("block", ""),
                             **_series_fields(m)})
            kept_half += 1
            continue
        if side_is_tbd:
            dropped_tbd += 1
            continue
        # A name this app tracks nowhere is a fact about the roster scrape's
        # coverage, not a bug in the mapping above, and lumping the two
        # together is how "8 UNKNOWN TEAM" read as eight missing
        # TEAM_NAME_MAP entries. Every one of them was an LCS Regional
        # Qualifier or an LLA/CBLOL-Academy side that gol.gg's league pages
        # do not list at all, so no entry could have pointed anywhere.
        unresolved = [(n, why) for n, r, why in ((m["teamA"], a, why_a),
                                                 (m["teamB"], b, why_b)) if not r]
        if all(why == UNCOVERED for _, why in unresolved):
            dropped_uncovered += 1
            continue
        dropped_unknown += 1
        detail = ", ".join(f"{n!r} ({why})" for n, why in unresolved)
        print(f"  ! {region_key}: dropped '{m['teamA']}' vs '{m['teamB']}' — "
              f"{detail}. A spelling difference resolves on its own; add to "
              f"TEAM_NAME_MAP only when the two sources use genuinely "
              f"different names.", file=sys.stderr)
    return upcoming, {"tbd": dropped_tbd, "unknown": dropped_unknown,
                      "uncovered": dropped_uncovered, "half": kept_half}


def attach_start_times(past_matches, event):
    """Give each played event match the start time the schedule has for it.

    gol.gg, where results come from, gives a date and no clock. That is
    enough until a team plays twice in a day -- every round-robin day at
    an international event -- and then the grader cannot tell which of
    the two matches a posted line belonged to, so it refuses both: about
    75 Demacia Cup lines on 2026-10-07 sat ungraded for exactly that.
    The LoL Esports schedule has the clock, so it is copied across.

    Matched on the pair of teams and the nearest date within a day (gol.gg
    dates are local to the event, the schedule's are UTC). Two scheduled
    meetings of the same pair equally near leave the match untimed rather
    than guessed. Never overwrites a time already present. Returns how
    many matches were given one.
    """
    scheduled = {}
    for stage in event.get("stages") or []:
        for sec in stage.get("sections") or []:
            for m in sec.get("matches") or []:
                names = [t.get("team") for t in m.get("teams") or []]
                if len(names) != 2 or not all(names) or not m.get("start"):
                    continue
                scheduled.setdefault(frozenset(names), []).append(m["start"])
    count = 0
    for match in past_matches:
        if match.get("start_time") or not match.get("date"):
            continue
        starts = scheduled.get(frozenset((match.get("teamA"), match.get("teamB"))))
        if not starts:
            continue
        try:
            day = datetime.strptime(str(match["date"])[:10], "%Y-%m-%d").date()
        except ValueError:
            continue
        near = sorted((abs((datetime.fromisoformat(s.replace("Z", "+00:00")).date() - day).days), s)
                      for s in starts)
        near = [pair for pair in near if pair[0] <= 1]
        if not near or (len(near) > 1 and near[0][0] == near[1][0]):
            continue
        match["start_time"] = near[0][1]
        count += 1
    return count


def merge_international(data, schedule):
    """Fold each international event into data.json as a region of its own.

    The event's teams are named the LoL Esports API's way ("Beijing JDG
    Esports") and tracked nowhere under that region, because the event's
    rosters ARE the leagues' rosters. So both its fixtures and its bracket
    resolve against every league at once, and each resolved team is then
    lent its home league's roster (international.lend_home_rosters).

    An event region whose event is no longer on is removed, but only when
    this schedule.json actually says so -- one written before events were
    recorded at all says nothing either way.
    """
    regions = data.setdefault("regions", {})
    events = schedule.get("events")
    intl = set(INTERNATIONAL_EVENTS)
    if events is None:
        return
    for key in [k for k in regions if k in intl and k not in events]:
        print(f"{key}: event no longer on the schedule — region removed")
        del regions[key]

    league_teams = [t for k, r in regions.items() if k not in intl for t in (r.get("teams") or {})]
    lookup = build_lookup(league_teams)
    aliases = build_alias_lookup(league_teams)
    donors = home_donors(regions, skip=intl)
    for key, event in events.items():
        region = regions.setdefault(key, {"teams": {}, "past_matches": []})
        region.setdefault("past_matches", [])
        upcoming, counts = resolve_upcoming(schedule.get("regions", {}).get(key, []), lookup,
                                            key, aliases)
        region["upcoming_matches"] = upcoming
        unresolved = set()
        for stage in event.get("stages") or []:
            for sec in stage.get("sections") or []:
                for m in sec.get("matches") or []:
                    for t in m.get("teams") or []:
                        if t.get("name") in (None, "", "TBD"):
                            continue
                        name, _ = resolve_side(t["name"], lookup, aliases)
                        t["team"] = name
                        if not name:
                            unresolved.add(t["name"])
        region["event"] = event
        timed = attach_start_times(region.get("past_matches") or [], event)
        if timed:
            print(f"{key}: start times attached to {timed} played match(es)")
        wanted = event_team_names(event) + [n for m in upcoming for n in (m["teamA"], m["teamB"])]
        borrowed, missing = lend_home_rosters(region, list(dict.fromkeys(wanted)), donors, key)
        print(f"{key}: {len(upcoming)} upcoming, {len(borrowed)} roster(s) from home leagues"
              + (f", {len(missing)} with no home league tracked: {missing}" if missing else "")
              + (f", unresolved names: {sorted(unresolved)}" if unresolved else ""))


def main():
    with open("data.json") as f:
        data = json.load(f)
    schedule = load_schedule()

    elsewhere = tracked_by_key(data.get("regions"))
    for region_key, region_data in data.get("regions", {}).items():
        if region_key in INTERNATIONAL_EVENTS:
            continue  # merge_international, below, owns these
        known_teams = set(region_data.get("teams", {}).keys())
        lookup = build_lookup(known_teams)
        region_schedule = schedule.get("regions", {}).get(region_key, [])
        upcoming, counts = resolve_upcoming(region_schedule, lookup, region_key,
                                           build_alias_lookup(known_teams), elsewhere)
        dropped_tbd, dropped_unknown, kept_half = (
            counts["tbd"], counts["unknown"], counts["half"])
        region_data["upcoming_matches"] = upcoming
        detail = []
        if kept_half:
            detail.append(f"{kept_half} kept with an undecided opponent")
        if dropped_tbd:
            detail.append(f"{dropped_tbd} TBD vs TBD")
        if counts["uncovered"]:
            detail.append(f"{counts['uncovered']} not covered by the roster scrape")
        if dropped_unknown:
            detail.append(f"{dropped_unknown} UNKNOWN TEAM")
        suffix = f" ({', '.join(detail)})" if detail else ""
        print(f"{region_key}: merged {len(upcoming)}/{len(region_schedule)} upcoming matches{suffix}")

    today = datetime.now(timezone.utc).date()
    for key, since in note_missing_results(data, schedule.get("completed"), today).items():
        print(f"! {key}: the schedule has finished matches from {since} on that are not in our results")
    apply_roster_overrides(data)
    moves = apply_transfers(data, schedule.get("rosters"), today)
    for key, team, role, player, before in moves:
        print(f"{key}: {player} is now {team}'s {role} (was {before})")
    # A team changed above has not played since; its last box score is the old roster's.
    moved = {(key, team) for key, team, *_ in moves} | {(None, before) for *_, before in moves}
    for key, team, player, role, out in detect_substitutions(data, skip=INTERNATIONAL_EVENTS, settled=moved):
        print(f"{key}: {player} plays {role} for {team} in their latest match and is not on the "
              f"roster; added from his own games" + (f" in place of {', '.join(out)}" if out else ""))
    merge_international(data, schedule)
    merge_career_data(data)

    with open("data.json", "w") as f:
        # Written minified: these files are machine-generated and never read
        # by hand, and indent=2 was about two thirds of the bytes
        # (data.json: 7.5MB -> 2.4MB). GitHub serves them gzipped, so the
        # win on the wire is smaller (~535KB -> ~340KB), but the browser
        # still parses the full decompressed text, and every run commits a
        # whole fresh copy.
        json.dump(data, f, separators=(",", ":"))


if __name__ == "__main__":
    main()