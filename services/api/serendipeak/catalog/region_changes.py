import re
from dataclasses import dataclass, replace
from enum import StrEnum
from uuid import UUID

from serendipeak.catalog.entities import WIKIDATA_ID_PATTERN
from serendipeak.catalog.slug import is_valid_slug
from serendipeak.errors import ApplicationError, DomainError

_WIKIDATA_ID = re.compile(WIKIDATA_ID_PATTERN)


class MountainRegionViolation(StrEnum):
    SLUG_INVALID = "slug_invalid"
    NAME_EN_BLANK = "name_en_blank"
    WIKIDATA_ID_INVALID = "wikidata_id_invalid"


@dataclass(frozen=True, slots=True)
class NewMountainRegion:
    """What an editor supplies to create a region. The slug is chosen here and never changes;
    a missing parent makes a root. Only the canonical English name is written: translated names
    are saved afterwards, one locale at a time, through the translation operations."""

    slug: str
    english_name: str
    parent_id: UUID | None = None
    wikidata_id: str | None = None


@dataclass(frozen=True, slots=True)
class MountainRegionUpdate:
    """The editable state of a region: its English name and its Wikidata item. The id, the slug
    and the parent are not part of it, so an update cannot name them, and translations are not
    part of it either: no update can create, change or delete one."""

    english_name: str
    wikidata_id: str | None = None


class InvalidMountainRegion(DomainError):
    def __init__(self, violations: tuple[MountainRegionViolation, ...]):
        super().__init__(", ".join(violations))
        self.violations = violations


class RegionSlugTaken(ApplicationError):
    def __init__(self, slug: str):
        super().__init__(f"the region slug {slug!r} is already in use")
        self.slug = slug


class RegionNameTaken(ApplicationError):
    """A sibling already has the name. Without a locale it is the English name; with one, the name
    is the one the region would be served under in that locale, which a sibling already has,
    as its translation or, when it has none, as its English name (holder_is_fallback)."""

    def __init__(
        self,
        parent_id: UUID,
        name: str,
        *,
        locale: str | None = None,
        holder_id: UUID | None = None,
        holder_is_fallback: bool = False,
    ):
        where = "" if locale is None else f" in {locale}"
        super().__init__(f"region {parent_id} already has a child named {name!r}{where}")
        self.parent_id = parent_id
        self.name = name
        self.locale = locale
        self.holder_id = holder_id
        self.holder_is_fallback = holder_is_fallback


class RegionWikidataTaken(ApplicationError):
    def __init__(self, wikidata_id: str):
        super().__init__(f"another region already has the Wikidata item {wikidata_id}")
        self.wikidata_id = wikidata_id


class RegionWouldDescendFromItself(DomainError):
    def __init__(self, region_id: UUID, parent_id: UUID):
        super().__init__(f"region {region_id} cannot be placed under {parent_id}, inside itself")
        self.region_id = region_id
        self.parent_id = parent_id


class RegionInUse(ApplicationError):
    def __init__(self, region_id: UUID, child_count: int, mountain_count: int):
        super().__init__(
            f"region {region_id} has {child_count} child regions and {mountain_count} mountains"
        )
        self.region_id = region_id
        self.child_count = child_count
        self.mountain_count = mountain_count


def _name_violations(name: str) -> list[MountainRegionViolation]:
    return [] if name else [MountainRegionViolation.NAME_EN_BLANK]


def _wikidata_violations(wikidata_id: str | None) -> list[MountainRegionViolation]:
    if wikidata_id is not None and not _WIKIDATA_ID.fullmatch(wikidata_id):
        return [MountainRegionViolation.WIKIDATA_ID_INVALID]

    return []


def normalized_new_region(region: NewMountainRegion) -> NewMountainRegion:
    return replace(region, english_name=region.english_name.strip())


def normalized_region_update(update: MountainRegionUpdate) -> MountainRegionUpdate:
    return replace(update, english_name=update.english_name.strip())


def new_region_violations(region: NewMountainRegion) -> tuple[MountainRegionViolation, ...]:
    """Why a region cannot be stored; empty means it can. The names are judged as given, so a
    caller trims them first with normalized_new_region. Whether the parent exists and whether
    the slug, the sibling name and the Wikidata item are free is judged when it is written."""
    violations = []
    if not is_valid_slug(region.slug):
        violations.append(MountainRegionViolation.SLUG_INVALID)
    violations.extend(_name_violations(region.english_name))
    violations.extend(_wikidata_violations(region.wikidata_id))

    return tuple(violations)


def region_update_violations(update: MountainRegionUpdate) -> tuple[MountainRegionViolation, ...]:
    """Why the new state of a region cannot be stored; empty means it can."""
    return tuple(_name_violations(update.english_name) + _wikidata_violations(update.wikidata_id))
