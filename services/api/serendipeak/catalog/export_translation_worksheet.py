"""Writing the translation worksheets: the editor's view of what a locale holds, read-only."""

from collections.abc import Collection
from dataclasses import dataclass

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.ports import TranslationCoverageReader
from serendipeak.catalog.translation_coverage import required_region_ids
from serendipeak.catalog.translation_worksheet import (
    render_mountain_worksheet,
    render_region_worksheet,
)
from serendipeak.catalog.translations import require_editorial_locale
from serendipeak.errors import ApplicationError


class UnknownWorksheetMountains(ApplicationError):
    def __init__(self, slugs: Collection[str], statuses: Collection[MountainStatus]):
        scope = ", ".join(sorted(status.value for status in statuses))
        super().__init__(f"no mountain of status {scope} has the slug {', '.join(sorted(slugs))}")
        self.slugs = tuple(sorted(slugs))


@dataclass(frozen=True, slots=True)
class WorksheetExport:
    text: str
    # What the worksheet lists: mountains or regions, and its rows.
    entities: int
    rows: int


class ExportMountainWorksheet:
    def __init__(self, coverage: TranslationCoverageReader):
        self._coverage = coverage

    def execute(
        self,
        locale: str,
        *,
        statuses: Collection[MountainStatus],
        slugs: Collection[str] = (),
    ) -> WorksheetExport:
        """The worksheet of the mountains of the given statuses, ordered by slug; only those with
        one of slugs when any are given. One read, so every row is of the same instant.

        Raises UnsupportedEditorialLocale, and UnknownWorksheetMountains for a slug that no
        mountain of those statuses has.
        """
        require_editorial_locale(locale)
        wanted = frozenset(slugs)
        in_scope = [
            coverage
            for coverage in self._coverage.read_mountains(locale)
            if coverage.mountain_status in statuses and (not wanted or coverage.slug in wanted)
        ]
        absent = wanted - {coverage.slug for coverage in in_scope}
        if absent:
            raise UnknownWorksheetMountains(absent, statuses)

        text, rows = render_mountain_worksheet(in_scope, locale)

        return WorksheetExport(text=text, entities=len(in_scope), rows=rows)


class ExportRegionWorksheet:
    def __init__(self, coverage: TranslationCoverageReader):
        self._coverage = coverage

    def execute(self, locale: str) -> WorksheetExport:
        """The reference sheet of every region, ordered by slug, with its path in the taxonomy.
        It cannot be imported: a region name is edited in the Studio.

        Raises UnsupportedEditorialLocale.
        """
        require_editorial_locale(locale)
        regions = self._coverage.read_regions(locale)
        text, rows = render_region_worksheet(regions, locale, required_region_ids(regions))

        return WorksheetExport(text=text, entities=len(regions), rows=rows)
