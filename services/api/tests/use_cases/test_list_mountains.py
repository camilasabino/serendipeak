from dataclasses import replace

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.list_mountains import SEARCH_MAX_LENGTH, ListMountains
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.publication import PublicationViolation
from serendipeak.catalog.translation_coverage import MountainTranslationFilter
from serendipeak.catalog.translations import MountainTranslationText
from tests.support.catalog import mountain
from tests.support.coverage import draft, mountain_coverage, published
from tests.support.fakes import InMemoryMountainCatalogReader, InMemoryTranslationCoverageReader

MONT_BLANC = mountain(
    "mont-blanc",
    name=LocalizedText(en="Mont Blanc", es="Montblanc", pt="Monte Branco"),
)
MONCH = mountain("monch", name="Mönch")
OLD_PEAK = mountain("old-peak", status=MountainStatus.INACTIVE)
DRAFT = mountain("draft-peak", status=MountainStatus.DRAFT, camera=None, primary_image=None)
READY_DRAFT = mountain("ready-draft", status=MountainStatus.DRAFT)
CATALOG = (OLD_PEAK, MONT_BLANC, DRAFT, MONCH, READY_DRAFT)


def list_mountains(**criteria):
    return ListMountains(
        InMemoryMountainCatalogReader(CATALOG), InMemoryTranslationCoverageReader()
    ).execute(**criteria)


def slugs(listing):
    return [entry.mountain.slug for entry in listing.entries]


def test_lists_every_mountain_by_english_name_then_slug():
    assert slugs(list_mountains()) == [
        "draft-peak",
        "monch",
        "mont-blanc",
        "old-peak",
        "ready-draft",
    ]


def test_counts_each_status_and_the_total():
    listing = list_mountains()

    assert listing.counts == {
        MountainStatus.DRAFT: 2,
        MountainStatus.ACTIVE: 2,
        MountainStatus.INACTIVE: 1,
    }
    assert listing.total == 5


@pytest.mark.parametrize("status", list(MountainStatus))
def test_a_status_filter_keeps_only_that_status_but_not_the_counts(status):
    listing = list_mountains(status=status)

    assert {entry.mountain.status for entry in listing.entries} == {status}
    assert listing.total == 5


@pytest.mark.parametrize(
    ("search", "expected"),
    [
        ("blanc", ["mont-blanc"]),
        ("BLANC", ["mont-blanc"]),
        ("  blanc  ", ["mont-blanc"]),
        ("monte branco", ["mont-blanc"]),
        ("montblanc", ["mont-blanc"]),
        ("monch", ["monch"]),
        ("mönch", ["monch"]),
        ("old-p", ["old-peak"]),
        ("peak", ["draft-peak", "old-peak"]),
        ("no such mountain", []),
    ],
)
def test_search_matches_a_name_in_any_language_or_the_slug_ignoring_case_and_accents(
    search, expected
):
    assert slugs(list_mountains(search=search)) == expected


def test_counts_follow_the_search_so_a_chip_agrees_with_its_rows():
    listing = list_mountains(search="peak")

    assert listing.counts == {
        MountainStatus.DRAFT: 1,
        MountainStatus.ACTIVE: 0,
        MountainStatus.INACTIVE: 1,
    }
    assert listing.total == 2


def test_only_drafts_are_judged_for_readiness():
    entries = {entry.mountain.slug: entry for entry in list_mountains().entries}

    assert entries["draft-peak"].violations == (
        PublicationViolation.CAMERA_MISSING,
        PublicationViolation.PRIMARY_IMAGE_MISSING,
    )
    assert entries["ready-draft"].violations == ()
    assert entries["old-peak"].violations == ()


def test_a_public_mountain_that_breaks_a_rule_is_not_judged_in_the_list():
    broken = replace(OLD_PEAK, camera=None)

    listing = ListMountains(
        InMemoryMountainCatalogReader([broken]), InMemoryTranslationCoverageReader()
    ).execute()

    assert listing.entries[0].violations == ()


def test_an_empty_catalog_lists_nothing():
    listing = ListMountains(
        InMemoryMountainCatalogReader(), InMemoryTranslationCoverageReader()
    ).execute()

    assert listing.entries == ()
    assert listing.total == 0


