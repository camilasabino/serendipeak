"""The Spanish translation coverage shown on the mountain and region lists: the filters and what
each means, the compact indicators of a row, and the catalog-wide summaries."""

from dataclasses import dataclass
from urllib.parse import urlencode

from serendipeak.catalog.list_mountain_regions import MountainRegionTree
from serendipeak.catalog.list_mountains import MountainList
from serendipeak.catalog.translation_coverage import (
    MountainCoverageMetrics,
    MountainTranslationCoverage,
    MountainTranslationFilter,
    MountainTranslationStatus,
    RegionCoverageMetrics,
    RegionTranslationCoverage,
    RegionTranslationFilter,
)
from serendipeak.studio import representations
from serendipeak.studio import translation_representations as translations
from serendipeak.studio.translation_representations import Indicator


@dataclass(frozen=True, slots=True)
class FilterOption:
    key: str
    label: str
    meaning: str


MOUNTAIN_FILTERS: dict[MountainTranslationFilter, FilterOption] = {
    MountainTranslationFilter.NOT_TRANSLATED: FilterOption(
        "not-translated", "Not translated", "No published translation and no draft."
    ),
    MountainTranslationFilter.DRAFT_ONLY: FilterOption(
        "draft-only", "Draft only", "A private draft and nothing published."
    ),
    MountainTranslationFilter.PUBLISHED: FilterOption(
        "published",
        "Published",
        "Has a published translation, whether or not it also has a working draft.",
    ),
    MountainTranslationFilter.PUBLISHED_WITH_DRAFT: FilterOption(
        "published-with-draft",
        "Published, with draft",
        "Has a published translation and a working draft beside it.",
    ),
    MountainTranslationFilter.NEEDS_REVIEW: FilterOption(
        "needs-review",
        "Needs review",
        "Published or draft text whose English changed after it was reviewed, or that was "
        "never reviewed.",
    ),
    MountainTranslationFilter.READY: FilterOption(
        "ready", "Ready to publish", "Has a draft that passes the publication checks."
    ),
    MountainTranslationFilter.BLOCKED: FilterOption(
        "blocked", "Draft blocked", "Has a draft that cannot be published yet."
    ),
}
MOUNTAIN_FILTER_BY_KEY = {option.key: wanted for wanted, option in MOUNTAIN_FILTERS.items()}

REGION_FILTERS: dict[RegionTranslationFilter, FilterOption] = {
    RegionTranslationFilter.NOT_TRANSLATED: FilterOption(
        "not-translated", "No Spanish name", "The region has no Spanish name yet."
    ),
    RegionTranslationFilter.TRANSLATED: FilterOption(
        "translated", "Has a Spanish name", "Has a Spanish name, whether or not it needs review."
    ),
    RegionTranslationFilter.NEEDS_REVIEW: FilterOption(
        "needs-review", "Needs review", "The English name changed after the Spanish was reviewed."
    ),
}
REGION_FILTER_BY_KEY = {option.key: wanted for wanted, option in REGION_FILTERS.items()}

NEEDS_REVIEW = Indicator("review", "Needs review")


def mountain_query(
    *, search: str, status_key: str, translation: MountainTranslationFilter | None
) -> str:
    pairs = {}
    if search:
        pairs["q"] = search
    if status_key:
        pairs["status"] = status_key
    if translation is not None:
        pairs["translation"] = MOUNTAIN_FILTERS[translation].key

    return urlencode(pairs)


def mountain_translation_chips(
    listing: MountainList,
    selected: MountainTranslationFilter | None,
    *,
    search: str,
    status_key: str,
) -> list[dict]:
    options = [(None, "All translations", "", listing.translation_total)] + [
        (wanted, option.label, option.meaning, listing.translation_counts[wanted])
        for wanted, option in MOUNTAIN_FILTERS.items()
    ]

    return [
        {
            "label": label,
            "meaning": meaning,
            "count": count,
            "current": wanted is selected,
            "query": mountain_query(search=search, status_key=status_key, translation=wanted),
        }
        for wanted, label, meaning, count in options
    ]


def mountain_rows(listing: MountainList, media_base_url: str) -> list[dict]:
    """The list rows of the mountains, each with its translation indicators."""
    rows = representations.list_rows(listing, media_base_url)
    for row, entry in zip(rows, listing.entries, strict=True):
        row["translation"] = mountain_translation_cell(entry.translation)

    return rows


STATE_KEYS = {
    MountainTranslationStatus.NOT_TRANSLATED: "untranslated",
    MountainTranslationStatus.DRAFT_ONLY: "draft",
    MountainTranslationStatus.PUBLISHED: "published",
    MountainTranslationStatus.PUBLISHED_WITH_DRAFT: "published",
}


def _row_badges(item: MountainTranslationCoverage) -> list[Indicator]:
    """The state, worded as the filters are, and apart from it which stored text needs review."""
    state = Indicator(STATE_KEYS[item.status], translations.state_label(item.state))
    reviews = [badge for badge in translations.badges(item.state) if badge.key == "review"]

    return [state, *reviews]


def mountain_translation_cell(item: MountainTranslationCoverage | None) -> dict | None:
    if item is None:
        return None
    blockers = item.draft_violations

    return {
        "slug": item.slug,
        "badges": _row_badges(item),
        "ready": item.draft_ready,
        "blockers": len(blockers),
        "needs_review": item.needs_review,
    }


def mountain_coverage_summary(metrics: MountainCoverageMetrics) -> dict:
    return {
        "metrics": metrics,
        "published_percent": _percent(metrics.public_published_percent),
        "current_percent": _percent(metrics.public_current_percent),
    }


def _percent(value: float | None) -> str:
    return "–" if value is None else f"{value:.0f}%"


def region_query(*, search: str, translation: RegionTranslationFilter | None) -> str:
    pairs = {}
    if search:
        pairs["q"] = search
    if translation is not None:
        pairs["translation"] = REGION_FILTERS[translation].key

    return urlencode(pairs)


def region_translation_chips(
    tree: MountainRegionTree, selected: RegionTranslationFilter | None, *, search: str
) -> list[dict]:
    options = [(None, "All regions", "", tree.translation_total)] + [
        (wanted, option.label, option.meaning, tree.translation_counts[wanted])
        for wanted, option in REGION_FILTERS.items()
    ]

    return [
        {
            "label": label,
            "meaning": meaning,
            "count": count,
            "current": wanted is selected,
            "query": region_query(search=search, translation=wanted),
        }
        for wanted, label, meaning, count in options
    ]


NOT_NAMED = Indicator("untranslated", "No Spanish name")
NAMED = Indicator("reviewed", "Spanish name")


def region_indicators(item: RegionTranslationCoverage | None) -> list[Indicator]:
    if item is None:
        return []
    if not item.translated:
        return [NOT_NAMED]

    return [NAMED, *([NEEDS_REVIEW] if item.needs_review else [])]


def region_coverage_summary(metrics: RegionCoverageMetrics) -> dict:
    return {"metrics": metrics, "required_percent": _percent(metrics.required_translated_percent)}
