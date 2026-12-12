from dataclasses import dataclass

from django.urls import reverse

from serendipeak.catalog.description import DESCRIPTION_MAX_WORDS, word_count
from serendipeak.catalog.entities import Mountain, MountainStatus
from serendipeak.catalog.summary import SUMMARY_MAX_LENGTH
from serendipeak.catalog.translations import (
    MountainTranslationState,
    MountainTranslationText,
    TranslatedField,
    TranslationViolationKind,
)
from serendipeak.studio import representations as mountain_representations
from serendipeak.studio import translation_messages as messages
from serendipeak.studio import translation_tokens as tokens
from serendipeak.studio.translation_forms import offered_fields

LOCALE = "es"


@dataclass(frozen=True, slots=True)
class Indicator:
    """A state shown as text, with a key the stylesheet colors and an explanation."""

    key: str
    label: str
    explanation: str = ""


NOT_TRANSLATED = Indicator("untranslated", "Not translated", "There is no Spanish translation yet.")
DRAFT = Indicator("draft", "Draft", "A private draft: nothing is published.")
WORKING_DRAFT = Indicator("draft", "Working draft", "A private copy that edits go to.")
PUBLISHED = Indicator("published", "Published")

TEXT_MISSING = Indicator(
    "untranslated", "Not translated", "The English has it and the Spanish does not yet."
)
TEXT_REVIEWED = Indicator("reviewed", "Reviewed", "Reviewed against the English that is current.")
TEXT_CHANGED = Indicator(
    "review",
    "Needs review",
    "The English changed after this text was reviewed. Check it against the current English.",
)
TEXT_NEVER_REVIEWED = Indicator(
    "review", "Needs review", "This text was never reviewed against the English."
)
TEXT_NO_ENGLISH = Indicator(
    "untranslated", "No English text", "The English has none, so there is nothing to translate."
)
TEXT_RETAINED = Indicator(
    "review",
    "Kept without English",
    "The English no longer has this text. The Spanish is kept, but a translation cannot be "
    "published with it: clear it, or restore the English.",
)

LABELS = messages.FIELD_LABELS


def field_indicator(
    state: MountainTranslationState, text: MountainTranslationText, field: TranslatedField
) -> Indicator:
    english = getattr(state.source, field.value)
    translated = getattr(text, field.value)
    reviewed_against = getattr(text, f"{field.value}_source")
    if translated is None:
        return TEXT_NO_ENGLISH if english is None else TEXT_MISSING
    if english is None:
        return TEXT_RETAINED
    if reviewed_against is None:
        return TEXT_NEVER_REVIEWED

    return TEXT_REVIEWED if reviewed_against == english else TEXT_CHANGED


def _needing_review(
    state: MountainTranslationState, text: MountainTranslationText | None
) -> tuple[TranslatedField, ...]:
    if text is None:
        return ()

    return tuple(
        field
        for field in TranslatedField
        if field_indicator(state, text, field).key == "review"
        and field_indicator(state, text, field) is not TEXT_RETAINED
    )


def state_label(state: MountainTranslationState) -> str:
    if state.published is not None and state.draft is not None:
        return "Published, with a working draft"
    if state.published is not None:
        return "Published"
    if state.draft is not None:
        return "Draft only"

    return NOT_TRANSLATED.label


def badges(state: MountainTranslationState) -> list[Indicator]:
    """The translation state and, apart from it, which stored text needs review."""
    if state.published is not None:
        shown = [PUBLISHED] + ([WORKING_DRAFT] if state.draft is not None else [])
    else:
        shown = [NOT_TRANSLATED if state.draft is None else DRAFT]
    if _needing_review(state, None if state.published is None else state.published.text):
        shown.append(Indicator("review", "Published text needs review"))
    if _needing_review(state, None if state.draft is None else state.draft.text):
        shown.append(Indicator("review", "Draft needs review"))

    return shown


