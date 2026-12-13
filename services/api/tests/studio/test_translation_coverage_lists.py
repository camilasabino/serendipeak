import re

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.persistence.models import MountainRegionRecord, MountainRegionTranslationRecord
from tests.studio.region_support import LIST_URL as REGION_LIST
from tests.studio.region_support import seed as seed_regions
from tests.studio.support import text_of
from tests.support.region_taxonomy import region
from tests.support.translated_catalog import (
    english_mountain,
    load,
    publish_translation,
    save_draft,
    set_english,
    start_working_copy,
)

LIST_URL = reverse("studio:mountain_list")


def rows_of(body):
    return re.findall(
        r'<li class="mountain-row">.*?href="/studio/mountains/([^/]+)/">.*?</li>', body, re.S
    )


def slugs_of(body):
    return re.findall(r'<h2 class="mountain-row__name"><a href="/studio/mountains/([^/]+)/"', body)


def summary_of(body):
    return re.search(r'<section class="coverage".*?</section>', body, re.S).group(0)


def row_of(body, slug):
    start = body.index(f'href="/studio/mountains/{slug}/">')
    return body[start : body.index("</li>", start)]


@pytest.fixture
def catalog(db):
    load(
        english_mountain("a-untranslated"),
        english_mountain("b-draft-only"),
        english_mountain("c-published"),
        english_mountain("d-published-with-draft"),
        english_mountain("e-stale", status=MountainStatus.INACTIVE),
        english_mountain("f-blocked", status=MountainStatus.DRAFT),
    )
    save_draft("b-draft-only")
    publish_translation("c-published")
    publish_translation("d-published-with-draft")
    start_working_copy("d-published-with-draft")
    publish_translation("e-stale")
    set_english("e-stale", summary_en="Another summary.")
    save_draft("f-blocked", TranslationTexts(name="Solo nombre"))


