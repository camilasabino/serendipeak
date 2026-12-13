from dataclasses import replace

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.regions import MountainRegion, region_id_for_slug
from serendipeak.catalog.translation_coverage import (
    MountainTranslationFilter,
    MountainTranslationStatus,
    RegionTranslationFilter,
    mountain_metrics,
    percentage,
    region_ids_matching,
    region_metrics,
    required_region_ids,
    served_name_collisions,
    text_needing_review,
)
from serendipeak.catalog.translations import (
    MountainTranslationText,
    SourceText,
    TranslatedField,
    TranslationViolationKind,
)
from tests.support.coverage import (
    ENGLISH,
    draft,
    mountain_coverage,
    published,
    region_coverage,
    reviewed_text,
)

Status = MountainTranslationStatus
Filter = MountainTranslationFilter


def kinds(violations):
    return {(v.field, v.kind) for v in violations}


class TestMountainStates:
    def test_a_mountain_without_records_is_not_translated(self):
        item = mountain_coverage()

        assert item.status is Status.NOT_TRANSLATED
        assert not item.needs_review
        assert not item.draft_ready
        assert not item.draft_blocked
        assert not item.published_current

    def test_a_draft_alone_is_draft_only(self):
        item = mountain_coverage(draft=draft())

        assert item.status is Status.DRAFT_ONLY
        assert item.matches(Filter.DRAFT_ONLY)
        assert not item.matches(Filter.PUBLISHED)

    def test_a_published_translation_alone_is_published(self):
        item = mountain_coverage(published=published())

        assert item.status is Status.PUBLISHED
        assert item.published_current

    def test_both_records_are_published_with_a_working_draft(self):
        item = mountain_coverage(published=published(), draft=draft())

        assert item.status is Status.PUBLISHED_WITH_DRAFT

    def test_the_published_filter_includes_mountains_with_a_working_draft(self):
        alone = mountain_coverage(published=published())
        with_draft = mountain_coverage(published=published(), draft=draft())

        assert alone.matches(Filter.PUBLISHED)
        assert with_draft.matches(Filter.PUBLISHED)
        assert not alone.matches(Filter.PUBLISHED_WITH_DRAFT)
        assert with_draft.matches(Filter.PUBLISHED_WITH_DRAFT)

    def test_the_publication_status_of_the_mountain_does_not_change_the_state(self):
        for status in MountainStatus:
            item = mountain_coverage(status=status, published=published())

            assert item.status is Status.PUBLISHED


class TestReview:
    def test_a_changed_english_makes_the_published_text_need_review(self):
        changed = replace(ENGLISH, summary="A very tall peak.")
        item = mountain_coverage(source=changed, published=published(reviewed_text(ENGLISH)))

        assert item.published_fields_needing_review == (TranslatedField.SUMMARY,)
        assert item.needs_review
        assert not item.published_current
        assert item.matches(Filter.NEEDS_REVIEW)

    def test_review_of_the_draft_is_independent_of_the_published_text(self):
        changed = replace(ENGLISH, description="Another.")
        item = mountain_coverage(
            source=changed,
            published=published(reviewed_text(changed)),
            draft=draft(reviewed_text(ENGLISH)),
        )

        assert item.published_fields_needing_review == ()
        assert item.draft_fields_needing_review == (TranslatedField.DESCRIPTION,)
        assert item.needs_review
        assert item.published_current

    def test_review_does_not_replace_the_publication_state(self):
        changed = replace(ENGLISH, name="Taller Peak")
        item = mountain_coverage(source=changed, published=published(reviewed_text(ENGLISH)))

        assert item.status is Status.PUBLISHED
        assert item.needs_review

    def test_text_that_was_never_reviewed_needs_review(self):
        text = replace(reviewed_text(), summary_source=None)

        assert text_needing_review(text, ENGLISH) == (TranslatedField.SUMMARY,)

    def test_a_missing_field_is_missing_not_stale(self):
        text = replace(reviewed_text(), summary=None, summary_source=None)

        assert text_needing_review(text, ENGLISH) == ()

    def test_text_kept_after_the_english_was_removed_is_not_review(self):
        source = SourceText(name="Tall Peak", summary=None, description=ENGLISH.description)
        text = reviewed_text(ENGLISH)

        assert text_needing_review(text, source) == ()
        item = mountain_coverage(source=source, published=published(text))
        assert not item.needs_review
        assert kinds(item.published_violations) == {
            (TranslatedField.SUMMARY, TranslationViolationKind.WITHOUT_ENGLISH)
        }
        assert not item.published_current
        assert kinds(item.published_incompleteness) == kinds(item.published_violations)