def reach(state: MountainTranslationState, status: MountainStatus) -> str:
    """Who gets the published text, which depends on the mountain and is its own fact: it says
    what the localized API does and nothing about any website."""
    published = state.published is not None
    if status is MountainStatus.DRAFT:
        if published:
            return (
                "Nobody gets it yet: the mountain is a draft. The localized API serves this "
                "translation once the mountain is published."
            )

        return "Nothing is served: the mountain is a draft."
    unlisted = status is MountainStatus.INACTIVE
    if not published:
        return "A request for Spanish gets the English text, because nothing is published."
    if unlisted:
        return (
            "A request for Spanish at this mountain's own address gets this translation. The "
            "mountain is unlisted, so the index and the mountain of the day do not include it."
        )

    return "A request for Spanish (locale=es) gets this translation."


def blocker_reasons(violations, text: MountainTranslationText | None) -> list[str]:
    """Why a draft cannot be published, in the words of each violation the use case reports."""
    reasons = []
    for violation in violations:
        label = LABELS[violation.field]
        match violation.kind:
            case TranslationViolationKind.MISSING:
                reasons.append(f"{label}: the English has one and the Spanish does not.")
            case TranslationViolationKind.WITHOUT_ENGLISH:
                reasons.append(
                    f"{label}: the English no longer has one. Clear the Spanish text, which is "
                    "kept until you do, or restore the English."
                )
            case TranslationViolationKind.NEEDS_REVIEW:
                reasons.append(
                    f"{label}: not reviewed against the English now. Compare it with the English "
                    "and mark it as reviewed."
                )
            case TranslationViolationKind.INVALID:
                written = getattr(text, violation.field.value) or ""
                rules = " ".join(
                    messages.rule_message(violation.field, rule, written)
                    for rule in violation.rules
                )
                reasons.append(f"{label}: {rules}")

    return reasons


@dataclass(frozen=True, slots=True)
class FieldView:
    field: TranslatedField
    label: str
    english: str | None
    saved: str | None
    bound: object | None
    indicator: Indicator
    reviewed_against: str | None
    compares: bool
    english_changed: bool
    is_description: bool
    is_summary: bool
    english_length: int | None
    english_words: int | None


def _field_view(
    state: MountainTranslationState,
    text: MountainTranslationText | None,
    field: TranslatedField,
    *,
    form,
    changed: tuple[TranslatedField, ...],
) -> FieldView:
    shown = MountainTranslationText() if text is None else text
    english = getattr(state.source, field.value)
    indicator = field_indicator(state, shown, field)
    reviewed_against = getattr(shown, f"{field.value}_source")
    saved = getattr(shown, field.value)

    return FieldView(
        field=field,
        label=LABELS[field],
        english=english,
        saved=saved,
        bound=form[field.value] if form is not None and field.value in form.fields else None,
        indicator=indicator,
        reviewed_against=reviewed_against,
        compares=indicator in (TEXT_CHANGED, TEXT_NEVER_REVIEWED)
        or (indicator is TEXT_RETAINED and reviewed_against is not None),
        english_changed=field in changed,
        is_description=field is TranslatedField.DESCRIPTION,
        is_summary=field is TranslatedField.SUMMARY,
        english_length=None if english is None else len(english),
        english_words=None if english is None else word_count(english),
    )


def _fields(state, text, *, form, changed, offered_only) -> list[FieldView]:
    shown = offered_fields(state) if offered_only else tuple(TranslatedField)

    return [
        _field_view(state, text, field, form=form, changed=changed)
        for field in TranslatedField
        if field in shown
    ]


def _urls(slug: str) -> dict[str, str]:
    return {
        name: reverse(f"studio:mountain_translation{suffix}", args=[slug])
        for name, suffix in (
            ("page", ""),
            ("edit", "_edit"),
            ("copy", "_copy"),
            ("review", "_review"),
            ("publish", "_publish"),
            ("discard", "_discard"),
            ("withdraw", "_withdraw"),
            ("preview", "_preview"),
        )
    }


def panel_context(state: MountainTranslationState, mountain: Mountain) -> dict:
    """The Translations panel of the mountain page, read from the translation records alone."""
    return {
        "state_label": state_label(state),
        "badges": badges(state),
        "has_draft": state.draft is not None,
        "has_published": state.published is not None,
        "draft_saved_at": None if state.draft is None else state.draft.updated_at,
        "published_at": None if state.published is None else state.published.published_at,
        "reach": reach(state, mountain.status),
        "url": reverse("studio:mountain_translation", args=[mountain.slug]),
    }


