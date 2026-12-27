"""Which split is on, worked out from the sources instead of typed in.

Every league's current and previous split used to be a line in REGIONS,
edited by hand at each changeover. Nothing failed when nobody did: the
scraper went on fetching a finished split, and the new one simply was not in
the app. This reads gol.gg's own tournament list and vlr.gg's own event list.

Pure functions over what those pages returned, so the January changeover can
be tested in December.
"""
import re
from datetime import date, datetime, timedelta

#: A team that has not played yet in a split this young is still in the
#: league, so its last roster is kept until it does.
NEW_SPLIT_DAYS = 28


def carry_waiting_teams(teams, previous_teams, started, today):
    """Keep last run's entry for teams a new split has not reached yet.

    Both sources build a roster from who has PLAYED in the split. On its first
    day that is a team or four, and the others -- with fixtures tomorrow and
    lines posted on them -- would vanish until their first match. Returns the
    names carried.
    """
    day = _day(started)
    if not day or (today - day).days > NEW_SPLIT_DAYS:
        return []
    waiting = [t for t, entry in (previous_teams or {}).items()
               if t not in teams and not entry.get("from_home_region")]
    for name in waiting:
        teams[name] = {**previous_teams[name], "carried_over": True}
    return waiting


# ---------------------------------------------------------------- LoL, gol.gg

#: Stages that belong to a split rather than being one. "Rounds 3-4", "Split
#: 2", "Summer Season", "Versus Season", "Kickoff", "Lock-In" and "Cup" are
#: splits: a whole league plays them, so they define rosters and form.
NOT_A_SPLIT = re.compile(
    r"playoff|final|play-?\s?in\b|road to|regional|qualif|promotion|last chance|relegation", re.I)

#: A finished season's matches stay in the history this long. Long enough to
#: cover the first two splits of the next one, when a team's own new matches
#: are still too few to say much, and short enough that the file does not
#: carry two full seasons by the end of the year.
CARRY_DAYS = 240


def _day(text):
    try:
        return datetime.strptime(str(text or "")[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def league_of(name, leagues):
    """(league, year) for "LCK 2026 Rounds 3-4" or "LCK Cup 2026", else None.

    "LCK CL 2026" is the academy league and is not LCK, which is why this is
    not a startswith.
    """
    m = re.match(r"^(\w+)\s+(?:Cup\s+)?(20\d{2})\b", str(name or "").strip())
    return (m.group(1), int(m.group(2))) if m and m.group(1) in leagues else None


def pick_lol_season(rows, leagues, today):
    """{league: {"current", "historical", "season", "carried", "started"}}.

    `rows` is gol.gg's tournament list, any seasons, in any order. A
    tournament is listed there only once it has games, so "the newest split
    listed" is the newest one actually being played, and a changeover happens
    by itself with its first match.

      current     the split rosters and this-split rates are read from
      historical  the one before it, in whichever year
      season      every tournament of the current split's year, playoffs
                  included: what Standings and Past Results show
      carried     last year's, while recent enough to inform a projection
      started     the current split's first match day
    """
    by_league = {}
    for row in rows or []:
        name = str(row.get("trname") or "").strip()
        found, first, last = league_of(name, leagues), _day(row.get("firstgame")), _day(row.get("lastgame"))
        if not found or not first or not last or first > today:
            continue
        by_league.setdefault(found[0], {})[name] = (first, last, found[1])
    out = {}
    for league, named in by_league.items():
        splits = sorted((first, name) for name, (first, _, _) in named.items()
                        if not NOT_A_SPLIT.search(name))
        if not splits:
            continue
        started, current = splits[-1]
        year = named[current][2]
        out[league] = {
            "current": current,
            "historical": splits[-2][1] if len(splits) > 1 else None,
            "started": started.isoformat(),
            "season": sorted(n for n, (_, _, y) in named.items() if y == year),
            "carried": sorted(n for n, (_, last, y) in named.items()
                              if y < year and (today - last).days <= CARRY_DAYS),
        }
    return out


# ------------------------------------------------------------- Valorant, vlr.gg

VCT_REGIONS = {"americas": "VCT Americas", "emea": "VCT EMEA",
               "pacific": "VCT Pacific", "china": "VCT China"}
_VCT_SPLIT = re.compile(r"^vct-(20\d{2})-(americas|emea|pacific|china)-(?:kickoff|(?:stage|split)-\d+)$")
_VCT_EVENT = re.compile(r"^valorant-(masters|champions)(?:-[a-z-]+)?-(20\d{2})$")
_EVENT_LINK = re.compile(r'<a[^>]*href="/event/(\d+)/([a-z0-9-]+)"[^>]*>(.*?)</a>', re.S)
_DATES = re.compile(r"mod-dates\">\s*([A-Z][a-z]{2})\s+(\d{1,2})")
_MONTHS = {m: i + 1 for i, m in enumerate(
    "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}

#: An event is picked up this long before it starts, so its fixtures and the
#: lines posted on them have somewhere to go. Short, because the region's
#: Standings and Past Results start over when it does.
LEAD_DAYS = 4
#: An international event is dropped this long after it began: its teams have
#: moved on, and last year's event is not a tab anyone wants.
EVENT_KEPT_DAYS = 120


def parse_vct_events(html):
    """[{id, slug, region, start}] off one vlr.gg event-list page.

    Main splits and international events only: "...-kickoff-korea-qualifier"
    and the other sixty names on the page do not match. An event whose dates
    are still "TBD" is left out until they are not.
    """
    out = []
    for event_id, slug, card in _EVENT_LINK.findall(html or ""):
        split, event = _VCT_SPLIT.match(slug), _VCT_EVENT.match(slug)
        when = _DATES.search(card)
        if not (split or event) or not when or when.group(1) not in _MONTHS:
            continue
        year = int(split.group(1) if split else event.group(2))
        try:
            start = date(year, _MONTHS[when.group(1)], int(when.group(2)))
        except ValueError:
            continue
        region = VCT_REGIONS[split.group(2)] if split else f"VCT {event.group(1).capitalize()}"
        out.append({"id": int(event_id), "slug": slug, "region": region, "start": start})
    return out


def pick_vct_season(events, today):
    """{region: {"current": id, "historical": id or None, "slug", "started"}}.

    An international event has no "historical": last year's edition had other
    teams, and each team's comparable form is its home region's.
    """
    by_region = {}
    for e in {e["id"]: e for e in events or []}.values():
        if e["start"] <= today + timedelta(days=LEAD_DAYS):
            by_region.setdefault(e["region"], []).append(e)
    out = {}
    for region, found in by_region.items():
        found.sort(key=lambda e: (e["start"], e["id"]))
        now = found[-1]
        regional = region in VCT_REGIONS.values()
        if not regional and (today - now["start"]).days > EVENT_KEPT_DAYS:
            continue
        out[region] = {"current": now["id"], "slug": now["slug"], "started": now["start"].isoformat(),
                       "historical": found[-2]["id"] if regional and len(found) > 1 else None}
    return out