class TestDrafts:
    def test_a_complete_reviewed_draft_is_ready(self):
        item = mountain_coverage(draft=draft())

        assert item.draft_ready
        assert not item.draft_blocked
        assert item.matches(Filter.READY)
        assert not item.matches(Filter.BLOCKED)

    def test_an_incomplete_draft_is_blocked_and_says_why(self):
        partial = MountainTranslationText(name="Pico Alto", name_source="Tall Peak")
        item = mountain_coverage(draft=draft(partial))

        assert item.draft_blocked
        assert not item.draft_ready
        assert item.matches(Filter.BLOCKED)
        assert kinds(item.draft_violations) == {
            (TranslatedField.SUMMARY, TranslationViolationKind.MISSING),
            (TranslatedField.DESCRIPTION, TranslationViolationKind.MISSING),
        }

    def test_an_invalid_draft_is_blocked(self):
        text = replace(reviewed_text(), summary="no sentence form")
        item = mountain_coverage(draft=draft(text))

        assert item.draft_blocked
        assert kinds(item.draft_violations) == {
            (TranslatedField.SUMMARY, TranslationViolationKind.INVALID)
        }

    def test_a_valid_partial_draft_is_not_an_integrity_matter(self):
        item = mountain_coverage(draft=draft(MountainTranslationText(name="Pico")))

        assert item.status is Status.DRAFT_ONLY
        assert item.draft_blocked

    def test_a_draft_over_the_summary_limit_equal_to_the_published_one_is_ready(self):
        long = "A" + "a" * 150 + "."
        source = replace(ENGLISH, summary=long)
        text = replace(reviewed_text(source), summary=long)
        item = mountain_coverage(source=source, published=published(text), draft=draft(text))

        assert item.draft_ready
        assert item.published_current

    def test_a_different_long_draft_summary_is_blocked_even_when_the_published_one_is_long(self):
        long = "A" + "a" * 150 + "."
        other = "B" + "b" * 150 + "."
        source = replace(ENGLISH, summary=long)
        text = replace(reviewed_text(source), summary=long)
        changed = replace(text, summary=other, summary_source=long)
        item = mountain_coverage(source=source, published=published(text), draft=draft(changed))

        assert item.published_current
        assert item.draft_blocked

    def test_a_mountain_without_a_draft_is_neither_ready_nor_blocked(self):
        item = mountain_coverage(published=published())

        assert not item.matches(Filter.READY)
        assert not item.matches(Filter.BLOCKED)


