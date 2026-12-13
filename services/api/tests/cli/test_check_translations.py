import io
from uuid import uuid4

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection
from django.test.utils import CaptureQueriesContext

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import (
    MountainRecord,
    MountainRegionRecord,
    MountainRegionTranslationRecord,
)
from tests.support.regions import region_path
from tests.support.translated_catalog import (
    SPANISH,
    english_mountain,
    load,
    publish_translation,
    save_draft,
    set_english,
    start_working_copy,
)

pytestmark = pytest.mark.django_db


def run(*arguments):
    stdout, stderr = io.StringIO(), io.StringIO()
    call_command("check_translations", *arguments, stdout=stdout, stderr=stderr)

    return stdout.getvalue(), stderr.getvalue()


def failure(*arguments):
    stdout, stderr = io.StringIO(), io.StringIO()
    with pytest.raises(CommandError) as raised:
        call_command("check_translations", *arguments, stdout=stdout, stderr=stderr)

    return str(raised.value), stdout.getvalue(), stderr.getvalue()


def named_region(name="Andes"):
    return region_path("World", LocalizedText(en=name, es=name))


def translated_catalog():
    """Two published mountains, fully translated and current, in a named region."""
    load(
        english_mountain("peak-a", region=named_region()),
        english_mountain("peak-b", region=named_region()),
    )
    publish_translation("peak-a")
    publish_translation("peak-b")
    MountainRegionTranslationRecord.objects.update(name_source="Andes")
    for region in MountainRegionRecord.objects.filter(slug="world"):
        MountainRegionTranslationRecord.objects.update_or_create(
            region=region, locale="es", defaults={"name": "Mundo", "name_source": "World"}
        )
    MountainRegionRecord.objects.filter(slug="world").update(name_es="Mundo")


class TestCoverageReport:
    def test_it_reports_the_launch_coverage_and_the_editorial_counts(self):
        load(
            english_mountain("published-current"),
            english_mountain("published-missing"),
            english_mountain("unlisted", status=MountainStatus.INACTIVE),
            english_mountain("draft-mountain", status=MountainStatus.DRAFT),
        )
        publish_translation("published-current")
        save_draft("unlisted")

        stdout, stderr = run()

        assert "Launch coverage, over the 2 published mountains" in stdout
        assert "with a published translation: 1 of 2 (50.0%)" in stdout
        assert "with a complete, valid and current one: 1 of 2 (50.0%)" in stdout
        assert "without a published translation: 1" in stdout
        assert "over all 4 mountains of any status" in stdout
        assert (
            "not translated 2, draft only 1, published 1, published with a working draft 0"
            in stdout
        )
        assert stderr.count("Integrity failures: 0") == 1

    def test_it_reports_an_empty_catalog_without_failing(self):
        stdout, _ = run()

        assert "over the 0 published mountains" in stdout
        assert "with a published translation: 0 of 0\n" in stdout
        assert "%" not in stdout.split("Regions")[0]
        assert "The stored translation data is consistent." in stdout

    def test_it_reports_regions_in_use_apart_from_the_rest(self):
        load(
            english_mountain("a", region=region_path("World", "Andes")),
            english_mountain(
                "hidden", status=MountainStatus.DRAFT, region=region_path("World", "Alps")
            ),
        )

        stdout, _ = run()

        assert "all 3 regions: named 0, missing 3, needing review 0" in stdout
        assert (
            "the 2 shown by published mountains, with their ancestors: named 0, missing 2" in stdout
        )
        assert "region andes [es] missing-name: used by published mountains" in stdout
        assert "region alps [es] missing-name: not in use" in stdout

    def test_missing_translations_are_findings_and_never_a_failure(self):
        load(english_mountain("peak"))

        stdout, _ = run()

        assert "mountain peak [es] missing-published: has no draft" in stdout
        assert "The stored translation data is consistent." in stdout

    def test_it_lists_what_each_kind_of_work_is(self):
        load(
            english_mountain("stale"),
            english_mountain("blocked"),
            english_mountain("draft-stale"),
            english_mountain("incomplete"),
        )
        publish_translation("stale")
        set_english("stale", summary_en="Another summary.")
        publish_translation("draft-stale")
        start_working_copy("draft-stale")
        set_english("draft-stale", name_en="Renamed")
        save_draft("blocked", SPANISH.__class__(name="Solo nombre"))
        publish_translation("incomplete")
        set_english("incomplete", summary_en=None, summary_es=None)

        stdout, _ = run()

        assert "mountain stale [es] published-needs-review: summary" in stdout
        assert "mountain blocked [es] draft-blocked: summary missing, description missing" in stdout
        assert "mountain draft-stale [es] draft-needs-review: name" in stdout
        assert "mountain draft-stale [es] published-needs-review: name" in stdout
        assert "mountain incomplete [es] published-incomplete: summary without_english" in stdout

    def test_the_output_is_deterministic(self):
        load(english_mountain("b"), english_mountain("a"), english_mountain("c"))

        assert run() == run()
        findings = [line for line in run()[0].splitlines() if "missing-published" in line]
        assert findings == sorted(findings)


