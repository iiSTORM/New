# Esports Kill Projector

A static single-page app (`index.html`) that projects player kill totals for
League of Legends, Counter-Strike 2 and Valorant, backed by JSON data files
that a scheduled GitHub Actions workflow regenerates twice a day.

There is no build step and no server. `index.html` is the whole frontend; it
fetches its data at runtime from `raw.githubusercontent.com` on `main`, and
falls back to a snapshot bundled inside the page if a fetch fails.

## Layout

```
src/app.jsx                    the frontend source — edit this
                               (mirrors scripts/board_fixtures.py — see below)
src/index.template.html        the HTML shell around it
build/build-frontend.js        compiles src/ into index.html
index.html                     GENERATED — do not edit by hand
.github/workflows/scrape.yml   the twice-daily (09:00 / 21:00 UTC) update job
.github/workflows/tests.yml    pytest + the index.html staleness check
scripts/                       production scrapers — run by the workflow
scripts/check_data.py          pre-commit validation of a scraped file
scripts/team_aliases.py        folds duplicate team spellings into one team
scripts/player_aliases.py      curated handle spellings, one player per row
scripts/infer_fixtures.py      adds fixtures the posted board implies
scripts/dev/                   investigation tooling — never run by the workflow
scripts/propedge/              slips, bankroll and stakes — PRIVATE data, see below
scripts/propedge_cli.py        entry point for it
reference/                     prototypes built in chat, to be ported — not run
tests/                         unit tests (no network, stdlib only)
playoffs_and_international_roadmap.md  design notes
```

## Prop lines

`scripts/scrape_props.py` fetches live player prop lines and matches them onto
rostered players, writing `props.json`. The app shows each player's line beside
the projection, with the difference as an edge.

Lines move continuously and get pulled when news breaks, so an old line is not
merely stale — it is misleading in the expensive direction, because it still
looks actionable. The frontend refuses to compute an edge against a line older
than `PROPS_MAX_AGE_MINUTES` (90) and shows its age instead.

### Where it can run

**The endpoint refuses this script from anywhere.** It answers HTTP 403, and
the reason is the client rather than the network. That took two measurements
and the first was misread: a GitHub runner gets 403, which looked like a
datacenter-IP block. A Windows machine on a home connection gets the same 403
from the script while its own browser, same machine, minutes apart, pulls the
full 42MB payload. What differs is the client — a non-browser User-Agent, a
non-browser TLS fingerprint, and none of the session cookies a browser picks
up from the site.

So moving the script to a different network does not help, and this README
said otherwise for a while. Getting it to pass would mean dressing a script up
as a browser to defeat a control that exists deliberately, so the code does
not attempt it, and `.github/workflows/props.yml` ships with its schedule
commented out rather than failing every hour.

That leaves one route that works today, and one that would also work
unattended if it were ever configured:

**1. From a browser, pasted in.** The only route that works today, and it
needs nothing
installed — parsing a payload does not import `requests`, so a stock system
python is enough. Open the projections endpoint in a normal browser tab on
your home connection:

```
https://api.prizepicks.com/projections?per_page=250&single_stat=true
```

**Use the filtered URLs.** Unfiltered, that endpoint returns every sport it
posts — 42MB, of which these three games are about 350 rows, roughly one
percent. `league_id` cuts each game to a few hundred KB: quick to save, small
enough that copy-paste stops silently truncating, and far less to ask of
someone else's server. Bookmark these three:

```
LoL       https://api.prizepicks.com/projections?league_id=121&per_page=250&single_stat=true
CS2       https://api.prizepicks.com/projections?league_id=265&per_page=250&single_stat=true
Valorant  https://api.prizepicks.com/projections?league_id=159&per_page=250&single_stat=true
```

The ids are the provider's own and can change; if one goes stale that game
simply stops appearing, and `scripts/dev/inspect_props_payload.py` prints the
current ids out of any saved payload.

Save each (⌘S / Ctrl-S), then hand all three to one run — the freshness stamp
takes the oldest of them, so a set is only as fresh as its stalest file:

```bash
python scripts/scrape_props.py --fixture lol.json cs2.json val.json --out props.json
```

Do not paste that JSON anywhere else — it only ever needs to travel from the
browser to this script:

> **The saved payload does not belong in git.** It is ~2MB, it is an input
> rather than an output, and reloading one URL regenerates it — only the
> `props.json` built from it is committed. Common names for it are in
> `.gitignore`, so a warning about adding a large file means the drop
> worked; the file is on disk and `--fixture` will read it. It can live
> anywhere, including outside the repo.
>
> **Working in a Codespace or a remote VS Code window?** This route still
> works there — parsing a saved payload touches no network, so the 403 above
> does not apply. But the browser saved that file to *your* disk, and the
> Codespace has its own filesystem in the cloud, so `--fixture saved.json`
> will report `FileNotFoundError` until the file is in the Codespace. Drag it
> into the VS Code file explorer, or make a new file there and paste into it.


#### The one-click version

`tools/bookmarklet.html` — open it locally and drag the button to your
bookmarks bar. Then open the board endpoint in a tab, logged in as usual,
and click it: it saves the JSON already on screen as
`prizepicks-payload.json` in Downloads, and a banner tells you how many
projections it got.

It makes **no request**. An earlier version fetched the endpoint from the
app's own page and was answered `403` — a `fetch()` across origins carries
an `Origin` header and goes through CORS, which is not the same as opening
the URL. Reading the document the browser already loaded has nothing to
refuse. In Firefox, switch to the *Raw Data* tab first; its JSON viewer
renders a tree, and the tree is not the document.

`./scripts/refresh_props.sh` then finds that file, refuses it if it has
aged past the 90-minute window the app enforces, runs the matcher, rebuilds
the Projections tab's `model_projections.json` from the new board, and
commits the board, `props_history.jsonl` and the projections together. Two
steps, a few seconds, and nothing pretending to be anything it is not.
(Until 2026-10-09 it committed only `props.json`: the history had to be
committed by hand and the projections went stale on every upload.)

The page shows the script's full source beside the button, generated from
`tools/bookmarklet.js` so the code you read is the code you install —
`python tools/build_bookmarklet.py --check` fails the build if those ever
drift, and `tests/test_bookmarklet.py` checks the same thing.

**In a codespace or a remote VS Code window**, your browser downloads to
your own machine while `refresh_props.sh` runs in the cloud — so
`$HOME/Downloads` there is a different filesystem and is simply empty.
The repo root is searched too, so dragging `prizepicks-payload.json` into
the editor's file explorer is enough. It is git-ignored, so a stray
`git add` cannot sweep a board into a commit.

`PROPS_PAYLOAD_DIR` is a colon-separated list, defaulting to
`$HOME/Downloads:<repo root>`; `PROPS_PAYLOAD_NAME` renames the file it
looks for, and `PROPS_PAYLOAD_DIR=none` turns the pickup off.

#### From GitHub's website, nothing installed

Save the board as above, open the [`inbox` folder](inbox/) on GitHub, choose
**Add file → Upload files**, drop the saved files in and commit. The "Upload
prop board" workflow matches, projects and publishes them in about a minute
and empties the folder. (Uploaded payloads do pass through git history. That
is the price of needing no computer setup: about 100KB each compressed.)

#### By hand

```bash
# one file, or several — several is the normal case with the URLs above
python scripts/scrape_props.py --fixture lol.json cs2.json val.json --out props.json

# or a single payload straight off the clipboard
Get-Clipboard | python scripts/scrape_props.py --fixture - --out props.json  # Windows
pbpaste | python scripts/scrape_props.py --fixture - --out props.json        # macOS
xclip -o -sel clip | python scripts/scrape_props.py --fixture - --out props.json  # Linux

python scripts/publish_projections.py   # the Projections tab is built from the board
git add props.json props_history.jsonl model_projections.json && git commit -m "Update prop lines" && git push
```

### Automatic refresh

**Still needs your click, with the PrizePicks adapter.** The bookmarklet
above removes the typing, not the person: nothing here fetches the board
unattended, because the provider does not permit it and working around
that is a different thing from using a saved payload. A scheduled run
with no fresh download simply reports that and leaves `props.json` alone.

**Fully unattended is not possible with the PrizePicks adapter.** The scheduled job exists —
`scripts/refresh_props.ps1` for Windows Task Scheduler and
`scripts/refresh_props.sh` for launchd and cron: they run the fetch on a
timer, commit `props.json` only when the lines have moved, and push. Against
this provider every run ends in the 403 above, on any machine, because the
block follows the client rather than the network. They are kept because
nothing in them is provider-specific: point `PROVIDERS` at a source with a
real server-side API and they work unchanged, as does the hourly workflow.

Until then the refresh is the paste route above, by hand, and a set of lines
is good for 90 minutes.

`scripts/check_windows_setup.ps1` reports whether a Windows machine has what
the scheduled job needs — git, python, `requests`, and a `git push` that will
not prompt. That last one is the failure that hides: it works when you run it
by hand and silently never pushes again under Task Scheduler, which has no
console to type a password into.

**2. A provider with a real server-side API** — a keyed odds service that
permits datacenter traffic. This is the only route that makes the hosted
workflow viable, and it is why the fetch is a single swappable function in
`PROVIDERS`. Restore the cron in `props.yml` once one is configured.

Three things must line up before a line can be compared with a projection, and
`scripts/props_match.py` refuses rather than guesses on any of them:

- **player** — handles differ between the stats source and the sportsbook.
  Names are folded for case, accents and punctuation, but digits are kept:
  `sh1ro` and `shiro` are not assumed to be the same person.
- **stat** — `MAPS 1-2 Kills` is this app's `kills`. Unrecognised stats are
  reported, not mapped to the nearest guess.
- **map window** — the one that silently ruins everything. A line for maps 1-2
  is only comparable with a projection over maps 1-2, so a prop is shown
  against a projection only when the windows match. A line that doesn't state
  a window is refused outright.

**Combo lines** (`MAPS 1-3 Kills (Combo)`, posted as `Faker + Keria`) add two
or more players into one line. They go through `match_combos`, which resolves
*every* player with the same rules as an ordinary line and refuses the combo
whole if any one fails. Matched combos are written under `combos` in
`props.json`, never under `props`, because everything reading `props` treats a
row as one player. Each one is also appended to `combo_history.jsonl` (kept
apart from `props_history.jsonl` for the same reason), and `score_props.py`
grades them into `props_results.json` under `combos` by summing each player's
result over the line's maps. The Edges tab shows them in their own Combos
section: the projection is the sum of each player's, and the σ is their
combined error with teammates' errors moving together. That correlation was
measured on single lines, not combos, and no combo has a graded record yet,
so the section is labelled unvalidated.

Nothing is dropped quietly — every unmatched prop is counted by reason, because
a rising unmatched count is how a provider renaming its labels shows up, and it
would otherwise look identical to a quiet slate.

```bash
python scripts/scrape_props.py --dry-run          # fetch and report, write nothing
python scripts/scrape_props.py --fixture f.json   # parse a saved payload offline
python scripts/scrape_props.py --fixture -        # ...or piped in from stdin
```

### The refresh, start to finish

Lines are good for 90 minutes. To replace them:

1. Open the three bookmarks above and save each one (Ctrl-S) as `lol.json`,
   `cs2.json`, `val.json`.
2. Get them next to the repo. In a Codespace or a remote VS Code window that
   means dragging them into the file explorer — the browser saved them to
   your own disk, which is not the one the command runs on.
3. From the repo, on `main`:

```bash
git pull
python scripts/scrape_props.py --fixture lol.json cs2.json val.json --out props.json
python scripts/publish_projections.py   # the Projections tab is built from the board
git add props.json props_history.jsonl model_projections.json && git commit -m "Update prop lines" && git push
```

4. Hard-refresh the app (Ctrl-Shift-R). Lines appear on the **Edges** tab,
   ranked, and beside each player on an expanded match card.

Read the funnel before step 3's commit — it is printed whether or not you
asked for a dry run, and `0 matched` for a game is worth understanding
before pushing rather than after. The payload filenames are in
`.gitignore`, so only the board, its history and the projections are ever committed.

**Commit `props_history.jsonl` too.** `props.json` holds only what is live,
and each refresh overwrites it. The history is append-only: every board ever
posted, one JSON object per line, with a line that *moved* recorded as a new
observation rather than replacing the old one. It is the only record of what
was offered, and it is the input to the one question that decides whether
these projections are worth anything — not "how close is the projection to
the result", which the app already backtests, but **"when the projection
disagreed with the line, which one was right"**. Every refresh taken before
this file existed is evidence that cannot be recovered.

### Grading the lines

```bash
python scripts/score_props.py                    # report
python scripts/score_props.py --json graded.json # and the rows
```

Reads `props_history.jsonl`, finds the completed match each posted line
belonged to, and resolves what the player actually did over **exactly that
line's map window** — summing LoL's `per_game` for the maps the line names,
and using CS2's and Valorant's series total, which covers precisely maps 1-2
because their scrapers collect two maps and no more. A line over any other
window in those two games is refused rather than graded against the wrong
maps, which would manufacture a losing record out of nothing.

Refusals are counted by reason, and early on almost all of them will be *no
completed match on that date* — the matches simply have not been played yet.
Rates are withheld below 30 graded lines, where a rate is noise wearing a
decimal point.

**What this measures, and what it does not.** It measures the market: how
often a posted line landed over, and by how much. A mean margin near zero is
a market doing its job. It says nothing yet about whether these projections
*beat* that market, which needs the projection as it stood when the line was
posted — the next piece of work. The app's existing accuracy figures measure
the projection against the result, which is a different and much easier
question than measuring it against a price.