class TestMetrics:
    def build(self):
        return [
            mountain_coverage("a", published=published()),
            mountain_coverage("b", published=published(), draft=draft()),
            mountain_coverage("c", draft=draft(MountainTranslationText(name="x"))),
            mountain_coverage("d"),
            mountain_coverage(
                "e",
                source=replace(ENGLISH, summary="Changed."),
                published=published(reviewed_text(ENGLISH)),
            ),
            mountain_coverage("unlisted", MountainStatus.INACTIVE, published=published()),
            mountain_coverage("draft-mountain", MountainStatus.DRAFT, draft=draft()),
            mountain_coverage("unlisted-bare", MountainStatus.INACTIVE),
        ]

    def test_launch_coverage_counts_published_mountains_only(self):
        metrics = mountain_metrics(self.build())

        assert metrics.public_total == 5
        assert metrics.public_published == 3
        assert metrics.public_published_current == 2
        assert metrics.public_not_published == 2

    def test_the_editorial_counts_include_every_status(self):
        metrics = mountain_metrics(self.build())

        assert metrics.total == 8
        assert (
            metrics.not_translated,
            metrics.draft_only,
            metrics.published,
            metrics.published_with_draft,
        ) == (2, 2, 3, 1)
        assert (
            metrics.not_translated
            + metrics.draft_only
            + metrics.published
            + metrics.published_with_draft
            == metrics.total
        )

    def test_every_draft_is_either_ready_or_blocked(self):
        metrics = mountain_metrics(self.build())

        assert metrics.with_drafts == 3
        assert (metrics.drafts_ready, metrics.drafts_blocked) == (2, 1)
        assert metrics.drafts_ready + metrics.drafts_blocked == metrics.with_drafts

    def test_review_counts_overlap_the_states_and_each_other(self):
        changed = replace(ENGLISH, summary="Changed.")
        items = [
            mountain_coverage(
                "both",
                source=changed,
                published=published(reviewed_text(ENGLISH)),
                draft=draft(reviewed_text(ENGLISH)),
            ),
            mountain_coverage(
                "published-only", source=changed, published=published(reviewed_text(ENGLISH))
            ),
            mountain_coverage("clean", published=published()),
        ]

        metrics = mountain_metrics(items)

        assert metrics.published_needing_review == 2
        assert metrics.drafts_needing_review == 1
        assert metrics.needing_review == 2

    def test_an_empty_catalog_has_zero_counts_and_no_percentages(self):
        metrics = mountain_metrics([])

        assert (metrics.public_total, metrics.total, metrics.with_drafts) == (0, 0, 0)
        assert metrics.public_published_percent is None
        assert metrics.public_current_percent is None

    def test_a_catalog_without_published_mountains_has_no_launch_percentage(self):
        metrics = mountain_metrics([mountain_coverage("d", MountainStatus.DRAFT)])

        assert metrics.public_total == 0
        assert metrics.public_published_percent is None
        assert metrics.total == 1

    def test_percentages_are_computed_over_the_launch_denominator(self):
        metrics = mountain_metrics(self.build())

        assert metrics.public_published_percent == pytest.approx(60.0)
        assert metrics.public_current_percent == pytest.approx(40.0)

    def test_percentage_guards_a_zero_denominator(self):
        assert percentage(0, 0) is None
        assert percentage(1, 4) == 25.0


class TestRegions:
    def test_a_region_without_a_translation_is_missing(self):
        item = region_coverage("andes")

        assert not item.translated
        assert not item.needs_review
        assert item.matches(RegionTranslationFilter.NOT_TRANSLATED)
        assert not item.matches(RegionTranslationFilter.TRANSLATED)

    def test_a_translation_without_an_article_is_present(self):
        item = region_coverage("andes", name="Andes", article=None)

        assert item.translated
        assert item.state.translation.article is None
        assert not item.needs_review

    def test_a_translation_with_an_article_is_present(self):
        assert region_coverage("andes", name="Andes", article="los").translated

    def test_a_changed_english_name_makes_the_translation_need_review(self):
        item = region_coverage("andes", name="Andes", name_source="Old Andes")

        assert item.translated
        assert item.needs_review
        assert item.matches(RegionTranslationFilter.TRANSLATED)
        assert item.matches(RegionTranslationFilter.NEEDS_REVIEW)

    def test_a_translation_never_reviewed_needs_review(self):
        assert region_coverage("andes", name="Andes", name_source=None).needs_review

    def test_a_missing_region_never_needs_review(self):
        assert not region_coverage("andes").matches(RegionTranslationFilter.NEEDS_REVIEW)

    def tree(self):
        return [
            region_coverage("world"),
            region_coverage("andes", parent="world", name="Andes"),
            region_coverage("southern-andes", parent="andes", public_mountains=2),
            region_coverage(
                "patagonia", parent="southern-andes", name="Patagonia", public_mountains=1
            ),
            region_coverage("unused", parent="world"),
            region_coverage("only-draft-mountains", parent="unused"),
        ]

    def test_the_required_regions_are_those_of_published_mountains_and_their_ancestors(self):
        required = required_region_ids(self.tree())

        assert required == {
            region_id_for_slug(slug) for slug in ("world", "andes", "southern-andes", "patagonia")
        }

    def test_a_region_that_only_unlisted_or_draft_mountains_use_is_not_required(self):
        assert region_id_for_slug("only-draft-mountains") not in required_region_ids(self.tree())

    def test_a_parent_outside_the_read_ends_the_climb(self):
        regions = [region_coverage("child", parent="elsewhere", public_mountains=1)]

        assert required_region_ids(regions) == {region_id_for_slug("child")}

    def test_a_cycle_terminates(self):
        regions = [
            region_coverage("a", parent="b", public_mountains=1),
            region_coverage("b", parent="a"),
        ]

        assert required_region_ids(regions) == {region_id_for_slug("a"), region_id_for_slug("b")}

    def test_the_metrics_separate_the_whole_taxonomy_from_the_required_regions(self):
        metrics = region_metrics(self.tree())

        assert (metrics.total, metrics.translated, metrics.missing) == (6, 2, 4)
        assert (metrics.required_total, metrics.required_translated) == (4, 2)
        assert metrics.required_missing == 2
        assert metrics.required_translated_percent == 50.0

    def test_the_review_counts_are_subsets_of_the_translated_regions(self):
        regions = [
            region_coverage("a", name="A"),
            region_coverage("b", name="B", name_source="stale"),
        ]

        metrics = region_metrics(regions)

        assert metrics.translated == 2
        assert metrics.needing_review == 1

    def test_an_empty_taxonomy_has_no_percentage(self):
        metrics = region_metrics([])

        assert (metrics.total, metrics.required_total) == (0, 0)
        assert metrics.required_translated_percent is None

    def test_region_ids_matching_a_filter(self):
        regions = self.tree()

        assert region_ids_matching(regions, RegionTranslationFilter.TRANSLATED) == {
            region_id_for_slug("andes"),
            region_id_for_slug("patagonia"),
        }


