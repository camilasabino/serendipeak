import datetime

import pytest
from django.db import connection

from serendipeak.errors import InfrastructureError
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.discovery_archive_reader import DjangoDiscoveryArchiveReader
from tests.support.catalog import catalog_discovery, catalog_mountain, catalog_of
from tests.support.geography import countries

pytestmark = pytest.mark.django_db

DAY = datetime.date(2026, 11, 20)
MOUNTAINS = (
    catalog_mountain("aconcagua", countries=countries("AR")),
    catalog_mountain("fitz-roy", countries=countries("AR", "CL")),
    catalog_mountain("kosciuszko", countries=countries("AU")),
)


def load(count):
    discoveries = tuple(
        catalog_discovery(DAY - datetime.timedelta(days=offset), MOUNTAINS[offset % len(MOUNTAINS)])
        for offset in range(1, count + 1)
    )
    DjangoCatalogStore().load(catalog_of(*MOUNTAINS, discoveries=discoveries))


@pytest.mark.parametrize("count", [1, 31, 400])
def test_a_page_is_read_in_two_queries_whatever_its_size(count, django_assert_num_queries):
    load(count)

    with django_assert_num_queries(2):
        listed = DjangoDiscoveryArchiveReader().list_before(DAY, 31, "en")

    assert len(listed) == min(count, 31)


def test_an_empty_archive_is_one_query(django_assert_num_queries):
    with django_assert_num_queries(1):
        assert DjangoDiscoveryArchiveReader().list_before(DAY, 31, "en") == ()


def test_it_reads_the_date_key_backwards_and_only_the_columns_it_shows(
    django_assert_num_queries,
):
    load(3)

    with django_assert_num_queries(2) as captured:
        DjangoDiscoveryArchiveReader().list_before(DAY, 31, "en")

    page_sql = captured.captured_queries[0]["sql"]
    assert '"daily_discovery"."date" <' in page_sql
    assert 'ORDER BY "daily_discovery"."date" DESC' in page_sql
    assert "LIMIT 31" in page_sql
    for unread in ("summary_en", "description_en", "location", "camera", "created_at"):
        assert unread not in page_sql
    assert all(query["sql"].lstrip().startswith("SELECT") for query in captured.captured_queries)


def test_countries_of_a_shared_summit_come_back_in_name_order():
    load(2)

    fitz_roy = DjangoDiscoveryArchiveReader().list_before(DAY, 31, "en")[0].mountain

    assert [country.code for country in fitz_roy.countries] == ["AR", "CL"]


def test_database_errors_become_infrastructure_errors():
    with connection.cursor() as cursor:
        cursor.execute('ALTER TABLE "daily_discovery" RENAME TO "daily_discovery_unavailable"')

    with pytest.raises(InfrastructureError):
        DjangoDiscoveryArchiveReader().list_before(DAY, 31, "en")
