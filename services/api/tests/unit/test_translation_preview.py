from datetime import UTC, datetime

import pytest

from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translation_preview import translation_preview
from serendipeak.catalog.translations import (
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationState,
    MountainTranslationText,
    SourceText,
    TranslatedField,
)
from tests.support.catalog import mountain

NOW = datetime(2026, 12, 12, 12, 0, tzinfo=UTC)
NAME, SUMMARY, DESCRIPTION = (
    TranslatedField.NAME,
    TranslatedField.SUMMARY,
    TranslatedField.DESCRIPTION,
)
SOURCE = SourceText(name="Tall Peak", summary="A tall peak.", description="A tall peak, told.")
PEAK = mountain(
    "tall-peak",
    name=LocalizedText(en="Tall Peak", es="Pico Publicado"),
    summary=LocalizedText(en="A tall peak.", es="Un pico publicado."),
)


def state(text, source=SOURCE, published=None):
    return MountainTranslationState(
        mountain_id=PEAK.id,
        locale="es",
        source=source,
        published=published,
        draft=MountainTranslationDraft(locale="es", text=text, created_at=NOW, updated_at=NOW),
    )


COMPLETE = MountainTranslationText(
    name="Pico Alto",
    summary="Un pico alto.",
    description="Un pico alto, contado.",
    name_source="Tall Peak",
    summary_source="A tall peak.",
    description_source="A tall peak, told.",
)


def test_a_complete_current_draft_is_every_text_of_the_page():
    preview = translation_preview(PEAK, state(COMPLETE))

    assert preview.mountain.name == LocalizedText(en="Tall Peak", es="Pico Alto")
    assert preview.mountain.summary == LocalizedText(en="A tall peak.", es="Un pico alto.")
    assert preview.mountain.description == LocalizedText(
        en="A tall peak, told.", es="Un pico alto, contado."
    )
    assert preview.in_english == preview.needing_review == preview.without_english == ()
    assert preview.translated == (NAME, SUMMARY, DESCRIPTION)


def test_the_draft_never_borrows_the_published_translation_it_lacks():
    published = MountainTranslation(
        locale="es",
        text=MountainTranslationText(
            name="Pico Publicado",
            summary="Un pico publicado.",
            name_source="Tall Peak",
            summary_source="A tall peak.",
        ),
        published_at=NOW,
    )
    draft = MountainTranslationText(name="Pico Borrador", name_source="Tall Peak")

    preview = translation_preview(PEAK, state(draft, published=published))

    assert preview.mountain.name.es == "Pico Borrador"
    assert preview.mountain.summary == LocalizedText(en="A tall peak.")
    assert preview.mountain.description == LocalizedText(en="A tall peak, told.")
    assert preview.in_english == (SUMMARY, DESCRIPTION)


def test_a_draft_without_a_name_shows_the_english_name_and_says_so():
    draft = MountainTranslationText(summary="Un pico alto.", summary_source="A tall peak.")

    preview = translation_preview(PEAK, state(draft))

    assert preview.mountain.name == LocalizedText(en="Tall Peak")
    assert NAME in preview.in_english
    assert preview.translated == (SUMMARY,)


def test_english_gained_after_the_draft_is_shown_in_english():
    draft = MountainTranslationText(name="Pico Alto", name_source="Tall Peak")

    preview = translation_preview(PEAK, state(draft))

    assert preview.in_english == (SUMMARY, DESCRIPTION)


def test_english_removed_after_the_draft_hides_its_text_without_deleting_it():
    source = SourceText(name="Tall Peak", summary=None, description="A tall peak, told.")

    preview = translation_preview(PEAK, state(COMPLETE, source=source))

    assert preview.mountain.summary is None
    assert preview.without_english == (SUMMARY,)
    assert SUMMARY not in preview.translated


def test_text_written_against_older_english_is_shown_and_flagged():
    source = SourceText(
        name="Tall Peak", summary="A very tall peak.", description="A tall peak, told."
    )

    preview = translation_preview(PEAK, state(COMPLETE, source=source))

    assert preview.mountain.summary == LocalizedText(en="A very tall peak.", es="Un pico alto.")
    assert preview.needing_review == (SUMMARY,)
    assert preview.in_english == ()


def test_a_field_missing_from_the_draft_is_not_also_reported_as_needing_review():
    draft = MountainTranslationText(name="Pico Alto", name_source="Older Name")

    preview = translation_preview(PEAK, state(draft))

    assert preview.needing_review == (NAME,)
    assert SUMMARY not in preview.needing_review


def test_the_overlay_leaves_the_mountain_it_was_given_untouched():
    before = PEAK

    translation_preview(PEAK, state(COMPLETE))

    assert PEAK == before
    assert PEAK.name.es == "Pico Publicado"


def test_the_english_is_the_one_read_with_the_draft():
    source = SourceText(name="Tall Peak Renamed", summary="A tall peak.", description=None)

    preview = translation_preview(PEAK, state(COMPLETE, source=source))

    assert preview.mountain.name.en == "Tall Peak Renamed"


def test_a_mountain_with_no_draft_cannot_be_previewed():
    without = MountainTranslationState(
        mountain_id=PEAK.id, locale="es", source=SOURCE, published=None, draft=None
    )

    with pytest.raises(ValueError):
        translation_preview(PEAK, without)