def region(slug, parent, english):
    return MountainRegion(
        id=region_id_for_slug(slug),
        slug=slug,
        name=LocalizedText(en=english),
        parent_id=None if parent is None else region_id_for_slug(parent),
        wikidata_id=None,
    )


class TestServedNameCollisions:
    REGIONS = [
        region("world", None, "World"),
        region("andes", "world", "Andes"),
        region("alps", "world", "Alps"),
        region("alpes-fr", "world", "French Alps"),
    ]

    def names(self, **by_slug):
        return {region_id_for_slug(slug): name for slug, name in by_slug.items()}

    def test_two_siblings_with_one_spanish_name_collide(self):
        found = served_name_collisions(
            self.REGIONS,
            self.names(alps="Alpes", **{"alpes-fr": "Alpes"}),
            falls_back_to_english=True,
        )

        assert [(c.name, c.regions) for c in found] == [("alpes", ("alpes-fr", "alps"))]

    def test_the_comparison_ignores_case_and_not_accents(self):
        names = self.names(alps="ALPES", **{"alpes-fr": "alpes"})

        assert served_name_collisions(self.REGIONS, names, falls_back_to_english=True)
        accents = self.names(alps="Alpés", **{"alpes-fr": "Alpes"})
        assert not served_name_collisions(self.REGIONS, accents, falls_back_to_english=True)

    def test_a_translation_equal_to_a_siblings_english_fallback_collides(self):
        found = served_name_collisions(
            self.REGIONS, self.names(alps="Andes"), falls_back_to_english=True
        )

        assert [c.regions for c in found] == [("alps", "andes")]

    def test_without_fallback_a_stored_name_cannot_meet_an_untranslated_sibling(self):
        found = served_name_collisions(
            self.REGIONS, self.names(alps="Andes"), falls_back_to_english=False
        )

        assert found == ()

    def test_roots_are_exempt(self):
        regions = [region("one", None, "Same"), region("two", None, "Same")]

        assert (
            served_name_collisions(regions, self.names(one="Same"), falls_back_to_english=True)
            == ()
        )

    def test_siblings_under_different_parents_do_not_collide(self):
        regions = [
            region("p1", None, "P1"),
            region("p2", None, "P2"),
            region("c1", "p1", "Child"),
            region("c2", "p2", "Child"),
        ]

        assert (
            served_name_collisions(
                regions, self.names(c1="Hijo", c2="Hijo"), falls_back_to_english=True
            )
            == ()
        )

    def test_two_english_names_alone_are_not_a_translation_collision(self):
        regions = [region("p", None, "P"), region("a", "p", "Same"), region("b", "p", "Same")]

        assert served_name_collisions(regions, {}, falls_back_to_english=True) == ()
