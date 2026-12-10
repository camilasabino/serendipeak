import datetime

import pytest
from django.db import connection

from serendipeak.catalog.bootstrap.catalog_snapshot import snapshot_document
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRecord
from tests.support.catalog import fixture_catalog
from tests.support.migrations import (
    applied_head,
    historical_model,
    migrate_to,
    migrate_to_latest,
    migrate_to_latest_discarding_catalog,
)

BEFORE = ("catalog", "0026_daily_discovery_permanent")
AFTER = ("catalog", "0027_editorial_translations")
TABLES = {"mountain_translation", "mountain_translation_draft", "mountain_region_translation"}
PUBLISHED_AT = datetime.datetime(2026, 12, 1, 12, 0, tzinfo=datetime.UTC)

pytestmark = pytest.mark.django_db(transaction=True)

# Representative legacy values: a complete Spanish translation, a Portuguese name alone, a
# Spanish summary without a name (incomplete), a Portuguese description alone, and regions with
# one or both names.
MOUNTAIN_COLUMNS = {
    "aconcagua": {
        "name_es": "Aconcagua",
        "summary_es": "La cumbre más alta de América.",
        "description_es": "Primer párrafo.\n\nSegundo párrafo.",
        "name_pt": "Aconcágua",
    },
    "adams-peak": {"summary_es": "Una montaña sagrada."},
    "ama-dablam": {"description_pt": "Um parágrafo."},
}
REGION_COLUMNS = {
    "principal-cordillera": {"name_es": "Cordillera Principal", "name_pt": "Cordilheira Principal"},
    "mount-olympus": {"name_es": "Monte Olimpo"},
}


@pytest.fixture(autouse=True)
def back_to_the_latest_schema():
    yield
    migrate_to_latest_discarding_catalog()


def tables():
    with connection.cursor() as cursor:
        return TABLES & set(connection.introspection.table_names(cursor))


def legacy_catalog():
    """The fixture catalog at the previous schema, with legacy texts in its columns."""
    migrate_to_latest()
    DjangoCatalogStore().load(fixture_catalog())
    migrate_to(BEFORE)
    mountains = historical_model(BEFORE, "MountainRecord").objects
    regions = historical_model(BEFORE, "MountainRegionRecord").objects
    for slug, values in MOUNTAIN_COLUMNS.items():
        if "description_es" in values or "description_pt" in values:
            mountains.filter(slug=slug).update(description_en="An English paragraph.")
        mountains.filter(slug=slug).update(**values)
    for slug, values in REGION_COLUMNS.items():
        regions.filter(slug=slug).update(**values)


def mountain_columns(target):
    return list(historical_model(target, "MountainRecord").objects.order_by("id").values())


def region_columns(target):
    return list(historical_model(target, "MountainRegionRecord").objects.order_by("id").values())


def test_the_migration_copies_every_column_text_as_a_private_draft_never_reviewed():
    legacy_catalog()
    updated_at = dict(MountainRecord.objects.values_list("slug", "updated_at"))

    migrate_to(AFTER)

    assert not historical_model(AFTER, "MountainTranslationRecord").objects.exists()
    drafts = historical_model(AFTER, "MountainTranslationDraftRecord").objects
    rows = drafts.select_related("mountain")
    copied = {
        (row.mountain.slug, row.locale): (row.name, row.summary, row.description) for row in rows
    }
    assert copied == {
        ("aconcagua", "es"): (
            "Aconcagua",
            "La cumbre más alta de América.",
            "Primer párrafo.\n\nSegundo párrafo.",
        ),
        ("aconcagua", "pt"): ("Aconcágua", None, None),
        ("adams-peak", "es"): (None, "Una montaña sagrada.", None),
        ("ama-dablam", "pt"): (None, None, "Um parágrafo."),
    }
    for row in rows:
        assert (row.name_source, row.summary_source, row.description_source) == (None, None, None)
        assert row.created_at == row.updated_at == updated_at[row.mountain.slug]

    regions = historical_model(AFTER, "MountainRegionTranslationRecord").objects
    assert {
        (row.region.slug, row.locale): (row.name, row.name_source)
        for row in regions.select_related("region")
    } == {
        ("principal-cordillera", "es"): ("Cordillera Principal", None),
        ("principal-cordillera", "pt"): ("Cordilheira Principal", None),
        ("mount-olympus", "es"): ("Monte Olimpo", None),
    }


def test_the_migration_leaves_every_column_as_it_was():
    legacy_catalog()
    before = (mountain_columns(BEFORE), region_columns(BEFORE))

    migrate_to(AFTER)

    assert (mountain_columns(AFTER), region_columns(AFTER)) == before


def test_on_an_empty_catalog_the_migration_only_creates_the_tables():
    migrate_to(BEFORE)
    assert not tables()

    migrate_to(AFTER)

    assert tables() == TABLES
    assert not historical_model(AFTER, "MountainTranslationDraftRecord").objects.exists()


