"""The optional locale parameter of the public read endpoints, against a real database.

Without it every endpoint keeps the v1 documents (the fixture-based tests of each endpoint hold
them byte for byte); these tests cover what a named locale adds and that nothing unpublished
reaches it.
"""

import datetime
import json

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.get_mountain_by_slug import GetMountainBySlug
from serendipeak.catalog.get_mountain_index import GetMountainIndex
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translations import draft_after_withdrawal
from serendipeak.discovery.get_random_mountain import GetRandomMountain
from serendipeak.discovery.get_todays_mountain import GetTodaysMountain
from serendipeak.discovery.list_past_discoveries import ListPastDiscoveries
from serendipeak.httpapi.urls import MOUNTAIN_INDEX_MAX_AGE_SECONDS, mountain_urlpatterns
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.daily_discovery_repository import DjangoDailyDiscoveryRepository
from serendipeak.persistence.discovery_archive_reader import DjangoDiscoveryArchiveReader
from serendipeak.persistence.mountain_repository import DjangoMountainRepository
from tests.support.catalog import (
    PUBLISHED_AT,
    catalog_discovery,
    catalog_mountain,
    catalog_of,
    published_translation,
    translation_draft,
    with_translations,
)
from tests.support.fakes import FixedClock, unused_preview, unused_translation_preview
from tests.support.geography import countries
from tests.support.regions import region_path

MEDIA_BASE_URL = "https://media.example.test"
TODAY = datetime.date(2026, 12, 10)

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

pytestmark = [pytest.mark.urls(__name__), pytest.mark.django_db]

ALPS = region_path(
    LocalizedText(en="Alps", es="Alpes"),
    LocalizedText(en="Pennine Alps", es="Alpes Peninos"),
    "Monte Rosa Massif",
)
MATTERHORN_ES = published_translation(
    name="Cervino",
    name_source="Matterhorn",
    summary="Una pirámide.",
    summary_source="A pyramid.",
    description="Una pirámide, descrita.",
    description_source="A pyramid, described.",
)
MATTERHORN = with_translations(
    catalog_mountain(
        "matterhorn",
        name="Matterhorn",
        summary="A pyramid.",
        description="A pyramid, described.",
        countries=countries("IT", "CH"),
        region=ALPS,
    ),
    translations=(MATTERHORN_ES,),
    drafts=(translation_draft(name="Cervino (borrador)", summary="Borrador de pirámide."),),
)
# Only a working draft, mirrored into the per-language columns.
DENALI = with_translations(
    catalog_mountain("denali", countries=countries("US"), summary="The high one."),
    drafts=(translation_draft(name="Denali (borrador)", summary="Borrador alto."),),
)
# Published against an English name that has since changed: it needs review, and stays public.
FUJI = with_translations(
    catalog_mountain("mount-fuji", countries=countries("JP"), summary=None),
    translations=(published_translation(name="Monte Fuji", name_source="Fuji"),),
)
# Published before the English gained its description.
AORAKI = with_translations(
    catalog_mountain(
        "aoraki", summary="A summit.", description="Added later.", countries=countries("NZ")
    ),
    translations=(
        published_translation(
            name="Aoraki / Monte Cook",
            name_source="Aoraki",
            summary="Una cumbre.",
            summary_source="A summit.",
        ),
    ),
)
WITHDRAWN = with_translations(
    catalog_mountain("withdrawn-peak", summary=None),
    drafts=(
        draft_after_withdrawal(
            published_translation(name="Pico Retirado", name_source="Withdrawn Peak"),
            None,
            PUBLISHED_AT,
        ),
    ),
)
HIDDEN = with_translations(
    catalog_mountain("hidden-peak", status=MountainStatus.DRAFT, primary_image=None, summary=None),
    translations=(published_translation(name="Pico Oculto", name_source="Hidden Peak"),),
)
RETIRED = with_translations(
    catalog_mountain("retired-peak", status=MountainStatus.INACTIVE, summary=None),
    translations=(published_translation(name="Pico Jubilado", name_source="Retired Peak"),),
)
CATALOG = (MATTERHORN, DENALI, FUJI, AORAKI, WITHDRAWN, HIDDEN, RETIRED)
# Never reachable by any public read: drafts, mirrored drafts and unpublished mountains.
UNPUBLISHED_TEXT = ("borrador", "Borrador", "Pico Retirado", "Pico Oculto")


@pytest.fixture
def catalog():
    DjangoCatalogStore().load(
        catalog_of(
            *CATALOG,
            discoveries=(
                catalog_discovery(TODAY, MATTERHORN),
                catalog_discovery(TODAY - datetime.timedelta(days=1), FUJI),
                catalog_discovery(TODAY - datetime.timedelta(days=2), DENALI),
            ),
            region_articles={"alps": "los"},
        )
    )


