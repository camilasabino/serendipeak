"""The editorial workflow of a mountain translation, over the fake and the real store."""

import uuid
from dataclasses import replace

import pytest

from serendipeak.catalog.errors import UnknownMountain
from serendipeak.catalog.mountain_translations import (
    DiscardTranslationDraft,
    GetMountainTranslation,
    PublishTranslation,
    ReviewTranslationDraft,
    SaveTranslationDraft,
    StartTranslationWorkingCopy,
    WithdrawTranslation,
)
from serendipeak.catalog.translation_changes import (
    DiscardLosesOnlyCopy,
    EmptyTranslationDraft,
    EnglishSourceChanged,
    InvalidTranslation,
    NoPublishedTranslation,
    NoTranslationDraft,
    TranslationChanged,
    TranslationDraftExists,
    TranslationNotReviewable,
    TranslationTexts,
    WithdrawalLosesPublishedText,
    saved_draft,
)
from serendipeak.catalog.translations import (
    SourceText,
    TranslatedField,
    TranslationNotPublishable,
    TranslationVersion,
    TranslationViolation,
    TranslationViolationKind,
    UnsupportedEditorialLocale,
)
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRecord
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from tests.support.catalog import catalog_mountain, catalog_of
from tests.support.fakes import InMemoryMountainTranslationStore
from tests.support.translations import START, FrozenClock, SteppingClock

pytestmark = pytest.mark.django_db

PEAK = catalog_mountain("tall-peak", name="Tall Peak", summary="A tall peak.", description=None)
MOUNTAIN_ID = PEAK.mountain.id
ENGLISH = SourceText(name="Tall Peak", summary="A tall peak.", description=None)
SPANISH = TranslationTexts(name="Pico Alto", summary="Un pico alto.")


class Workflow:
    def __init__(self, store, change_english, clock=None):
        clock = clock or SteppingClock()
        self.store = store
        self.change_english = change_english
        self.get = GetMountainTranslation(store)
        self._save = SaveTranslationDraft(store, clock)
        self._review = ReviewTranslationDraft(store, clock)
        self._copy = StartTranslationWorkingCopy(store, clock)
        self._publish = PublishTranslation(store, clock)
        self._discard = DiscardTranslationDraft(store)
        self._withdraw = WithdrawTranslation(store, clock)

    def state(self, locale="es"):
        return self.get.execute(MOUNTAIN_ID, locale)

    def save(self, texts=SPANISH, seen=None):
        seen = seen or self.state()

        return self._save.execute(
            MOUNTAIN_ID,
            "es",
            texts,
            seen_version=seen.version,
            seen_source=seen.source.revision,
        )

    def review(self, *fields, seen=None):
        seen = seen or self.state()

        return self._review.execute(
            MOUNTAIN_ID,
            "es",
            fields,
            seen_version=seen.version,
            seen_source=seen.source.revision,
        )

    def copy(self, seen=None):
        seen = seen or self.state()

        return self._copy.execute(MOUNTAIN_ID, "es", seen_version=seen.version)

    def publish(self, seen=None):
        seen = seen or self.state()

        return self._publish.execute(MOUNTAIN_ID, "es", seen_version=seen.version)

    def discard(self, seen=None, **confirmation):
        seen = seen or self.state()

        return self._discard.execute(MOUNTAIN_ID, "es", seen_version=seen.version, **confirmation)

    def withdraw(self, seen=None, **confirmation):
        seen = seen or self.state()

        return self._withdraw.execute(MOUNTAIN_ID, "es", seen_version=seen.version, **confirmation)


@pytest.fixture(params=["in-memory", "django"])
def arrange(request):
    if request.param == "in-memory":
        store = InMemoryMountainTranslationStore({MOUNTAIN_ID: ENGLISH})

        def change_english(**changes):
            store.sources[MOUNTAIN_ID] = replace(store.sources[MOUNTAIN_ID], **changes)

    else:
        request.getfixturevalue("db")
        DjangoCatalogStore().load(catalog_of(PEAK))
        store = DjangoMountainTranslationStore()

        def change_english(**changes):
            columns = {f"{field}_en": value for field, value in changes.items()}
            for field, value in changes.items():
                if value is None:
                    columns.update({f"{field}_es": None, f"{field}_pt": None})
            MountainRecord.objects.filter(pk=MOUNTAIN_ID).update(**columns)

    return lambda clock=None: Workflow(store, change_english, clock)


