from dataclasses import dataclass

from serendipeak.catalog.entities import Mountain, MountainStatus
from serendipeak.catalog.folding import fold
from serendipeak.catalog.ports import MountainCatalogReader, TranslationCoverageReader
from serendipeak.catalog.publication import PublicationViolation, publication_violations
from serendipeak.catalog.translation_coverage import (
    MountainCoverageMetrics,
    MountainTranslationCoverage,
    MountainTranslationFilter,
    mountain_metrics,
)
from serendipeak.catalog.translations import EDITORIAL_LOCALES

SEARCH_MAX_LENGTH = 100
LOCALE = EDITORIAL_LOCALES[0]


@dataclass(frozen=True, slots=True)
class MountainListEntry:
    mountain: Mountain
    # Only a draft is judged: a public mountain already passed the same gate.
    violations: tuple[PublicationViolation, ...]
    # None only for a mountain created between the two reads.
    translation: MountainTranslationCoverage | None = None


@dataclass(frozen=True, slots=True)
class MountainList:
    entries: tuple[MountainListEntry, ...]
    # Each filter's counts follow the other two, so a chip always agrees with the rows it leads
    # to: statuses are counted over the mountains that match the search and the translation
    # filter, translation filters over those that match the search and the status.
    counts: dict[MountainStatus, int]
    total: int
    translation_counts: dict[MountainTranslationFilter, int]
    translation_total: int
    # The whole catalog, whatever the search and the filters.
    metrics: MountainCoverageMetrics


class ListMountains:
    def __init__(self, reader: MountainCatalogReader, translations: TranslationCoverageReader):
        self._reader = reader
        self._translations = translations

    def execute(
        self,
        *,
        status: MountainStatus | None = None,
        search: str = "",
        translation: MountainTranslationFilter | None = None,
    ) -> MountainList:
        needle = fold(search[:SEARCH_MAX_LENGTH])
        mountains = self._reader.list_all()
        coverage = {item.mountain_id: item for item in self._translations.read_mountains(LOCALE)}
        matching = [mountain for mountain in mountains if _matches(mountain, needle)]

        def passes(mountain: Mountain, wanted: MountainTranslationFilter | None) -> bool:
            if wanted is None:
                return True
            item = coverage.get(mountain.id)

            return item is not None and item.matches(wanted)

        counts = dict.fromkeys(MountainStatus, 0)
        for mountain in matching:
            if passes(mountain, translation):
                counts[mountain.status] += 1

        by_status = [mountain for mountain in matching if status in (None, mountain.status)]
        translation_counts = {
            wanted: sum(1 for mountain in by_status if passes(mountain, wanted))
            for wanted in MountainTranslationFilter
        }

        shown = sorted(
            (mountain for mountain in by_status if passes(mountain, translation)),
            key=lambda mountain: (fold(mountain.name.en), mountain.slug),
        )

        return MountainList(
            entries=tuple(_entry(mountain, coverage.get(mountain.id)) for mountain in shown),
            counts=counts,
            total=sum(counts.values()),
            translation_counts=translation_counts,
            translation_total=len(by_status),
            metrics=mountain_metrics(coverage.values()),
        )


def _matches(mountain: Mountain, needle: str) -> bool:
    if not needle:
        return True
    names = (mountain.name.en, mountain.name.es, mountain.name.pt)

    return needle in mountain.slug or any(name and needle in fold(name) for name in names)


def _entry(
    mountain: Mountain, translation: MountainTranslationCoverage | None
) -> MountainListEntry:
    violations = publication_violations(mountain) if mountain.status is MountainStatus.DRAFT else ()

    return MountainListEntry(mountain=mountain, violations=violations, translation=translation)
