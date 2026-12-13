"""How far the editorial translations of a locale reach, read from the translation records.

Everything here is judged from the relational records and the current English, never from the
per-language columns that mirror them. A mountain's state is which records it has (none, a draft,
a published translation, or both); whether stored text needs review is a separate condition that
can hold for the published text, the draft or both, so it never replaces the state.

A mountain's publication status (draft, published, unlisted) and the publication state of its
translation are different facts and are kept apart.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.regions import MountainRegion
from serendipeak.catalog.translations import (
    MountainTranslationState,
    MountainTranslationText,
    RegionTranslationState,
    SourceText,
    TranslatedField,
    TranslationViolation,
    TranslationViolationKind,
    publication_violations,
)


def text_needing_review(
    text: MountainTranslationText, source: SourceText
) -> tuple[TranslatedField, ...]:
    """The fields that hold Spanish text whose English changed since the text was reviewed, or
    that were never reviewed, in field order.

    A field without text is missing, not stale. A field whose English is gone is kept without a
    source to judge it by, so it is neither: the publication gate reports it.
    """
    return tuple(
        field
        for field in TranslatedField
        if getattr(text, field.value) is not None
        and getattr(source, field.value) is not None
        and getattr(text, f"{field.value}_source") != getattr(source, field.value)
    )


class MountainTranslationStatus(StrEnum):
    """Which records a mountain has in a locale. The four are exclusive and cover every mountain."""

    NOT_TRANSLATED = "not_translated"
    DRAFT_ONLY = "draft_only"
    PUBLISHED = "published"
    PUBLISHED_WITH_DRAFT = "published_with_draft"


class MountainTranslationFilter(StrEnum):
    """What a list can be narrowed to. The conditions overlap: a mountain published with a
    working draft is also Published, and may also need review."""

    NOT_TRANSLATED = "not_translated"
    DRAFT_ONLY = "draft_only"
    # Has a published translation, with or without a working draft.
    PUBLISHED = "published"
    PUBLISHED_WITH_DRAFT = "published_with_draft"
    # Stored text, published or in the draft, needs review.
    NEEDS_REVIEW = "needs_review"
    # Has a draft that passes the publication gate.
    READY = "ready"
    # Has a draft that fails the publication gate.
    BLOCKED = "blocked"


@dataclass(frozen=True, slots=True)
class MountainTranslationCoverage:
    """One mountain's translation state in one locale, with what follows from it."""

    slug: str
    mountain_status: MountainStatus
    state: MountainTranslationState

    @property
    def mountain_id(self) -> UUID:
        return self.state.mountain_id

    @property
    def status(self) -> MountainTranslationStatus:
        published = self.state.published is not None
        drafted = self.state.draft is not None
        if published:
            return (
                MountainTranslationStatus.PUBLISHED_WITH_DRAFT
                if drafted
                else MountainTranslationStatus.PUBLISHED
            )

        return (
            MountainTranslationStatus.DRAFT_ONLY
            if drafted
            else MountainTranslationStatus.NOT_TRANSLATED
        )

    @property
    def is_launch_mountain(self) -> bool:
        """Whether the mountain is in the public catalog launch coverage is measured against:
        published ones. Unlisted and draft mountains are not."""
        return self.mountain_status is MountainStatus.ACTIVE

    @property
    def published_fields_needing_review(self) -> tuple[TranslatedField, ...]:
        published = self.state.published

        return () if published is None else text_needing_review(published.text, self.state.source)

    @property
    def draft_fields_needing_review(self) -> tuple[TranslatedField, ...]:
        draft = self.state.draft

        return () if draft is None else text_needing_review(draft.text, self.state.source)

    @property
    def needs_review(self) -> bool:
        return bool(self.published_fields_needing_review or self.draft_fields_needing_review)

    @property
    def draft_violations(self) -> tuple[TranslationViolation, ...]:
        """What keeps the draft from being published; empty without a draft."""
        return self.state.draft_publication_violations

    @property
    def draft_ready(self) -> bool:
        return self.state.draft is not None and not self.draft_violations

    @property
    def draft_blocked(self) -> bool:
        return self.state.draft is not None and bool(self.draft_violations)

    @property
    def published_violations(self) -> tuple[TranslationViolation, ...]:
        """Why the published translation is not complete, valid and current; empty without one.

        A length over the summary limit does not count: it was accepted when it was published,
        and stays until an editor changes it, as for English.
        """
        published = self.state.published
        if published is None:
            return ()

        return publication_violations(
            published.text, self.state.source, published_summary=published.text.summary
        )

    @property
    def published_incompleteness(self) -> tuple[TranslationViolation, ...]:
        """The published violations that are not about review: text missing, kept without
        English, or breaking the rules."""
        return tuple(
            violation
            for violation in self.published_violations
            if violation.kind is not TranslationViolationKind.NEEDS_REVIEW
        )

    @property
    def published_current(self) -> bool:
        """A published translation that is complete, valid and reviewed against the English as
        it is now."""
        return self.state.published is not None and not self.published_violations

    def matches(self, wanted: MountainTranslationFilter) -> bool:
        match wanted:
            case MountainTranslationFilter.NOT_TRANSLATED:
                return self.status is MountainTranslationStatus.NOT_TRANSLATED
            case MountainTranslationFilter.DRAFT_ONLY:
                return self.status is MountainTranslationStatus.DRAFT_ONLY
            case MountainTranslationFilter.PUBLISHED:
                return self.state.published is not None
            case MountainTranslationFilter.PUBLISHED_WITH_DRAFT:
                return self.status is MountainTranslationStatus.PUBLISHED_WITH_DRAFT
            case MountainTranslationFilter.NEEDS_REVIEW:
                return self.needs_review
            case MountainTranslationFilter.READY:
                return self.draft_ready
            case MountainTranslationFilter.BLOCKED:
                return self.draft_blocked