### The record

`.github/workflows/grade.yml` runs the grader whenever a scrape lands, so
`props_results.json` builds itself — a line becomes gradeable the moment its
match appears in a data file, which is exactly when that file is pushed.

The app's **Record** tab reads it and adds the one thing the grader cannot:
the projection as it stood *before* the match, rebuilt by
`projectPointInTime` from data that predated the fixture. That turns "the
market went over 51% of the time" into **"when the projection disagreed with
the line, it was right N% of the time"**, which is the only accuracy claim
worth selling.

It is broken out by how far the projection disagreed. If the model is worth
anything that column climbs with the size of the disagreement; if it does
not, a confident edge is worth no more than a marginal one — and that is the
most useful thing the record can tell anyone, including the answer "this
does not work".

For League it is also broken out **by position** (TOP, JNG, MID, BOT, SUP):
the record on each, which side the bets were on and how each side did, how
far the posted line sat from what the players actually did ("line ran +2"
means two above, a seat the market prices high), and whether our projection
or the line landed closer. The positions share their matches, so read them
as one set of games seen from five seats, not five independent samples.

CS2 and Valorant rosters carry no position, and neither source says who
holds the AWP or which agent a player is on, so there the same table is
split **by kill rank on the team** (top fragger down to fifth). Each seat
comes from the player's previous ten matches *before* the line's date, never
the season average, which contains the very match being graded and would
promote anyone who went off in it to "star".

Valorant also gets a **by agent role** table (duelist, initiator, controller,
sentinel, or flex). `scrape_valorant.py` reads each player's agent off the
icon in their row on every map and stores it in `per_game` as `ag` with its
class as `ac` (the mapping is `AGENT_CLASS` in that script; an agent missing
from it is named in the run log). A player's role for a line is the class
they played most over their previous ten matches before it, and "flex" when
no class held half of those maps.

CS2 gets a **by role** table too (AWPer, Entry, Support, Rifler), read off
the box score over each player's previous ten matches before the line:

- **AWPer**: the fewest shots per kill on the team (a sniper needs a
  handful, a rifler about three times as many), at least 15% below the next
  player's, or closer than that when the same player also has the lowest
  headshot rate (an AWP kills with body shots). Before shots were recorded,
  the lowest headshot rate alone, 3 points or more below the next player's.
  A team whose signals disagree gets no AWPer. On rosters with a well-known
  AWPer this names all but one, and that one is left blank, not mislabelled.
  Weapon spend was tried first and dropped: bo3.gg's `weapons_value` swings
  from $8k to $31k for one player between matches.
- **Entry**: of the rest, the most opening duels (first kills plus first
  deaths) per map.
- **Support**: of the rest, the biggest utility spender (once recorded).
- **Rifler**: everyone else. Lurkers and in-game leaders land here, since
  nothing in the data separates them.

`scrape_cs2.py` keeps four fields bo3.gg already sent for this: `sht`
(shots), `hit` (hits), `uv` (utility_value) and `wv` (weapons_value, kept
but unused for now).

The same job also re-runs `scripts/publish_projections.py`, so the
Projections tab follows the data between board uploads (a scrape that adds a
player to a roster gives a posted line a projection it did not have before).

Rates are withheld below 30 decided bets, per row and overall. Pushes and
projections landing exactly on the line are excluded; neither is a bet. And
nothing in it accounts for the price paid, so a win rate over 50% is not by
itself a profit.

### Checking it worked

The provider is unreachable from CI and from any hosted shell, so the pipeline
is verified against a saved payload instead. `tests/fixtures/` holds a trimmed
one shaped exactly like the real response, and running it needs no network:

```bash
python scripts/scrape_props.py --fixture tests/fixtures/prizepicks_projections.json --dry-run
```

A healthy run prints a funnel per game — raw props in, matched out, and a
counted reason for every one that did not match:

```
lol: 5 raw prop(s) -> 2 matched across 2 player(s), 3 unmatched
       1  unrecognised stat
       1  player not on any roster
       1  line is not a number
```

That is the same output to read after pasting in a real payload, and the three
numbers fail in distinguishable ways:

| What you see | What it means |
| --- | --- |
| `0 raw` for every game | The response is not the shape the parser knows — a changed payload, or the wrong page saved. |
| `0 raw` for *one* game | That game's league is posted under a name `GAMES` does not accept. League names are matched exactly, on purpose, so a season-long `LoLSZN` cannot be mistaken for `LoL`. Run `scripts/dev/inspect_props_payload.py` on the payload: it lists every league present and names the configured one that found nothing. |
| `raw > 0`, `0 matched` | Parsing works, matching does not. The reasons underneath name which of the three — player, stat, map window — is off. |
| `player not on any roster`, a handful | Normal. The provider posts players from leagues this app does not track. |
| `player not on any roster`, nearly all | Two very different things, and the funnel cannot tell them apart. Either a roster file scraped badly, or the slate is a league this repo does not track — LoL covers LCS, LEC, LCK, LPL, LCP, CBLOL and TCL, so a board of European regional teams (LFL, Superliga, Prime League) matches nothing and correctly shows no lines. Run the inspector with `--names`: you will either recognise the players immediately or not. |
| `map window not stated` | The label names no maps. Refused on purpose — see the map window note above. |
| `combos: N posted -> M matched` | Combo lines, counted on their own line. A refused combo names the reason and, where one player failed, which one. |

**The map window comes off the line itself.** A fixture is a Bo1, Bo3 or
Bo5 and the provider posts `Map 1`, `Maps 1-2` or `Maps 1-3` to match — a
real payload has LoL at Maps 1-3 while CS2 and Valorant are at Maps 1-2, on
the same day. So the projection compared with a line is computed over that
line's own maps rather than over the games-in-series control, and each
readout names the window it used. The control still sets the standalone
projection for players with no line posted.

Two other things are resolved per line, because each one silently produces a
wrong edge rather than a missing one:

- **which match** — a player can hold lines in two fixtures on one day, so
  the line nearest that fixture's start time wins and anything more than six
  hours away is treated as a different match, not this one.
- **which line** — the provider posts alternate lines at other payouts
  beside the market one. A real payload has three kills lines for one LoL
  player in one match: 10.5, 8.5 and 6.5. Against a projection of 9 those
  disagree about the sign of the edge, so `odds_type` picks the market line
  where the provider states it, and where it does not the readout shows the
  line with a count and no edge rather than guessing.

When a game reports nothing, `--names` is the fastest way to find out why:

```bash
python scripts/dev/inspect_props_payload.py lol.json cs2.json val.json --names 12
```

It prints the leagues present, the stat labels bucketed by where each lands
in the funnel, the provider's league ids, and who is actually on the board.

Once `props.json` is written, the committed file is checked by the test suite
like every other served file, so `pytest` catches a hand-made one with the
wrong shape before the page quietly shows no lines:

```bash
python -m pytest tests/test_scrape_props.py tests/test_data_contract.py -q
```

In the app itself, a working line shows up beside the projection with the edge
under it. If the line renders greyed out with `Nm old` instead, the pipeline
worked and the file is simply older than the 90-minute window — fetch again.

**An empty result never overwrites a good `props.json`.** If a run matches
nothing while the existing file holds lines, it refuses and exits non-zero
rather than deleting them, because a payload that parses but matches nothing is
what a renamed stat label looks like, and it is indistinguishable at that
moment from a genuinely quiet evening. Stale lines are visibly stale in the UI;
deleted ones are just gone. Pass `--allow-empty` when the slate really is bare.

The provider is one function returning raw dicts, so swapping source is an
adapter rather than a rewrite. PrizePicks is implemented because it covers LoL,
CS2 and Valorant, which licensed odds APIs largely do not. Its projections
endpoint is undocumented and carries no stability guarantee, which is what
`PROVIDERS` exists to make replaceable.

### Parlays, and what is withheld

The Parlays tab stacks posted lines into a ladder from two legs to six, across
every game at once — the legs are ranked in units of the model's own error,
which is what makes a CS2 kills line and a LoL kills line comparable, so there
is no reason to keep them on separate boards. Each rung takes the
highest-confidence legs available, never two on one player, preferring one leg
per fixture.

**The per-leg probability is withheld, on purpose.** Measured on 1,194 graded
props, the model's confidence does not sort by outcome: deciles of its own
confidence realise 44.5% to 58.0% with every interval straddling 50%, the top
fifth beats the bottom fifth by 0.6 points (z = +0.14), and the Brier score is
0.2589 against the 0.25 you get by answering "50%" to everything. The 70–80%
band realised 39.5%. Labelling a rung "safe" off that would be worse than not
building one — the tier with the best label measured the worst.

`parlayEvidence` applies the same test `rankingIsInformative` applies to the
record: the more-confident band's clustered interval has to clear the
less-confident band's point estimate, on at least 30 rows a side, clustered on
the match. It clears itself — the day the record separates, the numbers appear,
with no code change and no flag to remember.

`scripts/dev/decile_test.py` is that same gate on the command line, so the
answer can be re-checked rather than re-argued:

```
python scripts/dev/decile_test.py            # the table and the verdict
python scripts/dev/decile_test.py --json decile.json --quiet
```

It keeps no copy of the thresholds — `PARLAY_TIER_THRESHOLD`,
`PARLAY_MIN_ROWS_PER_BAND`, `RESIDUAL_SCALE` and its exponent are read out of
`src/app.jsx`, so what it reports is what the tab will do rather than an
approximation of it. `tests/test_decile_gate.py` covers the extraction, because
a regex over JavaScript source is exactly the thing that fails quietly when a
constant is renamed or a literal reformatted.

It exits **1** while the ranking does not separate. That is the honest answer,
not a broken script, and it means a scheduled run can be read without parsing
the output. As of 1,328 graded props across 82 matches the confident half
realises 42.3% against the rest at 49.4% — below, not above — so the gate stays
shut. Separating a genuine 54% from 50% at today's per-match spread needs a few
hundred more graded matches, which is why re-running it is a scheduled check-in
rather than something to watch.

What is shown regardless, because none of it depends on the model being right:

| | |
| --- | --- |
| the legs | a fact about the board |
| the multiplier | a fact about the board (check it against yours) |
| the break-even | arithmetic: a payout of M over n legs needs `(1/M)^(1/n)` a leg |
| return at the **measured** rate | arithmetic on the hit rate actually recorded |

That last one is the reason to ship this before the model can rank. At the
49.7% per leg measured over 75 graded matches, every rung returns between −26%
and −43% per unit staked, and a reader can see exactly how far short that falls
of the 54.7–58.5% the payouts require.

**Legs are not combined by multiplying**, and not at one correlation either.
Two legs on one match share the map's rounds and pace, and how much depends on
whether they are on the same side of it:

| | agreement | pairs | ρ |
| --- | --- | --- | --- |
| both legs on one roster | 57.1% | 7,436 | 0.143 |
| legs on opposing sides | 52.2% | 5,910 | 0.043 |
| legs in different fixtures | 50.0% | 200,000 sampled | 0.000 |
| same stat vs different stat | 55.1% / 54.7% | | 0.103 / 0.094 |

So the side matters by more than a factor of three and the stat does not.
That needs two levels: a fixture factor every leg on the map shares and a team
factor only its own side shares, `X = √rf·Z_fixture + √(rt−rf)·Z_team +
√(1−rt)·ε`. Two legs on one roster then correlate at `rt`, two across the
fixture at `rf`, two in different fixtures at zero, and `X` keeps unit
variance — verified by simulation against both measured figures before
shipping, and checked in the tests against the closed form
`P(both) = ¼ + arcsin(ρ)/2π`, which reproduces the requested correlation to
1e-4. At ρ = 0 the whole thing reduces exactly to the product, so there is one
code path rather than two.

`scripts/dev/parlay_math.py` is a second implementation whose only job is to
disagree if the first is wrong; `tests/parlay_parity.test.mjs` compares 381
cases and `tests/test_parlay_math.py` checks the approximations against an
exact normal.

### Concentrated rungs, and why their sign is shown as a range

The ladder offers three shapes at each size: one leg per fixture, all legs on
one fixture across both sides, and all legs on one roster. The last two are
**concentrated**, and at the per-leg rate actually measured they price
better than the spread ones — not because the picks are better but because
correlation raises the chance every leg lands together faster than the payout
falls away.

That is a real consequence of a measured correlation, and it is also
knife-edge. ρ is bootstrapped over the 79 matches the pairs come from rather
than over the 13,346 pairs, which are not independent observations, and it
comes out **0.101 with a 95% interval of 0.047 to 0.160**. Across that
interval:

| rung | at ρ = 0.047 | at ρ = 0.101 | at ρ = 0.160 |
| --- | --- | --- | --- |
| 2-leg, one roster | −24% | −20% | −16% |
| 4-leg, one roster | −25% | −6% | **+16%** |
| 5-leg, one roster | −14% | **+21%** | **+62%** |

So every concentrated rung from four legs up changes sign inside the interval,
and the view says so in those words rather than printing the point estimate
alone. Two- and three-leg concentrated rungs need ρ above 0.3, far outside
anything measured, and are negative throughout.

None of this is a recommendation. It rests on a correlation from 79 matches, on
a multiplier table that cannot be verified from any feed, and on one aggregate
hit rate standing in for every leg.

### The payout table cannot be verified from here

Except one figure, now: the **3-pick is 6x**, read off a real entry on
2026-09-28, which replaced the 5x published default this table shipped with.
Every other multiplier here is still unconfirmed, and the same table lives in
`scripts/propedge/payouts.py` for the tracker — if you correct one, correct both.