@pytest.fixture
def workflow(arrange):
    return arrange()


def published(workflow):
    workflow.save()

    return workflow.publish()


def test_an_untranslated_mountain_has_only_its_english(workflow):
    state = workflow.state()

    assert (state.source, state.published, state.draft) == (ENGLISH, None, None)
    assert state.version == TranslationVersion()


def test_the_first_save_creates_a_draft_reviewed_against_the_english_shown(workflow):
    state = workflow.save()

    assert state.published is None
    assert state.draft.text.summary_source == "A tall peak."
    assert state.draft_fields_needing_review == ()
    assert state.draft_publication_violations == ()
    assert workflow.state() == state


def test_a_partial_draft_is_kept_and_cannot_be_published(workflow):
    workflow.save(TranslationTexts(name="Pico Alto"))

    with pytest.raises(TranslationNotPublishable) as refused:
        workflow.publish()

    assert refused.value.violations == (
        TranslationViolation(TranslatedField.SUMMARY, TranslationViolationKind.MISSING),
    )
    assert workflow.state().published is None


@pytest.mark.parametrize(
    ("texts", "field", "kind"),
    [
        (TranslationTexts(name="  "), TranslatedField.NAME, TranslationViolationKind.INVALID),
        (TranslationTexts(summary=""), TranslatedField.SUMMARY, TranslationViolationKind.INVALID),
        (
            TranslationTexts(summary="sin punto final"),
            TranslatedField.SUMMARY,
            TranslationViolationKind.INVALID,
        ),
        (
            TranslationTexts(description="Un párrafo."),
            TranslatedField.DESCRIPTION,
            TranslationViolationKind.WITHOUT_ENGLISH,
        ),
    ],
)
def test_a_text_that_breaks_the_rules_is_not_saved(workflow, texts, field, kind):
    with pytest.raises(InvalidTranslation) as refused:
        workflow.save(texts)

    assert [(v.field, v.kind) for v in refused.value.violations] == [(field, kind)]
    assert workflow.state().draft is None


def test_a_draft_cannot_be_saved_empty(workflow):
    with pytest.raises(EmptyTranslationDraft):
        workflow.save(TranslationTexts())


def test_saving_does_not_approve_a_field_it_does_not_change(workflow):
    workflow.save()
    workflow.change_english(summary="A taller peak.")

    state = workflow.save(replace(SPANISH, name="El Pico Alto"))

    assert state.draft.text.summary_source == "A tall peak."
    assert state.draft_fields_needing_review == (TranslatedField.SUMMARY,)


def test_an_explicit_review_records_the_current_english_and_leaves_the_text(workflow):
    workflow.save()
    workflow.change_english(summary="A taller peak.")

    state = workflow.review(TranslatedField.SUMMARY)

    assert (state.draft.text.summary, state.draft.text.summary_source) == (
        "Un pico alto.",
        "A taller peak.",
    )
    assert workflow.publish().published.text.summary_source == "A taller peak."


def test_reviewing_what_is_already_reviewed_writes_nothing(workflow):
    saved = workflow.save()

    assert workflow.review(TranslatedField.SUMMARY) == saved


@pytest.mark.parametrize("action", ["save", "review"])
def test_english_that_changed_after_it_was_shown_is_never_recorded_as_reviewed(workflow, action):
    workflow.save()
    seen = workflow.state()
    workflow.change_english(summary="A taller peak.")

    with pytest.raises(EnglishSourceChanged):
        if action == "save":
            workflow.save(replace(SPANISH, summary="Un pico más alto."), seen=seen)
        else:
            workflow.review(TranslatedField.SUMMARY, seen=seen)

    assert workflow.state().draft == seen.draft


def test_a_draft_reviewed_against_older_english_cannot_be_published(workflow):
    workflow.save()
    workflow.change_english(summary="A taller peak.")

    with pytest.raises(TranslationNotPublishable) as refused:
        workflow.publish()

    assert refused.value.violations == (
        TranslationViolation(TranslatedField.SUMMARY, TranslationViolationKind.NEEDS_REVIEW),
    )