class TestMountainList:
    def test_a_viewer_and_an_editor_read_it(self, catalog, viewer_client, editor_client):
        for client in (viewer_client, editor_client):
            assert client.get(LIST_URL).status_code == 200

    def test_each_row_shows_its_spanish_state_and_links_to_the_translation(
        self, catalog, viewer_client
    ):
        body = text_of(viewer_client.get(LIST_URL))

        assert "Not translated" in row_of(body, "a-untranslated")
        assert "Draft only" in row_of(body, "b-draft-only")
        assert "Published" in row_of(body, "c-published")
        assert "Published, with a working draft" in row_of(body, "d-published-with-draft")
        assert 'href="/studio/mountains/c-published/translations/es/"' in row_of(
            body, "c-published"
        )

    def test_needs_review_is_shown_apart_from_the_state(self, catalog, viewer_client):
        row = row_of(text_of(viewer_client.get(LIST_URL)), "e-stale")

        assert '<span class="status status--published">Published</span>' in row
        assert "Published text needs review" in row

    def test_a_draft_says_whether_it_can_be_published(self, catalog, viewer_client):
        body = text_of(viewer_client.get(LIST_URL))

        assert "Draft blocked: 2 issues" in row_of(body, "f-blocked")
        assert "Draft ready to publish" in row_of(body, "b-draft-only")
        assert "Draft blocked" not in row_of(body, "c-published")

    def test_the_mountain_status_is_not_confused_with_the_translation_state(
        self, catalog, viewer_client
    ):
        row = row_of(text_of(viewer_client.get(LIST_URL)), "e-stale")

        assert "Unlisted" in row
        assert "Published" in row

    def test_the_list_offers_no_way_to_change_a_translation(self, catalog, editor_client):
        body = text_of(editor_client.get(LIST_URL))

        forms = re.findall(r"<form[^>]*>", body)
        assert [re.search(r'action="([^"]*)"', form).group(1) for form in forms] == [
            "/studio/logout/",
            "/studio/mountains/",
        ]
        assert "/translations/es/edit/" not in body
        assert "/translations/es/publish/" not in body
        assert "/translations/pt/" not in body

    @pytest.mark.parametrize(
        ("key", "expected"),
        [
            ("not-translated", ["a-untranslated"]),
            ("draft-only", ["b-draft-only", "f-blocked"]),
            ("published", ["c-published", "d-published-with-draft", "e-stale"]),
            ("published-with-draft", ["d-published-with-draft"]),
            ("needs-review", ["e-stale"]),
            ("ready", ["b-draft-only", "d-published-with-draft"]),
            ("blocked", ["f-blocked"]),
        ],
    )
    def test_each_translation_filter_narrows_the_rows(self, catalog, viewer_client, key, expected):
        body = text_of(viewer_client.get(LIST_URL, {"translation": key}))

        assert slugs_of(body) == expected

    def test_it_combines_with_the_status_filter_and_the_search(self, catalog, viewer_client):
        by_status = text_of(
            viewer_client.get(LIST_URL, {"translation": "published", "status": "published"})
        )
        by_search = text_of(viewer_client.get(LIST_URL, {"translation": "published", "q": "stale"}))

        assert slugs_of(by_status) == ["c-published", "d-published-with-draft"]
        assert slugs_of(by_search) == ["e-stale"]

    def test_the_chips_keep_the_other_filters(self, catalog, viewer_client):
        body = text_of(
            viewer_client.get(
                LIST_URL, {"translation": "published", "status": "published", "q": "pub"}
            )
        )

        status_nav = body[body.index('aria-label="Filter by status"') :]
        status_nav = status_nav[: status_nav.index("</nav>")]
        translation_nav = body[body.index('aria-label="Filter by Spanish translation"') :]
        translation_nav = translation_nav[: translation_nav.index("</nav>")]
        assert "translation=published" in status_nav
        assert "q=pub" in status_nav
        assert "status=published" in translation_nav
        assert "q=pub" in translation_nav
        assert re.search(
            r'href="[^"]*translation=published[^"]*" aria-current="true"', translation_nav
        )

    def test_the_translation_filter_survives_a_new_search(self, catalog, viewer_client):
        body = text_of(viewer_client.get(LIST_URL, {"translation": "blocked", "q": "f"}))

        assert '<input type="hidden" name="translation" value="blocked">' in body
        assert "Clear search" in body

    def test_the_counts_of_each_filter_follow_the_others(self, catalog, viewer_client):
        body = text_of(viewer_client.get(LIST_URL, {"status": "published"}))
        nav = body[body.index('aria-label="Filter by Spanish translation"') :]

        assert re.search(r"All translations <span[^>]*>4</span>", nav)
        assert re.search(r"Needs review <span[^>]*>0</span>", nav)

    def test_the_catalog_summary_does_not_change_with_the_filters(self, catalog, viewer_client):
        plain = summary_of(text_of(viewer_client.get(LIST_URL)))

        for params in (
            {"translation": "blocked"},
            {"status": "draft"},
            {"q": "published"},
            {"translation": "published", "status": "published", "q": "c"},
        ):
            assert summary_of(text_of(viewer_client.get(LIST_URL, params))) == plain

    def test_the_summary_states_its_denominators(self, catalog, viewer_client):
        summary = summary_of(text_of(viewer_client.get(LIST_URL)))

        assert "Launch: 4 published mountains" in summary
        assert "Unlisted and draft mountains are not counted here." in summary
        assert "Editorial work: all 6 mountains, any status" in summary
        assert re.search(
            r"With a published translation</dt><dd><span[^>]*>2</span> of <span[^>]*>4</span>",
            summary,
        )
        assert re.search(r"Complete, valid and current</dt><dd><span[^>]*>2</span> of", summary)

    def test_the_result_count_separates_the_filtered_rows_from_the_catalog(
        self, catalog, viewer_client
    ):
        body = text_of(viewer_client.get(LIST_URL, {"translation": "published"}))

        assert (
            "Showing 3 of 3 mountains in the selected translation state. The catalog has 6." in body
        )

    def test_an_unknown_translation_filter_is_ignored(self, catalog, viewer_client):
        body = text_of(viewer_client.get(LIST_URL, {"translation": "nope"}))

        assert len(slugs_of(body)) == 6

    def test_a_filter_with_no_rows_says_so(self, catalog, viewer_client):
        body = text_of(
            viewer_client.get(LIST_URL, {"translation": "blocked", "status": "published"})
        )

        assert "No mountains match" in body
        assert "Show all mountains" in body

    def test_an_empty_catalog_has_zero_counts_and_no_percentages(self, db, viewer_client):
        body = text_of(viewer_client.get(LIST_URL))

        assert "The catalog is empty" in body
        assert "Launch: 0 published mountains" in body
        assert "–" in summary_of(body)
        assert "%" not in summary_of(body)

    def test_a_long_name_stays_in_the_row(self, db, viewer_client):
        load(english_mountain("long", name="Very " * 40 + "Long Name"))

        body = text_of(viewer_client.get(LIST_URL))

        assert "Very Very" in body

    @pytest.mark.parametrize("count", [2, 30])
    def test_the_queries_do_not_grow_with_the_mountains(self, db, viewer_client, count):
        load(*(english_mountain(f"peak-{index:02d}") for index in range(count)))
        for index in range(0, count, 2):
            publish_translation(f"peak-{index:02d}")
        for index in range(1, count, 4):
            save_draft(f"peak-{index:02d}")
        viewer_client.get(LIST_URL)

        with CaptureQueriesContext(connection) as captured:
            assert viewer_client.get(LIST_URL, {"translation": "published"}).status_code == 200

        translation_reads = [q for q in captured if "mountain_translation" in q["sql"]]
        assert len(translation_reads) == 1
        assert len(captured) == 6


def region_rows(body):
    return re.findall(r'class="region-node__name" href="/studio/regions/([^/]+)/"', body)


def node_text(body, slug):
    start = body.index(f'href="/studio/regions/{slug}/"')
    return body[start : body.index("</li>", start) if "</li>" in body[start:] else len(body)]


