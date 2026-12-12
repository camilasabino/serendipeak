import datetime

import pytest

from serendipeak.catalog.translations import (
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationState,
    MountainTranslationText,
    SourceText,
    TranslatedField,
    TranslationVersion,
)
from serendipeak.studio import translation_tokens as tokens
from tests.support.translations import START

SOURCE = SourceText(name="Tall Peak", summary="A tall peak.", description=None)


def state(draft=None, published=None):
    return MountainTranslationState(
        mountain_id=__import__("uuid").uuid4(),
        locale="es",
        source=SOURCE,
        draft=draft,
        published=published,
    )


def draft_at(moment):
    return MountainTranslationDraft(
        locale="es",
        text=MountainTranslationText(name="Pico"),
        created_at=moment,
        updated_at=moment,
    )


def test_a_version_written_into_a_form_reads_back_the_same():
    moment = START + datetime.timedelta(microseconds=7)
    published = MountainTranslation(
        locale="es",
        text=MountainTranslationText(name="Pico", name_source="Tall Peak"),
        published_at=START,
    )
    current = state(draft=draft_at(moment), published=published)

    assert tokens.read_version(tokens.version_tokens(current)) == current.version


def test_no_record_is_an_empty_token_and_reads_back_as_none():
    written = tokens.version_tokens(state())

    assert written == {"seen_draft_updated_at": "", "seen_published_at": ""}
    assert tokens.read_version(written) == TranslationVersion()


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"seen_draft_updated_at": ""},
        {"seen_draft_updated_at": "", "seen_published_at": "yesterday"},
        {"seen_draft_updated_at": "2026-12-11T12:00:00", "seen_published_at": ""},
        {"seen_draft_updated_at": "", "seen_published_at": "2026-13-45T99:00:00+00:00"},
    ],
)
def test_a_missing_naive_or_unreadable_token_is_malformed(data):
    with pytest.raises(tokens.MalformedTokens):
        tokens.read_version(data)


def test_the_source_token_must_be_present_but_may_be_any_text():
    assert tokens.read_source({"seen_source": "abc"}) == "abc"
    assert tokens.read_source({"seen_source": ""}) == ""
    with pytest.raises(tokens.MalformedTokens):
        tokens.read_source({})


def test_a_page_drawn_again_vouches_only_for_the_version_the_request_named():
    older = TranslationVersion(draft_updated_at=START)
    current = state(draft=draft_at(START + datetime.timedelta(minutes=5)))

    written = tokens.text_tokens(current, older)

    assert tokens.read_version(written) == older
    assert written["seen_source"] == SOURCE.revision


def test_the_digests_name_the_fields_whose_english_changed_and_nothing_else():
    written = tokens.text_tokens(state())
    changed = SourceText(name="Tall Peak", summary="A very tall peak.", description="New.")

    assert tokens.changed_english_fields(written, SOURCE) == ()
    assert tokens.changed_english_fields(written, changed) == (
        TranslatedField.SUMMARY,
        TranslatedField.DESCRIPTION,
    )
    assert tokens.changed_english_fields({}, changed) == ()