def percentage(part: int, whole: int) -> float | None:
    """part as a percentage of whole, or None when there is nothing to measure against, so an
    empty catalog never reads as 0% or 100%."""
    if whole == 0:
        return None

    return 100 * part / whole


@dataclass(frozen=True, slots=True)
class MountainCoverageMetrics:
    """Counts over the mountains of one locale. The denominator of each is its group's total.

    Launch coverage: public_total counts the published mountains only (status active), the ones
    the public catalog serves and a launch is measured against. Unlisted and draft mountains are
    left out of it.

    Editorial work: total counts every mountain of any status. not_translated, draft_only,
    published and published_with_draft are exclusive and add up to total; with_drafts, ready,
    blocked and the review counts overlap them and each other, except that every draft is either
    ready or blocked.
    """

    public_total: int
    public_published: int
    public_published_current: int
    total: int
    not_translated: int
    draft_only: int
    published: int
    published_with_draft: int
    with_drafts: int
    drafts_ready: int
    drafts_blocked: int
    published_needing_review: int
    drafts_needing_review: int
    needing_review: int

    @property
    def public_not_published(self) -> int:
        return self.public_total - self.public_published

    @property
    def public_published_percent(self) -> float | None:
        return percentage(self.public_published, self.public_total)

    @property
    def public_current_percent(self) -> float | None:
        return percentage(self.public_published_current, self.public_total)


def mountain_metrics(coverages: Iterable[MountainTranslationCoverage]) -> MountainCoverageMetrics:
    items = tuple(coverages)
    public = [item for item in items if item.is_launch_mountain]
    by_status = {
        status: sum(1 for item in items if item.status is status)
        for status in MountainTranslationStatus
    }

    return MountainCoverageMetrics(
        public_total=len(public),
        public_published=sum(1 for item in public if item.state.published is not None),
        public_published_current=sum(1 for item in public if item.published_current),
        total=len(items),
        not_translated=by_status[MountainTranslationStatus.NOT_TRANSLATED],
        draft_only=by_status[MountainTranslationStatus.DRAFT_ONLY],
        published=by_status[MountainTranslationStatus.PUBLISHED],
        published_with_draft=by_status[MountainTranslationStatus.PUBLISHED_WITH_DRAFT],
        with_drafts=sum(1 for item in items if item.state.draft is not None),
        drafts_ready=sum(1 for item in items if item.draft_ready),
        drafts_blocked=sum(1 for item in items if item.draft_blocked),
        published_needing_review=sum(1 for item in items if item.published_fields_needing_review),
        drafts_needing_review=sum(1 for item in items if item.draft_fields_needing_review),
        needing_review=sum(1 for item in items if item.needs_review),
    )


class RegionTranslationFilter(StrEnum):
    """What the region list can be narrowed to. A region that has a name can also need review."""

    NOT_TRANSLATED = "not_translated"
    # Has a name, whether or not it needs review.
    TRANSLATED = "translated"
    NEEDS_REVIEW = "needs_review"


