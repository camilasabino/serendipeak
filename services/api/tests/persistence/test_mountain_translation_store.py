"""What the real store adds to the contract: the per-language columns, atomicity, the other
locales, the mountain's English edits and the query counts."""

from dataclasses import replace

import pytest

from serendipeak.catalog.mountain_update import MountainUpdate, public_edit_violations
from serendipeak.catalog.translation_changes import (
    TranslationTexts,
    saved_draft,
    with_draft_published,
)
from serendipeak.catalog.translations import (
    MountainRegionTranslation,
    TranslatedField,
    mirrored_field,
    mirrored_texts,
)
from serendipeak.errors import InfrastructureError
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRecord, MountainRegionRecord
from serendipeak.persistence.mountain_region_store import DjangoMountainRegionStore
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from serendipeak.persistence.mountain_update_store import DjangoMountainUpdateStore
from tests.support.catalog import (
    catalog_mountain,
    catalog_of,
    published_translation,
    translation_draft,
    with_translations,
)
from tests.support.translations import START

pytestmark = pytest.mark.django_db

ENGLISH_DESCRIPTION = "A paragraph."
PORTUGUESE = translation_draft("pt", name="Pico Alto PT", summary="Um pico.")
PEAK = with_translations(
    catalog_mountain(
        "tall-peak", name="Tall Peak", summary="A tall peak.", description=ENGLISH_DESCRIPTION
    ),
    drafts=(PORTUGUESE,),
)
MOUNTAIN_ID = PEAK.mountain.id
SPANISH = TranslationTexts(name="Pico Alto", summary="Un pico alto.", description="Un párrafo.")
store = DjangoMountainTranslationStore()


@pytest.fixture(autouse=True)
def catalog():
    DjangoCatalogStore().load(catalog_of(PEAK))


def save(texts=SPANISH):
    return store.change(MOUNTAIN_ID, "es", lambda state: saved_draft(state, texts, START))


def publish():
    return store.change(MOUNTAIN_ID, "es", lambda state: with_draft_published(state, START))


def columns():
    return MountainRecord.objects.values(
        "name_es", "summary_es", "description_es", "name_pt", "summary_pt", "updated_at"
    ).get(pk=MOUNTAIN_ID)


def assert_columns_mirror_the_records():
    """The invariant the legacy columns are held to, read back through the snapshot."""
    (entry,) = DjangoCatalogStore().snapshot().mountains
    texts = mirrored_texts(entry.translations, entry.translation_drafts)
    for field in TranslatedField:
        held = getattr(entry.mountain, field.value)
        if held is not None:
            assert held == mirrored_field(held.en, texts, field)


def update_english(**changes):
    fields = {
        "slug": "tall-peak",
        "name": "Tall Peak",
        "elevation_meters": 6961,
        "continent_code": "SA",
        "country_codes": ("AR",),
        "region_id": MountainRegionRecord.objects.get(slug="test-range").id,
        "summary": "A tall peak.",
        "description": ENGLISH_DESCRIPTION,
        "osm_node_id": 1504741757,
        "wikidata_id": "Q39739",
    }
    fields.update(changes)
    DjangoMountainUpdateStore().update(
        MOUNTAIN_ID, MountainUpdate(**fields), public_edit_violations
    )


def test_the_columns_follow_the_draft_until_there_is_a_published_translation():
    save()
    assert columns()["summary_es"] == "Un pico alto."

    publish()
    save(replace(SPANISH, summary="Un pico muy alto."))

    assert columns()["summary_es"] == "Un pico alto."
    assert_columns_mirror_the_records()


def test_a_discarded_draft_without_a_publication_empties_the_columns():
    save()

    store.change(MOUNTAIN_ID, "es", lambda state: replace(state, draft=None))

    assert (columns()["name_es"], columns()["summary_es"]) == (None, None)


def test_a_spanish_change_leaves_portuguese_and_the_mountain_date_alone():
    before = columns()

    save()
    publish()

    after = columns()
    assert after["updated_at"] == before["updated_at"]
    assert (after["name_pt"], after["summary_pt"]) == ("Pico Alto PT", "Um pico.")
    assert store.read(MOUNTAIN_ID, "pt").draft == PORTUGUESE


def test_a_publication_that_fails_midway_changes_nothing():
    save()
    publish()
    save(replace(SPANISH, summary="Un pico muy alto."))
    before_state = store.read(MOUNTAIN_ID, "es")
    before_columns = columns()
    # Passes the domain type and breaks a CHECK, after the draft row has been deleted.
    blank = published_translation(name="  ", name_source="Tall Peak")

    with pytest.raises(InfrastructureError):
        store.change(MOUNTAIN_ID, "es", lambda state: replace(state, published=blank, draft=None))

    assert store.read(MOUNTAIN_ID, "es") == before_state
    assert columns() == before_columns


@pytest.mark.parametrize("member", ["summary", "description"])
def test_removing_english_keeps_the_translation_and_empties_only_its_columns(member):
    save()
    publish()

    update_english(**{member: None})

    state = store.read(MOUNTAIN_ID, "es")
    assert getattr(state.published.text, member) == getattr(SPANISH, member)
    assert state.published_fields_needing_review == (TranslatedField(member),)
    assert columns()[f"{member}_es"] is None
    assert_columns_mirror_the_records()


@pytest.mark.parametrize("member", ["summary", "description"])
def test_english_that_returns_brings_the_translation_back_to_the_columns(member):
    save()
    publish()
    update_english(**{member: None})

    update_english()

    assert columns()[f"{member}_es"] == getattr(SPANISH, member)
    assert_columns_mirror_the_records()


def test_reading_takes_one_query(django_assert_num_queries):
    save()

    with django_assert_num_queries(1):
        store.read(MOUNTAIN_ID, "es")


def test_a_publication_takes_a_fixed_number_of_queries(django_assert_num_queries):
    save()

    with django_assert_num_queries(6):
        publish()


def test_a_change_that_changes_nothing_writes_nothing(django_assert_num_queries):
    save()

    with django_assert_num_queries(4):
        save()


def test_a_region_translation_follows_into_its_column_and_leaves_the_others():
    region_store = DjangoMountainRegionStore()
    region = MountainRegionRecord.objects.get(slug="test-range")
    MountainRegionRecord.objects.filter(pk=region.pk).update(name_pt="Cordilheira")

    region_store.change_translation(
        region.pk,
        "es",
        lambda state: replace(
            state,
            translation=published_region_name("Cordillera", state.english_name),
        ),
    )
    named = MountainRegionRecord.objects.get(pk=region.pk)
    region_store.change_translation(region.pk, "es", lambda state: replace(state, translation=None))
    removed = MountainRegionRecord.objects.get(pk=region.pk)

    assert (named.name_es, named.name_pt) == ("Cordillera", "Cordilheira")
    assert (removed.name_es, removed.name_pt) == (None, "Cordilheira")


def published_region_name(name, english):
    return MountainRegionTranslation(locale="es", name=name, name_source=english)