def test_the_migrated_catalog_exports_with_its_legacy_texts_as_drafts_and_nothing_published():
    legacy_catalog()
    migrate_to(AFTER)
    migrate_to_latest()

    snapshot = DjangoCatalogStore().snapshot()
    document = snapshot_document(snapshot)

    aconcagua = next(e for e in snapshot.mountains if e.mountain.slug == "aconcagua")
    assert aconcagua.mountain.name.pt == "Aconcágua"
    assert [draft.locale for draft in aconcagua.translation_drafts] == ["es", "pt"]
    assert not any(entry.translations for entry in snapshot.mountains)
    assert snapshot.region_translations
    assert document["version"] == 3


def test_reversing_drops_the_tables_and_keeps_every_column():
    legacy_catalog()
    before = (mountain_columns(BEFORE), region_columns(BEFORE))
    migrate_to(AFTER)

    migrate_to(BEFORE)

    assert not tables()
    assert (mountain_columns(BEFORE), region_columns(BEFORE)) == before


@pytest.mark.parametrize(
    ("diverge", "named"),
    [
        (
            lambda: (
                historical_model(AFTER, "MountainTranslationDraftRecord")
                .objects.filter(mountain__slug="aconcagua", locale="es")
                .update(name="Cerro Aconcagua")
            ),
            "mountain aconcagua (es)",
        ),
        (
            lambda: publish_over_columns("aneto", name="Aneto"),
            "mountain aneto (es)",
        ),
        (
            lambda: (
                historical_model(AFTER, "MountainRecord")
                .objects.filter(slug="aneto")
                .update(name_es="Aneto")
            ),
            "mountain aneto (es)",
        ),
        (
            lambda: (
                historical_model(AFTER, "MountainRegionTranslationRecord")
                .objects.filter(region__slug="mount-olympus")
                .delete()
            ),
            "region mount-olympus (es)",
        ),
    ],
)
def test_reversing_refuses_while_the_columns_disagree_with_the_tables(diverge, named):
    legacy_catalog()
    migrate_to(AFTER)
    diverge()

    with pytest.raises(RuntimeError, match=r"disagree with the translation tables for") as raised:
        migrate_to(BEFORE)

    assert named in str(raised.value)
    assert tables() == TABLES
    assert applied_head() == AFTER[1]


def publish_over_columns(slug, **text):
    """A published translation of a mountain whose columns were left as they were."""
    mountain = historical_model(AFTER, "MountainRecord").objects.get(slug=slug)
    historical_model(AFTER, "MountainTranslationRecord").objects.create(
        mountain_id=mountain.id,
        locale="es",
        name_source=mountain.name_en,
        published_at=PUBLISHED_AT,
        **text,
    )


def test_reversing_keeps_a_published_translation_the_columns_mirror():
    legacy_catalog()
    migrate_to(AFTER)
    drafts = historical_model(AFTER, "MountainTranslationDraftRecord").objects
    drafts.filter(mountain__slug="aconcagua", locale="pt").delete()
    historical_model(AFTER, "MountainRecord").objects.filter(slug="aconcagua").update(
        name_pt="Aconcágua (publicado)"
    )
    aconcagua = historical_model(AFTER, "MountainRecord").objects.get(slug="aconcagua")
    historical_model(AFTER, "MountainTranslationRecord").objects.create(
        mountain_id=aconcagua.id,
        locale="pt",
        name="Aconcágua (publicado)",
        name_source=aconcagua.name_en,
        published_at=PUBLISHED_AT,
    )

    migrate_to(BEFORE)

    assert not tables()
    pt = historical_model(BEFORE, "MountainRecord").objects.get(slug="aconcagua").name_pt
    assert pt == "Aconcágua (publicado)"


def publish_aconcagua_as_its_columns():
    aconcagua = historical_model(AFTER, "MountainRecord").objects.get(slug="aconcagua")
    historical_model(AFTER, "MountainTranslationRecord").objects.create(
        mountain_id=aconcagua.id,
        locale="es",
        name=aconcagua.name_es,
        summary=aconcagua.summary_es,
        description=aconcagua.description_es,
        name_source=aconcagua.name_en,
        summary_source=aconcagua.summary_en,
        description_source=aconcagua.description_en,
        published_at=PUBLISHED_AT,
    )


def test_reversing_refuses_while_a_working_draft_differs_from_the_published_translation():
    legacy_catalog()
    migrate_to(AFTER)
    publish_aconcagua_as_its_columns()
    historical_model(AFTER, "MountainTranslationDraftRecord").objects.filter(
        mountain__slug="aconcagua", locale="es"
    ).update(name="Cerro Aconcagua")

    with pytest.raises(RuntimeError, match=r"Working drafts exist beside") as raised:
        migrate_to(BEFORE)

    assert "aconcagua (es)" in str(raised.value)
    assert tables() == TABLES
    assert applied_head() == AFTER[1]


def test_reversing_accepts_an_untouched_working_copy_beside_its_published_translation():
    legacy_catalog()
    migrate_to(AFTER)
    publish_aconcagua_as_its_columns()

    migrate_to(BEFORE)

    assert not tables()