def test_an_oversized_search_is_cut_instead_of_scanned():
    listing = list_mountains(search="blanc" + "x" * SEARCH_MAX_LENGTH)

    assert listing.entries == ()


class TestTranslationFilters:
    @staticmethod
    def listing(coverage, mountains=CATALOG, **criteria):
        return ListMountains(
            InMemoryMountainCatalogReader(mountains), InMemoryTranslationCoverageReader(coverage)
        ).execute(**criteria)

    COVERAGE = (
        mountain_coverage("monch", published=published()),
        mountain_coverage("mont-blanc", published=published(), draft=draft()),
        mountain_coverage("old-peak", MountainStatus.INACTIVE, draft=draft()),
        mountain_coverage("draft-peak", MountainStatus.DRAFT),
        mountain_coverage(
            "ready-draft",
            MountainStatus.DRAFT,
            draft=draft(MountainTranslationText(name="Solo")),
        ),
    )

    def test_it_narrows_the_list_to_a_translation_state(self):
        shown = self.listing(self.COVERAGE, translation=MountainTranslationFilter.PUBLISHED)

        assert slugs(shown) == ["monch", "mont-blanc"]

    def test_published_includes_the_ones_with_a_working_draft(self):
        shown = self.listing(self.COVERAGE, translation=MountainTranslationFilter.PUBLISHED)
        with_draft = self.listing(
            self.COVERAGE, translation=MountainTranslationFilter.PUBLISHED_WITH_DRAFT
        )

        assert "mont-blanc" in slugs(shown)
        assert slugs(with_draft) == ["mont-blanc"]

    def test_it_combines_with_the_mountain_status(self):
        shown = self.listing(
            self.COVERAGE,
            status=MountainStatus.DRAFT,
            translation=MountainTranslationFilter.BLOCKED,
        )

        assert slugs(shown) == ["ready-draft"]

    def test_it_combines_with_the_search(self):
        shown = self.listing(
            self.COVERAGE, search="mon", translation=MountainTranslationFilter.PUBLISHED
        )

        assert slugs(shown) == ["monch", "mont-blanc"]
        assert slugs(
            self.listing(
                self.COVERAGE, search="blanc", translation=MountainTranslationFilter.PUBLISHED
            )
        ) == ["mont-blanc"]

    def test_the_status_counts_follow_the_translation_filter(self):
        shown = self.listing(self.COVERAGE, translation=MountainTranslationFilter.NOT_TRANSLATED)

        assert shown.counts == {
            MountainStatus.ACTIVE: 0,
            MountainStatus.INACTIVE: 0,
            MountainStatus.DRAFT: 1,
        }
        assert shown.total == 1

    def test_the_translation_counts_follow_the_status_filter_and_the_search(self):
        shown = self.listing(self.COVERAGE, status=MountainStatus.ACTIVE)

        assert shown.translation_total == 2
        assert shown.translation_counts[MountainTranslationFilter.PUBLISHED] == 2
        assert shown.translation_counts[MountainTranslationFilter.NOT_TRANSLATED] == 0

    def test_the_catalog_wide_metrics_ignore_every_filter(self):
        everything = self.listing(self.COVERAGE).metrics
        narrowed = self.listing(
            self.COVERAGE,
            status=MountainStatus.DRAFT,
            search="peak",
            translation=MountainTranslationFilter.BLOCKED,
        ).metrics

        assert narrowed == everything
        assert everything.total == 5
        assert everything.public_total == 2

    def test_it_reads_the_translations_once(self):
        reader = InMemoryTranslationCoverageReader(self.COVERAGE)

        ListMountains(InMemoryMountainCatalogReader(CATALOG), reader).execute(
            translation=MountainTranslationFilter.READY
        )

        assert (reader.mountain_reads, reader.region_reads) == (1, 0)

    def test_a_mountain_the_translations_do_not_know_matches_no_filter_but_is_listed(self):
        everything = self.listing((), translation=None)
        narrowed = self.listing((), translation=MountainTranslationFilter.NOT_TRANSLATED)

        assert len(everything.entries) == 5
        assert all(entry.translation is None for entry in everything.entries)
        assert narrowed.entries == ()
