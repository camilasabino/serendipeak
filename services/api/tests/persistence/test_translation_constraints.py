import datetime

import pytest
from django.db import IntegrityError, connection, transaction

from serendipeak.persistence.models import (
    MountainRecord,
    MountainRegionRecord,
    MountainRegionTranslationRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)
from tests.support.records import insert_error, mountain_record

pytestmark = pytest.mark.django_db

PUBLISHED_AT = datetime.datetime(2026, 12, 1, 12, 0, tzinfo=datetime.UTC)


@pytest.fixture
def mountain():
    record = mountain_record()
    record.save()

    return record


@pytest.fixture
def region():
    return MountainRegionRecord.objects.create(slug="alps", name_en="Alps")


def published(mountain, **overrides):
    fields = {
        "mountain": mountain,
        "locale": "es",
        "name": "Aconcagua",
        "name_source": "Aconcagua",
        "published_at": PUBLISHED_AT,
    }
    fields.update(overrides)

    return MountainTranslationRecord(**fields)


def draft(mountain, **overrides):
    fields = {"mountain": mountain, "locale": "es", "name": "Aconcagua"}
    fields.update(overrides)

    return MountainTranslationDraftRecord(**fields)


@pytest.mark.parametrize(
    ("constraint", "overrides"),
    [
        ("mountain_translation_locale_valid", {"locale": "en"}),
        ("mountain_translation_locale_valid", {"locale": "ES"}),
        ("mountain_translation_locale_valid", {"locale": "es-419"}),
        ("mountain_translation_name_not_blank", {"name": " "}),
        ("mountain_translation_summary_not_blank", {"summary": "", "summary_source": "A."}),
        ("mountain_translation_description_not_blank", {"description": "\n\n"}),
        ("mountain_translation_name_source_not_blank", {"name_source": " "}),
        ("mountain_translation_summary_source_not_blank", {"summary": "U.", "summary_source": ""}),
        (
            "mountain_translation_description_source_not_blank",
            {"description": "Un párrafo.", "description_source": "\t"},
        ),
        ("mountain_translation_summary_reviewed", {"summary": "Una cumbre."}),
        ("mountain_translation_summary_reviewed", {"summary_source": "A summit."}),
        ("mountain_translation_description_reviewed", {"description": "Un párrafo."}),
        ("mountain_translation_description_reviewed", {"description_source": "A paragraph."}),
    ],
)
def test_rejects_invalid_published_translations(mountain, constraint, overrides):
    error = insert_error(published(mountain, **overrides))

    assert error.constraint_name == constraint


@pytest.mark.parametrize("missing", ["name", "name_source", "published_at"])
def test_a_published_translation_requires_a_name_its_source_and_its_publication_date(
    mountain, missing
):
    with pytest.raises(IntegrityError), transaction.atomic():
        published(mountain, **{missing: None}).save(force_insert=True)


@pytest.mark.parametrize(
    ("constraint", "overrides"),
    [
        ("mountain_translation_draft_locale_valid", {"locale": "fr"}),
        ("mountain_translation_draft_name_not_blank", {"name": " "}),
        ("mountain_translation_draft_summary_not_blank", {"summary": ""}),
        ("mountain_translation_draft_description_not_blank", {"description": "\n"}),
        ("mountain_translation_draft_name_source_not_blank", {"name_source": " "}),
        ("mountain_translation_draft_summary_source_not_blank", {"summary_source": ""}),
        ("mountain_translation_draft_description_source_not_blank", {"description_source": "\t"}),
        ("mountain_translation_draft_not_empty", {"name": None}),
    ],
)
def test_rejects_invalid_translation_drafts(mountain, constraint, overrides):
    error = insert_error(draft(mountain, **overrides))

    assert error.constraint_name == constraint


@pytest.mark.parametrize(
    "overrides",
    [
        {"locale": "pt"},
        {"name": None, "summary": "Una cumbre."},
        {"name": None, "description": "Un párrafo."},
        {"summary": "Una cumbre.", "name_source": "Aconcagua"},
        {"summary_source": "A summit."},
    ],
)
def test_drafts_may_be_incomplete_and_never_reviewed(mountain, overrides):
    draft(mountain, **overrides).save(force_insert=True)

    assert MountainTranslationDraftRecord.objects.count() == 1


