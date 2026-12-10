import datetime
from dataclasses import replace

import pytest

from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translations import (
    MountainRegionTranslation,
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationText,
    SourceText,
    TranslatedField,
    TranslationNotPublishable,
    TranslationViolation,
    TranslationViolationKind,
    draft_after_withdrawal,
    fields_needing_review,
    mirrored_field,
    mirrored_texts,
    publication_violations,
    publish,
    region_name_needs_review,
    region_translations_after,
    working_copy,
)
from tests.support.catalog import published_translation, translation_draft

SOURCE = SourceText(name="Mount Cook", summary="A summit.", description=None)
NOW = datetime.datetime(2026, 12, 10, 12, 0, tzinfo=datetime.UTC)
REVIEWED = MountainTranslationText(
    name="Monte Cook",
    summary="Una cumbre.",
    name_source="Mount Cook",
    summary_source="A summit.",
)


def violation(field, kind):
    return TranslationViolation(field, kind)


def draft_of(text):
    return MountainTranslationDraft(locale="es", text=text, created_at=NOW, updated_at=NOW)


def test_a_translation_reviewed_against_the_current_english_needs_no_review():
    assert fields_needing_review(REVIEWED, SOURCE) == ()


def test_a_field_whose_english_changed_needs_review_and_the_others_do_not():
    changed = replace(SOURCE, summary="A higher summit.")

    assert fields_needing_review(REVIEWED, changed) == (TranslatedField.SUMMARY,)


def test_a_field_never_reviewed_needs_review_unless_the_english_has_no_such_text():
    legacy = MountainTranslationText(name="Monte Cook", summary="Una cumbre.")

    assert fields_needing_review(legacy, SOURCE) == (
        TranslatedField.NAME,
        TranslatedField.SUMMARY,
    )


def test_english_text_added_or_removed_after_the_review_needs_review():
    assert fields_needing_review(REVIEWED, replace(SOURCE, description="A paragraph.")) == (
        TranslatedField.DESCRIPTION,
    )
    assert fields_needing_review(REVIEWED, replace(SOURCE, summary=None)) == (
        TranslatedField.SUMMARY,
    )


@pytest.mark.parametrize(
    "text",
    [
        replace(REVIEWED, name=None),
        replace(REVIEWED, name_source=None),
        replace(REVIEWED, summary_source=None),
        replace(REVIEWED, description_source="A paragraph."),
    ],
)
def test_a_published_translation_needs_a_name_and_a_source_exactly_for_each_text(text):
    with pytest.raises(ValueError, match="a published translation cannot lack"):
        MountainTranslation(locale="es", text=text, published_at=NOW)


def test_a_draft_may_lack_a_name_and_every_source_but_not_every_text():
    draft = draft_of(MountainTranslationText(summary="Una cumbre."))

    assert draft.text.name is None
    with pytest.raises(ValueError, match="must hold some text"):
        draft_of(MountainTranslationText())


def test_a_draft_reviewed_against_the_current_english_publishes_with_its_texts_and_sources():
    published = publish(draft_of(REVIEWED), SOURCE, NOW)

    assert published == MountainTranslation(locale="es", text=REVIEWED, published_at=NOW)


def test_publication_requires_each_text_exactly_when_the_english_has_it():
    text = MountainTranslationText(
        name="Monte Cook",
        description="Un párrafo.",
        name_source="Mount Cook",
        description_source="A paragraph.",
    )

    assert publication_violations(text, SOURCE) == (
        violation(TranslatedField.SUMMARY, TranslationViolationKind.MISSING),
        violation(TranslatedField.DESCRIPTION, TranslationViolationKind.WITHOUT_ENGLISH),
    )
    assert publication_violations(replace(REVIEWED, name=None), SOURCE) == (
        violation(TranslatedField.NAME, TranslationViolationKind.MISSING),
    )


def test_a_text_reviewed_against_older_english_cannot_be_published():
    english_changed = replace(SOURCE, summary="A higher summit.")

    with pytest.raises(TranslationNotPublishable) as refused:
        publish(draft_of(REVIEWED), english_changed, NOW)

    assert refused.value.locale == "es"
    assert refused.value.violations == (
        violation(TranslatedField.SUMMARY, TranslationViolationKind.NEEDS_REVIEW),
    )


def test_a_legacy_draft_never_reviewed_cannot_be_published_as_it_is():
    legacy = translation_draft(name="Monte Cook", summary="Una cumbre.")

    assert publication_violations(legacy.text, SOURCE) == (
        violation(TranslatedField.NAME, TranslationViolationKind.NEEDS_REVIEW),
        violation(TranslatedField.SUMMARY, TranslationViolationKind.NEEDS_REVIEW),
    )


def test_a_published_translation_whose_english_changed_needs_review_and_stays_a_valid_one():
    published = MountainTranslation(locale="es", text=REVIEWED, published_at=NOW)

    assert fields_needing_review(published.text, replace(SOURCE, name="Aoraki")) == (
        TranslatedField.NAME,
    )
    assert published.text == REVIEWED


