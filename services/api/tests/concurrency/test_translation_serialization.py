"""Translation changes against each other and against English edits, on two connections: the
waiting change is judged on what the first one committed."""

import pytest

from serendipeak.catalog.mountain_translations import (
    DiscardTranslationDraft,
    PublishTranslation,
    SaveTranslationDraft,
    WithdrawTranslation,
)
from serendipeak.catalog.mountain_update import MountainUpdate, public_edit_violations
from serendipeak.catalog.region_translations import SaveRegionTranslation
from serendipeak.catalog.translation_changes import (
    EnglishSourceChanged,
    TranslationChanged,
    TranslationTexts,
)
from serendipeak.catalog.translations import TranslationNotPublishable
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRecord, MountainRegionRecord
from serendipeak.persistence.mountain_region_store import DjangoMountainRegionStore
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from serendipeak.persistence.mountain_update_store import DjangoMountainUpdateStore
from tests.support.catalog import catalog_mountain, catalog_of
from tests.support.concurrency import run_while_a_change_holds_the_lock
from tests.support.translations import SteppingClock

pytestmark = pytest.mark.django_db(transaction=True)

PEAK = catalog_mountain("tall-peak", name="Tall Peak", summary="A tall peak.", description=None)
MOUNTAIN_ID = PEAK.mountain.id
SPANISH = TranslationTexts(name="Pico Alto", summary="Un pico alto.")
EDITED = TranslationTexts(name="Pico Alto", summary="Un pico muy alto.")
store = DjangoMountainTranslationStore()
clock = SteppingClock()


@pytest.fixture(autouse=True)
def catalog():
    DjangoCatalogStore().load(catalog_of(PEAK))


def state():
    return store.read(MOUNTAIN_ID, "es")


def save(texts, seen):
    return SaveTranslationDraft(store, clock).execute(
        MOUNTAIN_ID, "es", texts, seen_version=seen.version, seen_source=seen.source.revision
    )


def publish(seen):
    return PublishTranslation(store, clock).execute(MOUNTAIN_ID, "es", seen_version=seen.version)


def discard(seen):
    return DiscardTranslationDraft(store).execute(
        MOUNTAIN_ID, "es", seen_version=seen.version, loss_confirmed=True
    )


def withdraw(seen):
    return WithdrawTranslation(store, clock).execute(
        MOUNTAIN_ID, "es", seen_version=seen.version, loss_confirmed=True
    )


def change_english_summary(summary="A taller peak."):
    DjangoMountainUpdateStore().update(
        MOUNTAIN_ID,
        MountainUpdate(
            slug="tall-peak",
            name="Tall Peak",
            elevation_meters=6961,
            continent_code="SA",
            country_codes=("AR",),
            region_id=MountainRegionRecord.objects.get(slug="test-range").id,
            summary=summary,
            osm_node_id=1504741757,
            wikidata_id="Q39739",
        ),
        public_edit_violations,
    )


def refused_with(refusal, change, request):
    def attempt():
        with pytest.raises(refusal):
            request()

    run_while_a_change_holds_the_lock(change, attempt)


@pytest.mark.parametrize("second", [publish, discard, lambda seen: save(EDITED, seen)])
def test_a_change_waiting_for_a_publication_finds_the_draft_gone(second):
    seen = save(SPANISH, state())

    refused_with(TranslationChanged, lambda: publish(seen), lambda: second(seen))

    assert state().published.text.summary == "Un pico alto."
    assert state().draft is None


def test_a_publication_waiting_for_a_save_never_publishes_the_unseen_text():
    seen = save(SPANISH, state())

    refused_with(TranslationChanged, lambda: save(EDITED, seen), lambda: publish(seen))

    assert state().published is None
    assert state().draft.text.summary == "Un pico muy alto."


def test_a_publication_waiting_for_a_withdrawal_does_not_restore_what_was_withdrawn():
    publish(save(SPANISH, state()))
    seen = save(EDITED, state())

    refused_with(TranslationChanged, lambda: withdraw(seen), lambda: publish(seen))

    assert state().published is None


def test_a_publication_waiting_for_an_english_edit_is_judged_on_the_new_english():
    seen = save(SPANISH, state())

    refused_with(TranslationNotPublishable, change_english_summary, lambda: publish(seen))

    assert state().published is None


def test_an_english_edit_waiting_for_a_publication_runs_after_it_and_leaves_it_needing_review():
    seen = save(SPANISH, state())

    run_while_a_change_holds_the_lock(lambda: publish(seen), change_english_summary)

    current = state()
    assert current.published.text.summary == "Un pico alto."
    assert current.source.summary == "A taller peak."
    assert [field.value for field in current.published_fields_needing_review] == ["summary"]
    assert MountainRecord.objects.get(pk=MOUNTAIN_ID).summary_es == "Un pico alto."


def test_removing_the_english_waits_for_a_translation_change_and_empties_the_column_after():
    seen = save(SPANISH, state())

    run_while_a_change_holds_the_lock(
        lambda: publish(seen), lambda: change_english_summary(summary=None)
    )

    assert state().published.text.summary == "Un pico alto."
    assert MountainRecord.objects.get(pk=MOUNTAIN_ID).summary_es is None


def test_a_save_waiting_for_an_english_edit_does_not_record_unseen_english():
    seen = state()

    refused_with(EnglishSourceChanged, change_english_summary, lambda: save(SPANISH, seen))

    assert state().draft is None


def test_a_region_translation_waiting_for_a_rename_does_not_record_the_unseen_name():
    regions = DjangoMountainRegionStore()
    region = MountainRegionRecord.objects.get(slug="test-range")
    seen = regions.read_translation(region.pk, "es")

    def rename():
        regions.change_translation(region.pk, "es", lambda current: current)
        MountainRegionRecord.objects.filter(pk=region.pk).update(name_en="Renamed Range")

    refused_with(
        EnglishSourceChanged,
        rename,
        lambda: SaveRegionTranslation(regions).execute(
            region.pk,
            "es",
            "Cordillera",
            article="la",
            seen_revision=seen.revision,
            seen_english_name=seen.english_name,
        ),
    )

    assert regions.read_translation(region.pk, "es").translation is None