@pytest.fixture
def regions(db):
    seed_regions(
        [
            region("andes"),
            region("cordillera-blanca", parent="andes"),
            region("glacier-group", parent="cordillera-blanca"),
            region("patagonian-andes", parent="andes"),
            region("himalayas"),
        ],
        mountains=(("glacier-peak", "glacier-group", "active"),),
    )
    for slug, name, source in (
        ("andes", "Andes", "Andes"),
        ("glacier-group", "Grupo glaciar", "Glacier Group"),
        ("patagonian-andes", "Andes patagónicos", "Old name"),
    ):
        MountainRegionTranslationRecord.objects.create(
            region=MountainRegionRecord.objects.get(slug=slug),
            locale="es",
            name=name,
            name_source=source,
        )


class TestRegionList:
    def test_a_viewer_and_an_editor_read_it(self, regions, viewer_client, editor_client):
        for client in (viewer_client, editor_client):
            assert client.get(REGION_LIST).status_code == 200

    def test_each_region_shows_missing_translated_and_needs_review(self, regions, viewer_client):
        body = text_of(viewer_client.get(REGION_LIST))

        assert "No Spanish name" in node_text(body, "himalayas")
        assert "Spanish name</span>" in node_text(body, "glacier-group")
        assert "Needs review" in node_text(body, "patagonian-andes")
        assert "Needs review" not in node_text(body, "glacier-group")

    def test_each_region_links_to_its_spanish_name_page(self, regions, viewer_client):
        body = text_of(viewer_client.get(REGION_LIST))

        assert 'href="/studio/regions/himalayas/translations/es/"' in body
        assert "/translations/pt/" not in body

    @pytest.mark.parametrize(
        ("key", "expected"),
        [
            ("not-translated", ["andes", "cordillera-blanca", "himalayas"]),
            ("translated", ["andes", "cordillera-blanca", "glacier-group", "patagonian-andes"]),
            ("needs-review", ["andes", "patagonian-andes"]),
        ],
    )
    def test_a_filter_keeps_the_ancestors_of_what_matches(
        self, regions, viewer_client, key, expected
    ):
        body = text_of(viewer_client.get(REGION_LIST, {"translation": key}))

        assert region_rows(body) == expected

    def test_an_ancestor_that_does_not_match_is_labelled_as_context(self, regions, viewer_client):
        body = text_of(viewer_client.get(REGION_LIST, {"translation": "translated"}))

        assert "Context only" in node_text(body, "cordillera-blanca")
        assert "Context only" not in node_text(body, "glacier-group")
        assert re.search(r"region-node--match[^>]*>(?:(?!<li).)*?glacier-group", body, re.S)

    def test_the_hierarchy_is_still_nested_and_balanced(self, regions, viewer_client):
        body = text_of(viewer_client.get(REGION_LIST, {"translation": "translated"}))

        for tag in ("ul", "li", "details"):
            assert len(re.findall(rf"<{tag}[\s>]", body)) == body.count(f"</{tag}>"), tag
        assert '<details class="region-node__details"' in body

    def test_it_combines_with_the_search(self, regions, viewer_client):
        body = text_of(
            viewer_client.get(REGION_LIST, {"translation": "translated", "q": "glacier"})
        )

        assert region_rows(body) == ["andes", "cordillera-blanca", "glacier-group"]

    def test_a_filter_with_no_match_says_so(self, regions, viewer_client):
        MountainRegionTranslationRecord.objects.all().delete()

        body = text_of(viewer_client.get(REGION_LIST, {"translation": "translated"}))

        assert "No regions match" in body

    def test_the_summary_separates_the_regions_in_use_from_the_whole_taxonomy(
        self, regions, viewer_client
    ):
        body = text_of(viewer_client.get(REGION_LIST, {"translation": "needs-review"}))
        summary = summary_of(body)

        assert "In use: 3 regions" in summary
        assert "All 5 regions" in summary
        assert re.search(
            r"With a Spanish name</dt><dd><span[^>]*>2</span> of <span[^>]*>3</span>", summary
        )
        assert summary == summary_of(text_of(viewer_client.get(REGION_LIST)))

    def test_the_chips_count_the_regions_that_match_the_search(self, regions, viewer_client):
        body = text_of(viewer_client.get(REGION_LIST, {"q": "andes"}))
        nav = body[body.index('aria-label="Filter by Spanish name"') :]

        assert re.search(r"All regions <span[^>]*>2</span>", nav)

    def test_the_queries_do_not_grow_with_the_regions(self, regions, viewer_client):
        def count():
            with CaptureQueriesContext(connection) as captured:
                viewer_client.get(REGION_LIST, {"translation": "translated"})

            return len(captured)

        before = count()
        for index in range(25):
            seed_regions([region(f"extra-{index}", parent="himalayas")])

        assert count() == before

    def test_a_region_with_no_article_is_a_translated_region(self, regions, viewer_client):
        body = text_of(viewer_client.get(REGION_LIST, {"translation": "translated"}))

        assert "glacier-group" in region_rows(body)
        assert LocalizedText  # the article is not part of the coverage question