`props.json` carries a line and an odds type and **no price at all**, and the
provider refuses server-side requests from every network — which is why the
board is captured from a logged-in browser in the first place. So the shipped
multipliers are published PrizePicks Power Play defaults that this repo has no
way to check.

Three things follow, and all three are now in place.

**Enter your own.** The Parlays tab has a field per entry size, kept in the
browser like the weights. Every break-even and every return recomputes from
whatever is in it, and the view says which of the two it is using. One size
entered does not lose the others.

**Demons and goblins are pickable and ranked identically; only the price
differs.** The live board carries 291 standard, 23 demon and 18 goblin lines and
the graded history 1,174 / 152 / 22. The ranking is standardised edge and has no
odds-type term, so they compete on exactly the same footing as anything else —
and each leg is marked on screen, because a row that does not say which kind of
line it is, is a row you could stake the wrong money on.

What a demon or goblin changes is the payout, one factor per pick on the entry.
Both default to **unknown rather than 1.0**, since guessing there would be the
one invented number in the file: a rung's multiplier is the base for its leg
count times the product of its legs' factors, and a rung containing an unpriced
type shows its legs, keeps its landing probability, and withholds its break-even
and return until you enter the factor. An odds type nobody has heard of is
unpriced too, rather than silently treated as standard; a line with **no** odds
type stated is standard, which is what `propsFor`'s own market-line preference
already assumes about it.

Worth knowing while reading the order: a goblin's line is *lowered*, which
inflates its edge while it pays less, and a demon's is raised, which deflates
its edge while it pays more — so edge order is not value order for these, and
the tab says so. On the board this was written against no demon or goblin won a
slot: the best demon ranks 8th and was skipped by the one-leg-per-fixture rule
rather than by its odds type, which is the mechanism working rather than the
feature being absent.

**Check whether the payout is in the capture.** `scrape_props.py` keeps nine
fields per projection and discards the rest, so a payout sitting in the payload
would never reach `props.json` and nobody would know:

```bash
python scripts/dev/inspect_props_payload.py ~/Downloads/prizepicks-payload.json --payouts
```

That lists every field a projection carries, flags anything payout-shaped, and
searches the `included` side too — a league object sometimes carries the payout
structure rather than the projection. On the committed fixture it reports none,
which is the honest state of what this repo can see; run it on a real capture
and if the number is there, the table should be read rather than defaulted.

### Ranking in units of the model's own error

A +3 kills edge and a +3 headshots edge are not the same bet, and the Edges tab
ranked them as though they were. The model's error is 7.70 wide on CS2 maps-1-2
kills and 4.93 on headshots, so +3 headshots is the larger disagreement by the
only measure that compares them. `RESIDUAL_SCALE` carries the robust spread
(1.4826 × MAD, so one forty-kill map cannot set the scale) of actual minus
point-in-time projection, per game, stat and window, measured by
`scripts/dev/hit_probability.py`. A window never observed is reached by
stretching the nearest measured one at an exponent of 0.63 — measured, because
the scale grows neither linearly with the window nor with its square root.

Nothing in that table is a probability. It is a unit, and a unit is all a
ranking needs.

## The frontend

`index.html` is a single self-contained page: React from a CDN, everything
else inline. There is no server and no framework beyond React. It opens on a
menu (`#/`) linking the projections page (`#/projections`) and the bet
tracker (`#/tracker`, see "The Tracker page" below).

It is **generated**. Edit `src/app.jsx` (and `src/index.template.html` for
the surrounding shell), then:

```bash
npm install     # once
npm run build   # regenerates index.html
npm run check   # verifies index.html matches src/ — this is what CI runs
```

The JSX used to ship uncompiled, with `@babel/standalone` compiling it in
the browser on every visit. That was a 3MB download plus a parse of ~3,800
lines before anything could render — about 3.4MB and ~900ms to first
content, against ~310KB and ~400ms now. Babel runs at build time instead.

The compiled output is inlined into `index.html` rather than emitted as a
separate `app.js` on purpose: `raw.githubusercontent.com` serves everything
as `text/plain` with `X-Content-Type-Options: nosniff`, so a sibling script
file would be refused by the browser. Keeping the page self-contained means
it works however it is opened. The compiled JS is about the same size as
the JSX it replaces, so inlining costs nothing.

CI fails if `index.html` does not match `src/`. A stale `index.html` would
ship an app that disagrees with its own source, and the diff would be
invisible in review because it would simply be missing.

## Dota 2

Dota 2 is the fourth game. `scripts/scrape_dota.py` (the `scrape-dota` job,
twice a day with the others) reads **OpenDota**, which is free and needs no
key, and writes `dota_data.json` in exactly the shape of `cs2_data.json`: one
region, "Dota 2", covering tier 1 and 2 pro play (OpenDota's league tiers
"premium" and "professional").

It is built on what the other three games taught:

- **Series, not games.** Games are grouped by series and put in map order; the
  `actual` total covers maps 1-2 and `per_game` keeps every map, so map-1,
  maps 1-2 and maps 1-3 lines can all be graded against the maps they name.
- **A start time on every series**, so a team's two series in one day are
  told apart (75 League lines went ungraded for want of it).
- **Only finished series**, never a 1-0 in a Bo3 still being played.
- **Teams by id**, named by their latest name; **short sides refused**.
- **Positions 1-5** from each player's lane and farm, so the Record tab splits
  Dota by position the way it splits League by lane.
- **Incremental**: a game already stored is never fetched again, so each run
  costs only the new games and the first runs backfill sixty days.

**The model.** Same model as the other games, with Dota's own weights chosen
walk-forward on the completed 60-day backfill (2,587 player-series, 6
chronological folds, a value adopted only when it wins a majority of folds).
One change is Dota's own and was measured first: **shrinkage pulls toward the
player's position**, not the league's average player. Shrinking a carry and a
hard support toward the same number flattened them — position 1 out-killed its
projection by 14% and position 5 fell 17% short — and with the right target,
heavier shrink pays. Kills error 4.47 → 4.30 (−3.8%), deaths 3.74 → 3.61
(−3.4%), assists 7.73 → 7.63 (−1.4%). League ships no shrink and the CS2 and
Valorant rosters carry no position, so the change reaches only Dota. Career and
history are inert, as in CS2. Kill participation is on League's scale (it is a
MOBA), measured against the team's score. Every set is recorded in
`validated_weights.json`, the app and the Python port agree on every Dota
projection (`model_parity`), and the per-window error scale is in
`RESIDUAL_SCALE`.

OpenDota has no schedule, so upcoming Dota fixtures come from Liquipedia's
"Liquipedia:Matches" page through its documented API (one request per run,
an identifying User-Agent, never fatal), resolved to tracked teams by alias,
plus anything the posted board implies (`infer_fixtures.py dota2`). Lines are read from the board under the
PrizePicks league "Dota2"; the league id (believed 174) is used only for a
league-filtered fetch. Dota news comes from two Google News searches.

### League averages are weighted by the maps behind them (Oct 23)

Every pull toward "the league" (the shrink, the share tier, the opponent and
lane baselines) used to average teams equally. In a round-robin league that
is the same thing as the average opponent, because everyone plays about as
often. In one big pool it is not. Dota's 20 busiest teams ran 28.6 kills a map
and the other 121 ran 25.6, so the equal-weighted league sat about 6% under the
matches anyone was being projected in. The calibration test caught it at
0.948x actual for Dota kills once the backfill grew. CS2's single pool had the
same gap at 3.5%.

Each team's figure is now weighted by the maps behind it, in the app and in
`optimize_weights.py`, and `league_avg.test.mjs` pins the fast path to that
definition on all four games' data.

| | before | after |
| --- | --- | --- |
| Dota kills / deaths / assists, predicted ÷ actual | 0.948 / 1.029 / 0.953 | 0.987 / 1.002 / 0.997 |
| CS2 kills, predicted ÷ actual | 0.995 | 1.001 |
| Point-in-time MAE, every game and stat | | within 0.1% of before |

`LINE_REALIZATION` was re-measured afterwards and stayed inside its
tolerance. A side effect worth knowing: with maps as the weight, league kills
and deaths per map come out equal, as they must, since every kill is
someone's death.

## News

