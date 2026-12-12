import uuid

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.mountain_catalog_reader import DjangoMountainCatalogReader
from tests.support.catalog import (
    catalog_mountain,
    catalog_of,
    published_translation,
    translation_draft,
    with_translations,
)
from tests.support.regions import region_path

pytestmark = pytest.mark.django_db

MIRROR_COLUMNS = tuple(
    f'"mountain"."{field}_{locale}"'
    for field in ("name", "summary", "description")
    for locale in ("es", "pt")
)


def populate(count):
    statuses = list(MountainStatus)
    DjangoCatalogStore().load(
        catalog_of(
            *(
                catalog_mountain(
                    f"peak-{index}",
                    status=statuses[index % 3],
                    region=region_path("Alpha Chain", f"Range {index % 4}"),
                )
                for index in range(count)
            )
        )
    )


@pytest.mark.parametrize("count", [1, 12])
def test_listing_is_three_queries_however_many_mountains_there_are(
    django_assert_num_queries, count
):
    populate(count)

    with django_assert_num_queries(3) as captured:
        listed = DjangoMountainCatalogReader().list_all()

    assert len(listed) == count
    first, countries, regions = (query["sql"] for query in captured.captured_queries)
    assert 'LEFT OUTER JOIN "mountain_image"' in first
    assert 'INNER JOIN "continent"' in first
    assert 'FROM "mountain_country" INNER JOIN "country"' in countries
    assert "RECURSIVE" in regions


def test_listing_an_empty_catalog_is_one_query(django_assert_num_queries):
    with django_assert_num_queries(1):
        assert DjangoMountainCatalogReader().list_all() == ()


def test_finding_a_mountain_is_three_queries_and_an_unknown_one_is_one(django_assert_num_queries):
    populate(3)

    with django_assert_num_queries(3):
        assert DjangoMountainCatalogReader().find_by_slug("peak-0") is not None

    with django_assert_num_queries(1):
        assert DjangoMountainCatalogReader().find_by_slug("unknown-peak") is None


def test_finding_by_id_returns_any_status_in_three_queries_and_an_unknown_id_in_one(
    django_assert_num_queries,
):
    populate(3)
    stored = {mountain.slug: mountain for mountain in DjangoMountainCatalogReader().list_all()}

    for slug, expected in stored.items():
        with django_assert_num_queries(3):
            assert DjangoMountainCatalogReader().find_by_id(expected.id) == expected, slug

    assert {mountain.status for mountain in stored.values()} == set(MountainStatus)

    with django_assert_num_queries(1):
        assert DjangoMountainCatalogReader().find_by_id(uuid.uuid4()) is None


LOCALIZED = region_path(
    LocalizedText(en="Alps", es="Alpes"), LocalizedText(en="Pennine Alps", es="Alpes Peninos")
)


def populate_translated():
    texts = {
        "peak": with_translations(
            catalog_mountain("peak", summary="A peak.", region=LOCALIZED),
            translations=(
                published_translation(
                    name="Pico Publicado",
                    name_source="Peak",
                    summary="Un pico.",
                    summary_source="A peak.",
                ),
            ),
            drafts=(translation_draft(name="Pico Borrador"),),
        ),
        "hidden": catalog_mountain("hidden", status=MountainStatus.DRAFT, region=LOCALIZED),
    }
    DjangoCatalogStore().load(catalog_of(*texts.values(), region_articles={"alps": "los"}))


@pytest.mark.parametrize("slug", ["peak", "hidden"])
def test_finding_by_id_in_a_locale_reads_english_texts_and_localized_geography_in_three_queries(
    django_assert_num_queries, slug
):
    populate_translated()
    stored = DjangoMountainCatalogReader().find_by_id(
        {m.slug: m for m in DjangoMountainCatalogReader().list_all()}[slug].id
    )

    with django_assert_num_queries(3) as captured:
        found = DjangoMountainCatalogReader().find_by_id_in_locale(stored.id, "es")

    assert found.name == LocalizedText(en=stored.name.en)
    assert found.summary == LocalizedText(en=stored.summary.en)
    assert found.status is stored.status
    assert found.region.ancestors[0].name == LocalizedText(en="Alps", es="Alpes")
    assert found.region.ancestors[0].article == "los"
    assert [country.code for country in found.countries] == ["AR"]
    for query in captured.captured_queries:
        assert "mountain_translation_draft" not in query["sql"]
        assert 'JOIN "mountain_translation"' not in query["sql"]
        assert not any(column in query["sql"] for column in MIRROR_COLUMNS)


def test_finding_an_unknown_id_in_a_locale_is_one_query(django_assert_num_queries):
    with django_assert_num_queries(1):
        assert DjangoMountainCatalogReader().find_by_id_in_locale(uuid.uuid4(), "es") is None
