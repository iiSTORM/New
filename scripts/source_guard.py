"""Notice when a source has said no, and stop asking.

On 2026-12-05 bo3.gg put its API behind a Cloudflare challenge. Every request
came back 403 or 429, both CS2 scrapers retried each one three times -- 6,144
requests a run, twice a day, for three weeks -- and then wrote the old matches
back out under a new timestamp. The run was green and the app said the data
was hours old.

A refusal is an answer. This turns it into one: after a few in a row the
breaker opens, every later request is declined locally, and the caller can see
why and leave its file alone. A challenge page opens it at once, because no
retry will ever pass one -- it is there to stop scripts, and getting a script
past it is not something this project does.
"""
import sys

#: Consecutive refusals before giving up on the source for this run. One 429
#: is a busy moment; this many with nothing getting through is a decision.
TRIP_AFTER = 8
REFUSALS = (401, 403, 429)


class SourceBlocked(RuntimeError):
    """The source is refusing this scraper; the caller must not write."""


def is_challenge(status, headers):
    """A Cloudflare "prove you are human" page, by the header it is documented
    to carry -- never by status alone, which a plain 403 shares."""
    value = {str(k).lower(): str(v).lower() for k, v in dict(headers or {}).items()}.get("cf-mitigated")
    return value == "challenge"


class Breaker:
    def __init__(self, source, trip_after=TRIP_AFTER):
        self.source, self.trip_after = source, trip_after
        self.reason, self.in_a_row, self.declined, self.answered = None, 0, 0, 0

    @property
    def open(self):
        return self.reason is not None

    def note(self, status, headers=None):
        """Record one response. Returns True when the source is refusing."""
        if status not in REFUSALS:
            self.in_a_row = 0
            self.answered += 1
            return False
        self.in_a_row += 1
        if not self.open:
            if is_challenge(status, headers):
                self._trip("answers with a Cloudflare challenge, which blocks automated access")
            elif self.in_a_row >= self.trip_after:
                self._trip(f"refused {self.in_a_row} requests in a row (last: HTTP {status})")
        return True

    def _trip(self, reason):
        self.reason = reason
        print(f"  ! {self.source} {reason} -- making no more requests to it this run",
              file=sys.stderr)

    def decline(self):
        """True when a request should not be sent."""
        if self.open:
            self.declined += 1
        return self.open


def annotate(title, message, level="error"):
    """A line GitHub Actions shows on the run's summary page."""
    text = " ".join(str(message).split())
    print(f"::{level} title={title}::{text}")
