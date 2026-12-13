import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translation_coverage import MountainTranslationStatus as Status
from serendipeak.catalog.translations import TranslatedField
from serendipeak.persistence.models import (
    MountainRegionRecord,
    MountainRegionTranslationRecord,
)
from serendipeak.persistence.translation_coverage_reader import DjangoTranslationCoverageReader
from tests.support.catalog import catalog_mountain
from tests.support.regions import region_path
from tests.support.translated_catalog import (
    english_mountain,
    load,
    publish_translation,
    save_draft,
    set_english,
    start_working_copy,
)

pytestmark = pytest.mark.django_db

READER = DjangoTranslationCoverageReader()


def by_slug(items):
    return {item.slug: item for item in items}


def test_it_reads_every_state_in_one_statement():
    load(
        english_mountain("a-none"),
        english_mountain("b-draft"),
        english_mountain("c-published"),
        english_mountain("d-both"),
        english_mountain("e-unlisted", status=MountainStatus.INACTIVE),
        english_mountain("f-draft-mountain", status=MountainStatus.DRAFT),
    )
    save_draft("b-draft")
    publish_translation("c-published")
    publish_translation("d-both")
    start_working_copy("d-both")

    with CaptureQueriesContext(connection) as captured:
        items = by_slug(READER.read_mountains("es"))

    assert len(captured) == 1
    assert items["a-none"].status is Status.NOT_TRANSLATED
    assert items["b-draft"].status is Status.DRAFT_ONLY
    assert items["c-published"].status is Status.PUBLISHED
    assert items["d-both"].status is Status.PUBLISHED_WITH_DRAFT
    assert items["e-unlisted"].mountain_status is MountainStatus.INACTIVE
    assert items["f-draft-mountain"].mountain_status is MountainStatus.DRAFT
    assert list(items) == sorted(items)


@pytest.mark.parametrize("count", [1, 40])
def test_the_number_of_statements_does_not_grow_with_the_mountains(count):
    load(*(english_mountain(f"peak-{index:02d}") for index in range(count)))
    for index in range(0, count, 2):
        publish_translation(f"peak-{index:02d}")

    with CaptureQueriesContext(connection) as captured:
        READER.read_mountains("es")
        READER.read_regions("es")

    assert len(captured) == 2


def test_it_judges_against_the_english_as_it_is_now():
    load(english_mountain("peak"))
    publish_translation("peak")
    set_english("peak", summary_en="A very tall peak.")

    item = by_slug(READER.read_mountains("es"))["peak"]

    assert item.published_fields_needing_review == (TranslatedField.SUMMARY,)
    assert not item.published_current


def test_it_does_not_read_the_legacy_mirror_columns():
    load(english_mountain("peak"))
    publish_translation("peak")
    from serendipeak.persistence.models import MountainRecord

    MountainRecord.objects.filter(slug="peak").update(name_es="Mirror only")

    item = by_slug(READER.read_mountains("es"))["peak"]

    assert item.state.published.text.name == "Pico Alto"


def test_a_translation_kept_after_the_english_was_removed_is_read_as_incomplete_not_review():
    load(english_mountain("peak"))
    publish_translation("peak")
    set_english("peak", summary_en=None, summary_es=None)

    item = by_slug(READER.read_mountains("es"))["peak"]

    assert item.state.published.text.summary == "Un pico alto."
    assert item.published_fields_needing_review == ()
    assert not item.published_current
    assert [v.field for v in item.published_incompleteness] == [TranslatedField.SUMMARY]


def test_it_reads_regions_with_their_names_and_published_mountains():
    load(
        english_mountain("a", region=region_path("World", "Andes")),
        english_mountain("b", region=region_path("World", "Andes")),
        english_mountain("c", region=region_path("World", "Andes"), status=MountainStatus.INACTIVE),
        english_mountain("d", region=region_path("World", "Alps"), status=MountainStatus.DRAFT),
        english_mountain(
            "e", region=region_path("World", LocalizedText(en="Pyrenees", es="Pirineos"))
        ),
    )
    MountainRegionTranslationRecord.objects.create(
        region=MountainRegionRecord.objects.get(slug="andes"),
        locale="es",
        name="Andes",
        name_source="Andes",
        article="los",
    )

    with CaptureQueriesContext(connection) as captured:
        items = by_slug(READER.read_regions("es"))

    assert len(captured) == 1
    assert items["andes"].public_mountains == 2
    assert items["alps"].public_mountains == 0
    assert items["world"].public_mountains == 0
    assert items["world"].parent_id is None
    assert items["andes"].parent_id == items["world"].region_id
    assert items["andes"].state.translation.article == "los"
    assert not items["andes"].needs_review
    assert not items["alps"].translated
    assert items["pyrenees"].translated
    assert items["pyrenees"].needs_review


def test_a_region_translation_without_an_article_is_a_name():
    load(english_mountain("a", region=region_path("World", LocalizedText(en="Andes", es="Andes"))))

    item = by_slug(READER.read_regions("es"))["andes"]

    assert item.translated
    assert item.state.translation.article is None


def test_it_reads_the_requested_locale_only():
    load(english_mountain("a", region=region_path("World", LocalizedText(en="Alps", pt="Alpes"))))

    assert not by_slug(READER.read_regions("es"))["alps"].translated
    assert by_slug(READER.read_regions("pt"))["alps"].translated


def test_it_returns_nothing_for_an_empty_catalog():
    assert READER.read_mountains("es") == ()
    assert READER.read_regions("es") == ()


def test_a_legacy_spanish_draft_is_a_draft_that_needs_review():
    load(
        catalog_mountain(
            "legacy",
            name=LocalizedText(en="Legacy", es="Legado"),
        )
    )

    item = by_slug(READER.read_mountains("es"))["legacy"]

    assert item.status is Status.DRAFT_ONLY
    assert item.draft_fields_needing_review == (TranslatedField.NAME,)
