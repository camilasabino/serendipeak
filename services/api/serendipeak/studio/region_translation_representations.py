from dataclasses import dataclass

from serendipeak.catalog.region_directory import RegionDirectory, RegionSummary
from serendipeak.catalog.translations import REGION_ARTICLES, RegionTranslationState
from serendipeak.studio.region_translation_usage import usage_examples


@dataclass(frozen=True, slots=True)
class Review:
    """The review state of a saved Spanish name, which is independent of the name existing."""

    key: str
    label: str
    explanation: str


UNTRANSLATED = Review(
    "untranslated",
    "Not translated",
    "Readers of Spanish get the English name.",
)
REVIEWED = Review(
    "reviewed",
    "Up to date",
    "It was recorded against the English name that is current. "
    "It does not mean a person approved the quality.",
)
NEEDS_REVIEW = Review(
    "review",
    "Needs review",
    "The English name changed after this name was reviewed. Readers of Spanish still get it "
    "until it is changed or removed.",
)
NEVER_REVIEWED = Review(
    "review",
    "Needs review",
    "This name was never reviewed against the English name. Readers of Spanish still get it "
    "until it is changed or removed.",
)


def review_of(state: RegionTranslationState) -> Review:
    stored = state.translation
    if stored is None:
        return UNTRANSLATED
    if not state.needs_review:
        return REVIEWED

    return NEVER_REVIEWED if stored.name_source is None else NEEDS_REVIEW


def conflict(form) -> dict:
    """What the editor wrote when the saved translation had moved on, to show and not to submit."""
    return {
        "name": form.data.get("name", ""),
        "article": form.data.get("article") or None,
    }


def _usage(state: RegionTranslationState, form, conflict_data) -> tuple[str, ...] | None:
    if conflict_data is not None:
        return None
    if form is not None and form.is_bound:
        name = form.data.get("name", "").strip()
        article = form.data.get("article") or None
        if article not in REGION_ARTICLES:
            # A forged value is refused by the form; the examples just do not use it.
            article = None
    elif state.translation is not None:
        name, article = state.translation.name, state.translation.article
    else:
        return None

    return usage_examples(name, article) if name else None


def page_context(
    directory: RegionDirectory,
    summary: RegionSummary,
    state: RegionTranslationState,
    *,
    can_write: bool,
    form=None,
    conflict: dict | None = None,
    english_changed_from: str | None = None,
    error=None,
) -> dict:
    review = review_of(state)
    stored = state.translation
    # Where the review moved from: shown only when it differs from the English now, in a block
    # of its own beside it.
    reviewed_against = None if stored is None else stored.name_source
    differs = stored is not None and state.needs_review

    return {
        "region": summary.region,
        "summary": summary,
        "ancestors": directory.ancestors(summary.id),
        "state": state,
        "translation": stored,
        "review": review,
        "can_write": can_write,
        "form": form,
        "conflict": conflict,
        "english_changed_from": english_changed_from,
        "shows_english_blocks": differs,
        "reviewed_against": reviewed_against,
        "usage": _usage(state, form, conflict),
        "saved_usage": (None if stored is None else usage_examples(stored.name, stored.article)),
    }


def removal_context(
    directory: RegionDirectory,
    summary: RegionSummary,
    state: RegionTranslationState,
    refusal: str | None,
) -> dict:
    return {
        "region": summary.region,
        "summary": summary,
        "ancestors": directory.ancestors(summary.id),
        "state": state,
        "translation": state.translation,
        "refusal": refusal,
    }
