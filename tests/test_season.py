"""The season changeover, run in advance.

Tournament names and dates are gol.gg's and vlr.gg's own (2026-12-27); each
case is a day on which the right answer is known.
"""
import datetime
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import merge  # noqa: E402
import season  # noqa: E402

D = datetime.date
LEAGUES = {"LCS", "LEC", "LCK", "LPL", "LCP", "CBLOL", "TCL"}


def rows(*items):
    return [{"trname": n, "firstgame": a, "lastgame": b} for n, a, b in items]


GOLGG = rows(
    ("LEC 2025 Summer Season", "2025-08-02", "2025-08-26"),
    ("LEC 2025 Summer Playoffs", "2025-09-05", "2025-09-28"),
    ("LEC 2026 Versus Season", "2026-01-17", "2026-02-08"),
    ("LEC 2026 Versus Playoffs", "2026-02-16", "2026-03-01"),
    ("LEC 2026 Spring Season", "2026-03-28", "2026-05-10"),
    ("LCK CL 2026 Kickoff", "2026-08-30", "2026-10-01"),
    ("LCK Cup 2026", "2026-01-14", "2026-03-01"),
    ("LCK 2026 Rounds 1-2", "2026-04-01", "2026-05-31"),
    ("LCK 2026 Road to MSI", "2026-06-06", "2026-06-14"),
    ("LCK 2026 Rounds 3-4", "2026-07-29", "2026-08-23"),
    ("LCK 2026 Season Play-In", "2026-08-26", "2026-08-28"),
    ("LCK 2026 Season Playoffs", "2026-08-29", "2026-09-13"),
)


class TestLolSplits:
    def pick(self, day, extra=()):
        return season.pick_lol_season(GOLGG + rows(*extra), LEAGUES, day)

    def test_playoffs_and_the_academy_league_are_not_splits(self):
        lck = self.pick(D(2026, 12, 27))["LCK"]
        assert (lck["current"], lck["historical"]) == ("LCK 2026 Rounds 3-4", "LCK 2026 Rounds 1-2")
        assert "LCK 2026 Season Playoffs" in lck["season"]
        assert not any("CL" in n for n in lck["season"])

    def test_the_first_day_of_a_year_changes_over(self):
        lec = self.pick(D(2026, 1, 17))["LEC"]
        assert (lec["current"], lec["historical"]) == ("LEC 2026 Versus Season", "LEC 2025 Summer Season")
        assert lec["season"] == ["LEC 2026 Versus Season"]
        assert lec["carried"] == ["LEC 2025 Summer Playoffs", "LEC 2025 Summer Season"]

    def test_nothing_changes_before_it(self):
        assert self.pick(D(2026, 1, 16))["LEC"]["current"] == "LEC 2025 Summer Season"

    def test_2027_needs_no_edit(self):
        lck = self.pick(D(2027, 1, 15), [("LCK Cup 2027", "2027-01-14", "2027-01-15")])["LCK"]
        assert (lck["current"], lck["historical"]) == ("LCK Cup 2027", "LCK 2026 Rounds 3-4")

    def test_last_season_is_let_go(self):
        lck = self.pick(D(2027, 6, 1), [("LCK 2027 Rounds 1-2", "2027-04-01", "2027-05-31")])["LCK"]
        assert lck["carried"] == []

    def test_junk_rows_are_ignored(self):
        assert season.pick_lol_season([{"trname": None}, {"trname": "LEC 2026 X", "firstgame": "soon"}],
                                      LEAGUES, D(2026, 5, 1)) == {}


class TestWaitingTeams:
    def test_teams_yet_to_play_keep_their_roster(self):
        teams = {"A": {"players": ["new"]}}
        got = season.carry_waiting_teams(teams, {"A": {"players": ["old"]}, "B": {"players": ["b"]}},
                                         "2027-01-15", D(2027, 1, 16))
        assert got == ["B"] and teams["A"]["players"] == ["new"] and teams["B"]["carried_over"]

    def test_a_team_that_never_shows_up_goes(self):
        teams = {}
        assert season.carry_waiting_teams(teams, {"B": {}}, "2027-01-15", D(2027, 3, 1)) == [] and not teams

    def test_a_borrowed_roster_is_not_carried(self):
        assert season.carry_waiting_teams({}, {"B": {"from_home_region": "LCK"}}, "2027-01-15",
                                          D(2027, 1, 16)) == []

    def test_no_start_date_carries_nothing(self):
        assert season.carry_waiting_teams({}, {"B": {}}, None, D(2027, 1, 16)) == []


def card(event_id, slug, dates):
    return (f'<a class="wf-card mod-flex event-item" href="/event/{event_id}/{slug}" >'
            f'<div class="event-item-desc-item mod-dates"> {dates} <div>Dates</div></div></a>')


VLR = (card(3176, "vct-2027-emea-kickoff", "Jan 14—Feb 7") + card(3161, "valorant-masters-seoul-2027", "Feb 20—Mar 14")
       + card(3190, "vct-2027-emea-kickoff-qualifier", "Jan 2—5") + card(3999, "vct-2027-emea-stage-1", "TBD")
       + card(2976, "vct-2026-emea-stage-2", "Jul 15—Sep 6") + card(2863, "vct-2026-emea-stage-1", "Apr 1—May 17")
       + card(2766, "valorant-champions-2026", "Sep 24—Oct 18"))


