import datetime
import json
import logging

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import resolve
from rest_framework.test import APIRequestFactory

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.get_mountain_by_slug import GetMountainBySlug
from serendipeak.catalog.get_mountain_index import GetMountainIndex
from serendipeak.discovery.get_random_mountain import GetRandomMountain
from serendipeak.discovery.get_todays_mountain import GetTodaysMountain
from serendipeak.discovery.list_past_discoveries import PAGE_SIZE, ListPastDiscoveries
from serendipeak.errors import InfrastructureError
from serendipeak.httpapi.urls import (
    PAST_DISCOVERIES_MAX_AGE_SECONDS,
    cached_when_successful,
    mountain_urlpatterns,
)
from serendipeak.httpapi.views import PastDiscoveriesView
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.daily_discovery_repository import DjangoDailyDiscoveryRepository
from serendipeak.persistence.discovery_archive_reader import DjangoDiscoveryArchiveReader
from serendipeak.persistence.models import DailyDiscoveryRecord, MountainRecord
from serendipeak.persistence.mountain_repository import DjangoMountainRepository
from tests.support.catalog import catalog_discovery, catalog_mountain, catalog_of
from tests.support.contract_fixtures import load_fixture
from tests.support.fakes import FixedClock, unused_preview, unused_translation_preview
from tests.support.geography import continent, countries

PATH = "/api/v1/discoveries"
CONTENT_TYPE = "application/json; charset=utf-8"
CACHED = f"public, max-age={PAST_DISCOVERIES_MAX_AGE_SECONDS}"
INTERNAL = load_fixture("error-internal.json")
INVALID_CURSOR = {
    "error": {
        "code": "INVALID_CURSOR",
        "message": "before must be a calendar date written as YYYY-MM-DD",
    }
}
TODAY = datetime.date(2026, 11, 29)
MEDIA_BASE_URL = "https://media.example.test"

ACONCAGUA = catalog_mountain("aconcagua", countries=countries("AR"))
EVEREST = catalog_mountain(
    "mount-everest", continent=continent("AS"), countries=countries("NP", "CN")
)
RETIRED = catalog_mountain("retired-peak", status=MountainStatus.INACTIVE)
DRAFT = catalog_mountain(
    "secret-draft", name="Secret Draft", status=MountainStatus.DRAFT, summary="Unpublished text"
)

clock = FixedClock(TODAY)
urlpatterns = mountain_urlpatterns(
    get_mountain=GetMountainBySlug(DjangoMountainRepository()),
    get_index=GetMountainIndex(DjangoMountainRepository()),
    get_todays_mountain=GetTodaysMountain(
        DjangoMountainRepository(), DjangoDailyDiscoveryRepository(), clock
    ),
    get_random_mountain=GetRandomMountain(DjangoMountainRepository(), lambda count: 0),
    get_preview=unused_preview(),
    get_translation_preview=unused_translation_preview(),
    list_past_discoveries=ListPastDiscoveries(DjangoDiscoveryArchiveReader(), clock),
    media_base_url=MEDIA_BASE_URL,
)

pytestmark = pytest.mark.urls(__name__)


def days_ago(count):
    return TODAY - datetime.timedelta(days=count)


def load(*discoveries, mountains=(ACONCAGUA, EVEREST, RETIRED, DRAFT)):
    DjangoCatalogStore().load(catalog_of(*mountains, discoveries=discoveries))


def daily(days, entry=ACONCAGUA):
    """A discovery on each of the given number of days before today."""
    return tuple(catalog_discovery(days_ago(count), entry) for count in range(1, days + 1))


def body(response):
    return json.loads(response.content)


def dates(response):
    return [entry["date"] for entry in body(response)["discoveries"]]


@pytest.mark.django_db
def test_lists_the_past_days_newest_first_with_the_mountains_as_they_are_now(client):
    load(
        catalog_discovery(TODAY, ACONCAGUA),
        catalog_discovery(days_ago(1), EVEREST),
        catalog_discovery(days_ago(2), RETIRED),
        catalog_discovery(days_ago(5), ACONCAGUA),
    )

    response = client.get(PATH)

    assert response.status_code == 200
    assert response["Content-Type"] == CONTENT_TYPE
    assert response["Cache-Control"] == CACHED
    assert body(response) == {
        "discoveries": [
            {
                "date": "2026-11-28",
                "mountain": {
                    "slug": "mount-everest",
                    "name": "Mount Everest",
                    "continent": {"code": "AS", "name": "Asia"},
                    "countries": [
                        {"code": "CN", "name": "China"},
                        {"code": "NP", "name": "Nepal"},
                    ],
                },
            },
            {"date": "2026-11-27", "mountain": None},
            {
                "date": "2026-11-24",
                "mountain": {
                    "slug": "aconcagua",
                    "name": "Aconcagua",
                    "continent": {"code": "SA", "name": "South America"},
                    "countries": [{"code": "AR", "name": "Argentina"}],
                },
            },
        ],
        "nextBefore": None,
    }


@pytest.mark.django_db
def test_a_mountain_no_longer_listed_leaks_nothing_but_its_day(client):
    load(catalog_discovery(days_ago(1), RETIRED), catalog_discovery(days_ago(2), DRAFT))

    response = client.get(PATH)

    assert body(response)["discoveries"] == [
        {"date": days_ago(1).isoformat(), "mountain": None},
        {"date": days_ago(2).isoformat(), "mountain": None},
    ]
    for leaked in (b"retired", b"Retired", b"secret", b"Secret", b"Unpublished", b"status"):
        assert leaked not in response.content


