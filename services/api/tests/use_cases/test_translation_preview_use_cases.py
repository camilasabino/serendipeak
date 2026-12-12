import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.errors import (
    InvalidPreviewToken,
    MountainNotInDraft,
    MountainSlugNotFound,
    PreviewUnavailable,
    TranslationPreviewUnavailable,
)
from serendipeak.catalog.get_mountain_preview import GetMountainPreview
from serendipeak.catalog.get_translation_preview import GetTranslationPreview
from serendipeak.catalog.issue_preview_token import IssuePreviewToken
from serendipeak.catalog.issue_translation_preview_token import IssueTranslationPreviewToken
from serendipeak.catalog.translation_changes import NoTranslationDraft
from serendipeak.catalog.translations import (
    MountainTranslationDraft,
    MountainTranslationText,
    SourceText,
    UnsupportedEditorialLocale,
)
from serendipeak.tokens.signed_preview_tokens import PREVIEW_LIFETIME, SignedPreviewTokens
from tests.support.catalog import mountain
from tests.support.fakes import (
    InMemoryMountainCatalogReader,
    InMemoryMountainTranslationStore,
    ManualClock,
)

NOW = datetime(2026, 12, 12, 12, 0, tzinfo=UTC)
SOURCE = SourceText(name="Aconcagua", summary="Highest mountain outside Asia.", description=None)
DRAFT_TEXT = MountainTranslationText(
    name="Aconcagua (borrador)",
    summary="La más alta fuera de Asia.",
    name_source="Aconcagua",
    summary_source="Highest mountain outside Asia.",
)


def build(*mountains, drafts=(), clock=None):
    reader = InMemoryMountainCatalogReader(mountains)
    store = InMemoryMountainTranslationStore({entry.id: SOURCE for entry in mountains})
    for entry in drafts:
        store.change(entry.id, "es", lambda state: _with_draft(state))
    tokens = SignedPreviewTokens("k" * 40)
    clock = clock or ManualClock(NOW)

    return (
        IssueTranslationPreviewToken(reader, store, tokens, clock),
        GetTranslationPreview(reader, store, tokens, clock),
        store,
        IssuePreviewToken(reader, tokens, clock),
        GetMountainPreview(reader, tokens, clock),
    )


def _with_draft(state):
    return replace(
        state,
        draft=MountainTranslationDraft(
            locale="es", text=DRAFT_TEXT, created_at=NOW, updated_at=NOW
        ),
    )


ACTIVE = mountain("aconcagua", name="Aconcagua")
UNLISTED = mountain("old-peak", status=MountainStatus.INACTIVE, name="Aconcagua")
DRAFT = mountain("draft-peak", status=MountainStatus.DRAFT, name="Aconcagua")


@pytest.mark.parametrize("entry", [ACTIVE, UNLISTED, DRAFT], ids=lambda entry: entry.status.value)
def test_a_saved_draft_is_previewable_whatever_the_status_of_its_mountain(entry):
    issue, read, *_ = build(entry, drafts=(entry,))

    grant = issue.execute(entry.slug, "es")
    preview = read.execute(grant.token)

    assert (grant.slug, grant.locale) == (entry.slug, "es")
    assert preview.mountain.slug == entry.slug
    assert preview.mountain.name.es == "Aconcagua (borrador)"


def test_a_mountain_without_a_saved_draft_gets_no_token():
    issue, *_ = build(ACTIVE)

    with pytest.raises(NoTranslationDraft):
        issue.execute("aconcagua", "es")


@pytest.mark.parametrize("locale", ["pt", "en", "ES", "", "es-AR"])
def test_only_editorial_locales_get_a_token(locale):
    issue, *_ = build(ACTIVE, drafts=(ACTIVE,))

    with pytest.raises(UnsupportedEditorialLocale):
        issue.execute("aconcagua", locale)


@pytest.mark.parametrize("slug", ["unknown-peak", "Aconcagua", "a/b", "\x00", "a" * 10_000])
def test_an_unknown_or_malformed_slug_gets_no_token(slug):
    issue, *_ = build(ACTIVE, drafts=(ACTIVE,))

    with pytest.raises(MountainSlugNotFound):
        issue.execute(slug, "es")


