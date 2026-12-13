"""A worksheet import against other writers of the same mountains, on two connections: the
waiting side is judged on what the first one committed."""

import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from django.db import connection

from serendipeak.catalog.import_translation_drafts import ImportTranslationDrafts
from serendipeak.catalog.mountain_translations import (
    PublishTranslation,
    SaveTranslationDraft,
    WithdrawTranslation,
)
from serendipeak.catalog.mountain_update import MountainUpdate, public_edit_violations
from serendipeak.catalog.translation_changes import TranslationChanged, TranslationTexts
from serendipeak.catalog.translation_import import MountainOutcome
from serendipeak.catalog.translation_worksheet import (
    parse_mountain_worksheet,
    render_mountain_worksheet,
)
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRegionRecord
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from serendipeak.persistence.mountain_update_store import DjangoMountainUpdateStore
from serendipeak.persistence.translation_coverage_reader import DjangoTranslationCoverageReader
from tests.support.catalog import catalog_mountain, catalog_of
from tests.support.concurrency import WAIT_SECONDS, run_while_a_change_holds_the_lock
from tests.support.translations import SteppingClock
from tests.support.worksheets import edited

pytestmark = pytest.mark.django_db(transaction=True)

PEAK = catalog_mountain("tall-peak", name="Tall Peak", summary="A tall peak.", description=None)
OTHER = catalog_mountain("short-peak", name="Short Peak", summary="A short peak.", description=None)
PEAK_ID = PEAK.mountain.id
OTHER_ID = OTHER.mountain.id
SPANISH = TranslationTexts(name="Pico Alto", summary="Un pico alto.")
store = DjangoMountainTranslationStore()
clock = SteppingClock()


@pytest.fixture(autouse=True)
def catalog():
    DjangoCatalogStore().load(catalog_of(PEAK, OTHER))


def importer():
    return ImportTranslationDrafts(DjangoTranslationCoverageReader(), store, clock)


def worksheet(edits):
    """A worksheet of every mountain as it is now, with the given texts written into it."""
    coverages = DjangoTranslationCoverageReader().read_mountains("es")
    text, _ = render_mountain_worksheet(coverages, "es")

    return parse_mountain_worksheet(edited(text, edits))


PEAK_EDITS = {("tall-peak", "name"): "Pico Nuevo", ("tall-peak", "summary"): "Un pico nuevo."}
BOTH_EDITS = {**PEAK_EDITS, ("short-peak", "name"): "Pico Corto"}


def outcomes(plan):
    return {mountain.slug: mountain.outcome for mountain in plan.mountains}


def state(mountain_id=PEAK_ID):
    return store.read(mountain_id, "es")


def save(texts, seen, mountain_id=PEAK_ID):
    return SaveTranslationDraft(store, clock).execute(
        mountain_id, "es", texts, seen_version=seen.version, seen_source=seen.source.revision
    )


def publish(seen):
    return PublishTranslation(store, clock).execute(PEAK_ID, "es", seen_version=seen.version)


def change_english_summary(summary="A taller peak."):
    DjangoMountainUpdateStore().update(
        PEAK_ID,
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


def test_an_import_waiting_for_a_draft_save_is_refused_and_never_overwrites_it():
    sheet = worksheet(PEAK_EDITS)
    seen = state()

    plan = run_while_a_change_holds_the_lock(
        lambda: save(TranslationTexts(name="Pico Ajeno"), seen),
        lambda: importer().apply(sheet),
    )

    assert plan.blocked
    assert outcomes(plan)["tall-peak"] is MountainOutcome.CONFLICT
    assert state().draft.text.name == "Pico Ajeno"
    assert state().draft.text.summary is None


def test_an_import_waiting_for_a_publication_creates_no_draft_beside_it():
    seen = save(SPANISH, state())
    sheet = worksheet({("tall-peak", "name"): "Pico Nuevo"})

    plan = run_while_a_change_holds_the_lock(lambda: publish(seen), lambda: importer().apply(sheet))

    assert plan.blocked
    assert state().draft is None
    assert state().published.text.name == "Pico Alto"


def test_an_import_waiting_for_a_withdrawal_is_refused():
    seen = save(SPANISH, state())
    state_published = publish(seen)
    sheet = worksheet({("tall-peak", "name"): "Pico Nuevo"})

    plan = run_while_a_change_holds_the_lock(
        lambda: WithdrawTranslation(store, clock).execute(
            PEAK_ID, "es", seen_version=state_published.version, loss_confirmed=True
        ),
        lambda: importer().apply(sheet),
    )

    assert plan.blocked
    assert state().published is None
    assert state().draft.text.name == "Pico Alto"


def test_an_import_waiting_for_an_english_edit_goes_through_and_needs_review():
    sheet = worksheet(PEAK_EDITS)

    plan = run_while_a_change_holds_the_lock(
        change_english_summary, lambda: importer().apply(sheet)
    )

    assert not plan.blocked
    current = state()
    assert current.draft.text.summary == "Un pico nuevo."
    assert current.draft.text.summary_source == "A tall peak."
    assert current.source.summary == "A taller peak."
    assert [field.value for field in current.draft_fields_needing_review] == ["summary"]


def test_a_save_waiting_for_an_import_is_refused_instead_of_overwriting_it():
    sheet = worksheet(PEAK_EDITS)
    seen = state()

    def attempt():
        with pytest.raises(TranslationChanged):
            save(TranslationTexts(name="Pico Ajeno"), seen)

    run_while_a_change_holds_the_lock(lambda: importer().apply(sheet), attempt)

    assert state().draft.text.name == "Pico Nuevo"


def test_the_same_worksheet_applied_twice_at_once_writes_one_draft():
    sheet = worksheet(PEAK_EDITS)
    holder_plan = {}

    def first():
        holder_plan["plan"] = importer().apply(sheet)

    second = run_while_a_change_holds_the_lock(first, lambda: importer().apply(sheet))

    assert outcomes(holder_plan["plan"])["tall-peak"] is MountainOutcome.CREATED
    assert outcomes(second)["tall-peak"] is MountainOutcome.UNCHANGED
    assert not second.blocked
    assert state().draft.created_at == state().draft.updated_at


def test_one_conflicting_mountain_leaves_the_others_of_the_worksheet_unwritten():
    sheet = worksheet(BOTH_EDITS)
    seen = state(OTHER_ID)

    plan = run_while_a_change_holds_the_lock(
        lambda: save(TranslationTexts(name="Pico Ajeno"), seen, OTHER_ID),
        lambda: importer().apply(sheet),
    )

    assert plan.blocked
    assert state(PEAK_ID).draft is None
    assert state(OTHER_ID).draft.text.name == "Pico Ajeno"


@pytest.mark.parametrize("attempt", range(8))
def test_two_imports_over_the_same_mountains_never_wait_for_each_other_in_a_cycle(attempt):
    sheets = [worksheet(BOTH_EDITS), worksheet(BOTH_EDITS)]
    start = threading.Barrier(2)

    def apply(sheet):
        try:
            start.wait(WAIT_SECONDS)

            return importer().apply(sheet)
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(apply, sheet) for sheet in sheets]
        plans = [future.result(WAIT_SECONDS * 2) for future in futures]

    # One of them writes both drafts; the other finds them there and is refused or has nothing
    # left to do. Neither fails on a deadlock.
    assert sum(1 for plan in plans if plan.changes and not plan.blocked) == 1
    assert state(PEAK_ID).draft.text.name == "Pico Nuevo"
    assert state(OTHER_ID).draft.text.name == "Pico Corto"
