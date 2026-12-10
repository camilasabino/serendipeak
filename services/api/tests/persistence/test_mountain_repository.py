import pytest
from django.db import connection

from serendipeak.catalog.entities import MountainStatus
from serendipeak.errors import InfrastructureError
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.mountain_repository import DjangoMountainRepository
from tests.support.catalog import (
    catalog_mountain,
    catalog_of,
    published_translation,
    translation_draft,
    with_translations,
)
from tests.support.regions import region_path

pytestmark = pytest.mark.django_db

WITH_IMAGE = with_translations(
    catalog_mountain("aconcagua", region=region_path("Andes", "Principal Cordillera")),
    translations=(published_translation(name="Aconcagua", name_source="Aconcagua"),),
    drafts=(translation_draft(name="Aconcagua (borrador)"),),
)
WITHOUT_IMAGE = with_translations(
    catalog_mountain("old-peak", status=MountainStatus.INACTIVE, primary_image=None),
    drafts=(translation_draft(name="Pico Viejo"),),
)
DRAFT = catalog_mountain("draft-peak", status=MountainStatus.DRAFT)
# The per-language columns hold drafts here, so a public read must never name them.
MIRROR_COLUMNS = tuple(
    f'"mountain"."{field}_{locale}"'
    for field in ("name", "summary", "description")
    for locale in ("es", "pt")
)


@pytest.fixture
def repository():
    DjangoCatalogStore().load(catalog_of(WITH_IMAGE, WITHOUT_IMAGE, DRAFT))
    return DjangoMountainRepository()


def assert_reads_no_draft_text(captured):
    for query in captured.captured_queries:
        assert "mountain_translation_draft" not in query["sql"]
        assert not any(column in query["sql"] for column in MIRROR_COLUMNS)


@pytest.mark.parametrize("locale", ["en", "es"])
@pytest.mark.parametrize(
    ("slug", "queries"),
    [
        ("aconcagua", 3),
        ("old-peak", 3),
        ("draft-peak", 1),
        ("unknown-peak", 1),
    ],
)
def test_a_lookup_joins_the_image_and_continent_and_reads_countries_and_ancestors_apart(
    repository,
    django_assert_num_queries,
    slug,
    queries,
    locale,
):
    with django_assert_num_queries(queries) as captured:
        mountain = repository.find_public_by_slug(slug, locale)

    assert (mountain is not None) is (queries > 1)
    sql = captured.captured_queries[0]["sql"]
    assert 'LEFT OUTER JOIN "mountain_image"' in sql
    assert 'INNER JOIN "continent"' in sql
    assert """"mountain"."status" IN ('active', 'inactive')""" in sql
    assert ('LEFT OUTER JOIN "mountain_translation"' in sql) is (locale == "es")
    if queries > 1:
        assert 'FROM "mountain_country" INNER JOIN "country"' in captured.captured_queries[1]["sql"]
    if queries > 2:
        region_sql = captured.captured_queries[2]["sql"]
        assert "RECURSIVE" in region_sql
        assert "mountain_region_translation" in region_sql
    assert_reads_no_draft_text(captured)


@pytest.mark.parametrize("locale", ["en", "es"])
def test_the_index_reads_no_draft_text_in_any_locale(repository, django_assert_num_queries, locale):
    with django_assert_num_queries(3) as captured:
        index = repository.list_active_index(locale)

    assert [entry.slug for entry in index] == ["aconcagua"]
    assert ('LEFT OUTER JOIN "mountain_translation"' in captured.captured_queries[0]["sql"]) is (
        locale == "es"
    )
    assert_reads_no_draft_text(captured)


def test_listing_active_candidates_is_one_query_without_model_instances(
    repository,
    django_assert_num_queries,
):
    with django_assert_num_queries(1) as captured:
        candidates = repository.list_active_candidates()

    assert [candidate.slug for candidate in candidates] == ["aconcagua"]
    sql = captured.captured_queries[0]["sql"]
    assert sql.startswith('SELECT "mountain"."id" AS "id", "mountain"."slug" AS "slug" FROM')
    assert """WHERE "mountain"."status" = 'active'""" in sql
    assert 'ORDER BY "mountain"."slug" COLLATE "C"' in sql


def test_database_errors_become_infrastructure_errors(repository):
    with connection.cursor() as cursor:
        cursor.execute('ALTER TABLE "mountain_image" RENAME TO "mountain_image_unavailable"')

    with pytest.raises(InfrastructureError) as raised:
        repository.find_public_by_slug("aconcagua", "es")

    assert "mountain_image" in str(raised.value.__cause__)


def test_a_failing_region_read_is_an_infrastructure_error_too(repository):
    with connection.cursor() as cursor:
        cursor.execute(
            'ALTER TABLE "mountain_region_translation" RENAME TO "region_translation_unavailable"'
        )

    with pytest.raises(InfrastructureError):
        repository.find_public_by_slug("aconcagua", "es")