@pytest.mark.django_db
def test_an_entry_serves_no_internal_or_editorial_member(client):
    load(*daily(3))

    response = client.get(PATH)

    assert set(body(response)) == {"discoveries", "nextBefore"}
    for entry in body(response)["discoveries"]:
        assert set(entry) == {"date", "mountain"}
        assert set(entry["mountain"]) == {"slug", "name", "continent", "countries"}
    for leaked in (b'"id"', b"summary", b"camera", b"primaryImage", b"created", b"recorded"):
        assert leaked not in response.content


@pytest.mark.django_db
def test_pages_of_thirty_walk_the_whole_archive_without_gaps_or_repeats(client):
    load(*daily(PAGE_SIZE * 2 + 4))

    first = client.get(PATH)
    second = client.get(PATH, {"before": body(first)["nextBefore"]})
    third = client.get(PATH, {"before": body(second)["nextBefore"]})

    assert len(dates(first)) == len(dates(second)) == PAGE_SIZE
    assert body(first)["nextBefore"] == dates(first)[-1]
    assert body(third)["nextBefore"] is None
    walked = dates(first) + dates(second) + dates(third)
    assert walked == [days_ago(count).isoformat() for count in range(1, PAGE_SIZE * 2 + 5)]


@pytest.mark.django_db
def test_missing_days_and_repeated_mountains_are_served_as_recorded(client):
    load(
        catalog_discovery(days_ago(1), ACONCAGUA),
        catalog_discovery(days_ago(3), ACONCAGUA),
        catalog_discovery(days_ago(9), ACONCAGUA),
    )

    response = client.get(PATH)

    assert dates(response) == [days_ago(n).isoformat() for n in (1, 3, 9)]
    assert {entry["mountain"]["slug"] for entry in body(response)["discoveries"]} == {"aconcagua"}


@pytest.mark.django_db
def test_an_empty_archive_is_an_empty_cacheable_page(client):
    response = client.get(PATH)

    assert response.status_code == 200
    assert body(response) == {"discoveries": [], "nextBefore": None}
    assert response["Cache-Control"] == CACHED


@pytest.mark.django_db
def test_a_cursor_in_the_future_never_reveals_more_than_the_first_page(client):
    load(catalog_discovery(TODAY, EVEREST), *daily(2))

    response = client.get(PATH, {"before": "2099-01-01"})

    assert dates(response) == dates(client.get(PATH))
    assert TODAY.isoformat() not in dates(response)


@pytest.mark.django_db
def test_only_the_first_cursor_counts(client):
    load(*daily(10))

    response = client.get(f"{PATH}?before={days_ago(5).isoformat()}&before=2000-01-01")

    assert dates(response)[0] == days_ago(6).isoformat()


@pytest.mark.django_db
@pytest.mark.parametrize(
    "cursor",
    [
        "",
        "yesterday",
        "2026-02-30",
        "2026-13-01",
        "20261120",
        "2026-W47-5",
        "2026-11-20T00:00",
        "٢٠٢٦-١١-٢٠",
    ],
)
def test_an_unreadable_cursor_is_a_bad_request_that_is_never_cached(client, cursor):
    response = client.get(PATH, {"before": cursor})

    assert response.status_code == 400
    assert response["Content-Type"] == CONTENT_TYPE
    assert response["Cache-Control"] == "no-store"
    assert body(response) == INVALID_CURSOR


@pytest.mark.django_db
def test_reading_never_writes_nor_chooses_todays_discovery(client):
    load(*daily(3))

    with CaptureQueriesContext(connection) as captured:
        client.get(PATH)
        client.get(PATH, {"before": days_ago(1).isoformat()})

    assert all(query["sql"].lstrip().startswith("SELECT") for query in captured.captured_queries)
    assert not DailyDiscoveryRecord.objects.filter(date=TODAY).exists()
    assert DailyDiscoveryRecord.objects.count() == 3


@pytest.mark.django_db
@pytest.mark.parametrize("days", [1, PAGE_SIZE + 1, 400])
def test_a_page_costs_two_queries_however_long_the_archive(client, days, django_assert_num_queries):
    load(*daily(days))

    with django_assert_num_queries(2):
        response = client.get(PATH)

    assert len(dates(response)) == min(days, PAGE_SIZE)


@pytest.mark.django_db
def test_a_mountain_listed_again_reappears_with_its_link(client):
    load(catalog_discovery(days_ago(1), RETIRED))
    MountainRecord.objects.filter(slug="retired-peak").update(status=MountainStatus.ACTIVE.value)

    (entry,) = body(client.get(PATH))["discoveries"]

    assert entry["mountain"]["slug"] == "retired-peak"


@pytest.mark.django_db
def test_only_get_is_served(client):
    assert client.post(PATH).status_code == 405
    assert client.delete(PATH).status_code == 405


class FailingArchive:
    def execute(self, before=None, locale="en"):
        raise InfrastructureError("the database operation failed on secret-host")


def test_a_failure_is_an_internal_error_that_is_never_cached(caplog):
    view = cached_when_successful(
        PastDiscoveriesView.as_view(list_past_discoveries=FailingArchive()),
        max_age=PAST_DISCOVERIES_MAX_AGE_SECONDS,
    )

    with caplog.at_level(logging.ERROR, logger="serendipeak.httpapi.errors"):
        response = view(APIRequestFactory().get(PATH)).render()

    assert response.status_code == 500
    assert response["Cache-Control"] == "no-store"
    assert body(response) == INTERNAL
    assert b"secret-host" not in response.content


def test_the_application_routes_the_archive_to_its_view():
    match = resolve(PATH, urlconf="config.urls")

    assert match.func.view_class is PastDiscoveriesView