def test_a_working_copy_starts_from_the_published_texts_and_their_sources():
    published = MountainTranslation(locale="es", text=REVIEWED, published_at=NOW)
    later = NOW + datetime.timedelta(days=1)

    draft = working_copy(published, later)

    assert draft == MountainTranslationDraft(
        locale="es", text=REVIEWED, created_at=later, updated_at=later
    )
    assert fields_needing_review(draft.text, SOURCE) == ()


def test_withdrawal_keeps_a_working_draft_as_it_is():
    published = MountainTranslation(locale="es", text=REVIEWED, published_at=NOW)
    draft = translation_draft(name="Monte Cook, en revisión")

    assert draft_after_withdrawal(published, draft, NOW) is draft


def test_withdrawal_without_a_draft_keeps_the_withdrawn_text_as_one():
    published = MountainTranslation(locale="es", text=REVIEWED, published_at=NOW)

    kept = draft_after_withdrawal(published, None, NOW)

    assert (kept.locale, kept.text, kept.created_at, kept.updated_at) == ("es", REVIEWED, NOW, NOW)


def test_the_columns_mirror_the_published_translation_never_the_draft_beside_it():
    published = published_translation("es", name="Monte Cook", name_source="Mount Cook")
    drafts = (
        translation_draft("es", name="Monte Cook (editado)"),
        translation_draft("pt", name=None, summary="Um cume."),
    )

    mirrored = mirrored_texts((published,), drafts)

    assert mirrored == {"es": published.text, "pt": drafts[1].text}
    assert mirrored_field("Mount Cook", mirrored, TranslatedField.NAME) == LocalizedText(
        en="Mount Cook", es="Monte Cook", pt=None
    )
    assert mirrored_field("A summit.", mirrored, TranslatedField.SUMMARY) == LocalizedText(
        en="A summit.", es=None, pt="Um cume."
    )
    assert mirrored_field(None, mirrored, TranslatedField.DESCRIPTION) is None


def test_a_draft_alone_is_mirrored_so_legacy_texts_stay_in_the_columns():
    draft = translation_draft("es", name="Monte Cook")

    assert mirrored_texts((), (draft,)) == {"es": draft.text}


def test_a_region_name_needs_review_when_its_english_differs_from_its_source():
    translation = MountainRegionTranslation(locale="es", name="Alpes", name_source="Alps")

    assert not region_name_needs_review(translation, "Alps")
    assert region_name_needs_review(translation, "The Alps")
    assert region_name_needs_review(replace(translation, name_source=None), "Alps")


def test_names_written_with_the_english_beside_them_are_reviewed_against_it():
    after = region_translations_after((), LocalizedText(en="Alps", es="Alpes", pt="Alpes"))

    assert after == (
        MountainRegionTranslation(locale="es", name="Alpes", name_source="Alps"),
        MountainRegionTranslation(locale="pt", name="Alpes", name_source="Alps"),
    )


def test_an_unchanged_name_keeps_its_source_so_an_english_rename_leaves_it_needing_review():
    stored = (MountainRegionTranslation(locale="es", name="Alpes", name_source="Alps"),)

    [kept] = region_translations_after(stored, LocalizedText(en="European Alps", es="Alpes"))

    assert kept == stored[0]
    assert region_name_needs_review(kept, "European Alps")


def test_a_changed_name_takes_the_english_it_was_written_against():
    stored = (MountainRegionTranslation(locale="es", name="Alpes", name_source=None),)

    after = region_translations_after(stored, LocalizedText(en="Alps", es="Los Alpes"))

    assert after == (MountainRegionTranslation(locale="es", name="Los Alpes", name_source="Alps"),)


def test_an_absent_name_removes_its_translation():
    stored = (
        MountainRegionTranslation(locale="es", name="Alpes", name_source="Alps"),
        MountainRegionTranslation(locale="pt", name="Alpes", name_source=None),
    )

    assert region_translations_after(stored, LocalizedText(en="Alps", pt="Alpes")) == stored[1:]


def test_an_unchanged_name_keeps_its_article_and_a_changed_one_loses_it():
    stored = (
        MountainRegionTranslation(locale="es", name="Alpes", name_source="Alps", article="los"),
    )

    [kept] = region_translations_after(stored, LocalizedText(en="European Alps", es="Alpes"))
    [renamed] = region_translations_after(stored, LocalizedText(en="Alps", es="Macizo Alpino"))

    assert kept.article == "los"
    assert renamed.article is None


@pytest.mark.parametrize("article", ["El", "lo", "", "los "])
def test_a_region_article_is_one_of_the_spanish_definite_articles(article):
    with pytest.raises(ValueError, match="is not one of"):
        MountainRegionTranslation(locale="es", name="Andes", name_source=None, article=article)