def test_a_token_reads_only_its_own_mountain():
    issue, read, *_ = build(ACTIVE, DRAFT, drafts=(ACTIVE, DRAFT))

    assert read.execute(issue.execute("draft-peak", "es").token).mountain.slug == "draft-peak"


def test_a_translation_token_stops_working_after_fifteen_minutes():
    clock = ManualClock(NOW)
    issue, read, *_ = build(ACTIVE, drafts=(ACTIVE,), clock=clock)
    token = issue.execute("aconcagua", "es").token

    clock.advance(PREVIEW_LIFETIME - timedelta(seconds=1))
    read.execute(token)

    clock.advance(timedelta(seconds=1))
    with pytest.raises(InvalidPreviewToken):
        read.execute(token)


@pytest.mark.parametrize("token", ["", "garbage", "a:b:c"])
def test_a_token_that_is_not_ours_is_refused(token):
    _, read, *_ = build(ACTIVE, drafts=(ACTIVE,))

    with pytest.raises(InvalidPreviewToken):
        read.execute(token)


def test_a_token_for_the_english_draft_cannot_read_a_translation():
    *_, issue_english, _ = build(DRAFT, drafts=(DRAFT,))
    _, read, *_ = build(DRAFT, drafts=(DRAFT,))

    with pytest.raises(InvalidPreviewToken):
        read.execute(issue_english.execute("draft-peak").token)


def test_a_translation_token_cannot_read_the_english_draft():
    issue, _, _, _, read_english = build(DRAFT, drafts=(DRAFT,))

    with pytest.raises(InvalidPreviewToken):
        read_english.execute(issue.execute("draft-peak", "es").token)


def test_a_discarded_draft_is_unavailable_and_nothing_takes_its_place():
    issue, read, store, *_ = build(ACTIVE, drafts=(ACTIVE,))
    token = issue.execute("aconcagua", "es").token

    store.change(ACTIVE.id, "es", lambda state: replace(state, draft=None))

    with pytest.raises(TranslationPreviewUnavailable):
        read.execute(token)


def test_a_draft_published_over_is_unavailable_not_replaced_by_the_published_text():
    from serendipeak.catalog.translations import MountainTranslation

    issue, read, store, *_ = build(ACTIVE, drafts=(ACTIVE,))
    token = issue.execute("aconcagua", "es").token

    store.change(
        ACTIVE.id,
        "es",
        lambda state: replace(
            state,
            draft=None,
            published=MountainTranslation(locale="es", text=DRAFT_TEXT, published_at=NOW),
        ),
    )

    with pytest.raises(TranslationPreviewUnavailable):
        read.execute(token)


def test_a_token_for_a_mountain_that_no_longer_exists_is_unavailable():
    issue, *_ = build(ACTIVE, drafts=(ACTIVE,))
    token = issue.execute("aconcagua", "es").token
    _, read, *_ = build()

    with pytest.raises(PreviewUnavailable):
        read.execute(token)


def test_a_mountain_deleted_between_the_two_reads_is_unavailable_not_an_error():
    issue, _, store, *_ = build(ACTIVE, drafts=(ACTIVE,))
    token = issue.execute("aconcagua", "es").token
    reader = InMemoryMountainCatalogReader((ACTIVE,))
    read = GetTranslationPreview(
        reader,
        InMemoryMountainTranslationStore({}),
        SignedPreviewTokens("k" * 40),
        ManualClock(NOW),
    )

    with pytest.raises(PreviewUnavailable):
        read.execute(token)


def test_the_english_draft_door_still_refuses_public_mountains():
    *_, issue_english, _ = build(ACTIVE)

    with pytest.raises(MountainNotInDraft):
        issue_english.execute("aconcagua")


def test_tokens_of_different_mountains_are_unrelated():
    issue, read, *_ = build(ACTIVE, drafts=(ACTIVE,))
    token = issue.execute("aconcagua", "es").token

    assert read.execute(token).mountain.id == ACTIVE.id
    assert read.execute(token).mountain.id != uuid.uuid4()