def body(response):
    return json.loads(response.content)


def mountain(client, slug, query=""):
    return client.get(f"/api/v1/mountains/{slug}{query}")


def index(client, query=""):
    return {
        entry["slug"]: entry for entry in body(client.get(f"/api/v1/mountains{query}"))["mountains"]
    }


def assert_nothing_unpublished(response):
    text = response.content.decode()
    for unpublished in UNPUBLISHED_TEXT:
        assert unpublished not in text


ALL_ENDPOINTS = (
    "/api/v1/mountains",
    "/api/v1/mountains/matterhorn",
    "/api/v1/mountains/today",
    "/api/v1/mountains/random",
    "/api/v1/discoveries",
)


@pytest.mark.parametrize("path", ALL_ENDPOINTS)
def test_without_a_locale_nothing_is_added_and_nothing_is_translated(catalog, client, path):
    response = client.get(path)

    assert response.status_code == 200
    assert not response.has_header("Content-Language")
    for member in (b"contentLocale", b"searchNames", b'"article"', b"fallbackFields"):
        assert member not in response.content
    for spanish in ("Cervino", "Alpes", "Suiza", "Monte Fuji", "Italia"):
        assert spanish not in response.content.decode()


@pytest.mark.parametrize("path", ALL_ENDPOINTS)
def test_an_explicit_english_read_is_the_v1_document_with_its_content_locale(catalog, client, path):
    plain = body(client.get(path))
    response = client.get(f"{path}?locale=en")
    english = body(response)

    assert response["Content-Language"] == "en"

    def without_content_locale(value):
        if isinstance(value, dict):
            return {k: without_content_locale(v) for k, v in value.items() if k != "contentLocale"}
        if isinstance(value, list):
            return [without_content_locale(item) for item in value]
        return value

    assert without_content_locale(english) == plain
    assert b'"contentLocale":"es"' not in response.content


def test_a_published_translation_is_served_with_its_language(catalog, client):
    response = mountain(client, "matterhorn", "?locale=es")
    document = body(response)

    assert response.status_code == 200
    assert response["Content-Language"] == "es"
    assert document["name"] == "Cervino"
    assert document["contentLocale"] == "es"
    assert document["summary"] == "Una pirámide."
    assert document["description"] == "Una pirámide, descrita."
    assert "fallbackFields" not in document
    assert_nothing_unpublished(response)


@pytest.mark.parametrize("slug", ["denali", "withdrawn-peak"])
def test_without_a_published_translation_the_english_is_served_and_said_to_be_english(
    catalog, client, slug
):
    english = body(mountain(client, slug))
    response = mountain(client, slug, "?locale=es")
    document = body(response)

    assert document["name"] == english["name"]
    assert document.get("summary") == english.get("summary")
    assert document["contentLocale"] == "en"
    assert "fallbackFields" not in document
    assert_nothing_unpublished(response)


def test_a_published_translation_needing_review_stays_public(catalog, client):
    document = body(mountain(client, "mount-fuji", "?locale=es"))

    assert (document["name"], document["contentLocale"]) == ("Monte Fuji", "es")


def test_english_gained_after_publication_is_served_in_english_and_listed(catalog, client):
    document = body(mountain(client, "aoraki", "?locale=es"))

    assert document["name"] == "Aoraki / Monte Cook"
    assert document["summary"] == "Una cumbre."
    assert document["description"] == "Added later."
    assert document["contentLocale"] == "es"
    assert document["fallbackFields"] == ["description"]


def test_a_translation_of_a_mountain_that_is_not_public_is_never_served(catalog, client):
    response = mountain(client, "hidden-peak", "?locale=es")

    assert response.status_code == 404
    assert body(response)["error"]["code"] == "MOUNTAIN_NOT_FOUND"
    assert "hidden-peak" not in index(client, "?locale=es")


def test_an_inactive_mountain_keeps_its_translation_at_its_own_address(catalog, client):
    assert body(mountain(client, "retired-peak", "?locale=es"))["name"] == "Pico Jubilado"
    assert "retired-peak" not in index(client, "?locale=es")


def test_geography_is_named_in_spanish_with_the_region_article(catalog, client):
    document = body(mountain(client, "matterhorn", "?locale=es"))

    assert document["continent"] == {"code": "SA", "name": "América del Sur"}
    assert document["countries"] == [
        {"code": "IT", "name": "Italia"},
        {"code": "CH", "name": "Suiza"},
    ]
    assert document["region"] == {
        "slug": "monte-rosa-massif",
        "name": "Monte Rosa Massif",
        "ancestors": [
            {"slug": "alps", "name": "Alpes", "article": "los"},
            {"slug": "pennine-alps", "name": "Alpes Peninos"},
        ],
    }


