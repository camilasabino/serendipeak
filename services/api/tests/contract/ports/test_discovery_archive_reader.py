import datetime

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.discovery_archive_reader import DjangoDiscoveryArchiveReader
from tests.support.catalog import catalog_discovery, catalog_mountain, catalog_of
from tests.support.fakes import InMemoryDiscoveryArchiveReader, archived_discovery
from tests.support.geography import continent, countries

ACONCAGUA = catalog_mountain("aconcagua")
EVEREST = catalog_mountain(
    "mount-everest", continent=continent("AS"), countries=countries("NP", "CN")
)
RETIRED = catalog_mountain("retired-peak", status=MountainStatus.INACTIVE)
CATALOG = (ACONCAGUA, EVEREST, RETIRED)
DAY = datetime.date(2026, 11, 20)


def days_ago(count):
    return DAY - datetime.timedelta(days=count)


@pytest.fixture(params=["in-memory", pytest.param("django", marks=pytest.mark.django_db)])
def reader_holding(request):
    if request.param == "in-memory":
        by_id = {entry.mountain.id: entry.mountain for entry in CATALOG}

        return lambda *discoveries: InMemoryDiscoveryArchiveReader(
            archived_discovery(discovery.date, by_id[discovery.mountain_id])
            for discovery in discoveries
        )

    def arrange(*discoveries):
        DjangoCatalogStore().load(catalog_of(*CATALOG, discoveries=discoveries))

        return DjangoDiscoveryArchiveReader()

    return arrange


def test_it_lists_the_days_strictly_before_the_cursor_newest_first(reader_holding):
    reader = reader_holding(
        catalog_discovery(days_ago(3), ACONCAGUA),
        catalog_discovery(days_ago(1), EVEREST),
        catalog_discovery(days_ago(2), RETIRED),
        catalog_discovery(DAY, ACONCAGUA),
    )

    listed = reader.list_before(DAY, 10)

    assert [discovery.date for discovery in listed] == [days_ago(1), days_ago(2), days_ago(3)]


def test_it_returns_at_most_limit_discoveries_the_newest_ones(reader_holding):
    reader = reader_holding(*(catalog_discovery(days_ago(n), ACONCAGUA) for n in range(1, 6)))

    listed = reader.list_before(DAY, 2)

    assert [discovery.date for discovery in listed] == [days_ago(1), days_ago(2)]


def test_each_discovery_carries_its_mountain_as_it_is_now(reader_holding):
    reader = reader_holding(
        catalog_discovery(days_ago(1), EVEREST), catalog_discovery(days_ago(2), RETIRED)
    )

    everest, retired = reader.list_before(DAY, 10)

    assert everest.mountain.slug == "mount-everest"
    assert everest.mountain.name == "Mount Everest"
    assert everest.mountain.status is MountainStatus.ACTIVE
    assert everest.mountain.continent == continent("AS")
    assert everest.mountain.countries == countries("NP", "CN")
    assert retired.mountain.status is MountainStatus.INACTIVE


def test_nothing_before_the_cursor_gives_an_empty_listing(reader_holding):
    reader = reader_holding(catalog_discovery(DAY, ACONCAGUA))

    assert tuple(reader.list_before(DAY, 10)) == ()
