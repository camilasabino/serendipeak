from datetime import date

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import SOURCE_LOCALE, require_public_locale
from serendipeak.discovery.clock import Clock
from serendipeak.discovery.entities import ArchivedDiscovery, PastDiscoveriesPage, PastDiscovery
from serendipeak.discovery.ports import DiscoveryArchiveReader

PAGE_SIZE = 30


class ListPastDiscoveries:
    """The public archive of the days before today, newest first, one page at a time.

    Today's discovery belongs to Today, so the archive starts the day before, and a cursor in the
    future reads as today. A page holds only the persisted discoveries: a day nobody visited has
    no row and is simply absent. Reading never chooses or stores a discovery.
    """

    def __init__(self, archive: DiscoveryArchiveReader, clock: Clock):
        self._archive = archive
        self._clock = clock

    def execute(
        self, before: date | None = None, locale: str = SOURCE_LOCALE
    ) -> PastDiscoveriesPage:
        """Raises UnsupportedLocale."""
        require_public_locale(locale)
        today = self._clock.today()
        until = today if before is None else min(before, today)

        # One row beyond the page tells whether an older page exists without a count query.
        rows = self._archive.list_before(until, PAGE_SIZE + 1, locale)
        page = rows[:PAGE_SIZE]
        has_older = len(rows) > PAGE_SIZE

        return PastDiscoveriesPage(
            discoveries=tuple(_public(row) for row in page),
            next_before=page[-1].date if has_older else None,
        )


def _public(discovery: ArchivedDiscovery) -> PastDiscovery:
    listed = discovery.mountain.status is MountainStatus.ACTIVE

    return PastDiscovery(date=discovery.date, mountain=discovery.mountain if listed else None)
