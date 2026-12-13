"""The editorial changes of translations, as pure moves from one state to the next.

Nothing here records a text as reviewed against English its author was not shown: a writer states
the version and the English it was looking at, and a change from an older one is refused.
"""

from collections.abc import Collection, Mapping
from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translations import (
    REGION_ARTICLES,
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationState,
    MountainTranslationText,
    RegionTranslationState,
    SourceText,
    TranslatedField,
    TranslationVersion,
    TranslationViolation,
    TranslationViolationKind,
    draft_after_withdrawal,
    name_violations,
    publish,
    region_translations_after,
    text_rule_violations,
    working_copy,
)
from serendipeak.errors import ApplicationError, DomainError


@dataclass(frozen=True, slots=True)
class TranslationTexts:
    """The texts of a draft as an editor saves them: the whole of it, an absent text being None."""

    name: str | None = None
    summary: str | None = None
    description: str | None = None


class TranslationConflict(ApplicationError):
    """The change was made while looking at something that is no longer current."""

    def __init__(self, locale: str, what: str):
        super().__init__(f"the {what} of the {locale} translation changed meanwhile")
        self.locale = locale


class TranslationChanged(TranslationConflict):
    def __init__(self, locale: str):
        super().__init__(locale, "stored text")


class EnglishSourceChanged(TranslationConflict):
    def __init__(self, locale: str):
        super().__init__(locale, "English source")


class NoTranslationDraft(ApplicationError):
    def __init__(self, locale: str):
        super().__init__(f"there is no {locale} translation draft")
        self.locale = locale


class NoPublishedTranslation(ApplicationError):
    def __init__(self, locale: str):
        super().__init__(f"there is no published {locale} translation")
        self.locale = locale


class TranslationDraftExists(ApplicationError):
    def __init__(self, locale: str):
        super().__init__(f"there already is a {locale} translation draft")
        self.locale = locale


class NoRegionTranslation(ApplicationError):
    def __init__(self, locale: str):
        super().__init__(f"the region has no {locale} name")
        self.locale = locale


class WithdrawalLosesPublishedText(ApplicationError):
    """The draft differs from the published translation, whose text would be kept nowhere."""

    def __init__(self, locale: str):
        super().__init__(f"withdrawing the {locale} translation would lose its published text")
        self.locale = locale


class DiscardLosesOnlyCopy(ApplicationError):
    """The draft is the only copy of the translation, and discarding it deletes the text."""

    def __init__(self, locale: str):
        super().__init__(f"discarding the {locale} draft would delete the only copy of its text")
        self.locale = locale


class InvalidTranslation(DomainError):
    def __init__(self, violations: tuple[TranslationViolation, ...]):
        super().__init__(", ".join(f"{v.field.value} {v.kind.value}" for v in violations))
        self.violations = violations


class EmptyTranslationDraft(DomainError):
    def __init__(self):
        super().__init__("a translation draft must hold some text; discard it instead")


class TranslationNotReviewable(DomainError):
    """Only a field with both a translation and English can be reviewed."""

    def __init__(self, fields: tuple[TranslatedField, ...]):
        super().__init__(f"cannot review {', '.join(field.value for field in fields)}")
        self.fields = fields


class InvalidRegionTranslation(DomainError):
    def __init__(self, violations: tuple[str, ...]):
        super().__init__(", ".join(violations))
        self.violations = violations


ARTICLE_UNKNOWN = "article_unknown"


def require_version(state: MountainTranslationState, seen: TranslationVersion) -> None:
    if state.version != seen:
        raise TranslationChanged(state.locale)


def require_source(state: MountainTranslationState, seen_revision: str) -> None:
    if state.source.revision != seen_revision:
        raise EnglishSourceChanged(state.locale)


