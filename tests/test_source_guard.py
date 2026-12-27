"""A source that says no is heard the first time, and never papered over.

bo3.gg closed its API on 2026-12-05. The scrapers sent 6,144 refused requests
a run for three weeks and stamped the unchanged file as fresh every time.
"""
import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

pytest.importorskip("aiohttp")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import scrape_cs2_career as career
import source_guard as sg

CHALLENGE = {"Cf-Mitigated": "challenge", "Server": "cloudflare"}


class TestBreaker:
    def test_a_challenge_opens_it_at_once(self):
        b = sg.Breaker("x")
        b.note(403, CHALLENGE)
        assert b.open and "challenge" in b.reason

    def test_an_ordinary_refusal_needs_a_run_of_them(self):
        b = sg.Breaker("x", trip_after=3)
        b.note(429); b.note(403)
        assert not b.open
        b.note(429)
        assert b.open

    def test_an_answer_in_between_resets_the_count(self):
        b = sg.Breaker("x", trip_after=2)
        b.note(429); b.note(200); b.note(429)
        assert not b.open

    def test_not_found_is_an_answer(self):
        b = sg.Breaker("x", trip_after=1)
        assert b.note(404) is False and not b.open

    def test_declined_requests_are_counted_only_when_open(self):
        b = sg.Breaker("x", trip_after=1)
        assert b.decline() is False
        b.note(403)
        assert b.decline() and b.declined == 1


class FakeResponse:
    def __init__(self, status, headers=None, body=None):
        self.status, self.headers, self.body = status, headers or {}, body
    async def __aenter__(self): return self
    async def __aexit__(self, *a): return False
    async def json(self): return self.body


class FakeSession:
    def __init__(self, response): self.response, self.calls = response, 0
    def get(self, *a, **k):
        self.calls += 1
        return self.response


@pytest.mark.parametrize("module", ["scrape_cs2_career", "scrape_cs2"])
def test_a_challenged_scraper_sends_one_request_and_stops(module, monkeypatch):
    if module == "scrape_cs2":
        pytest.importorskip("cs2api")
    mod = __import__(module)
    monkeypatch.setattr(mod, "BREAKER", sg.Breaker("bo3.gg"))
    session = FakeSession(FakeResponse(403, CHALLENGE))

    async def go():
        if module == "scrape_cs2_career":
            monkeypatch.setattr(mod, "_semaphore", asyncio.Semaphore(4))
        return [await mod.bo3_get(session, "/matches") for _ in range(50)]
    assert asyncio.run(go()) == [None] * 50
    assert session.calls == 1


def test_a_blocked_cs2_run_leaves_the_file_alone(tmp_path, monkeypatch):
    pytest.importorskip("cs2api")
    import scrape_cs2
    monkeypatch.chdir(tmp_path)
    Path("cs2_data.json").write_text('{"generated_at": "old"}')

    async def blocked(*a): raise sg.SourceBlocked("refused")
    monkeypatch.setattr(scrape_cs2, "build_region_payload", blocked)
    with pytest.raises(SystemExit) as stop:
        asyncio.run(scrape_cs2.main())
    assert stop.value.code == 1
    assert Path("cs2_data.json").read_text() == '{"generated_at": "old"}'


class TestDueForALook:
    NOW = datetime(2027, 1, 20, 12, tzinfo=timezone.utc)

    def rec(self, days_ago, **over):
        return {"player_id": 1, "games_schema": career.CAREER_GAME_SCHEMA,
                "checked_at": (self.NOW - timedelta(days=days_ago)).isoformat(), **over}

    def due(self, record, played=None, name="donk"):
        return career.due_for_a_look(name, record, {name: played} if played else {}, self.NOW)

    def test_never_looked_at(self):
        assert self.due(None) and self.due({"player_id": 1}) and self.due(self.rec(0, player_id=None))

    def test_an_old_schema_is_always_due(self):
        assert self.due(self.rec(0, games_schema=1))

    def test_a_match_since_the_last_look(self):
        assert self.due(self.rec(0.2), played="2027-01-20")

    def test_the_day_before_the_look_still_counts(self):
        assert self.due(self.rec(0.2), played="2027-01-19")

    def test_nothing_new_is_not_asked_for(self):
        assert not self.due(self.rec(0.5), played="2027-01-10")

    def test_nobody_goes_unasked_for_longer_than_the_recheck(self):
        assert self.due(self.rec(career.RECHECK_DAYS), played="2026-12-01")

    def test_the_weekly_looks_are_spread_out(self):
        names = [f"player{i}" for i in range(700)]
        due = sum(career.due_for_a_look(n, self.rec(2), {}, self.NOW) for n in names)
        assert 50 < due < 160   # about a seventh, not everyone at once


def test_last_played_dates_reads_every_side():
    data = {"regions": {"CS2": {"past_matches": [
        {"date": "2026-12-01", "actual": {"A": {"x": {}}, "B": {"y": {}}}},
        {"date": "2026-12-03", "actual": {"A": {"x": {}}}}]}}}
    assert career.last_played_dates(data) == {"x": "2026-12-03", "y": "2026-12-01"}