The menu's **News** page collects news for every game in one place.
`scripts/scrape_news.py` runs every three hours (`.github/workflows/news.yml`),
reads free feeds (Google News searches per game, limited to the last week or
two, and HLTV's RSS), and keeps only items that name a team or player this app
tracks. Dot Esports and Sheep Esports were tried and answer 403 to the GitHub
runner.

Each item is graded by fixed, named rules rather than a reading of the article,
so every grade can be checked:

| rule | effect for the team named |
|---|---|
| stand-in, illness/injury, visa, suspension | −2 |
| benched, departure | −1 |
| return (from an absence) | +1 |
| signing, extension, coach, patch | noted, 0 |

The page shows the rules that fired on each item and a **watch list** of teams
with net-negative news in the last seven days. The same signal puts a small red
"news −N" chip beside a team on its fixture card. None of it feeds the
projections: once enough items are graded, whether a negative one predicts a
miss against the line will be measured first, like every other signal here.

The Tracker page is off the menu (it opens at `#/tracker`; the private store
and the CLI are unchanged).

## Impact ± (a swing-style stat)

The Consistency tab (CS2 and Valorant) lists each player's **Impact ±**: their
rating on a map against the average rating of everyone on that map, as a
percentage, averaged over the same recent window. "Consistently +" means
positive on at least 65% of those maps (or series); "Consistently −" the
mirror. CS2 maps scraped from 2026-10-03 carry their own rating (`rt` on
`per_game`); older ones, and Valorant, compare per series.

It stands in for HLTV's Swing, which is not available here: HLTV's terms
forbid scraping, and the only access ever tried was a paid service. It is
**display only**. Measured on 2,302 CS2 player-series, adding a player's
prior impact to their prior kill rate did not improve next-series kill
predictions (5.605 vs 5.601 kills/map), because the rating tracks kill
rate closely (r = 0.84). As a trait it is real but moderate: first-half
vs second-half impact correlates about 0.37, and roughly 70% of clearly
positive or negative players keep their sign.

## International events (LoL)

The Demacia Cup, Worlds, MSI, First Stand and the Esports World Cup each
appear as a League region of their own while they are on, from three weeks
before the first match to five days after the last. No code change is needed
per event:

- **Schedule and structure:** `scripts/scrape_schedule.py` asks the LoL
  Esports API which of those leagues has a current tournament
  (`scripts/international.py`, keyed by league slug, because the Demacia Cup's
  league is *named* "DCGI"). It records the event's stages, sections and
  matches, with best-of and results, in `schedule.json`'s `events`.
- **Rosters:** `merge.py` resolves the API's team names against every league
  and lends each participant its home league's roster, refreshed every run
  (`from_home_region` on the team). The event's own games still reach the
  projections, through the region's `past_matches`.
- **Results:** `scrape_lcs.py` finds the event on gol.gg's own tournament
  list by name pattern once it has games, and scrapes its series like any
  league's.

The **Bracket** tab draws the event: Swiss records and rounds by pool, group
tables, and the knockout tree. The API does not link matches, so the tree is
drawn only for a single-elimination shape, where the API's listing order is
bracket order. `tests/event_views.test.mjs` checks that against the real
Worlds 2025 bracket. Fixture cards cap the projected game count at the
series length, so a Bo1 projects one game.

### The class gap at international events

Every player is projected from home-league form, and home-league form does not
know the LCK is stronger than the LCS. At Demacia Cup and the Worlds play-ins
(2026-10-03 to 10-16), every LCK/LPL team that met an LCS, LCP or CBLOL team
out-killed its projection — **6 matches of 6**, the stronger side at 1.63× and
the weaker at 0.61× — while LCK/LPL against LEC (0.98 / 0.99) and LEC against
the rest (mixed) showed no gap. The posted lines priced it; the model did not,
and those were its worst bets at the events (36 of 73).

So League **kills** projections at an international event get a factor of
**1.25** (`classGapMultiplier`, mirrored in `optimize_weights.py`): ×1.25 for an
LCK/LPL player facing an LCS/LCP/CBLOL/TCL team, ÷1.25 the other way, nothing
for any other pairing or for league play. Fitted leaving each match out and
halved to stay conservative on six matches, it improved the held-out
projection on all six (error −19.5%) and those lines' record to 39 of 73.
Re-measure it as Worlds plays; the factor should rise toward the full fitted
value (~1.45) only if it keeps holding.

**Raised to 1.4 on Oct 25.** The first two Swiss days added three more such
games, and all three held: T1 19–3 Los Grandes, BLG 17–2 Team Liquid, IG 21–12
Team Secret Whales. On the six LCK/LPL v LCS/LCP/CBLOL matches with data
(Demacia Cup's matches recovered from git history, plus Swiss), per map:

| factor | held-out team-kills error | graded lines on the right side |
| --- | ---: | ---: |
| none | 14.5 | 17 / 42 |
| 1.25 | 10.8 | 17 / 42 |
| **1.4** | **10.4** | **25 / 42** |
| 1.6 | 10.3 | 25 / 42 (line error worse) |

A separate factor per side wins in sample, because the weaker side collapses
more than the stronger side gains (0.20× against 1.27×). It loses when each
match is held out, because the weaker side ranges from 0.13× to 1.30×, so it is
not used. Measuring this turned up a scoring bug: the Record tab re-projected
an event line from the player's home-league roster, which has neither the
opponent nor the class gap. It now uses the region holding both teams, as the
Edges board does. `search_weights_by_outcome.project_all` got the same fix.

### The Worlds pace factor (Oct 26)

Worlds Swiss played slow from the first day. Across the first three days'
games, team kills came in at **0.82×** what home-league form projected. Players
finished under their standard kill lines on 96 of 155 (43/59, 34/64, 19/32),
while the model leaned over every day (+0.32, +0.39, +0.27 kills against the
line). Kills, deaths and assists at the event now get a factor of **0.85**
(`EVENT_PACE`, `eventPaceMultiplier`, mirrored in `optimize_weights.py`): the
measured 0.82 pulled a little toward 1.

| pace | Oct 23 | Oct 24 | Oct 25 | lines right |
| --- | --- | --- | --- | ---: |
| none | MAE 2.40 | 2.02 | 2.96 | 74 / 155 |
| **0.85** | **2.18** | **1.95** | **2.75** | **81 / 155** |

The best factor fitted to the lines ran to the bottom of its range (0.70),
because that turns the model into "always under". That is the market posting
Worlds lines high, not anything about players, so it was not used. The factor
keys on `at_event`, which `merge_international` puts on every roster it lends
to an event. It applies only when both teams are at the same measured event,
so league play and Demacia Cup (which ran high) are untouched. The slate tool
carries `at_event` onto league-side teams only while the event still has
matches to play. Re-measure it as the event goes on: it describes this event,
not Worlds forever.

## Data flow

Three jobs run in parallel on separate runners, one per game. They write
different files, so they don't depend on each other.

**LoL** (`scrape-lol`)

| Step | Script | Reads | Writes |
| --- | --- | --- | --- |
| 1 | `scrape_lcs.py` | gol.gg | `data.json` |
| 2 | `scrape_schedule.py` | LoL Esports API | `schedule.json` |
| 3 | `scrape_career.py` | gol.gg (multi-season, cached) | `career_data.json` |
| 4 | `aggregate_champion_stats.py` | `data.json` | `champion_stats.json` |
| 5 | `merge.py` | `data.json`, `schedule.json`, `career_data.json` | `data.json` |
| 6 | `infer_fixtures.py` | `data.json`, `props.json` | `data.json` |

**Valorant** (`scrape-valorant`): `scrape_valorant.py` → `valorant_data.json`

**CS2** (`scrape-cs2`): `scrape_cs2_career.py` → `cs2_career_data.json`, then
`scrape_cs2.py` → `cs2_data.json`. The career script runs *first*
deliberately: the two are circularly dependent (career reads the roster out
of `cs2_data.json`, while `scrape_cs2.py` folds the career file into its
output), so one of them has to be a run stale. A stale roster is much less
harmful than stale career data.

Every job then runs `infer_fixtures.py` as its last step before validation.

### Why a weight is the weight it is

A weight measured against one tier configuration is invalidated when another
tier changes underneath it. CS2's `shrink` was worth +9.85% with the career
tier off and +0.60% with it on — the same number meaning two different things.
The same shape appeared twice more: a `+149.84%` for `career 1.0` on headshots
that turned out to be an artifact of that tier being locked out entirely by
`g[statKey] || 0`, and a Valorant `kp` weight fitted around a parameter the
scraper wrote as a literal `0` for every player.

`src/app.jsx` explains all of that in prose, and nothing can check prose. So
`scripts/dev/validated_weights.json` records, per game and stat, the **full
weight set** as it stood when it was last validated, with what the measurement
bought and the command that reproduces it. `tests/test_weight_provenance.py`
fails while the shipped weights differ from a recorded set, naming the weight —
which forces a re-run or a revert rather than a quiet edit. Recording the set
rather than a per-weight list of companions is the point: "which other weights
were in force" is exactly "all of them", and a set either was measured together
or was not.

```bash
python scripts/dev/record_validated_weights.py --check   # what has drifted
python scripts/dev/record_validated_weights.py --game cs2 --stat kills \
    --note "what the measurement bought, and over how many folds"
```

The recorder reads the live weights out of `src/app.jsx` and never invents a
measurement, which is why `--note` is required. Three copies of the weights
have to agree: `src/app.jsx`, `SHIPPED_WEIGHTS` in `optimize_weights.py` (the
Python port's hand-mirrored table) and this record.

### Team names across two sources

gol.gg and the LoL Esports API spell the same team differently in two ways,
and `merge.py` now handles them differently because they are not the same
problem. Pure spelling — case, accents, punctuation, spacing — resolves on its
own through `team_aliases.alias_key`, so `Gen.G Esports`, `Nongshim Red
Force`, `Thunder Talk Gaming`, `Anyone's Legend` and `LEVIATÁN` no longer need
an entry; five came out of `TEAM_NAME_MAP` when that fallback was added, and
one of them had been a guess at gol.gg's accent that the fallback resolves
either way. `TEAM_NAME_MAP` now holds only names the two sources genuinely
differ on: a sponsor or city word one carries and the other drops
(`Cloud9 Kia`, `Beijing JDG Esports`, `Avella SU Esports`), or an
abbreviation (`LOS` for `Los Grandes`).

A name that still does not resolve is reported as one of three things, because
one count for all of them sends you to the wrong file. **Not tracked in any
region** is a fact about what the roster scrape covers, not a bug: a real run
reported eight of these as `UNKNOWN TEAM`, which read as eight missing map
entries, and every one was an LCS Regional Qualifier or an LLA/CBLOL-Academy
side that gol.gg's league pages do not list at all — no entry could have
pointed anywhere. **Tracked in another region** names the region, so a
cross-league fixture is obvious. **Two tracked teams share its spelling** is
left unresolved rather than guessed. Only the last two are bugs in this file.

### One team, one name

bo3.gg does not spell a team the same way twice, and `cs2_data.json`
accumulates across runs, so the committed file had reached 22 teams holding
two entries each — about one CS2 team in eight — with their match history
divided between them. `The Huns` had six matches and `The Huns Esports` two,
same six players. Rosters, history pools, league rates and standings are all
keyed by team *name*, so a split team projects off half its games.

The scraper had been reporting this for a while as a `[debug]` line and then
writing both spellings anyway. `scrape_cs2.py` now folds them before writing,
using `team_aliases.py`, which treats two entries as one team only when their
names reduce to the same key (case, accents, punctuation, a leading `Team`, a
trailing `Esports`/`Gaming`, or one of bo3.gg's own identifiers glued on the
end are spelling, not identity) **and** their rosters actually overlap.
Requiring both is what stops a normalisation collision between two different
orgs from pooling their histories.

### Player handles, which are a different problem

Team spellings can be folded by rule. Player handles cannot. `normalize_name`
strips case, accents and punctuation but **keeps digits**, because `sh1ro` and
`shiro` could be two people and silently merging two players is how you get a
confident, wrong number. Edit distance has the same problem one step out:
`Kurama` and `Kuruma` differ by one character and are the same player, while
`s1mple` and `simple` differ by one character and are not necessarily. No
threshold separates those.

So `scripts/player_aliases.py` is a hand-curated list where each row is a human
saying *these two strings are this one player*, scoped to the team they play
for, with a note recording how it was established. The funnel tells you when to
add one: refused props are grouped by team and split into teams this app does
not cover (expected, fix by scraping more) and **teams it does cover whose
names are not lining up** — lines sitting right there, kept out by a spelling.

The row's team is part of the lookup **key**, not a check on the result, so it
can only ever fire for props naming that team. It is consulted when nobody
matches *on the stated team*, not merely when nobody matches at all, and that
distinction is the point. A unique handle is otherwise matched without regard
to the stated team — deliberately, since team names differ between sources —
so with Butterfly's `Kurama` and another org's `Kurama` on the board, Butterfly's
line goes to the other org's player: silently, plausibly, and wrong. A scoped
row is a human saying otherwise, and it outranks that. There is a test pinning
exactly this, because the behaviour it corrects looks like success.

A row that points at a name no roster carries any more is reported under its
own reason rather than falling back to whatever else shares the handle — the
row exists precisely to say that other player is the wrong one. `pytest
tests/test_player_aliases.py` checks every row against the committed rosters; a
failure means **prune the row**, not loosen the test. Each board run prints how
many lines the table rescued, so a row that has stopped earning its place is
visible rather than inferred.

The first row is Butterfly's `Kuruma`, posted by the provider as `Kurama` on the
2026-09-29 board. It was worth two props, and took CS2 from 86 of 88 matched to
88 of 88.

That last case is `WBT Academy_2NMK3fBkP7gb7JK1`, and bo3.gg's own match slugs
for its games say `wbt-academy` with nothing after it — the source stating the
two are one team, rather than it being inferred from a shared roster. An
identifier is a trailing token of 12+ characters with two runs of digits and
both cases; measured against all 401 real team names in the three games it
picks out exactly that one, at every length threshold from 10 upward. The
floor still matters for the future: `W7M2k` has the same digits and cases and
is the shape of a real esports tag. `scrape_cs2.py` also stopped letting such
a name win the "first `clan_name` seen for this team id" race that made it
canonical in the first place.

It leaves alone the things it can see and cannot judge: `BBL`/`Echo` and
`A Great Chaos`/`FAFO` (rebrands), `MARKandLARRY`/`MARKnLARRY` and
`NemNemesis`/`Nemesis` (typos), `5STR`/`5star` and `NT`/`Nice Try`
(abbreviations), and `Orgless`/`Orgless (Aus)` (possibly a real distinction).
`WBT` and `WBT Academy` are five different players each and stay separate.
Those stay in the report.

`check_data.py` prints any team holding two entries, for every game, as a
warning. gol.gg and vlr.gg were clean when this was written, and nothing
would have said so if they stopped being.

### Fixtures inferred from the board

A posted line with no fixture to sit on is invisible: the Edges view walks
`upcoming_matches` and nothing else, so a player the schedule does not have
playing produces no row however good the projection behind them is. That is
not a rare edge. On the board of 2026-09-26 it hid 23 of 70 LoL lines and 82
of 246 CS2 lines — a playoff bracket slot the LoL Esports API still had as
TBD, a TCL round it had not published at all, and eight CS2 teams bo3.gg's
fixture feed did not cover. Every one of those teams was already rostered,
with history already scraped.

`infer_fixtures.py` reads `props.json` and adds what the board implies. It
identifies a team by the *player* the line is on rather than by the team name
the board prints, which is how 'The Huns' meets the roster's 'The Huns
Esports' with no name map to maintain, and it settles a handle that is on two
rosters (`tatu` is on both paiN and paiN Academy) by the team the board
states, refusing when that names neither.

What it will not do is decide who a team plays. The board carries no opponent
and no match id, so the only pairing evidence is a shared kickoff — and a
kickoff routinely holds several concurrent games: the CS2 slot at 09:00-04:00
that day held six teams. So it fills an undecided side only where the
schedule already asserts the fixture exists and the board leaves exactly one
candidate; otherwise it publishes `team vs TBD`, which the app handles by
design (only the player's own team has to be rostered, and the opponent term
falls back to neutral). Anything it adds or changes is stamped `inferred` in
`upcoming_matches`.

It is additive and `continue-on-error`: a board that adds nothing is the
normal state once the schedule provider catches up.

**The same rule runs a second time, in the app.** The pipeline runs twice a
day and the board is refreshed every half hour, so a line posted at noon for
a 16:00 game would have waited for the 21:00 scrape to become visible — which
is to say it would have been invisible for the only hours it mattered.
`withBoardFixtures` in `src/app.jsx` therefore folds the same fixtures in at
read time, over whatever board the page just fetched, before the Edges,
Upcoming and Record views read the fixture list. Both passes are idempotent,
so the overlap costs nothing: an inferred `X vs TBD` already in the file
marks that team as having a fixture and the second pass finds nothing to add.

Two implementations of one rule is a drift surface, and the drift would be
silent — the app listing a fixture the data file does not have, or hiding one
it does, with a projection sitting beside a line on the wrong game. So
`tests/board_parity.test.mjs` runs both over the same inputs and compares
fixture by fixture: the three committed data files plus twenty synthetic
shapes, with the cases defined once on the JS side and recomputed by
`scripts/dev/check_board_parity.py` rather than listed twice. It re-execs
itself under a non-UTC timezone, because a naive timestamp read as local time
rather than UTC is identical to correct behaviour on a UTC runner.

Regions currently covered: LCS, LEC, LCK, LPL, LCP, CBLOL, TCL (LoL);
VCT Americas / EMEA / Pacific / China; CS2 (single pool).

### Which files are committed

`data.json`, `career_data.json`, `champion_stats.json`, `valorant_data.json`,
`cs2_data.json` and `cs2_career_data.json` are committed by the workflow and
served to the frontend — they are generated artifacts that must stay in git.

`schedule.json` is an intermediate — `merge.py` folds it into `data.json` —
but it is also the fallback `merge.py` reads when `scrape_schedule.py` fails,
so the workflow commits it too. `merge.py` ignores it once it is more than
`MAX_SCHEDULE_AGE_DAYS` (3) old and publishes no upcoming matches instead:
every fixture in an old schedule has already been played, and listing those
as upcoming is worse than listing none.

All generated files are written minified (`separators=(",", ":")`), which
is purely a serialization choice — `indent=2` was about two thirds of the
bytes. `data.json` is 2.4MB rather than 7.5MB as a result. GitHub already
serves these gzipped, so the saving on the wire is more modest
(~535KB -> ~340KB); the bigger wins are the browser parsing a third as much
text and each run committing a third as many bytes. Don't expect these files
to be readable in a diff — they never were meaningfully, since every run
replaces them wholesale.

Every data file is *wholesale regenerated* each run, never incrementally
edited. That's why each commit step, on a push rejection, resets to the
latest remote and re-applies its own fresh snapshot instead of merging —
a line-level merge of two full-file rewrites is meaningless and has in the
past left real conflict markers committed to the data.

### Failure policy

Each job validates its output with `scripts/check_data.py` *before* the commit
step, so a bad snapshot never reaches `main`. The check fails the run if the
data is stale (the scrape didn't actually write it), structurally empty, or
if player/match counts collapsed versus the previously committed copy — the
last one catches a scraper that "succeeds" but silently parses nothing after
a source site changes its markup.

```bash
python scripts/check_data.py lol        # or: valorant, cs2
python scripts/check_data.py lol --skip-freshness   # checking data you didn't just scrape
```

The primary scrape of each game is a hard failure. Only the auxiliary LoL
steps (schedule, career, champion stats) and the CS2 career step remain
`continue-on-error`, because the model handles those being stale by design —
when one of them fails the run still goes green, but a `::warning::`
annotation is attached to it rather than the failure passing unnoticed.

## PropEdge — slips, bankroll and stakes

`scripts/propedge/` is the private side of the project: a log of slips placed by
hand on PrizePicks, a bankroll ledger, and a stake calculator. It places no
bets, talks to no betting API and scrapes no logged-in page. Phase 1 of the
build plan is here; the phone form, the analytics and the slip builder are not.

**The bets are not in this repo, and cannot be.** This repo is public and serves
its data files straight off `raw.githubusercontent.com`. The store lives at
`$PROPEDGE_DATA`, defaulting to `~/.propedge/store.json` — outside any
checkout — and `propedge/store.py` refuses to write anywhere inside a git work
tree without an explicit override. `.gitignore` catches the obvious filenames
as a second layer. The guard's first version had a hole (it checked a path's
parents but not the path itself, so a store written to the repo ROOT looked
clean); the test for that case is in `tests/test_propedge_store.py`.

### Keeping it in a private repo

The store is one JSON file, so the durable home for it is a **private**
repository, and `iiSTORM/propedge` is that. Set three variables and every
command that changes the store commits and pushes it there by itself:

```bash
git clone https://github.com/iiSTORM/propedge.git ~/propedge
export PROPEDGE_DATA=~/propedge/store.json
export PROPEDGE_ALLOW_REPO_PATH=https://github.com/iiSTORM/propedge
export PROPEDGE_SYNC=1
```

**`PROPEDGE_ALLOW_REPO_PATH` names the repository by URL, and that is the
point.** A bare `1` is accepted only for a checkout with *no remote*, which has
nowhere to publish to. Once a checkout has one, the override must match it —
otherwise a single variable exported months ago for the private repo blesses
every checkout on the machine, and the first mistyped path writes a bet history
into the public one. Naming it turns that into an error:

```
PrivacyError: /home/user/New/store.json is inside a checkout of
https://github.com/iiSTORM/New, but PROPEDGE_ALLOW_REPO_PATH names
https://github.com/iiSTORM/propedge. Refusing to write a bet history into a
repository the override does not name.
```

The comparison is on `host/owner/repo`, so `git@github.com:iiSTORM/propedge.git`
and `https://github.com/iiSTORM/propedge` are one repository rather than a typo
hunt. `.git` as a *file* — a linked worktree or submodule — is followed rather
than ignored, since failing to read its config would find no remote and take
the permissive branch.

**`PROPEDGE_SYNC` only decides whether the commit and push happen.** The file on
disk is written first and always, so the tracker keeps working offline and a
failed push never costs a write — it prints `committed locally but NOT pushed`
and the next command pushes both. Only `store.json` is ever staged, by name:
the checkout is yours, and `git add -A` would take whatever else is sitting in
it.

```
python scripts/propedge_cli.py deposit 19.19 --note "starting bankroll"
python scripts/propedge_cli.py place --mode power --stake 1 --multiplier 3 \
    --leg "sport=cs2 player=fuzenko team=regain stat=headshots line=15.5 side=over maps=2" \
    --leg "sport=cs2 player=djay team=LAG stat=headshots line=15 side=under maps=2"
python scripts/propedge_cli.py autograde          # esports legs, from props_results.json
python scripts/propedge_cli.py grade <slip> --player Raymond --actual 3
python scripts/propedge_cli.py settle <slip> --payout 6.00
python scripts/propedge_cli.py size --prob 0.62 --prob 0.60,0.03 --multiplier 3
python scripts/propedge_cli.py balance
```

### The Tracker page — the same store, from a phone

The site opens on a menu with two pages: **Projections** (`#/projections`, the
model) and **Tracker** (`#/tracker`). The Tracker logs slips, grades legs,
settles payouts and records deposits and withdrawals, straight into the
private repo's `store.json`. It is the CLI's ledger, not a second copy of it:
both read and write the one file, and a slip logged on the phone can be
settled by the CLI and the other way round.

It connects with a **fine-grained personal access token**, made once per
device:

1. GitHub → Settings → Developer settings → [Fine-grained tokens → Generate
   new token](https://github.com/settings/personal-access-tokens/new).
2. Repository access: **Only select repositories** → `propedge`.
3. Permissions → Repository → **Contents: Read and write**. Nothing else.
4. Paste it into the Tracker page.

What that costs, plainly: the token sits in that browser's `localStorage`
for the `iistorm.github.io` origin. The page's code is public and carries no
secret, which is what the build plan requires, but anything that runs script
on that origin could read the token. The blast radius is what the token can
reach, which is why it must be scoped to the one private repository with
Contents only: at worst, someone could read or rewrite the bet history, and
every write is a commit, so a rewrite is visible and reversible. Do not
connect on a shared device; **Disconnect** removes the token from the
browser, and revoking it on GitHub kills it everywhere.

**Filling results.** An open esports leg (CS2, Valorant, League) whose line
is in the scrapers' graded record gets a **Fill results from the graded
lines** button: same player, stat, map window and line, narrowed to the
slip's day, refused when the graded rows disagree -- the rules
`propedge autograde` uses, checked against it by
`tests/tracker_autofill.test.mjs`. It fills the boxes; nothing is saved until
you press Save or Settle.

How a write works: read `store.json` and its sha, apply the change to that
fresh copy, `PUT` it back with the sha. If the CLI (or another phone) wrote
in between, GitHub refuses the stale sha and the page re-reads and re-applies
the change, rather than overwriting what the other writer added. Each write
is one commit, `propedge app: …`. If you then use the CLI, `git pull` the
private checkout first, or its push will be refused as behind.

The JS port is in `src/app.jsx` (the `pe*` functions), and
`tests/tracker_parity.test.mjs` replays the same slips through it and through
`scripts/propedge` and compares slips, ledgers, settlements, rule checks,
rounding and the written file byte for byte. A rule changed on one side and
not the other fails that test. **Remove** on a slip deletes it and its ledger
entries, for typos; the old version is still in the private repo's history.

### What the rules module actually enforces

| | |
| --- | --- |
| two teams | a slip needs players from ≥ 2 teams; in tennis each player IS their own team |
| one prop per player | the same name in two sports is two players |
| push | a **whole-number** line landing exactly removes the leg and the slip shrinks: a 3-pick pays as a 2-pick |
| refund | a slip shrunk to one leg is refunded, whatever that leg did |
| DNP | removed, never a loss |
| paid once | the ledger refuses a second stake or a second payout on the same slip |

A shrunk slip is the case with no printed multiplier anywhere — a 3-pick that
becomes a 2-pick never showed a 2-pick price — so the payout is taken off the
table, marked `estimated`, and replaced by the real number the moment it is
known (`settle --payout`). Where they disagree the settlement says so.

### The payout table, and a number that needs settling

`propedge/payouts.py` defaults to power **2-pick 3x, 3-pick 6x**, 4-pick 10x,
5-pick 20x, 6-pick 37.5x, with configurable flex tables, and `src/app.jsx`'s
`PAYOUT_MULTIPLIERS` now agrees. It did not: the app said 3-pick **5x**, which
is the published default it was first built from, and a real 3-pick entry on
2026-09-28 paid 6x. A slip beats a published default. The 3-pick is now the one
figure in that table confirmed against an entry; the rest are still defaults,
and the two files must not drift.

### Stakes

Fractional Kelly on the slip's **whole outcome table**, not on a hit rate. Each
leg is won / pushed / lost and every combination is enumerated (at most 3⁶ =
729) and priced through the same payout table that settles the slip, so the
sizing and the settlement cannot disagree about what a shrunk slip pays.
Refunds matter to Kelly: they cut the downside without touching the upside, so
a chance of a push makes a slip worth *more*, and a two-outcome approximation
cannot see it.

Half Kelly by default, quarter when a leg's stress range is wide, capped at 10%
of the bankroll per slip and 25% per night, recomputed from the current balance
every time. The night is a **local** calendar day, not a UTC one: 9pm Eastern is
already tomorrow in UTC, and a UTC day would split one evening across two caps
and hand the late slips a fresh budget.

The $1 minimum entry is PrizePicks' floor, not Kelly's, so taking it overbets.
It is allowed only while it stays inside **full** Kelly, past which expected log
growth turns down — the rule `reference/kelly.py` arrived at. On a small
bankroll this is the constraint that bites: at $13.19 a 2-pick needs a full
Kelly fraction above 7.6% before $1 is even playable, and the honest answer to
most slips is no bet.

Legs are priced as independent, which they are not — two legs on one match share
its pace. That makes every number here optimistic, `Stake.independent` carries
the caveat, and the joint pricing belongs with the builder.

### Whether any of it is working

`python scripts/propedge_cli.py report` answers three questions, and the first
one decides how the stakes are set.

**Calibration.** Legs bucketed by the probability the model claimed, against
what actually landed, with Wilson intervals and a count of distinct *matches* as
well as legs — ten legs off one map are one observation of that map. Nothing
fills `model_prob` until the models arrive in phases 3 and 4, so today this
reports zero legs and no verdict, which is the correct answer rather than a
broken function.

**The sizing rule, which has teeth.** Kelly is a function of the probabilities
fed to it. Staking half Kelly on a number that claims 65% and realises 52% is
not half Kelly — it is roughly double it, and it compounds. So when calibration
is off by more than **5 points over at least 50 graded legs**,
`analytics.sizing_policy` returns `flat` and `sizing.recommend` switches to flat
**2% units** with the reason attached. Being *better* than claimed flips it too:
a model that says 55% and hits 70% is also wrong about its own edge. Flat sizing
changes only how much, never whether — a slip with no edge is still no bet.

**ROI**, split by sport, entry size, stat and odds type. A slip's stake counts
**whole against every bucket its legs touch** and the splits deliberately do not
sum to the total: any single leg can bust a parlay, so a 3-pick with two CS2 legs
and one LoL leg is a slip both sports could have lost. Dividing the stake three
ways would imply each leg risked a third of it, which is the opposite of how a
parlay fails.

**Closing line value.** `props_history.jsonl` is the board snapshot log, and it
is subtler than it looks: `scrape_props.archive_props` keys on the **line** and
appends only what is new, so a prop with a single row is one whose line *never
moved*, which is a measurement of zero rather than a missing one. 153 of 2,326
posted props have moved.

Two things that would otherwise produce confident nonsense:

- The history is keyed by `(game, player, stat, maps, start_time)` — **the start
  time matters.** Without it, the same player's kills line in Tuesday's match and
  Friday's collapse into one series and a Tuesday bet gets closed by a Friday
  number. Where a leg cannot be pinned to one match, it is reported as ambiguous
  rather than resolved by picking one.
- A leg is only measurable if the board was **captured again between placing and
  lock**. That is the genuinely unknowable part: a capture in which no line
  anywhere changed leaves no trace in the file, so captures are inferred from the
  timestamps that did leave rows — across a board of hundreds of props a close
  proxy, and stated rather than assumed. Every CLV figure is printed with its
  coverage and the reason each unmeasured leg is unmeasured.

Three clocks meet in that calculation — the history is UTC, a board start time
carries the venue's offset, `placed_at` is local — so they are compared as
instants and never as strings. `2026-09-28T23:00-04:00` sorts before
`2026-09-29T01:00+00:00` and is two hours *later*.

### The model interface and the slip builder

Every model emits the same row — `propedge/model.py`'s `Projection`: who, what
line, which side, how likely, how confident, when it locks, and why. A CS2
projection, an NFL simulation and a tennis Markov chain all reach the builder as
the same thing and can sit on the same slip.

Two conventions that are easy to get wrong, both fixed in the type:

- `p_win` and `p_push` are **unconditional** and sum with the loss to 1.
  `reference/evaluate_v2.py` reports the conditional figure instead —
  `(over or under) / (1 - push)` — which is right for comparing against a
  break-even and wrong in an outcome table. `Projection.from_conditional`
  converts.
- **A stress range is not a per-leg interval.** `reference/parlays_v2.py` has
  this right: it runs the whole slate under a usage model and a market model and
  takes `min(p_usage, p_market)` *for the slip*. Taking each leg's own low and
  multiplying them is a corner no model produces — it assumes every model is
  simultaneously at its worst and independently so. So a projection carries
  named `scenarios`, and a slip is priced once per world with the worst one
  ranking it.

**Pricing.** Where a model hands over per-simulation outcomes (`Simulations`),
legs are evaluated together one simulated game at a time and whatever
correlation the simulator has comes through without being modelled twice.
Otherwise the measured same-match correlation applies, via the same code the
Parlays tab uses — `scripts/dev/parlay_math.py` moved to `propedge/joint.py` and
is now the single implementation, still pinned against `src/app.jsx` by
`tests/parlay_parity.test.mjs`. Set the correlation to zero and the copula path
agrees exactly with phase 1's independent enumeration; that cross-check is a
test, because two implementations of the same arithmetic that disagree would
both still produce plausible-looking probabilities.

```
python scripts/propedge_cli.py slate --projections tonight.json [--simulations sims.json]
```

It searches 2- and 3-leg slips, enforces two-teams and one-prop-per-player
before pricing anything, ranks by worst-case EV, and hands each leg to **at most
one** slip — the 2026-09-28 lesson, where one goalkeeper leg sat on two entries
and one number busted both. That is not two bets, it is one bet at twice the
stake with the paperwork of two.

Then an early set (locks before 23:00 local) and a late set. A slip locks when
its **first** leg starts, because it is live from that moment; one with no start
time at all is filed late, since the early set exists to be placed before going
out. Each slip gets its stake from phase 1 and a breakdown: why each leg, what
sinks it, which lines can push and what the slip shrinks to, and what to check
before submitting.

**Nothing clears +10% worst-case EV is a real answer**, printed as one. The
alternative — always showing the best three — turns a slate into a habit. The
command exits 0 only when something is actually placeable, which is not the same
thing: on a small bankroll a slip can clear the EV bar and still be no bet,
because the $1 minimum would exceed full Kelly.

### The esports model, and how much of it to believe

`propedge/esports.py` does not invent a projection. The model that produces a
player's expected kills already exists, it is the one the app runs, and its
Python form is pinned against `src/app.jsx` by `model_parity.test.mjs`. This
module does the three things that one does not: turn an expected total into
P(over)/P(push)/P(under) against a posted line, shrink the disagreement with the
line by how much evidence there is, and blend in what the graded record says
about the market's own bias.

```
python scripts/propedge_cli.py slate --board props.json
python scripts/dev/backtest_esports.py          # the measurement that chose it
```

Pushes fall out rather than being assumed away: kills are integers, so the
normal is integrated between half-integer boundaries and a line of 15 carries
the mass between 14.5 and 15.5, while 15.5 carries none.

**What the backtest found.** 1,791 graded props replayed point in time,
parameters chosen on the first half and reported on the second:

| | |
| --- | --- |
| calibration | off by **3.9%** on the held-out half — inside the 5 points that take Kelly away |
| separation | most confident fifth **57.7%** against the least confident **39.8%**, clustered on the match |
| Brier | 0.2488 against 0.25 for answering "50%" to everything |

That separates, which nothing else in this project has managed. Three things
stop it being good news:

- **57.7% is exactly the break-even for a 2-pick at 3x.** The best fifth of
  these picks is a coin flip against the payout, before correlation.
- **At `prior_weight` 0 the ranking inverts** — most confident fifth 44.8%
  against 56.6%. So the separation is the market-bias prior, not the player
  projection.
- **Within each cell, where the prior is constant, the projection shows
  nothing**: −1.3% over 316 CS2 maps-2 kills and −6.5% over 306 headshots, the
  two largest cells, against strong positives in cells of 75 and 83. Large
  samples flat or negative with small samples strongly positive is the shape of
  noise.

So it ships as what it is — a measured market bias with a player model that has
not earned its place — and emits **both** as scenarios, so the builder's worst
case is priced on the projection's opinion, which is the pessimistic one.

**One correlation it does not price.** Every leg on a real slate comes out
`under`, because that is where the measured bias is. Those legs share an
exposure the joint model knows nothing about: if the market stops posting high
lines, they all lose together. Same-match correlation is measured and applied;
this one is not, and it is the bigger of the two.

**The priors are keyed on odds type**, which the plan's pooled figures are not,
and it matters: a goblin's line is moved in your favour, so on the graded record
CS2 goblins went under 35.3% against 54.3% for standard lines, and LoL 51.9%
against 82.8%. Pooling the three gave the plan's LoL figure of 73.5% over 83
props — nine points off the standard board and describing no product you can
actually bet.

**Three findings that cost real props**, each now a test:

- The shipped model **already** divides by the maps each entry covers, so
  applying the plan's "divide by 2 for maps 1-2" again halves every projection.
- A player listed in their league *and* at an international event is one player,
  not an ambiguity — treating it as one dropped **78 of 79** Valorant props, and
  the fix is the one `reference/esports_projections.py` already had: fold
  Champions into the league's history.
- A prop's identity includes its **start time**. R4DYX had kills 16.5 on three
  Sangal matches on one day, and without it all three share an id — which is
  what the builder's one-leg-one-slip bookkeeping is keyed on.

**Performance.** A real board projects ~230 legs, which is 1.95 million triples.
Two changes make that tractable: the fixture integration is memoised (73,012
hits against 92 misses on one board — 145s down to 2.5s), and the search caps
its pool at the 40 best legs. That cap is a near-proof, not a proof: a slip's
joint probability is bounded by its weakest leg, so a leg below the cap cannot
beat the best slip of the same size built above it — except that a legal slip
needs two teams and same-match legs get an uplift, so a cheap leg on the right
fixture could in principle sneak past.

### NFL: a game simulation, not a projection

`propedge/nfl.py` is `reference/mnf_model_v2/model_v2.py` with the fixture taken
out of it. The prototype baked in the teams, the quarterback who might be
pulled, and the sign of the spread; this takes a `GameSetup` and runs for any
game.

```
python scripts/propedge_cli.py nfl --game game.json --board board.json \
    --market market.json --write-projections p.json --write-simulations s.json
python scripts/propedge_cli.py slate --projections p.json --simulations s.json
```

**Why it matters that it simulates.** Everything else here prices a parlay
through a measured correlation constant, because a kills projection is a number
and a number cannot say how two legs move together. A simulation can: two
receivers sharing one quarterback's attempts are evaluated in the same simulated
game, so the slip is priced from the games where both got fed. Phase 3's builder
already prefers `Simulations` where they exist — this is the first thing that
produces them, and a real slate says `priced by: 20000 simulations` instead of
`measured same-match correlation`.

**Pure stdlib, deliberately.** The prototype is numpy and reads beautifully as
vectorised code; this package has no dependencies and adding one for a model
that has not proven itself is the wrong trade. The cost is sim count — 20,000
runs rather than 100,000, which is a standard error of 0.35 of a point on a
probability near one half against 0.16, both far below the error in the usage
assumptions. It takes about 6 seconds.

**Calibration.** A book's line *is* its 50/50 point, so `calibrate` nudges usage
and efficiency until the model agrees with it, exactly as
`reference/calibrate.py` does: multiplicative, per stat, step halved late, and
deliberately not a gradient method because the objective is a Monte Carlo
estimate whose noise would swamp any derivative. On the committed fixture the
mean |P(over) − 0.5| goes from 0.092 to 0.015 in ten rounds. Both models are
kept — usage and market-calibrated — as scenarios, so a prop they disagree about
is ranked by the pessimistic one, and a prop they take **opposite sides** on says
so in as many words: *"a coin flip dressed as a pick"*.

A prop with no book line is flagged and dropped to low confidence rather than
presented as if the market agreed: calibration never touched it.

**Usage comes from nflverse** (`propedge/nflverse.py`), measured rather than
hand-set — target share, carry share, catch rate, yards per reception and per
carry from weekly player stats, shrunk toward a positional prior by sample size.
Stdlib download, no new dependency. Two things it got wrong first, both now
tests:

- the pass rate must count **every** dropback, not the starter's: a team that
  used two quarterbacks came out at a 34% pass rate, which is not a football
  number;
- "who threw the most over three weeks" is not the answer to "who is starting on
  Sunday", so the quarterback is an override.

**Two sign conventions that had to be reconciled.** The prototype's margin is
positive when *that team* is winning; a book prints a spread negative when the
*home* team is favoured. Porting one without the other had winning teams
throwing more, which is backwards — `test_trailing_teams_throw_more` is there
because that is precisely the bug that survives a careful reading.

**Nothing here is calibrated out of the box.** A `GameSetup` built from guesses
produces confident nonsense, which is why projections made from an uncalibrated
one are marked low confidence and say why.

### Tennis: exact where it can be, simulated where it cannot

```
python scripts/propedge_cli.py tennis --match match.json --board board.json
```

Two prototypes came in for this and they split cleanly by what each is good for.
Games, sets, first-set and match-win props come from an **exact** best-of-three
Markov chain — no Monte Carlo error at all, which matters because those are the
props anchored to the market and a fit that chases sampling noise fits noise.
Aces, double faults, break points and the fantasy score come from a point
simulation, because they are properties of individual points the game chain has
integrated away.

Neither prototype's numpy is needed: a hold probability is closed form and the
rest is small dynamic programmes over dictionaries.

**What the chain is checked against.** Things that must be true, not a reference
implementation: two equal players win a set *exactly* half the time and go to
three sets *exactly* half the time, a hold at p=0.5 is *exactly* 0.5, and the
distribution sums to one. It also agrees with a brute-force simulation sharing
no code with it, to 0.003 games per set.

**The model runs about two games long, and that is the known bias, not a bug.**
Independent points overstate how often a server holds, so sets run to 6-4 and
tiebreaks more often than they should. Your prototype wrote the warning down;
this is what it looks like in numbers. Two consequences:

- **A fitted serve level is a model parameter, not a serve statistic.** The fit
  compensates by lowering serve levels until the totals match — a real ATP match
  might fit at 0.547 rather than the 0.64 a player actually serves. Aces are
  therefore priced from *given* serve rates, never from the fitted level.
- **Break props are gated.** The bias understates breaks in a known direction,
  so `break_rate_check` compares the model's breaks per match against a player's
  real rate and **refuses to price the prop** when they disagree, rather than
  shipping a number with a warning attached. No measured break rate means no
  break prop.

A fit that runs out of band says so and prices nothing: a total low enough to
need more breaks than the tour's serve band allows is the market describing a
match this model cannot represent. A match with only a total and no moneyline is
refused outright — two very different matches produce the same number of games.

**Form noise does not do what I assumed.** Uncertainty about the serve *level*
fattens the tails, as expected; uncertainty about the *gap* makes the match more
lopsided on average, and a lopsided match is a short one. The gap term is the
larger, so the net effect of form noise is to *shorten* matches at every line.
Both halves are pinned by tests.

**Fantasy scoring is the plan's, not the prototype's** — played 10, game ±1, set
±3, ace +1, double fault −1. `reference/tennis_model.py`'s docstring says half a
point for an ace while its own code scores one, so it disagrees with itself.

Each player is their own team, which the slip rules already knew: a slip on both
players of one match is legal on PrizePicks **and** is two legs on one fixture,
so it gets the same-match correlation automatically.

### Is the model any good? The only benchmark that matters

`python scripts/dev/beat_the_line.py`

Not "does it make money" and not "do its confident picks land" — both can look
fine for the wrong reason. Just: **whose number lands closer to what the player
actually did, ours or the book's?**

A model that cannot beat the line as a *predictor* has no information the market
lacks. Every edge it reports is then one of two things: noise, or the market's
own systematic bias reflected back. The second is real money and it is also not
a projection of anything — it is the observation that this book posts esports
lines high, which needs no model and says nothing about the player.

Where it stands, clustered on the match:

| cell | n | model | line | gap | 95% on the gap |
| --- | --- | --- | --- | --- | --- |
| cs2 kills | 836 | 5.34 | 5.15 | **+0.20** | +0.07 to +0.33 |
| cs2 headshots | 727 | 3.75 | 3.63 | +0.11 | −0.01 to +0.23 |
| valorant kills | 136 | 6.08 | 5.67 | **+0.45** | +0.09 to +0.81 |

**Behind in every cell**, significantly so in two.

### Can that gap be closed? Four tests say no, with this data

`python scripts/dev/can_we_beat_the_line.py`

The obvious response to being 0.20 behind is to improve the model. That script
is the investigation of whether that is possible at all here, kept in the repo
because the answer is a negative and a negative that lives only in a chat log
gets re-litigated every few weeks.

1. **Blend** the model with the line at every weight. **Zero weight on the model
   is optimal in all three cells** — any amount makes it worse.
2. **Regress** the actual on the line and the model together, which lets the
   model be rescaled and re-centred first. Model coefficient **−0.06 (t −0.47)**
   for CS2 kills, +0.09 (t +0.58) headshots, −0.53 (t −1.81) Valorant. Nothing,
   and negative twice. The line's own coefficient is **1.014, t +7.94**.
3. **Raw features**, because a bad function can destroy a good signal — recent
   form at three and ten series, kills per round, team and opponent scoring,
   team and opponent pace, share, history length. Three looked significant in
   sample (opponent pace t +3.28, opponent scoring t +2.88, history t −3.57) and
   **none survived walk-forward**. Even "line + opponent pace" scored 5.40
   against the line's 5.37 out of sample.
4. **Per-map features** from `per_game`, which carries per-map player lines for
   570 of 877 matches and which the shipped model has never read. **Nothing, in
   sample or out** — no feature reached t 1.96.

5. **Context** — rest, congestion and roster churn, all of which turned out to
   need no scraper: `actual` names the five players who appeared, so a lineup
   change is visible even though the provider never says "stand-in". **Nothing.**
   Days of rest was the strongest at t +1.46 and every variant was *worse* than
   the line alone out of sample.
6. **The fifteen stats the model ignores** — it reads `k` and nothing else,
   while the record carries adr, kast, rating, opening duels, damage, clutches
   and trades. **Nothing**, best kast at t +1.27. Damage was the strongest
   hypothesis going in, being far less noisy than kills, and it is dead.

So this market is efficient with respect to every piece of information in this
repository. The gap is not closable by better modelling of this data.

Which leaves one thing that is not a read on form, and it is now collected.

### 7. The market's own price

Tests 3 to 6 all fail the same way. A feature built from what a player has done
is a read on his **form**, and the line already has his form. A bookmaker's
pre-match price is not that: it is a forecast of how the **match** will go,
competitive or a walkover — which is the quarter of kill variance the
round-count finding said nothing here can predict.

`scripts/map_context.py` reads it off pages the scrapers already download:

- **vlr.gg** publishes one row per bookmaker with both decimal prices and a
  "Pre-match" note, the **whole veto** with map names and pick order, and the
  event stage.
- **bo3.gg** puts CS2 odds in a `bet_updates` field that was arriving on every
  response the scraper already made and being thrown away. Two-way prices plus a
  dozen side markets, including the price on the series going past 2.5 maps.

**Neither of them can be backfilled**, and the two fail differently, which is
worth knowing because one of them fails in a way that looks like success.

- **bo3.gg** replaces a finished match's price with the **in-play** price. A
  real sample read 13.6 against 1.016 with both sides inactive — the scoreboard,
  not a forecast. Obvious once seen, and refused by three independent checks.
- **vlr.gg** swaps its two-way block for a settled-bet message: *"$100 on 100
  Thieves returned $140 at pre-match odds … 1.40"*. That number **is** the
  pre-match price, which is exactly what makes it dangerous. It is shown for
  100 Thieves because 100 Thieves won, and the loser's price is not on the page
  at all. "Has a price" and "won" are the same statement, so a win-probability
  feature built from a finished page separates the data perfectly in sample and
  knows nothing in advance.

So **both games accumulate forward** from 2026-09-29 into `odds_history.json`,
the one file here that is merged rather than regenerated — a capture it drops
is a price that no longer exists anywhere. The veto and the stage do come off a
finished page and landed on all 254 past Valorant matches immediately; only the
odds have to wait.

Test 7 prints how many props it could join and declines to conclude below a
hundred. That is weeks away, not minutes.

**What is left on the list**, with what happened to each:

- ~~**Roster changes and stand-ins**~~ — ruled out, test 5.
- ~~**Rest**~~ — ruled out, test 5. LAN against online is still unmeasured; no
  event field is scraped for either game.
- ~~**Role**~~ — largely ruled out, test 6: opening kills, opening deaths and
  opening share are exactly what separates an entry fragger from an AWPer, and
  all three were insignificant.
- **Map pool and veto** — now collected for Valorant, and bounded: the veto is
  published only *after* it happens, minutes before the first map. Backtestable,
  not projectable, so it is a way to understand the residual rather than a
  feature. **Not available for CS2 at all** — bo3.gg accepts `with=match_maps`
  and returns it empty on every row.
- **Tournament stage** — now collected for Valorant, untested. **Not available
  for CS2.**
- **LAN against online** — **not available for either game**, which is a
  different answer from untested. bo3.gg's entire tournament object is seven
  fields (`id`, `name`, `slug`, `image_url`, `prize`, `status`, `tier_rank`)
  and none of them says where a match is played; vlr.gg's header carries a
  countdown, not a venue. Nothing short of a different provider closes it.

That is the whole list. Five items answered by measurement, one collected and
waiting on data, three closed off as unreachable from the providers in use.

### Nov 4: the series simulator and the Simulator tab

**What it is.** Every upcoming fixture is played 10,000 times, map by map, by
`scripts/propedge/series_sim.py`. Each simulated map:
1. **Picks a winner,** from the bookmaker's price where one was captured
   (CS2) or a point-in-time Elo otherwise. LoL's Elo is fitted on Oracle's
   Elixir games, which include MSI, First Stand, EWC and Worlds 2025, so LCK
   and LCS teams sit on one scale.
2. **Draws a real past map of each team with that result,** weighted toward
   recent maps.
3. **Takes both kill totals from one of the two drawn maps,** chosen at
   random, then nudges them by a shared random factor (`JITTER`, 0.10) and
   applies the event-pace and class-gap factors the projections use. One
   team's kills always equal the other's deaths.
4. **Splits the kills among players** by their lines in that real map, in
   whole numbers that add up exactly.
5. **LoL only:** draws game length, dragons, barons, towers and the firsts
   from an Oracle's Elixir row of each side with the same result.

**Where it is published.** `scripts/publish_simulations.py` writes
`simulations.json`. The "Simulate upcoming fixtures" workflow runs it after
every data scrape and line update. The app's new **Simulator** tab shows,
per fixture:
- the series-score distribution and maps played;
- the most common storylines (score plus who led the series in kills);
- a map-by-map breakdown: winner, total kills with histogram, stomp and close
  rates, top fragger, and for LoL game length and objectives;
- every player's range per stat and map window, next to the projection, with
  each posted line priced both ways;
- a custom-line box that reads the chance of an over straight off the
  distribution.

**How good it is** (`scripts/dev/simulation_backtest.py`, 3,896 graded
standard props in 281 matches, simulated point in time with the real lineups
and formats):

| Test | Result | Verdict |
|---|---|---|
| Engine's own P(over), single legs | log-loss −0.032 vs the model (95% −0.048 to −0.017) | worse |
| Engine shape, anchored to the model's mean | −0.005 (−0.011 to +0.001) | a tie |
| Same-match pairs: how often two legs land the same way | +0.005 (−0.002 to +0.013) vs the 0.143/0.043 formula | better in every game, not yet significant |

On the pairs test the engine predicts teammates landing together 62% of the
time against a real 61%, where the formula says 55%. It predicts opposing
players 56% against a real 56%, where the formula says 51%.

So the model's number stays the one to bet on and slip pricing stays on the
formula. The tab shows both numbers and says so. The Monday run of the
workflow re-runs the backtest and commits its verdict, which the tab
displays.

**Two lessons from building it:**
- The first version averaged the two drawn maps' kill totals. That halved
  the spread and removed the map length both teams share, and it was
  clearly worse.
- For LoL, `data.json` drops an event's region once the event ends, which
  lost the Demacia Cup and play-ins. The LoL library now comes from Oracle's
  Elixir, which also records who actually won each map.

**A side finding worth its own look:** the formula's correlation now looks
too low. On today's record teammates land the same way 60.8% of the time
against the formula's 54.6%.

### Oracle's Elixir LoL game data (item 11)

**What it is.** Oracle's Elixir publishes every pro LoL game, twelve rows a
game, with columns gol.gg lacks: gold, XP and CS differences at 10/15/20/25
minutes, damage and gold share, first-blood involvement, and team pace (kills
per minute, game length).

**How it is fetched.** The old S3 file host is gone, and the files now sit in
a public Google Drive folder where the current year's file is replaced daily.
- `scripts/scrape_oracles_elixir.py` lists that folder through Drive's
  embedded view (no API key needed) and finds each year's file by name, so
  there are no file IDs to go stale.
- It keeps last year and this year, only for the leagues the app tracks plus
  Worlds, MSI, First Stand and EWC, and writes `oracles_elixir/<year>.csv.gz` in
  Oracle's Elixir's own column names.
- The "Oracle's Elixir LoL game data" workflow runs daily but only fetches
  when the file is more than 6 days old: daily commits would grow the repo by
  about a megabyte a day.
- **Drive's download quota.** These files are downloaded so often that
  Google Drive's anonymous quota is often used up ("Quota exceeded", both
  files on the first run). A refused day ends green with a notice, and the
  next day's run tries again.
- **Optional API key.** Adding a free Google Cloud API key with the Drive API
  enabled, as the repo secret `OE_DRIVE_API_KEY`, makes the download go
  through Google's API first. That counts against a separate allowance.

**What it is for.** The app does not read it. Each workflow run also runs
`scripts/dev/oracles_elixir_probe.py`. That script tests every column, point
in time, against what the slate model misses on graded LoL kills lines,
using the same rule as everything else: the slope's 95% interval excludes 0
and held-out error falls. It ends with "worth wiring in: …". If a column ever
qualifies, wiring it in is the next step. With about 500 graded LoL lines,
expect wide intervals for now.

**First run, 2026-11-03.** 2025 and 2026 came through for every tracked
league: 2,500+ games a year, Worlds 2026 up to Oct 31. The files are 4.2 MB
and 4.9 MB, one per year, so only the current year is ever rewritten. On 540
graded LoL kills lines, nothing qualified.
- **Near-miss:** the player's share of their team's damage, gold and kills.
  Players who take a big share went under the model's number more often, and
  each slope's interval just excludes 0 (about −0.10 per standard deviation).
- **Why it fails anyway:** adding any of them raised held-out error
  (2.63 → 2.67–2.73).
- **Chance:** with 17 columns tested, three borderline results is about what
  chance alone produces. The weekly probe will show whether it firms up.

### Nov 2: proven cells, wider drift checks, factors re-measured, AWPer headshots

**Tradeable cells (item 13).** A cell counts as proven when its edge, as
shown, had lower held-out error than the posted line
(`tradeable_cells()` in `scripts/dev/line_realization.py`).
- **Edges board:** proven cells are LoL kills and CS2 headshots. CS2 kills
  dropped out on this re-measure: cut to 0.27, it tied the line (5.546
  against 5.545).
- **Slate tool:** proven cells are CS2 kills, CS2 headshots and LoL kills.
- **Valorant and Dota:** unproven. Every other board now opens with an
  "Unproven against the line" banner. `propedge slate --board` leaves
  unproven cells out of slips unless you pass `--include-unproven`.

**Weekly drift check (item 14)** now also goes red when:
- the set of proven cells changes;
- the class gap or the Worlds pace no longer fits the event being played
  (`scripts/dev/check_event_factors.py`). It re-projects every event player
  with the factors applied and reports the factor that would have been
  right. Today Worlds pace implies 0.79 against the shipped 0.85 (46 maps),
  and the class gap 1.30 against 1.4 (10 maps). Both are inside tolerance.
- a count distribution, calibration or market-bias layer would now win.

**LINE_REALIZATION re-measured.** The check went red on its first run with
the new pieces: the record has grown by about 400 CS2 props since the last
measurement.

| Factor | Old | New |
|---|---|---|
| Board, CS2 kills | 0.39 | 0.27 |
| Board, CS2 headshots | 0.27 | 0.25 |
| Board, Dota kills | none | 0.17 (interval −0.52 to 0.93, 120 props) |
| Slate, CS2 kills | 0.51 | 0.34 |
| Slate, CS2 headshots | 0.48 | 0.42 |
| Slate, LoL kills | none | 0.40 (scaled beat unscaled held out, 2.821 against 2.834) |

**AWPer headshot share (item 18): a dead end.** A player's share of kills
that are headshots (AWPers sit at 44% or less) does not predict which way
their headshot line misses: slope +0.085, 95% interval −0.10 to +0.28, over
1,994 props. The model's side is right 49.2% of the time for that fifth of
players against 52.9% for the rest, which is inside noise, and their lines
show no lean (52% unders). Kills lines, the control, show nothing either
(`scripts/dev/awper_headshot_probe.py`).

**Not done:**
- **Oracle's Elixir (item 11):** done after all, below.
- **Leaguepedia (item 10):** would only back up the lineups that stand-in
  detection already reads from box scores.
- **Waiting on sample size:** the Dota retune (item 16) at 150 graded lines
  (120 now), and the Valorant revisit (item 17) at 600 (385 now).

### Nov 2: Elo and team-kills-times-share, rejected; CS2 scores fixed; past events backfill

**Elo** (`scripts/dev/elo_probe.py`): a rating per team, updated map by map,
point in time. It calls series winners 60–68% of the time, so the rating
works. It explains nothing that the slate's projection and the line miss. No
cell has a slope whose 95% interval excludes 0, and adding it raised held-out
error in CS2 kills (5.53 → 5.58) and LoL kills (2.63 → 2.72). LoL's slope is
negative, so the lines already price the favourite.

**Team kills × the player's share** (`scripts/dev/team_share_probe.py`):
this projection moves with the current model (r = 0.82–0.91), and blending
it in adds nothing held out in any game. That agrees with
`experiment_kill_share.py`, which tested the same idea against actual results.

**CS2 series scores were half backwards.** bo3.gg gives the score in its own
team order, while the scraper names teamA and teamB in box-score order. The
stored record read "MOUZ v Vitality, MOUZ won, 0-2" on about half its
matches. `scripts/series_score.py` now turns the score to fit the winner,
when a match is scraped and on every stored match. Standings were unaffected
(they read max/min); Elo was, and called CS2 winners 48% of the time before
the fix.

**Past international events** (`scripts/backfill_lol_events.py`, the manual
"Backfill past LoL international events" workflow) fetch finished First
Stand, MSI, EWC and Worlds events from 2025–26 into
`lol_events_history.json`. `scripts/dev/international_factors.py` then
reports, event by event, kills per map in groups against knockouts, and the
kill ratio between LCK/LPL and LCS/LCP/CBLOL/TCL teams. This tests whether
`EVENT_PACE` and `CLASS_GAP_KILLS` hold beyond the one event they were
measured on. The app never reads the file.

First run (9 tournaments; MSI 2025 was not found under gol.gg's name for it):
- **Knockouts vs groups:** knockouts ran 0.93–1.13× the pace of the same
  event's groups. Pooled across 7 events that is 1.03× (95% interval
  0.97–1.08), so the stage alone does not change pace. Worlds 2025's
  knockouts were the fastest relative to their groups (1.12×, 21 maps).
- **Worlds 2026 is the slowest event on file:** its Swiss stage ran 25.6
  kills a map, against 28–33 at every other event. That fits keeping
  `EVENT_PACE` per event rather than as a rule for international play.
- **Class gap:** LCK/LPL teams out-killed LCS/LCP/CBLOL/TCL teams at every
  event. The gap was widest at the smaller events (2.0–2.4× at First Stand
  2026, Demacia Cup and EWC 2026) and narrowest at MSI 2026 (1.15×, 21 maps)
  and Worlds 2025 (1.40×, 12 maps). These are raw kill ratios, not measured
  against home form, so compare events with each other rather than with 1.4.

### Nov 2: count distributions, calibration and a market-bias layer, all rejected

`scripts/dev/probability_quality.py` tests three ways to improve the slate
tool's probability. It replays 4,216 standard-board props point in time, fits
each change only on earlier matches, and scores the later ones by log-loss. A
change ships only if its gain over the current normal curve has a 95% interval
above zero, clustered on the match. None did:

- **Negative binomial instead of the normal:** −0.0027 (−0.0065 to +0.0008),
  worse in every game. Sigma is the model's own error, not the spread of a
  count, and the bell curve fits that better.
- **Per-game calibration:** −0.0140, clearly worse. **Per-cell market bias**
  (the under-rate by game, stat, window): −0.0132, clearly worse. Both learn an
  under-lean that does not hold still. Valorant's flipped from unders to overs,
  and fitting it cost 0.09 log-loss there.
- **One confidence slope across games:** +0.0004 (−0.0028 to +0.0033). The
  slope settles near 0.6, so claims are too confident, but too few props
  separate "too confident" from noise.

**Use with caution:** slate claims of 60–70% have landed 53–56% of the time
(291 props). Claims of 70% and up landed 70% (136 props). Until the slope
clears its interval, treat a 60–70% leg as nearer 55%.

### Nov 1: line movement, map windows, and the odds capture

**Lines move toward a player's season average.** Of standard props seen on two
boards at different lines, the move went the model's way 61% of the time in
CS2 (96/157), 64% in Valorant (45/70) and 50% in LoL (29/58), each with the
projection made from data before the line was first seen. A plain season
average calls the moves just as well (62%, 64%), so this is how PrizePicks
moves its lines, not model skill. Taking the season-average side at the
**opening** line won 59% in CS2 against 55% at the closing line (141 props).
That is possibly worth having, but too few props to rely on. Uploading CS2
boards early is the cheap way to find out.

**LoL maps 1-3 lines are where the model is strongest.** Model side right
118/170 (69%), with lower error than the line (3.32 against 3.76). Map 1 is
104/191 and maps 1-2 is 76/151. These lines come mostly from Bo5 series, and a
maps 1-3 line in a Bo3 is voided when no third map is played, so the
three-map projection already matches how they settle.

**The CS2 odds capture was dead from about Oct 13 to Nov 1.** bo3.gg moved its
prices to Thunderpick, whose links are one `/match/{id}` page for both books,
and the `/en/line/` check refused every price. A Thunderpick price is now kept
when the match has not started, by its own start time. The run log names the
refusal reason, so the next format change shows up in the log.

### Re-measured on Oct 22: CS2's model now carries information, at a third of its size

`python scripts/dev/line_realization.py --json scripts/dev/line_realization.json`

The blend test above found zero model weight optimal on the record as it stood
then. On 1,981 graded CS2 kills props it no longer does. The regression gives
the model t +4.27 next to the line. The question that matters for the board is
narrower: of the edge it **shows** (evidence discount included), how much turns
up against the line? That is the slope of (actual − line) on (shown edge),
clustered on the match:

| cell | props | slope | 95% | walk-forward MAE: line / as shown / × slope |
| --- | ---: | ---: | --- | --- |
| CS2 kills | 1,981 | **0.35** | 0.11 to 0.56 | 5.266 / 5.344 / **5.255** |
| CS2 headshots | 1,743 | **0.29** | 0.10 to 0.49 | 3.532 / 3.586 / **3.527** |
| Valorant kills | 385 | −0.06 | −0.64 to 0.47 | 5.425 / 5.570 / 5.430 |
| LoL kills | 280 | 0.72 | 0.15 to 1.33 | 3.340 / **3.207** / 3.247 |

- **CS2:** real information, overstated about threefold. At face value the
  board lost to the line out of sample. Scaled, it beats the line.
- **Valorant:** nothing.
- **LoL:** worth about face value, and scaling it hurt.

The app now carries these as `LINE_REALIZATION`, applied inside the
adjusted edge. A cell gets a factor only when its interval excludes 1, the
factor is clamped to [0, 1], and `tests/test_line_realization.py` pins it to the
JSON file. A cut row prints the figure it came from, as an evidence cut does.
Re-measured on Oct 25, after event lines started being scored on the event
roster: board CS2 kills 0.39, headshots 0.27, **Valorant 0.25** (its Champions
lines carry a little information once scored properly). Slate tool: CS2 kills
0.51, headshots 0.48, Valorant 0. A factor now also has to beat the uncut edge
out of sample to ship. The slate tool's LoL slope fell to 0.43 on a bad Worlds
week, but scaling still lost held out (2.967 against 2.949), so LoL stays
whole.
None of this changes which side a row points to, because blend − line =
w × (model − line). It changes how big the edge reads, where the row ranks, and
what the parlay builder thinks a leg is worth. Re-run the script after the
weights move or the record grows.

The slate tool (`propedge/esports.py`) builds its legs a different way: the raw
projection, pulled toward the line by `maps / (maps + 4)`. So it is measured
separately (`line_realization.py --slate`). Of what survives that pull, CS2
kills keep **0.46** (0.12 to 0.77), headshots **0.53** (0.25 to 0.82),
Valorant nothing, and LoL is left whole (0.74, interval spans 1). It carries
those as its own `LINE_REALIZATION`, pinned to `line_realization_slate.json`.
That moves CS2 and Valorant legs' probabilities toward 50%. Fewer of them
will clear the bar, which is the measured truth about those legs.

### Why the weights are now searched against outcomes

`scripts/dev/search_weights_by_outcome.py` replaces MAE as the objective with
**log-loss on what actually happened** — which is the same objective as the
staking, since minimising log-loss is maximising expected log growth, and that
is what Kelly maximises.

MAE was actively choosing a worse model. Pulling a projection toward the league
mean always lowers absolute error when the signal is noisy; that is what
shrinkage is for. But ranking props is *entirely* a question of between-player
spread. Look at what the MAE search had chosen: `opponent: 0.0` on every CS2 and
Valorant stat. The model did not know who you were playing, because knowing
spreads projections apart and spread costs absolute error.

Searched against outcomes instead — 3 chronological folds, point-in-time replay,
adopted on fold majority — two changes earn their place, and both improve
*prediction accuracy as well as* picks:

- **cs2 kills `opponent` 0.0 → 0.2**: log-loss 0.7243 → 0.7208, MAE 5.34 → 5.30
- **cs2 headshots `share` 0.0 → 0.3**: log-loss 0.7312 → 0.7228, picks 44.1% →
  47.2%, MAE 3.75 → 3.71

Two the search also found and were **not** taken: raising `shrink` (it buys
log-loss by cutting the spread the floor test protects — over-confidence belongs
in the residual scale, not in flattening the model), and the Valorant changes
(136 props across 8 matches is too thin to retune on).

### Things measured and reported as dead ends

**Round count.** Kills scale with rounds played, and rounds explain **25%** of
kills variance — a large, unused signal. But rounds are *not predictable*: from
both teams' prior form the correlation is −0.10, and predicting from team form
is **worse** than predicting the league mean (MAE 5.79 against 4.81). So that
quarter of the variance is irreducible noise, which is a substantial part of why
there is no edge to find.

**Per-cell bias correction.** The model runs high, so correcting its level looks
attractive. On Valorant it lifts picks from 39% to 63% — and log-loss gets
*worse*, and the bottom fifth (80.6%) beats the top (64.8%). Shifting every
projection down 4.79 kills simply turns every pick into an under, which is the
market bias wearing a different hat. Rejected.

**Per-role correction.** The Record tab's role tables lean (supports and bot
laners projected high, AWPers losing overs), so a multiplier per role was
fitted on earlier matches and scored on later ones
(`scripts/dev/role_correction.mjs`). CS2 and Valorant get worse, in the
backtest and against the line. League improves its error 0.9% — nearly all
of it supports, whose handful of kills puts the model's average above their
typical game — and against the posted line it wins bot (48 → 53) while
losing supports (23 → 20), three bets net over 17 matches. Not adopted;
rerun as the graded record grows.

**Matchups by role.** Whether an opponent concedes more than projected to one
role in particular (a team that cannot handle AWPers, or bleeds kills to bot
lane), from its last ten matches, tuned on the first half of the dates and
scored on the second against the same adjustment ignoring role. The role
version never beats the role-free one by more than noise, and in CS2 both
make the projection worse. Not adopted. The one thing that clears zero is
League's role-free opponent factor (−0.5% error). That looked like a hint
that League's opponent weight is low, and the walk-forward sweep says it is
not (`sweep_weight.py --game lol --stat kills --param opponent`, 7,626 rows,
6 folds): 0.4 is the bottom of the curve, 0.5 "wins" 4 of 6 folds by 0.01%
(two thousandths of a kill), and every other value is worse (0.2 +0.36%,
0.6 +0.12%, 0.8 +0.89%, 0 +1.30%). Left at 0.4. Whatever the half percent
is, it is recency in what an opponent concedes, not the weight's strength.

### Seeing any of it: the Projections tab

Everything above ran in a Python CLI and was invisible in the app.
`scripts/publish_projections.py` writes `model_projections.json` — projections,
lines, disagreements and **the benchmark above, in the same file** — the props
workflow commits it, and the app's **Projections** tab reads it like any other
data file.

The benchmark sits at the top of that tab and is not decoration. While the model
is behind the line, a disagreement between the two is not evidence the line is
wrong, and showing the projections without showing that would be selling an edge
the measurement does not support.

No stake, no bankroll and no bet appear in that file — the build plan allows
model outputs to be public and those are not model outputs. They stay in the
private store.

## Running locally

```bash
pip install requests beautifulsoup4   # LoL + Valorant
pip install cs2api aiohttp            # CS2

python scripts/scrape_lcs.py          # scripts expect the repo root as cwd
python scripts/merge.py
python scripts/infer_fixtures.py --dry-run   # what the board would add, writes nothing
```

`merge.py`, `aggregate_champion_stats.py` and `infer_fixtures.py` need no
network — they only read files already in the repo, which makes them the
easiest things to test. `infer_fixtures.py` rewrites the data file in place,
so `--dry-run` is the one to reach for while looking.

Open `index.html` in a browser to view the app. Note that it loads data from
`main` on GitHub, not from your local files.

## scripts/dev/

One-off probes, diagnostics, parameter sweeps and the weight-tuning harness
(`optimize_weights.py`). Nothing here is on the critical path; several write
`.txt` output captures into the repo root, which `.gitignore` excludes. They
expect to be run from the repo root:

```bash
python scripts/dev/optimize_weights.py
```

## Working on this repo

Run the tests before pushing — and rebuild the frontend if you touched
`src/`:

```bash
pip install pytest
python -m pytest tests/ -v
npm run build          # only if src/ changed
```

They cover the merge step, the data check and the shape of the committed
data files. Nothing in them touches the network, so they run in under a
second. The scrapers themselves are not unit-tested — they are network-bound
end to end — so CI additionally byte-compiles every script to catch syntax
errors in them.

Commit messages are worth a sentence explaining *why*, since the history is
the only record of decisions here. A fair number of existing commits on
`main` say `123`, `update` or `asdf`, which makes the reasoning behind past
changes unrecoverable — several of the more surprising choices in this repo
(the reset-and-reapply push loop, the CS2 career step ordering) had to be
reconstructed from code comments rather than history. Those commits are left
as they are: `main` is pushed to by the scrape bot twice a day, and rewriting
published history would break every existing clone and checkout for no
functional gain.

## When a source closes

bo3.gg, where CS2 results come from, began answering every request with a
Cloudflare challenge on 2026-12-05. That is a site saying no to scripts, and
nothing here tries to get past it. What the app does instead:

- The CS2 scrape stops at the first refusal, leaves `cs2_data.json` as it was
  and fails its job, so GitHub emails you instead of the data quietly ageing.
- The app shows the date of the newest result, and still projects from the
  history it has.
- Nothing needs doing if bo3.gg opens again: the next scheduled run picks up.

To bring CS2 back otherwise, either ask bo3.gg for permission or an API key,
or use a provider that licenses the data. GRID (grid.gg/open-access) has a free
non-commercial tier covering CS2 that you apply to; PandaScore sells historical
plans. Ask either one two things first: whether per-map player stats are
included, and whether results may be shown publicly, since this repository and
the app are public. A new
source has to give per-map player kills and headshots; its code would replace
the fetches in `scripts/scrape_cs2.py` and leave the rest alone.

## A new season

Nothing to edit. Each run reads which LoL split and which VCT event is on from
gol.gg's and vlr.gg's own lists (`scripts/season.py`) and moves over with the
first match. Teams that have not played yet keep their last roster, last
season's matches keep feeding projections, and between splits
`scripts/merge.py` moves players to the team the LoL Esports site lists them
for when that is unambiguous. If a league has finished matches we never
received, the app says "results missing for" that league.