class TestIntegrity:
    def test_a_consistent_catalog_passes(self):
        translated_catalog()

        stdout, stderr = run()

        assert "The stored translation data is consistent." in stdout
        assert "Integrity failures: 0" in stderr

    def test_a_mountain_column_that_differs_from_its_records_fails(self):
        translated_catalog()
        MountainRecord.objects.filter(slug="peak-a").update(name_es="Tampered")

        message, _, stderr = failure()

        assert message == "1 integrity failure(s) in the es translations"
        assert (
            "mountain peak-a [es] mirror-diverges: name column holds 'Tampered' but the "
            "translation records give 'Pico Alto'"
        ) in stderr

    def test_a_portuguese_column_that_differs_fails_too(self):
        translated_catalog()
        MountainRecord.objects.filter(slug="peak-a").update(summary_pt="Um pico.")

        _, _, stderr = failure()

        assert "mountain peak-a [pt] mirror-diverges: summary column holds 'Um pico.'" in stderr
        assert "the translation records give nothing" in stderr

    def test_a_region_name_column_that_differs_fails(self):
        translated_catalog()
        MountainRegionRecord.objects.filter(slug="andes").update(name_es="Otro")

        _, _, stderr = failure()

        assert "region andes [es] mirror-diverges: name column holds 'Otro'" in stderr

    def test_existing_portuguese_data_is_preserved_and_consistent(self):
        load(
            english_mountain("peak", name=LocalizedText(en="Peak", pt="Pico")),
            english_mountain(
                "other", region=region_path("World", LocalizedText(en="Alps", pt="Alpes"))
            ),
        )

        stdout, stderr = run()

        assert "The stored translation data is consistent." in stdout
        assert "[pt]" not in stderr

    def test_a_published_translation_wins_over_the_draft_in_the_columns(self):
        load(english_mountain("peak"))
        publish_translation("peak")
        start_working_copy("peak")
        save_draft(
            "peak",
            SPANISH.__class__(
                name="Nombre nuevo", summary="Un pico alto.", description=SPANISH.description
            ),
        )

        stdout, _ = run()

        assert "The stored translation data is consistent." in stdout
        assert MountainRecord.objects.get(slug="peak").name_es == "Pico Alto"

    def test_a_translation_kept_after_the_english_was_removed_is_not_corruption(self):
        load(english_mountain("peak"))
        publish_translation("peak")
        set_english(
            "peak", summary_en=None, summary_es=None, description_en=None, description_es=None
        )

        stdout, _ = run()

        assert "The stored translation data is consistent." in stdout
        assert "published-incomplete" in stdout

    def test_a_valid_partial_draft_is_not_corruption(self):
        load(english_mountain("peak"))
        save_draft("peak", SPANISH.__class__(name="Solo nombre"))

        stdout, _ = run()

        assert "The stored translation data is consistent." in stdout

    def test_an_optional_article_missing_is_not_a_finding(self):
        translated_catalog()

        stdout, _ = run()

        assert "andes" not in stdout.split("Editorial findings")[1]


class TestRegionNames:
    def two_siblings(self, andes, alps):
        load(
            english_mountain("a", region=region_path("World", "Andes")),
            english_mountain("b", region=region_path("World", "Alps")),
        )
        for slug, name in (("andes", andes), ("alps", alps)):
            if name is None:
                continue
            region = MountainRegionRecord.objects.get(slug=slug)
            MountainRegionTranslationRecord.objects.create(
                region=region, locale="es", name=name, name_source=region.name_en
            )
            MountainRegionRecord.objects.filter(slug=slug).update(name_es=name)

    def test_two_siblings_served_under_one_spanish_name_are_a_finding(self):
        self.two_siblings("Cordillera", "cordillera")

        stdout, _ = run()

        assert "regions alps, andes [es] name-collision: siblings served as 'cordillera'" in stdout

    def test_a_translation_equal_to_a_siblings_english_name_collides(self):
        self.two_siblings("Alps", None)

        stdout, _ = run()

        assert "regions alps, andes [es] name-collision" in stdout

    def test_roots_with_one_name_do_not_collide(self):
        load(
            english_mountain("a", region=region_path("Left")),
            english_mountain("b", region=region_path("Right")),
        )
        for region in MountainRegionRecord.objects.all():
            MountainRegionTranslationRecord.objects.create(
                region=region, locale="es", name="Mismo", name_source=region.name_en
            )
            MountainRegionRecord.objects.filter(pk=region.pk).update(name_es="Mismo")

        stdout, _ = run()

        assert "name-collision" not in stdout

    def test_portuguese_collisions_are_noted_and_never_blocking(self):
        load(
            english_mountain("a", region=region_path("World", "Andes")),
            english_mountain("b", region=region_path("World", "Alps")),
        )
        for slug in ("andes", "alps"):
            region = MountainRegionRecord.objects.get(slug=slug)
            MountainRegionTranslationRecord.objects.create(
                region=region, locale="pt", name="Cordilheira", name_source=None
            )
            MountainRegionRecord.objects.filter(slug=slug).update(name_pt="Cordilheira")

        stdout, _ = run()

        assert (
            "regions alps, andes [pt] name-collision: siblings served as 'cordilheira' "
            "(kept from earlier data, not served)"
        ) in stdout
        assert "The stored translation data is consistent." in stdout

    def test_a_name_that_needs_review_is_a_finding(self):
        translated_catalog()
        MountainRegionRecord.objects.filter(slug="andes").update(name_en="Andean Range")

        stdout, _ = run()

        assert "region andes [es] name-needs-review: English changed" in stdout


