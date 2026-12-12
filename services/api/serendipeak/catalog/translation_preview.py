"""What an editor sees when previewing the saved draft of a translation.

The preview is the mountain as its public page would show it if the draft were the published
translation, built from the draft alone: never from the published translation, which the editor is
not reviewing, and never by writing anything. A field the draft lacks shows the English, as a public
page does, and is reported so the page can say so rather than pass English off as the draft.
"""

from dataclasses import dataclass, replace

from serendipeak.catalog.entities import Mountain
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translations import (
    MountainTranslationState,
    TranslatedField,
    fields_needing_review,
)


@dataclass(frozen=True, slots=True)
class TranslationPreview:
    locale: str
    mountain: Mountain
    # Shown in English because the draft has no text for them.
    in_english: tuple[TranslatedField, ...]
    # Shown from the draft, but written against English that has since changed.
    needing_review: tuple[TranslatedField, ...]
    # Held by the draft but not shown: the English no longer has the text.
    without_english: tuple[TranslatedField, ...]

    @property
    def translated(self) -> tuple[TranslatedField, ...]:
        """The fields shown from the draft, which exist in English and in the draft."""
        absent = {*self.in_english, *self.without_english}
        shown = [
            field
            for field in TranslatedField
            if field not in absent and _english_of(self.mountain, field) is not None
        ]

        return tuple(shown)


def _english_of(mountain: Mountain, field: TranslatedField) -> str | None:
    text = getattr(mountain, field.value)

    return None if text is None else text.en


def translation_preview(mountain: Mountain, state: MountainTranslationState) -> TranslationPreview:
    """The mountain with the texts of the draft in state laid over its English.

    The English is the state's, read at the same instant as the draft, so what is shown and what
    is judged stale agree. Raises ValueError without a draft: there is nothing to preview.
    """
    draft = state.draft
    if draft is None:
        raise ValueError("there is no draft to preview")

    source = state.source
    texts: dict[TranslatedField, LocalizedText | None] = {}
    in_english, without_english = [], []
    for field in TranslatedField:
        english = getattr(source, field.value)
        translated = getattr(draft.text, field.value)
        if english is None:
            texts[field] = None
            if translated is not None:
                without_english.append(field)
        elif translated is None:
            texts[field] = LocalizedText(en=english)
            in_english.append(field)
        else:
            texts[field] = LocalizedText(en=english, **{state.locale: translated})

    shown = {*TranslatedField} - {*in_english} - {*without_english}
    outdated = tuple(
        field
        for field in fields_needing_review(draft.text, source)
        if field in shown and getattr(source, field.value) is not None
    )

    return TranslationPreview(
        locale=state.locale,
        mountain=replace(
            mountain,
            name=texts[TranslatedField.NAME],
            summary=texts[TranslatedField.SUMMARY],
            description=texts[TranslatedField.DESCRIPTION],
        ),
        in_english=tuple(in_english),
        needing_review=outdated,
        without_english=tuple(without_english),
    )