class TestVctEvents:
    events = season.parse_vct_events(VLR)

    def test_only_dated_main_events_are_read(self):
        assert [e["id"] for e in self.events] == [3176, 3161, 2976, 2863, 2766]

    def test_the_old_stage_holds_until_the_new_one_is_near(self):
        pick = season.pick_vct_season(self.events, D(2027, 1, 9))["VCT EMEA"]
        assert (pick["current"], pick["historical"]) == (2976, 2863)
        pick = season.pick_vct_season(self.events, D(2027, 1, 10))["VCT EMEA"]
        assert (pick["current"], pick["historical"]) == (3176, 2976)

    def test_international_events_come_and_go(self):
        assert "VCT Champions" in season.pick_vct_season(self.events, D(2026, 12, 27))
        later = season.pick_vct_season(self.events, D(2027, 3, 1))
        assert later["VCT Masters"]["current"] == 3161 and "VCT Champions" not in later

    def test_an_unreadable_site_keeps_the_event_already_on(self, monkeypatch):
        import scrape_valorant as val
        def down(url):
            raise OSError("down")
        monkeypatch.setattr(val, "get", down)
        got = val.events_to_scrape({"VCT EMEA": {"event_id": 3176, "prior_event_id": 2976,
                                                 "event_started": "2027-01-14"}}, D(2027, 2, 1))
        assert got["VCT EMEA"] == {"current": 3176, "historical": 2976, "started": "2027-01-14"}
        assert got["VCT China"]["current"] == val.REGIONS["VCT China"]["current"]


def player(name, role):
    return {"name": name, "role": role, "cur": {"k": 3}, "hist": {"k": 2}, "career": {"k": 2.5}}


def league(last="2026-09-01"):
    return {"regions": {
        "LCK": {"teams": {"T1": {"players": [player("Doran", "TOP"), player("Faker", "MID")]},
                          "Dplus KIA": {"players": [player("Siwoo", "TOP")]},
                          "Hanwha Life Esports": {"players": [player("Zeus", "TOP")]}},
                "past_matches": [{"date": last, "teamA": "T1", "teamB": "Dplus KIA"},
                                 {"date": last, "teamA": "Hanwha Life Esports", "teamB": "T1"}]}}}


class TestTransfers:
    today = D(2027, 1, 5)

    def names(self, data, team):
        return [p["name"] for p in data["regions"]["LCK"]["teams"][team]["players"]]

    def test_a_chain_of_moves_lands_whole(self):
        data = league()
        moves = merge.apply_transfers(data, {"LCK": {
            "Dplus KIA": {"TOP": ["Doran"]}, "T1": {"TOP": ["Guardian", "Zeus"], "MID": ["Faker"]},
            "Hanwha Life Esports": {"TOP": ["Panther"]}}}, self.today)
        assert len(moves) == 2
        assert self.names(data, "Dplus KIA") == ["Doran"]
        assert sorted(self.names(data, "T1")) == ["Faker", "Zeus"]
        moved = data["regions"]["LCK"]["teams"]["Dplus KIA"]["players"][0]
        assert moved["moved_from"] == "T1" and moved["career"] == {"k": 2.5}

    def test_mid_season_the_box_score_wins(self):
        data = league(last="2027-01-01")
        assert merge.apply_transfers(data, {"LCK": {"Dplus KIA": {"TOP": ["Doran"]}}}, self.today) == []

    def test_doubt_moves_nobody(self):
        still_there = {"LCK": {"Dplus KIA": {"TOP": ["Doran"]}, "T1": {"TOP": ["Doran"]}}}
        two_known = {"LCK": {"Dplus KIA": {"TOP": ["Doran", "Zeus"]}}}
        two_teams = {"LCK": {"Dplus KIA": {"TOP": ["Doran"]}, "Hanwha Life Esports": {"TOP": ["Doran"]}}}
        other_role = {"LCK": {"Dplus KIA": {"MID": ["Doran"]}}}
        unknown = {"LCK": {"Dplus KIA": {"TOP": ["Rookie"]}}}
        for listed in (still_there, two_known, two_teams, other_role, unknown, {}, None):
            assert merge.apply_transfers(league(), listed, self.today) == [], listed

    def test_the_old_box_score_does_not_undo_a_move(self):
        data = league()
        data["regions"]["LCK"]["past_matches"][0]["actual"] = {
            "T1": {"Doran": {"k": 3}, "Faker": {"k": 4}}, "Dplus KIA": {"Siwoo": {"k": 1}}}
        moves = merge.apply_transfers(data, {"LCK": {"Dplus KIA": {"TOP": ["Doran"]}}}, self.today)
        settled = {(k, t) for k, t, *_ in moves} | {(None, b) for *_, b in moves}
        assert merge.detect_substitutions(data, settled=settled) == []


class TestMissingResults:
    def note(self, completed, today=D(2027, 1, 20)):
        data = {"regions": {"LEC": {"past_matches": [{"date": "2027-01-15"}], "results_missing_since": "old"}}}
        return merge.note_missing_results(data, {"LEC": completed}, today), data["regions"]["LEC"]

    def test_a_finished_match_we_never_got_is_named(self):
        got, region = self.note(["2027-01-17", "2027-01-16", "2027-01-15"])
        assert got == {"LEC": "2027-01-16"} and region["results_missing_since"] == "2027-01-16"

    def test_yesterdays_match_is_not_late(self):
        got, region = self.note(["2027-01-19"])
        assert got == {} and "results_missing_since" not in region
