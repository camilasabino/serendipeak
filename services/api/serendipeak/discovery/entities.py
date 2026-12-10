from dataclasses import dataclass
from datetime import date, datetime

from serendipeak.catalog.entities import Continent, Country, Mountain, MountainStatus
from serendipeak.catalog.localization import LocalizedText


@dataclass(frozen=True, slots=True)
class DailyMountain:
    date: date
    mountain: Mountain


@dataclass(frozen=True, slots=True)
class RecentDiscovery:
    date: date
    slug: str


@dataclass(frozen=True, slots=True)
class DiscoveryHistoryEntry:
    date: date
    mountain_slug: str
    mountain_name: str
    # The mountain's status now, which can differ from the one it had on its day.
    mountain_status: MountainStatus
    recorded_at: datetime


@dataclass(frozen=True, slots=True)
class DiscoveryHistory:
    today: date
    listed_since: date
    entries: tuple[DiscoveryHistoryEntry, ...]


@dataclass(frozen=True, slots=True)
class ArchivedMountain:
    """The part of a discovered mountain the public archive can show, as the mountain is now."""

    slug: str
    name: LocalizedText
    status: MountainStatus
    continent: Continent
    countries: tuple[Country, ...]


@dataclass(frozen=True, slots=True)
class ArchivedDiscovery:
    date: date
    mountain: ArchivedMountain


@dataclass(frozen=True, slots=True)
class PastDiscovery:
    date: date
    # None while the mountain is not listed: the day stays in the archive, the mountain does not.
    mountain: ArchivedMountain | None


@dataclass(frozen=True, slots=True)
class PastDiscoveriesPage:
    discoveries: tuple[PastDiscovery, ...]
    # The cursor of the next, older page; None when this page reaches the oldest discovery.
    next_before: date | None
