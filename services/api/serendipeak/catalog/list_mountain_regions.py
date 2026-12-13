from dataclasses import dataclass
from uuid import UUID

from serendipeak.catalog.ports import MountainRegionReader, TranslationCoverageReader
from serendipeak.catalog.region_directory import RegionDirectory, RegionTreeEntry
from serendipeak.catalog.translation_coverage import (
    RegionCoverageMetrics,
    RegionTranslationCoverage,
    RegionTranslationFilter,
    region_ids_matching,
    region_metrics,
)
from serendipeak.catalog.translations import EDITORIAL_LOCALES

SEARCH_MAX_LENGTH = 100
LOCALE = EDITORIAL_LOCALES[0]


@dataclass(frozen=True, slots=True)
class MountainRegionTree:
    entries: tuple[RegionTreeEntry, ...]
    # Every region, whatever the search, so the page can tell "none yet" from "no match".
    total: int
    matches: int
    # Keyed by region id; a region created between the two reads has none.
    translations: dict[UUID, RegionTranslationCoverage]
    # Counted over the regions that match the search, so a filter always agrees with its rows.
    translation_counts: dict[RegionTranslationFilter, int]
    translation_total: int
    # The whole taxonomy, whatever the search and the filter.
    metrics: RegionCoverageMetrics


class ListMountainRegions:
    def __init__(self, reader: MountainRegionReader, translations: TranslationCoverageReader):
        self._reader = reader
        self._translations = translations

    def execute(
        self, *, search: str = "", translation: RegionTranslationFilter | None = None
    ) -> MountainRegionTree:
        """The taxonomy as a tree with the mountains of each region, directly and below it. The
        search looks at the names in every language and at the slug, and keeps the ancestors of
        what it finds. The translation filter keeps the regions in that state the same way, and
        both together keep the regions that satisfy both."""
        directory = RegionDirectory(self._reader.read_all())
        coverage = {item.region_id: item for item in self._translations.read_regions(LOCALE)}
        needle = search[:SEARCH_MAX_LENGTH]

        among = None if translation is None else region_ids_matching(coverage.values(), translation)
        entries = directory.tree(needle, among=among)

        searched = directory.matching(needle) if needle.strip() else frozenset(coverage)
        counts = {
            wanted: sum(1 for region_id in searched if _has(coverage, region_id, wanted))
            for wanted in RegionTranslationFilter
        }

        return MountainRegionTree(
            entries=entries,
            total=len(directory),
            matches=sum(1 for entry in entries if entry.matched),
            translations=coverage,
            translation_counts=counts,
            translation_total=len(searched),
            metrics=region_metrics(coverage.values()),
        )


def _has(
    coverage: dict[UUID, RegionTranslationCoverage],
    region_id: UUID,
    wanted: RegionTranslationFilter,
) -> bool:
    item = coverage.get(region_id)

    return item is not None and item.matches(wanted)