def saved_draft(
    state: MountainTranslationState, texts: TranslationTexts, now: datetime
) -> MountainTranslationState:
    """The state once texts are saved as the draft, creating it when there is none.

    A text written or changed here is recorded as reviewed against the English shown beside it. An
    unchanged one keeps whatever it was last reviewed against, so saving never approves it. The
    comparison is with the draft, or with the published translation the new draft starts from.

    Only what changes is judged, so an old text does not keep the others from being saved;
    publication judges all of them. Raises InvalidTranslation and EmptyTranslationDraft.
    """
    before = working_text(state)
    values: dict[str, str | None] = {}
    violations = []

    for field in TranslatedField:
        name = field.value
        text = getattr(texts, name)
        source = getattr(before, f"{name}_source")
        if text != getattr(before, name):
            english = getattr(state.source, name)
            source = None if text is None else english
            if text is not None:
                violation = _written_violation(field, text, english)
                if violation is not None:
                    violations.append(violation)
        values[name] = text
        values[f"{name}_source"] = source

    if violations:
        raise InvalidTranslation(tuple(violations))
    if all(values[field.value] is None for field in TranslatedField):
        raise EmptyTranslationDraft()

    return _with_draft_text(state, MountainTranslationText(**values), now)


def working_text(state: MountainTranslationState) -> MountainTranslationText:
    """The text a draft edit starts from: the draft's, or else the published translation's, which
    a new draft copies, or nothing."""
    started_from = state.draft or state.published

    return MountainTranslationText() if started_from is None else started_from.text


def imported_draft(
    state: MountainTranslationState,
    edits: Mapping[TranslatedField, str | None],
    seen: SourceText,
    now: datetime,
) -> MountainTranslationState:
    """The state once edits are saved into the draft, for texts written against English that was
    shown earlier rather than the English now stored.

    An edit maps a field to its new text, or to None to remove it; a field without an edit keeps
    its text and source. Each text written or changed is recorded as reviewed against seen, so it
    needs review as soon as the stored English differs, and a text equal to the stored one keeps
    its source, as when saving. Judged like saved_draft, which it is: a field written without
    English in seen is refused.

    Raises InvalidTranslation and EmptyTranslationDraft.
    """
    before = working_text(state)
    texts = TranslationTexts(
        **{
            field.value: edits[field] if field in edits else getattr(before, field.value)
            for field in TranslatedField
        }
    )
    saved = saved_draft(replace(state, source=seen), texts, now)

    return replace(saved, source=state.source)


def reviewed_draft(
    state: MountainTranslationState, fields: Collection[TranslatedField], now: datetime
) -> MountainTranslationState:
    """The state once the editor confirms that the draft's fields match the current English.

    Raises NoTranslationDraft and TranslationNotReviewable.
    """
    draft = _required_draft(state)
    unreviewable = tuple(
        field
        for field in TranslatedField
        if field in fields
        and (getattr(draft.text, field.value) is None or getattr(state.source, field.value) is None)
    )
    if unreviewable:
        raise TranslationNotReviewable(unreviewable)

    sources = {f"{field.value}_source": getattr(state.source, field.value) for field in fields}

    return _with_draft_text(state, replace(draft.text, **sources), now)


def with_working_copy(state: MountainTranslationState, now: datetime) -> MountainTranslationState:
    """Raises TranslationDraftExists and NoPublishedTranslation."""
    if state.draft is not None:
        raise TranslationDraftExists(state.locale)

    return replace(state, draft=working_copy(_required_published(state), now))


def with_draft_published(
    state: MountainTranslationState, now: datetime
) -> MountainTranslationState:
    """Raises NoTranslationDraft and TranslationNotPublishable."""
    draft = _required_draft(state)
    published = publish(
        draft,
        state.source,
        _later_than(state.version.published_at, now),
        published_summary=state.published_summary,
    )

    return replace(state, published=published, draft=None)


