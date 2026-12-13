"""The import over the real store: what it leaves in the records and the columns, all or none, and
what it costs in queries."""

import pytest
from django.db import DatabaseError, connection
from django.test.utils import CaptureQueriesContext

from serendipeak.catalog.import_translation_drafts import ImportTranslationDrafts
from serendipeak.catalog.mountain_translations import (
    DiscardTranslationDraft,
    PublishTranslation,
    WithdrawTranslation,
)
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.catalog.translation_worksheet import (
    parse_mountain_worksheet,
    render_mountain_worksheet,
)
from serendipeak.errors import InfrastructureError
from serendipeak.persistence import mountain_translation_store
from serendipeak.persistence.models import (
    MountainRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from serendipeak.persistence.translation_coverage_reader import DjangoTranslationCoverageReader
from tests.support.translated_catalog import (
    english_mountain,
    load,
    publish_translation,
    save_draft,
    set_english,
    state_of,
)
from tests.support.translations import SteppingClock
from tests.support.worksheets import edited

pytestmark = pytest.mark.django_db


def importer():
    return ImportTranslationDrafts(
        DjangoTranslationCoverageReader(), DjangoMountainTranslationStore(), SteppingClock()
    )


def worksheet(edits=None, clears=()):
    coverages = DjangoTranslationCoverageReader().read_mountains("es")
    text, _ = render_mountain_worksheet(coverages, "es")

    return parse_mountain_worksheet(edited(text, edits, clears))


def columns(slug):
    return MountainRecord.objects.values("name_es", "summary_es", "description_es").get(slug=slug)


def test_a_failure_while_writing_the_last_mountain_leaves_every_draft_unwritten(monkeypatch):
    load(english_mountain("peak-a"), english_mountain("peak-b"), english_mountain("peak-c"))
    sheet = worksheet({(slug, "name"): "Pico " + slug for slug in ("peak-a", "peak-b", "peak-c")})
    original = mountain_translation_store._write_mirror
    calls = []

    def failing_on_the_third(record, state):
        calls.append(record.slug)
        if len(calls) == 3:
            raise DatabaseError("the third write fails")
        original(record, state)

    monkeypatch.setattr(mountain_translation_store, "_write_mirror", failing_on_the_third)

    with pytest.raises(InfrastructureError):
        importer().apply(sheet)

    assert len(calls) == 3
    assert not MountainTranslationDraftRecord.objects.exists()
    assert not MountainRecord.objects.filter(name_es__isnull=False).exists()


def test_a_blocked_import_does_not_even_open_a_write(monkeypatch):
    load(english_mountain("peak-a"), english_mountain("peak-b"))
    save_draft("peak-b")
    sheet = worksheet({("peak-a", "name"): "Pico A", ("peak-b", "summary"): "Un pico otro."})
    save_draft("peak-b", TranslationTexts(name="Pico Otro", summary="Un pico alto."))
    written = []
    monkeypatch.setattr(mountain_translation_store, "_store", lambda *args: written.append(args))

    plan = importer().apply(sheet)

    assert plan.blocked
    assert written == []


def test_the_published_translation_wins_the_columns_over_an_imported_draft():
    load(english_mountain("peak-a"))
    publish_translation("peak-a")
    sheet = worksheet({("peak-a", "name"): "Pico Nuevo"})

    importer().apply(sheet)

    assert state_of("peak-a").draft.text.name == "Pico Nuevo"
    assert columns("peak-a")["name_es"] == "Pico Alto"


def test_a_mountain_without_a_published_translation_mirrors_the_imported_draft():
    load(english_mountain("peak-a"))
    sheet = worksheet({("peak-a", "name"): "Pico Nuevo", ("peak-a", "summary"): "Un pico."})

    importer().apply(sheet)

    assert columns("peak-a") == {
        "name_es": "Pico Nuevo",
        "summary_es": "Un pico.",
        "description_es": None,
    }


def test_a_translation_kept_after_its_english_was_removed_stays_out_of_the_columns():
    load(english_mountain("peak-a"))
    save_draft("peak-a")
    sheet = worksheet({("peak-a", "name"): "Pico Nuevo"})
    set_english("peak-a", summary_en=None, summary_es=None)

    plan = importer().apply(sheet)

    assert not plan.blocked
    kept = state_of("peak-a").draft.text
    assert kept.summary == "Un pico alto."
    assert kept.name == "Pico Nuevo"
    assert columns("peak-a")["summary_es"] is None
    assert columns("peak-a")["name_es"] == "Pico Nuevo"


def test_an_unchanged_worksheet_is_not_written_again_and_keeps_every_timestamp():
    load(english_mountain("peak-a"), english_mountain("peak-b"))
    sheet = worksheet({("peak-a", "name"): "Pico A"})
    importer().apply(sheet)
    first = list(MountainTranslationDraftRecord.objects.order_by("mountain_id").values())

    with CaptureQueriesContext(connection) as queries:
        plan = importer().apply(sheet)

    assert not plan.blocked and plan.changes == {}
    assert list(MountainTranslationDraftRecord.objects.order_by("mountain_id").values()) == first
    assert not [
        query
        for query in queries
        if query["sql"].lstrip().startswith(("INSERT", "UPDATE", "DELETE"))
    ]


def test_a_dry_run_reads_once_and_writes_nothing():
    load(english_mountain("peak-a"), english_mountain("peak-b"), english_mountain("peak-c"))
    sheet = worksheet({("peak-a", "name"): "Pico A", ("peak-b", "name"): "Pico B"})

    with CaptureQueriesContext(connection) as queries:
        plan = importer().dry_run(sheet)

    assert len(queries) == 1
    assert len(plan.changes) == 2
    assert not MountainTranslationDraftRecord.objects.exists()


@pytest.mark.parametrize("count", [3, 9])
def test_applying_costs_a_fixed_number_of_reads_and_two_writes_per_mountain(count):
    slugs = [f"peak-{n:02d}" for n in range(count)]
    load(*(english_mountain(slug) for slug in slugs))
    sheet = worksheet({(slug, "name"): "Pico " + slug for slug in slugs})

    with CaptureQueriesContext(connection) as queries:
        importer().apply(sheet)

    reads = [q for q in queries if q["sql"].lstrip().startswith("SELECT")]
    writes = [q for q in queries if q["sql"].lstrip().startswith(("INSERT", "UPDATE", "DELETE"))]
    assert len(reads) == 3
    assert len(writes) == 2 * count


def test_the_published_rows_are_never_touched_by_any_import():
    load(english_mountain("peak-a"), english_mountain("peak-b"))
    publish_translation("peak-a")
    before = list(MountainTranslationRecord.objects.values())

    importer().apply(
        worksheet(
            {
                ("peak-a", "name"): "Pico Nuevo",
                ("peak-a", "summary"): "Un pico nuevo.",
                ("peak-b", "name"): "Pico B",
            },
            clears=[("peak-a", "description")],
        )
    )

    assert list(MountainTranslationRecord.objects.values()) == before


def test_the_dry_run_judges_exactly_as_the_write_does():
    load(english_mountain("peak-a"), english_mountain("peak-b"), english_mountain("peak-c"))
    save_draft("peak-c")
    sheet = worksheet(
        {
            ("peak-a", "name"): "Pico A",
            ("peak-b", "summary"): "sin punto final",
            ("peak-c", "summary"): "Un pico nuevo.",
        }
    )
    save_draft("peak-c", TranslationTexts(name="Pico Ajeno", summary="Un pico alto."))

    dry = importer().dry_run(sheet)
    applied = importer().apply(sheet)

    assert [(m.slug, m.outcome) for m in dry.mountains] == [
        (m.slug, m.outcome) for m in applied.mountains
    ]
    assert dry.issues == applied.issues
    assert dry.blocked and applied.blocked
    assert not MountainTranslationDraftRecord.objects.filter(mountain__slug="peak-a").exists()


FULL = {
    ("peak-a", "name"): "Pico A",
    ("peak-a", "summary"): "Un pico.",
    ("peak-a", "description"): "Uno.\n\nDos.",
}


def stored():
    """Every record an import could write, with its timestamps."""
    return (
        list(MountainTranslationRecord.objects.order_by("mountain_id", "locale").values()),
        list(MountainTranslationDraftRecord.objects.order_by("mountain_id", "locale").values()),
        list(MountainRecord.objects.order_by("slug").values()),
    )


def publish_the_draft(slug):
    seen = state_of(slug)
    PublishTranslation(DjangoMountainTranslationStore(), SteppingClock()).execute(
        seen.mountain_id, "es", seen_version=seen.version
    )


class TestRepeatingAfterPublication:
    def test_the_same_worksheet_after_its_draft_was_published_writes_nothing(self):
        load(english_mountain("peak-a"))
        sheet = worksheet(FULL)
        importer().apply(sheet)
        publish_the_draft("peak-a")
        before = stored()
        assert state_of("peak-a").draft is None

        plan = importer().apply(sheet)

        assert not plan.blocked and plan.changes == {}
        assert stored() == before

    def test_it_does_not_hide_newer_work_made_after_the_publication(self):
        load(english_mountain("peak-a"))
        sheet = worksheet(FULL)
        importer().apply(sheet)
        publish_the_draft("peak-a")
        save_draft(
            "peak-a",
            TranslationTexts(name="Pico Ajeno", summary="Un pico.", description="Uno.\n\nDos."),
        )
        before = stored()

        plan = importer().apply(sheet)

        assert plan.blocked
        assert stored() == before
        assert state_of("peak-a").draft.text.name == "Pico Ajeno"


class TestVersionsAcrossLifecycles:
    def test_a_draft_created_and_discarded_after_the_export_leaves_nothing_to_conflict_with(self):
        load(english_mountain("peak-a"))
        sheet = worksheet({("peak-a", "name"): "Pico A"})
        save_draft("peak-a")
        seen = state_of("peak-a")
        DiscardTranslationDraft(DjangoMountainTranslationStore()).execute(
            seen.mountain_id, "es", seen_version=seen.version, loss_confirmed=True
        )

        plan = importer().apply(sheet)

        assert not plan.blocked
        assert state_of("peak-a").draft.text.name == "Pico A"

    def test_a_draft_edited_and_edited_back_still_has_a_newer_version(self):
        load(english_mountain("peak-a"))
        save_draft("peak-a")
        sheet = worksheet({("peak-a", "name"): "Pico A"})
        original = state_of("peak-a").draft.text
        save_draft(
            "peak-a",
            TranslationTexts(
                name="Otro", summary=original.summary, description=original.description
            ),
        )
        save_draft(
            "peak-a",
            TranslationTexts(
                name=original.name, summary=original.summary, description=original.description
            ),
        )
        assert state_of("peak-a").draft.text == original

        assert importer().apply(sheet).blocked

    def test_a_publication_withdrawn_and_published_again_is_a_newer_version(self):
        load(english_mountain("peak-a"))
        publish_translation("peak-a")
        sheet = worksheet({("peak-a", "name"): "Pico A"})
        seen = state_of("peak-a")
        withdrawn = WithdrawTranslation(DjangoMountainTranslationStore(), SteppingClock()).execute(
            seen.mountain_id, "es", seen_version=seen.version, loss_confirmed=True
        )
        PublishTranslation(DjangoMountainTranslationStore(), SteppingClock()).execute(
            seen.mountain_id, "es", seen_version=withdrawn.version
        )

        assert importer().apply(sheet).blocked


class TestSourcesAndClearing:
    def stale_published(self):
        load(english_mountain("peak-a"))
        publish_translation("peak-a")
        set_english("peak-a", summary_en="A very tall peak.")

    def test_a_stale_published_text_copied_into_the_draft_keeps_its_source_through_a_round_trip(
        self,
    ):
        self.stale_published()
        sheet = worksheet({("peak-a", "description"): "Otro.\n\nPárrafo."})

        importer().apply(sheet)
        first = stored()
        importer().apply(sheet)

        draft = state_of("peak-a").draft.text
        assert draft.summary_source == "A tall peak."
        assert [f.value for f in state_of("peak-a").draft_fields_needing_review] == ["summary"]
        assert stored() == first

    def test_clearing_never_withdraws_or_alters_the_published_translation(self):
        load(english_mountain("peak-a"))
        publish_translation("peak-a")
        published = list(MountainTranslationRecord.objects.values())

        importer().apply(worksheet(clears=[("peak-a", "summary")]))

        assert list(MountainTranslationRecord.objects.values()) == published
        assert state_of("peak-a").draft.text.summary is None

    def test_clearing_every_field_of_a_published_only_translation_is_refused(self):
        load(english_mountain("peak-a"))
        publish_translation("peak-a")
        before = stored()

        plan = importer().apply(
            worksheet(clears=[("peak-a", field) for field in ("name", "summary", "description")])
        )

        assert plan.blocked and {i.code for i in plan.issues} == {"empty-draft"}
        assert stored() == before

    def test_a_rejected_import_leaves_every_record_and_mirror_as_it_was(self):
        load(english_mountain("peak-a"), english_mountain("peak-b"))
        publish_translation("peak-b")
        before = stored()

        plan = importer().apply(
            worksheet({("peak-a", "name"): "Pico A", ("peak-b", "summary"): "sin punto"})
        )

        assert plan.blocked
        assert stored() == before