def test_a_field_without_a_translation_or_without_english_cannot_be_reviewed(workflow):
    workflow.save(TranslationTexts(name="Pico Alto"))

    with pytest.raises(TranslationNotReviewable) as refused:
        workflow.review(TranslatedField.SUMMARY, TranslatedField.DESCRIPTION)

    assert refused.value.fields == (TranslatedField.SUMMARY, TranslatedField.DESCRIPTION)


def test_publication_replaces_the_published_translation_and_removes_the_draft(workflow):
    first = published(workflow)
    workflow.save(replace(SPANISH, summary="Un pico muy alto."))

    second = workflow.publish()

    assert second.draft is None
    assert second.published.text.summary == "Un pico muy alto."
    assert second.published.published_at > first.published.published_at
    assert workflow.state() == second


def test_editing_and_discarding_a_draft_leave_the_published_translation(workflow):
    first = published(workflow)

    edited = workflow.save(replace(SPANISH, summary="Un pico muy alto."))
    discarded = workflow.discard()

    assert edited.published == discarded.published == first.published
    assert edited.draft.text.name_source == "Tall Peak"
    assert discarded.draft is None


def test_discarding_the_only_copy_needs_confirmation_and_writes_nothing_without_it(workflow):
    saved = workflow.save()
    assert saved.discard_loses_only_copy

    with pytest.raises(DiscardLosesOnlyCopy):
        workflow.discard()
    assert workflow.state() == saved

    assert workflow.discard(loss_confirmed=True).draft is None


def test_a_confirmation_does_not_cover_text_saved_after_it_was_seen(workflow):
    seen = workflow.save()
    newer = workflow.save(replace(SPANISH, summary="Un pico muy alto."))

    with pytest.raises(TranslationChanged):
        workflow.discard(seen=seen, loss_confirmed=True)

    assert workflow.state() == newer


def test_discarding_beside_a_published_translation_needs_no_confirmation(workflow):
    published(workflow)
    workflow.save(replace(SPANISH, summary="Un pico muy alto."))

    assert not workflow.state().discard_loses_only_copy
    assert workflow.discard().draft is None


def test_a_working_copy_starts_with_the_published_texts_and_sources(workflow):
    first = published(workflow)

    copied = workflow.copy()

    assert copied.draft.text == first.published.text
    assert copied.published == first.published
    assert not copied.withdrawal_loses_published_text
    with pytest.raises(TranslationDraftExists):
        workflow.copy()


def test_a_published_translation_is_reviewed_through_a_working_copy(workflow):
    published(workflow)
    workflow.change_english(summary="A taller peak.")
    assert workflow.state().published_fields_needing_review == (TranslatedField.SUMMARY,)

    workflow.copy()
    workflow.review(TranslatedField.SUMMARY)

    assert workflow.publish().published_fields_needing_review == ()


def test_withdrawing_without_a_draft_keeps_the_text_as_the_draft(workflow):
    first = published(workflow)

    state = workflow.withdraw()

    assert state.published is None
    assert state.draft.text == first.published.text


def test_withdrawing_beside_a_different_draft_needs_confirmation_and_keeps_that_draft(workflow):
    published(workflow)
    edited = workflow.save(replace(SPANISH, summary="Un pico muy alto."))
    assert edited.withdrawal_loses_published_text

    with pytest.raises(WithdrawalLosesPublishedText):
        workflow.withdraw()
    assert workflow.state() == edited
    state = workflow.withdraw(loss_confirmed=True)

    assert (state.published, state.draft) == (None, edited.draft)


def test_withdrawing_beside_an_untouched_working_copy_loses_nothing(workflow):
    published(workflow)
    copied = workflow.copy()

    state = workflow.withdraw()

    assert (state.published, state.draft) == (None, copied.draft)


@pytest.mark.parametrize(
    ("action", "refusal"),
    [
        ("publish", NoTranslationDraft),
        ("discard", NoTranslationDraft),
        ("review", NoTranslationDraft),
        ("copy", NoPublishedTranslation),
        ("withdraw", NoPublishedTranslation),
    ],
)
def test_an_action_without_the_record_it_needs_is_refused(workflow, action, refusal):
    with pytest.raises(refusal):
        getattr(workflow, action)()