def with_draft_discarded(
    state: MountainTranslationState, *, loss_confirmed: bool
) -> MountainTranslationState:
    """Raises NoTranslationDraft, and DiscardLosesOnlyCopy unless confirmed when no published
    translation holds the text."""
    _required_draft(state)
    if state.discard_loses_only_copy and not loss_confirmed:
        raise DiscardLosesOnlyCopy(state.locale)

    return replace(state, draft=None)


def withdrawn(
    state: MountainTranslationState, now: datetime, *, loss_confirmed: bool
) -> MountainTranslationState:
    """Raises NoPublishedTranslation, and WithdrawalLosesPublishedText unless confirmed."""
    published = _required_published(state)
    if state.withdrawal_loses_published_text and not loss_confirmed:
        raise WithdrawalLosesPublishedText(state.locale)

    return replace(state, published=None, draft=draft_after_withdrawal(published, state.draft, now))


def require_region_revision(state: RegionTranslationState, seen: str) -> None:
    if state.revision != seen:
        raise TranslationChanged(state.locale)


def require_english_name(state: RegionTranslationState, seen: str) -> None:
    if state.english_name != seen:
        raise EnglishSourceChanged(state.locale)


def require_valid_region_translation(name: str, article: str | None) -> None:
    violations: list[str] = list(name_violations(name))
    if article is not None and article not in REGION_ARTICLES:
        violations.append(ARTICLE_UNKNOWN)
    if violations:
        raise InvalidRegionTranslation(tuple(violations))


def with_region_name(
    state: RegionTranslationState, name: str, article: str | None
) -> RegionTranslationState:
    """The state once the name and its article are saved.

    A new or changed name is recorded as reviewed against the English shown beside it; an
    unchanged one keeps its source, so setting only the article approves nothing. The article is
    exactly the one given: none is carried over to another name.
    """
    stored = () if state.translation is None else (state.translation,)
    names = LocalizedText(en=state.english_name, **{state.locale: name})
    (translation,) = region_translations_after(stored, names)

    return replace(state, translation=replace(translation, article=article))


def with_region_name_reviewed(state: RegionTranslationState) -> RegionTranslationState:
    """Raises NoRegionTranslation."""
    if state.translation is None:
        raise NoRegionTranslation(state.locale)

    reviewed = replace(state.translation, name_source=state.english_name)

    return replace(state, translation=reviewed)


def without_region_translation(state: RegionTranslationState) -> RegionTranslationState:
    """Raises NoRegionTranslation."""
    if state.translation is None:
        raise NoRegionTranslation(state.locale)

    return replace(state, translation=None)


def _written_violation(
    field: TranslatedField, text: str, english: str | None
) -> TranslationViolation | None:
    if english is None:
        return TranslationViolation(field, TranslationViolationKind.WITHOUT_ENGLISH)

    rules = text_rule_violations(field, text)
    if rules:
        return TranslationViolation(field, TranslationViolationKind.INVALID, rules)

    return None


def _with_draft_text(
    state: MountainTranslationState, text: MountainTranslationText, now: datetime
) -> MountainTranslationState:
    draft = state.draft
    if draft is None:
        created = MountainTranslationDraft(
            locale=state.locale, text=text, created_at=now, updated_at=now
        )

        return replace(state, draft=created)
    if draft.text == text:
        return state

    updated = replace(draft, text=text, updated_at=_later_than(draft.updated_at, now))

    return replace(state, draft=updated)


def _later_than(previous: datetime | None, now: datetime) -> datetime:
    # The timestamps are the optimistic versions, so a clock that stepped back or stood still
    # must not give two different texts the same one.
    if previous is None or now > previous:
        return now

    return previous + timedelta(microseconds=1)


def _required_draft(state: MountainTranslationState) -> MountainTranslationDraft:
    if state.draft is None:
        raise NoTranslationDraft(state.locale)

    return state.draft


def _required_published(state: MountainTranslationState) -> MountainTranslation:
    if state.published is None:
        raise NoPublishedTranslation(state.locale)

    return state.published