@dataclass(frozen=True, slots=True)
class RegionTranslationCoverage:
    """One region's name in one locale. A region has no draft and no publication: a stored name
    is what a reader of the locale gets. A missing article is a valid name, not a gap."""

    slug: str
    parent_id: UUID | None
    # Mountains whose own region this is, and that are published; the ones below it do not count.
    public_mountains: int
    state: RegionTranslationState

    @property
    def region_id(self) -> UUID:
        return self.state.region_id

    @property
    def translated(self) -> bool:
        return self.state.translation is not None

    @property
    def needs_review(self) -> bool:
        return self.state.needs_review

    def matches(self, wanted: RegionTranslationFilter) -> bool:
        match wanted:
            case RegionTranslationFilter.NOT_TRANSLATED:
                return not self.translated
            case RegionTranslationFilter.TRANSLATED:
                return self.translated
            case RegionTranslationFilter.NEEDS_REVIEW:
                return self.needs_review


def required_region_ids(regions: Iterable[RegionTranslationCoverage]) -> frozenset[UUID]:
    """The regions the public catalog needs named: those of a published mountain, and every
    ancestor of one, because a path is shown with the regions above its own.

    A parent outside the read ends the climb, and a cycle, which the database never holds, is
    walked once.
    """
    by_id = {region.region_id: region for region in regions}
    needed: set[UUID] = set()
    for region in by_id.values():
        if region.public_mountains == 0:
            continue
        current: UUID | None = region.region_id
        while current is not None and current in by_id and current not in needed:
            needed.add(current)
            current = by_id[current].parent_id

    return frozenset(needed)


@dataclass(frozen=True, slots=True)
class RegionCoverageMetrics:
    """Counts over the regions of one locale.

    The full catalog is every region, used or not. The required set is the regions of published
    mountains and their ancestors, which is what a public launch needs named; the rest are
    taxonomy no published mountain shows. Within each group, missing and translated are exclusive
    and add up to the total, and needing_review is a subset of translated.
    """

    total: int
    translated: int
    needing_review: int
    required_total: int
    required_translated: int
    required_needing_review: int

    @property
    def missing(self) -> int:
        return self.total - self.translated

    @property
    def required_missing(self) -> int:
        return self.required_total - self.required_translated

    @property
    def required_translated_percent(self) -> float | None:
        return percentage(self.required_translated, self.required_total)


def region_metrics(regions: Iterable[RegionTranslationCoverage]) -> RegionCoverageMetrics:
    items = tuple(regions)
    required = required_region_ids(items)
    needed = [region for region in items if region.region_id in required]

    return RegionCoverageMetrics(
        total=len(items),
        translated=sum(1 for region in items if region.translated),
        needing_review=sum(1 for region in items if region.needs_review),
        required_total=len(needed),
        required_translated=sum(1 for region in needed if region.translated),
        required_needing_review=sum(1 for region in needed if region.needs_review),
    )


def region_ids_matching(
    regions: Iterable[RegionTranslationCoverage], wanted: RegionTranslationFilter
) -> frozenset[UUID]:
    return frozenset(region.region_id for region in regions if region.matches(wanted))


@dataclass(frozen=True, slots=True)
class SiblingNameCollision:
    """Sibling regions a locale serves under the same name, ignoring case."""

    name: str
    # Slugs, in order.
    regions: tuple[str, ...]


def served_name_collisions(
    regions: Iterable[MountainRegion],
    names: Mapping[UUID, str],
    *,
    falls_back_to_english: bool,
) -> tuple[SiblingNameCollision, ...]:
    """The sibling regions served under one name in a locale, the way the write path refuses.

    names holds each region's stored name in the locale. In an editorial locale a region without
    one is served under its English name; in any other locale nothing falls back, so such a
    region serves nothing and cannot collide. Roots have no siblings and are exempt. A group made
    only of English names is a different defect and is left out: a collision is reported when a
    stored name takes part in it.
    """
    groups: dict[tuple[UUID, str], list[tuple[str, bool]]] = {}
    for region in regions:
        if region.parent_id is None:
            continue
        stored = names.get(region.id)
        served = (
            stored if stored is not None else (region.name.en if falls_back_to_english else None)
        )
        if served is None:
            continue
        groups.setdefault((region.parent_id, served.lower()), []).append(
            (region.slug, stored is not None)
        )

    return tuple(
        sorted(
            (
                SiblingNameCollision(name=name, regions=tuple(sorted(slug for slug, _ in members)))
                for (_, name), members in groups.items()
                if len(members) > 1 and any(stored for _, stored in members)
            ),
            key=lambda collision: (collision.name, collision.regions),
        )
    )