def test_an_english_read_never_carries_the_region_article(catalog, client):
    for query in ("", "?locale=en"):
        region = body(mountain(client, "matterhorn", query))["region"]

        assert region["ancestors"][0] == {"slug": "alps", "name": "Alps"}


def test_the_spanish_index_names_entries_as_their_documents_do(catalog, client):
    response = client.get("/api/v1/mountains?locale=es")
    entries = index(client, "?locale=es")

    assert response["Content-Language"] == "es"
    assert response["Cache-Control"] == f"public, max-age={MOUNTAIN_INDEX_MAX_AGE_SECONDS}"
    assert_nothing_unpublished(response)
    for slug, entry in entries.items():
        document = body(mountain(client, slug, "?locale=es"))
        assert {member: document[member] for member in entry if member != "searchNames"} == {
            member: value for member, value in entry.items() if member != "searchNames"
        }


def test_the_spanish_index_offers_the_english_name_where_another_is_shown(catalog, client):
    entries = index(client, "?locale=es")

    assert entries["matterhorn"]["searchNames"] == ["Matterhorn"]
    assert entries["mount-fuji"]["searchNames"] == ["Mount Fuji"]
    assert "searchNames" not in entries["denali"]
    assert "searchNames" not in index(client, "?locale=en")["matterhorn"]


def test_each_locale_has_its_own_address_and_answer(catalog, client):
    english = client.get("/api/v1/mountains?locale=en")
    spanish = client.get("/api/v1/mountains?locale=es")

    assert english["Cache-Control"] == spanish["Cache-Control"]
    # The locale is in the address, so caches need no header to tell the answers apart.
    assert english.get("Vary", "").lower() == spanish.get("Vary", "").lower() == "origin"
    assert english.content != spanish.content
    assert client.get("/api/v1/mountains?locale=en").content == english.content


def test_every_language_shows_the_same_mountain_of_the_day(catalog, client):
    documents = [
        body(client.get(f"/api/v1/mountains/today{query}"))
        for query in ("", "?locale=en", "?locale=es")
    ]

    assert {document["date"] for document in documents} == {TODAY.isoformat()}
    assert {document["mountain"]["id"] for document in documents} == {str(MATTERHORN.mountain.id)}
    assert documents[2]["mountain"]["name"] == "Cervino"


def test_a_random_mountain_is_chosen_as_in_english_and_read_in_spanish(catalog, client):
    english = body(client.get("/api/v1/mountains/random?exclude=aoraki"))
    spanish = body(client.get("/api/v1/mountains/random?exclude=aoraki&locale=es"))

    assert spanish["slug"] == english["slug"]
    assert spanish["contentLocale"] in {"en", "es"}


def test_the_archive_names_each_mountain_in_the_locale(catalog, client):
    response = client.get("/api/v1/discoveries?locale=es")
    discoveries = body(response)["discoveries"]

    assert response["Content-Language"] == "es"
    assert [(d["mountain"]["name"], d["mountain"]["contentLocale"]) for d in discoveries] == [
        ("Monte Fuji", "es"),
        ("Denali", "en"),
    ]
    assert discoveries[0]["mountain"]["countries"] == [{"code": "JP", "name": "Japón"}]
    assert_nothing_unpublished(response)


@pytest.mark.parametrize("path", ALL_ENDPOINTS)
@pytest.mark.parametrize("locale", ["pt", "", "ES", "es-AR", "es_ES", "fr", "en-US", " es"])
def test_an_unsupported_locale_is_refused_and_never_stored(catalog, client, path, locale):
    response = client.get(path, {"locale": locale})

    assert response.status_code == 400
    assert body(response) == {
        "error": {"code": "UNSUPPORTED_LOCALE", "message": "locale must be one of en, es"}
    }
    assert "no-store" in response["Cache-Control"]
    assert not response.has_header("Content-Language")


@pytest.mark.parametrize("path", ALL_ENDPOINTS)
def test_only_the_first_locale_counts(catalog, client, path):
    first_spanish = client.get(f"{path}?locale=es&locale=pt")
    first_unsupported = client.get(f"{path}?locale=pt&locale=es")

    assert first_spanish.status_code == 200
    assert first_spanish["Content-Language"] == "es"
    assert first_unsupported.status_code == 400


def test_an_unsupported_locale_does_not_store_a_discovery(client, db):
    DjangoCatalogStore().load(catalog_of(MATTERHORN))

    assert client.get("/api/v1/mountains/today?locale=pt").status_code == 400
    assert client.get("/api/v1/discoveries").json() == {"discoveries": [], "nextBefore": None}
    assert DjangoDailyDiscoveryRepository().find_by_date(TODAY, "en") is None
