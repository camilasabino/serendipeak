from collections.abc import Sequence
from datetime import date
from typing import Protocol
from uuid import UUID

from serendipeak.discovery.entities import (
    ArchivedDiscovery,
    DailyMountain,
    DiscoveryHistoryEntry,
    RecentDiscovery,
)


class DailyDiscoveryRepository(Protocol):
    """The mountain a discovery carries is read for a locale, as MountainRepository reads it."""

    def find_by_date(self, day: date, locale: str) -> DailyMountain | None:
        """Return the discovery persisted for day with its mountain and image, or None.

        The mountain is returned whatever its current status: history never changes.
        """

    def list_recent(self, first: date, last: date) -> Sequence[RecentDiscovery]:
        """Return the discoveries dated from first to last, both inclusive, ordered by date."""

    def insert_or_get(self, day: date, mountain_id: UUID, locale: str) -> DailyMountain:
        """Persist mountain_id as the discovery of day unless day already has one.

        Returns the discovery persisted for day, which names another mountain when a
        concurrent or earlier caller persisted first; an existing discovery is never
        overwritten. Concurrent callers for the same day all receive the same discovery.
        The insert is atomic and committed when this returns. A mountain_id that names no
        mountain raises InfrastructureError and persists nothing, even though the reference
        is only checked when the insert commits.
        """


class DiscoveryHistoryReader(Protocol):
    def list_between(self, first: date, last: date) -> Sequence[DiscoveryHistoryEntry]:
        """Return the discoveries dated from first to last, both inclusive, in no particular order.

        Each carries its mountain's slug, English name and current status, whatever that status.
        """


class DiscoveryArchiveReader(Protocol):
    def list_before(self, before: date, limit: int, locale: str) -> Sequence[ArchivedDiscovery]:
        """Return at most limit discoveries dated strictly before before, newest first.

        Each carries its mountain as it is now, whatever its status, its name read for locale as
        MountainRepository reads it. Reads only, in a bounded number of queries that does not grow
        with limit or depend on the locale.
        """