class TestRequireComplete:
    def test_a_complete_catalog_passes(self):
        translated_catalog()

        stdout, _ = run("--require-complete")

        assert "Launch gaps: 0" in stdout

    def test_it_fails_while_a_published_mountain_has_no_translation(self):
        translated_catalog()
        MountainRecord.objects.filter(slug="peak-b").update(summary_en="Changed after review.")

        message, stdout, _ = failure("--require-complete")

        assert message == "the catalog is not ready to launch in es: 1 gap(s) remain"
        assert "mountain peak-b [es] not-launch-ready: needs review: summary" in stdout

    def test_it_fails_for_a_region_in_use_without_a_name(self):
        translated_catalog()
        MountainRegionTranslationRecord.objects.filter(region__slug="andes").delete()
        MountainRegionRecord.objects.filter(slug="andes").update(name_es=None)

        message, stdout, _ = failure("--require-complete")

        assert "region andes [es] not-launch-ready: no name" in stdout
        assert "1 gap(s)" in message

    def test_a_region_nobody_shows_does_not_block_a_launch(self):
        translated_catalog()
        MountainRegionRecord.objects.create(id=uuid4(), slug="unused", name_en="Unused")

        stdout, _ = run("--require-complete")

        assert "Launch gaps: 0" in stdout

    def test_unlisted_and_draft_mountains_do_not_block_a_launch(self):
        translated_catalog()
        MountainRecord.objects.filter(slug="peak-b").update(status="inactive")
        MountainRecord.objects.filter(slug="peak-a").update(status="active")

        stdout, _ = run("--require-complete")

        assert "Launch gaps: 0" in stdout

    def test_a_spanish_name_collision_blocks_a_launch(self):
        translated_catalog()
        sibling = MountainRegionRecord.objects.get(slug="andes")
        MountainRegionRecord.objects.create(
            id=uuid4(), slug="alps", name_en="Alps", parent_id=sibling.parent_id
        )
        MountainRegionTranslationRecord.objects.create(
            region=MountainRegionRecord.objects.get(slug="alps"),
            locale="es",
            name="Andes",
            name_source="Alps",
        )
        MountainRegionRecord.objects.filter(slug="alps").update(name_es="Andes")

        message, stdout, _ = failure("--require-complete")

        assert "regions alps, andes [es] name-collision" in stdout
        assert "gap(s) remain" in message

    def test_the_default_run_does_not_fail_for_the_same_gaps(self):
        load(english_mountain("peak"))

        stdout, _ = run()

        assert "Launch gaps" not in stdout


class TestReadOnly:
    def test_it_changes_nothing(self):
        translated_catalog()
        load_before = DjangoCatalogStore().snapshot()

        with CaptureQueriesContext(connection) as captured:
            run("--require-complete")

        writes = [
            sql
            for query in captured
            if (sql := query["sql"]).lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE"))
        ]
        assert writes == []
        assert DjangoCatalogStore().snapshot() == load_before

    def test_it_also_changes_nothing_when_it_fails(self):
        translated_catalog()
        MountainRecord.objects.filter(slug="peak-a").update(name_es="Tampered")
        before = DjangoCatalogStore().snapshot()

        failure()

        assert DjangoCatalogStore().snapshot() == before
        assert MountainRecord.objects.get(slug="peak-a").name_es == "Tampered"


def test_only_editorial_locales_are_offered():
    message, _, _ = failure("--locale", "pt")

    assert "'pt' is not one of the editorial locales es" in message


def test_the_command_needs_no_external_service(settings):
    settings.MEDIA_S3_ENDPOINT_URL = "http://127.0.0.1:1"
    load(english_mountain("peak"))

    stdout, _ = run()

    assert "Translation audit for es" in stdout
