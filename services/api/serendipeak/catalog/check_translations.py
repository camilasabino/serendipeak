from dataclasses import dataclass

from serendipeak.catalog.bootstrap.ports import CatalogStore
from serendipeak.catalog.ports import TranslationCoverageReader
from serendipeak.catalog.translation_audit import (
    AuditFinding,
    collision_findings,
    launch_gaps,
    mountain_findings,
    mountain_mirror_divergences,
    ordered,
    region_findings,
    region_mirror_divergences,
)
from serendipeak.catalog.translation_coverage import (
    MountainCoverageMetrics,
    RegionCoverageMetrics,
    mountain_metrics,
    region_metrics,
)
from serendipeak.catalog.translations import require_editorial_locale


@dataclass(frozen=True, slots=True)
class TranslationAuditReport:
    locale: str
    mountains: MountainCoverageMetrics
    regions: RegionCoverageMetrics
    # Work that is left; the normal state of a catalog being translated.
    editorial: tuple[AuditFinding, ...]
    # The stored data contradicting itself; these are failures.
    integrity: tuple[AuditFinding, ...]
    # What a launch in the locale still needs, a subset of the editorial work.
    launch_gaps: tuple[AuditFinding, ...]


class CheckTranslations:
    """Audit the translations of one editorial locale without changing anything.

    Coverage comes from the same read model the Studio shows. The integrity of the per-language
    columns is judged against the whole catalog read as a snapshot, which is the one read that
    carries both the columns and the translation records of every locale.
    """

    def __init__(self, coverage: TranslationCoverageReader, store: CatalogStore):
        self._coverage = coverage
        self._store = store

    def execute(self, locale: str) -> TranslationAuditReport:
        """Raises UnsupportedEditorialLocale."""
        require_editorial_locale(locale)
        mountains = self._coverage.read_mountains(locale)
        regions = self._coverage.read_regions(locale)
        catalog = self._store.snapshot()

        collisions = collision_findings(catalog.regions, catalog.region_translations)

        return TranslationAuditReport(
            locale=locale,
            mountains=mountain_metrics(mountains),
            regions=region_metrics(regions),
            editorial=ordered(
                (
                    *mountain_findings(mountains, locale),
                    *region_findings(regions, locale),
                    *collisions,
                )
            ),
            integrity=ordered(
                (
                    *mountain_mirror_divergences(catalog.mountains),
                    *region_mirror_divergences(catalog.regions, catalog.region_translations),
                )
            ),
            launch_gaps=ordered(launch_gaps(mountains, regions, collisions, locale)),
        )
