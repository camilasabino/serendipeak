from datetime import timedelta

from serendipeak.discovery.clock import Clock
from serendipeak.discovery.entities import DiscoveryHistory
from serendipeak.discovery.ports import DiscoveryHistoryReader

# Discoveries are kept forever; the Studio record lists one year so the page stays bounded.
LISTED_DAYS = 365


class ListDailyDiscoveries:
    def __init__(self, reader: DiscoveryHistoryReader, clock: Clock):
        self._reader = reader
        self._clock = clock

    def execute(self) -> DiscoveryHistory:
        """The discoveries of the last year, newest first: 366 days, today included."""
        today = self._clock.today()
        listed_since = today - timedelta(days=LISTED_DAYS)
        entries = self._reader.list_between(listed_since, today)

        return DiscoveryHistory(
            today=today,
            listed_since=listed_since,
            entries=tuple(sorted(entries, key=lambda entry: entry.date, reverse=True)),
        )
