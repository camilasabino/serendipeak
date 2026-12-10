"""Editorial translations of mountains and regions.

English is the source language and stays on the mountain and the region themselves. A translation
is one record per entity and locale, so a further language is a new locale, not new columns.

A mountain may hold, per locale, a published translation and a working draft, independently: the
draft is where edits go, and the published translation changes only when a draft is published
over it. Which of the two exist is the whole publication state; there is no status field.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum

from serendipeak.catalog.localization import LocalizedText
from serendipeak.errors import DomainError

# Portuguese is stored but never offered: it keeps texts written before translations had their
# own records. The database checks the same list.
TRANSLATION_LOCALES = ("es", "pt")


class TranslatedField(StrEnum):
    NAME = "name"
    SUMMARY = "summary"
    DESCRIPTION = "description"


@dataclass(frozen=True, slots=True)
class MountainTranslationText:
    """The texts of a mountain in one locale and, for each, the English it was last reviewed
    against. A source is None when the field was never reviewed."""

    name: str | None = None
    summary: str | None = None
    description: str | None = None
    name_source: str | None = None
    summary_source: str | None = None
    description_source: str | None = None


@dataclass(frozen=True, slots=True)
class SourceText:
    """The current English text of a mountain, which its translations are judged against."""

    name: str
    summary: str | None
    description: str | None


@dataclass(frozen=True, slots=True)
class MountainTranslation:
    """The published translation of a mountain in one locale.

    It always has a name, and every text it holds was reviewed: a field has a source exactly when
    it has text. It is public only while the mountain is public too. A source that no longer
    equals the English makes the field need review; it never withdraws the translation.
    """

    locale: str
    text: MountainTranslationText
    published_at: datetime

    def __post_init__(self):
        gaps = _published_shape_gaps(self.text)
        if gaps:
            raise ValueError(f"a published translation cannot lack {', '.join(gaps)}")


@dataclass(frozen=True, slots=True)
class MountainTranslationDraft:
    """The private working copy of a mountain's translation in one locale.

    It may lack any text, a name included, as legacy texts did; it is never empty, since a missing
    draft is the absence of one.
    """

    locale: str
    text: MountainTranslationText
    created_at: datetime
    updated_at: datetime

    def __post_init__(self):
        if all(getattr(self.text, field.value) is None for field in TranslatedField):
            raise ValueError("a translation draft must hold some text")


# The definite articles a Spanish region name can take ("los Andes", "el Himalaya"); the database
# checks the same list.
REGION_ARTICLES = ("el", "la", "los", "las")


@dataclass(frozen=True, slots=True)
class MountainRegionTranslation:
    """The name of a region in one locale. Region names have no publication state of their own.

    The article is the one the name takes inside a sentence, lowercase; None when it takes none.
    It belongs to this name, so it is kept apart from it: lists, sorting and headings use the bare
    name, and only a sentence that places the name after a preposition uses the article.
    """

    locale: str
    name: str
    name_source: str | None
    article: str | None = None

    def __post_init__(self):
        if self.article is not None and self.article not in REGION_ARTICLES:
            raise ValueError(f"{self.article!r} is not one of {', '.join(REGION_ARTICLES)}")


class TranslationViolationKind(StrEnum):
    MISSING = "missing"
    WITHOUT_ENGLISH = "without_english"
    NEEDS_REVIEW = "needs_review"


@dataclass(frozen=True, slots=True)
class TranslationViolation:
    field: TranslatedField
    kind: TranslationViolationKind


class TranslationNotPublishable(DomainError):
    def __init__(self, locale: str, violations: tuple[TranslationViolation, ...]):
        self.locale = locale
        self.violations = violations
        described = ", ".join(f"{v.field.value} {v.kind.value}" for v in violations)
        super().__init__(f"the {locale} translation cannot be published: {described}")


def _published_shape_gaps(text: MountainTranslationText) -> list[str]:
    gaps = [] if text.name is not None else ["a name"]
    for field in TranslatedField:
        has_text = getattr(text, field.value) is not None
        has_source = getattr(text, f"{field.value}_source") is not None
        if has_text != has_source:
            gaps.append(f"the {field.value} source" if has_text else f"the {field.value}")

    return gaps


def fields_needing_review(
    text: MountainTranslationText, source: SourceText
) -> tuple[TranslatedField, ...]:
    """The fields whose English changed since they were last reviewed, in field order. A field
    never reviewed has no source and needs review unless the English has no such text either."""
    return tuple(
        field
        for field in TranslatedField
        if getattr(text, f"{field.value}_source") != getattr(source, field.value)
    )


def publication_violations(
    text: MountainTranslationText, source: SourceText
) -> tuple[TranslationViolation, ...]:
    """What keeps text from being published over source, the English stored when it is judged.

    Each field must be present exactly when the English has it, and reviewed against the English
    as it is now: a source recorded against older English means the editor never saw this one.
    """
    violations = []
    for field in TranslatedField:
        english = getattr(source, field.value)
        translated = getattr(text, field.value)
        if english is not None and translated is None:
            kind = TranslationViolationKind.MISSING
        elif english is None and translated is not None:
            kind = TranslationViolationKind.WITHOUT_ENGLISH
        elif getattr(text, f"{field.value}_source") != english:
            kind = TranslationViolationKind.NEEDS_REVIEW
        else:
            continue
        violations.append(TranslationViolation(field, kind))

    return tuple(violations)


def publish(
    draft: MountainTranslationDraft, source: SourceText, now: datetime
) -> MountainTranslation:
    """The translation that replaces any published one of the draft's locale, after which the
    draft is removed. It keeps the draft's texts and sources as they are.

    Raises TranslationNotPublishable.
    """
    violations = publication_violations(draft.text, source)
    if violations:
        raise TranslationNotPublishable(draft.locale, violations)

    return MountainTranslation(locale=draft.locale, text=draft.text, published_at=now)


def working_copy(published: MountainTranslation, now: datetime) -> MountainTranslationDraft:
    """A draft to edit a published translation in: its texts and the English they were reviewed
    against, so only what the editor then changes needs review again."""
    return MountainTranslationDraft(
        locale=published.locale, text=published.text, created_at=now, updated_at=now
    )


def draft_after_withdrawal(
    published: MountainTranslation, draft: MountainTranslationDraft | None, now: datetime
) -> MountainTranslationDraft:
    """The draft a locale keeps once its published translation is withdrawn.

    A working draft already there is newer work and is kept as it is: the withdrawn text is then
    dropped, never written over the draft. Without one, the withdrawn text becomes the draft, so
    a withdrawal alone never loses the only copy of a text.
    """
    return draft if draft is not None else working_copy(published, now)


def mirrored_texts(
    translations: Iterable[MountainTranslation], drafts: Iterable[MountainTranslationDraft]
) -> dict[str, MountainTranslationText]:
    """The text the per-language columns hold for each locale that has one.

    The published translation when there is one, so editing a working draft never changes what
    the columns say; otherwise the draft, which is where legacy texts live.
    """
    texts = {draft.locale: draft.text for draft in drafts}
    texts.update((translation.locale, translation.text) for translation in translations)

    return texts


def mirrored_field(
    english: str | None, texts: Mapping[str, MountainTranslationText], field: TranslatedField
) -> LocalizedText | None:
    """One field in the shape of the per-language columns: the English and the mirrored text of
    each column language. None without English."""
    if english is None:
        return None
    by_locale = {locale: getattr(text, field.value) for locale, text in texts.items()}

    return LocalizedText(en=english, es=by_locale.get("es"), pt=by_locale.get("pt"))


def region_name_needs_review(translation: MountainRegionTranslation, english_name: str) -> bool:
    return translation.name_source != english_name


def region_translations_after(
    current: Iterable[MountainRegionTranslation], name: LocalizedText
) -> tuple[MountainRegionTranslation, ...]:
    """The translations a region holds once its names are saved as name, in locale order.

    A name written or changed with the English beside it is recorded as reviewed against that
    English. An unchanged name keeps its source and article, so changing only the English leaves it
    needing review. A changed name loses its article, which may not fit the new name. An absent
    name removes the translation.
    """
    stored = {translation.locale: translation for translation in current}
    after = []
    for locale in TRANSLATION_LOCALES:
        text = getattr(name, locale)
        if text is None:
            continue
        kept = stored.get(locale)
        if kept is not None and kept.name == text:
            after.append(kept)
        else:
            after.append(MountainRegionTranslation(locale=locale, name=text, name_source=name.en))

    return tuple(after)


def region_name_text(
    english: str, translations: Iterable[MountainRegionTranslation]
) -> LocalizedText:
    """The region's names in the shape of its per-language columns."""
    names = {translation.locale: translation.name for translation in translations}

    return LocalizedText(en=english, es=names.get("es"), pt=names.get("pt"))