def page_context(
    mountain: Mountain,
    state: MountainTranslationState,
    *,
    can_write: bool,
    form=None,
    conflict: dict | None = None,
    changed: tuple[TranslatedField, ...] = (),
    english_changed: bool = False,
    seen_version=None,
    review_selected: tuple[str, ...] = (),
) -> dict:
    """The translation page. Without a form it reads the stored records; with one it edits the
    working draft. A conflict shows what the editor wrote beside what is stored, and offers no
    form."""
    draft, published = state.draft, state.published
    editing = form is not None
    # The draft is what edits go to; a published translation is read-only, whose copy is edited.
    primary = draft if draft is not None else published
    primary_text = None if primary is None else primary.text
    viewing = None if primary is None else ("draft" if draft is not None else "published")
    reasons = blocker_reasons(
        state.draft_publication_violations, None if draft is None else draft.text
    )
    reviewable = [
        view
        for view in _fields(state, primary_text, form=None, changed=(), offered_only=False)
        if draft is not None and view.saved is not None and view.english is not None
    ]

    return {
        "mountain": mountain,
        "state": state,
        "can_write": can_write,
        "urls": _urls(mountain.slug),
        "mountain_status": mountain_representations.status_presentation(mountain.status),
        "state_label": state_label(state),
        "badges": badges(state),
        "reach": reach(state, mountain.status),
        "changed_labels": ", ".join(LABELS[field].lower() for field in changed),
        "draft_saved_at": None if draft is None else draft.updated_at,
        "published_at": None if published is None else published.published_at,
        "viewing": viewing,
        "editing": editing,
        "form": form,
        "conflict": None if conflict is None else _conflict_context(state, conflict),
        "english_changed": english_changed,
        "fields": _fields(
            state,
            primary_text,
            form=form,
            changed=changed,
            offered_only=editing,
        ),
        "published_fields": (
            _fields(state, published.text, form=None, changed=(), offered_only=False)
            if draft is not None and published is not None
            else []
        ),
        "tokens": tokens.version_tokens(state),
        "text_tokens": tokens.text_tokens(state, seen_version),
        "ready": draft is not None and not reasons,
        "reasons": reasons,
        "can_edit": can_write and (draft is not None or published is None),
        "can_start_copy": can_write and published is not None and draft is None,
        "can_review": can_write and draft is not None and bool(reviewable),
        "review_fields": reviewable,
        "review_selected": review_selected,
        "can_publish": can_write and draft is not None,
        "can_discard": can_write and draft is not None,
        "can_withdraw": can_write and published is not None,
        "max_summary_length": SUMMARY_MAX_LENGTH,
        "max_description_words": DESCRIPTION_MAX_WORDS,
    }


def _conflict_context(state: MountainTranslationState, submitted: dict) -> dict:
    return {
        "submitted": [(LABELS[field], submitted[field.value]) for field in TranslatedField],
        "draft": (
            None
            if state.draft is None
            else [
                (LABELS[field], getattr(state.draft.text, field.value)) for field in TranslatedField
            ]
        ),
        "published": (
            None
            if state.published is None
            else [
                (LABELS[field], getattr(state.published.text, field.value))
                for field in TranslatedField
            ]
        ),
    }


def discard_context(mountain: Mountain, state: MountainTranslationState, form) -> dict:
    return {
        "mountain": mountain,
        "state": state,
        "urls": _urls(mountain.slug),
        "form": form,
        "tokens": tokens.version_tokens(state),
        "loses_only_copy": state.discard_loses_only_copy,
        "draft": _texts(state.draft),
        "published": _texts(state.published),
    }


def withdraw_context(mountain: Mountain, state: MountainTranslationState, form) -> dict:
    return {
        "mountain": mountain,
        "state": state,
        "urls": _urls(mountain.slug),
        "form": form,
        "tokens": tokens.version_tokens(state),
        "loses_text": state.withdrawal_loses_published_text,
        "has_draft": state.draft is not None,
        "draft": _texts(state.draft),
        "published": _texts(state.published),
        "reach": reach(state, mountain.status),
    }


def _texts(record) -> list[tuple[str, str | None]] | None:
    if record is None:
        return None

    return [(LABELS[field], getattr(record.text, field.value)) for field in TranslatedField]