@pytest.mark.parametrize("action", ["save", "publish", "discard", "review"])
def test_a_change_made_from_an_older_draft_is_refused(workflow, action):
    workflow.save()
    seen = workflow.state()
    newer = workflow.save(replace(SPANISH, summary="Un pico muy alto."))

    with pytest.raises(TranslationChanged):
        if action == "review":
            workflow.review(TranslatedField.SUMMARY, seen=seen)
        elif action == "save":
            workflow.save(seen=seen)
        else:
            getattr(workflow, action)(seen=seen)

    assert workflow.state() == newer


def test_two_saves_in_the_same_instant_still_have_different_versions(arrange):
    workflow = arrange(FrozenClock())
    first = workflow.save()

    second = workflow.save(replace(SPANISH, summary="Un pico muy alto."))

    assert second.version != first.version
    with pytest.raises(TranslationChanged):
        workflow.publish(seen=first)


def test_a_second_creation_from_the_empty_state_does_not_overwrite_the_first(workflow):
    seen = workflow.state()
    first = workflow.save()

    with pytest.raises(TranslationChanged):
        workflow.save(replace(SPANISH, name="Otro"), seen=seen)

    assert workflow.state() == first


def test_a_withdrawal_confirmed_before_a_newer_publication_is_refused(workflow):
    seen = published(workflow)
    workflow.save(replace(SPANISH, summary="Un pico muy alto."))
    workflow.publish()

    with pytest.raises(TranslationChanged):
        workflow.withdraw(seen=seen, loss_confirmed=True)


def test_publishing_a_draft_after_an_unseen_withdrawal_is_refused(workflow):
    published(workflow)
    seen = workflow.copy()
    workflow.withdraw()

    with pytest.raises(TranslationChanged):
        workflow.publish(seen=seen)


@pytest.mark.parametrize("locale", ["en", "pt", "ES", "es-AR", ""])
def test_only_spanish_is_edited(workflow, locale):
    with pytest.raises(UnsupportedEditorialLocale):
        workflow.state(locale)


def test_an_unknown_mountain_is_refused(workflow):
    with pytest.raises(UnknownMountain):
        workflow.get.execute(uuid.uuid4(), "es")


class TestChangingSeveralMountains:
    def test_each_mountain_that_exists_is_changed_from_its_current_state(self, workflow):
        absent = uuid.uuid4()
        received = {}

        def change(states):
            received.update(states)

            return {MOUNTAIN_ID: saved_draft(states[MOUNTAIN_ID], SPANISH, START)}

        after = workflow.store.change_many("es", [MOUNTAIN_ID, absent], change)

        assert set(received) == {MOUNTAIN_ID}
        assert received[MOUNTAIN_ID].draft is None
        assert after[MOUNTAIN_ID].draft.text.name == "Pico Alto"
        assert workflow.state().draft == after[MOUNTAIN_ID].draft

    def test_a_mountain_the_change_leaves_out_is_not_written(self, workflow):
        after = workflow.store.change_many("es", [MOUNTAIN_ID], lambda states: {})

        assert after == {MOUNTAIN_ID: workflow.state()}
        assert workflow.state().draft is None

    def test_a_change_that_raises_writes_nothing(self, workflow):
        def change(states):
            raise TranslationChanged("es")

        with pytest.raises(TranslationChanged):
            workflow.store.change_many("es", [MOUNTAIN_ID], change)

        assert workflow.state().draft is None

    def test_the_published_translation_is_kept_when_only_the_draft_changes(self, workflow):
        published(workflow)
        before = workflow.state()

        workflow.store.change_many(
            "es",
            [MOUNTAIN_ID],
            lambda states: {
                MOUNTAIN_ID: saved_draft(
                    states[MOUNTAIN_ID], replace(SPANISH, name="Pico Nuevo"), START
                )
            },
        )

        assert workflow.state().published == before.published
        assert workflow.state().draft.text.name == "Pico Nuevo"