def test_a_published_translation_and_a_working_draft_of_one_locale_coexist(mountain):
    published(mountain).save(force_insert=True)
    draft(mountain, name=None, summary="Una cumbre en revisión.").save(force_insert=True)

    assert MountainTranslationRecord.objects.get().name == "Aconcagua"
    assert MountainTranslationDraftRecord.objects.get().summary == "Una cumbre en revisión."


def test_changing_the_draft_leaves_the_published_translation_as_it_was(mountain):
    published(mountain, summary="Una cumbre.", summary_source="A summit.").save(force_insert=True)
    draft(mountain).save(force_insert=True)
    before = MountainTranslationRecord.objects.values().get()

    MountainTranslationDraftRecord.objects.update(summary="Otra cumbre.", summary_source=None)

    assert MountainTranslationRecord.objects.values().get() == before


@pytest.mark.parametrize(
    ("make", "constraint"),
    [
        (published, "mountain_translation_pkey"),
        (draft, "mountain_translation_draft_pkey"),
    ],
)
def test_a_mountain_has_at_most_one_of_each_per_locale(mountain, make, constraint):
    make(mountain).save(force_insert=True)

    error = insert_error(make(mountain, name="Cerro Aconcagua"))

    assert error.constraint_name == constraint


@pytest.mark.parametrize(
    ("constraint", "overrides"),
    [
        ("mountain_region_translation_locale_valid", {"locale": "fr"}),
        ("mountain_region_translation_name_not_blank", {"name": ""}),
        ("mountain_region_translation_name_source_not_blank", {"name_source": " "}),
        ("mountain_region_translation_article_valid", {"article": "El"}),
        ("mountain_region_translation_article_valid", {"article": ""}),
        ("mountain_region_translation_article_valid", {"article": "the"}),
    ],
)
def test_rejects_invalid_region_translations(region, constraint, overrides):
    fields = {"region": region, "locale": "es", "name": "Alpes", **overrides}

    error = insert_error(MountainRegionTranslationRecord(**fields))

    assert error.constraint_name == constraint


@pytest.mark.parametrize("article", [None, "el", "la", "los", "las"])
def test_a_region_name_takes_a_spanish_definite_article_or_none(region, article):
    MountainRegionTranslationRecord.objects.create(
        region=region, locale="es", name="Andes", article=article
    )

    assert MountainRegionTranslationRecord.objects.get(region=region).article == article


def test_a_region_has_one_translation_per_locale(region):
    MountainRegionTranslationRecord.objects.create(region=region, locale="es", name="Alpes")

    error = insert_error(
        MountainRegionTranslationRecord(region=region, locale="es", name="Los Alpes")
    )

    assert error.constraint_name == "mountain_region_translation_pkey"


def test_a_region_name_is_required(region):
    with pytest.raises(IntegrityError), transaction.atomic():
        MountainRegionTranslationRecord.objects.create(region=region, locale="es", name=None)


@pytest.mark.parametrize(
    ("make", "owner_table"),
    [
        (lambda mountain, region: published(mountain), "mountain"),
        (lambda mountain, region: draft(mountain), "mountain"),
        (
            lambda mountain, region: MountainRegionTranslationRecord(
                region=region, locale="es", name="Alpes"
            ),
            "mountain_region",
        ),
    ],
    ids=["published", "draft", "region"],
)
def test_raw_sql_cannot_delete_an_entity_that_still_has_a_translation(
    mountain, region, make, owner_table
):
    make(mountain, region).save(force_insert=True)
    owner_id = mountain.pk if owner_table == "mountain" else region.pk

    with pytest.raises(IntegrityError), transaction.atomic(), connection.cursor() as cursor:
        cursor.execute(f"DELETE FROM {owner_table} WHERE id = %s", [owner_id])
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")

    assert MountainRecord.objects.filter(pk=mountain.pk).exists()
    assert MountainRegionRecord.objects.filter(pk=region.pk).exists()
