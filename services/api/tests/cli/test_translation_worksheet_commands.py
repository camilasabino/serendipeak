import hashlib
import io
import stat

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection
from django.test.utils import CaptureQueriesContext

from config import composition
from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.catalog.translation_worksheet import MAX_WORKSHEET_BYTES, MOUNTAIN_COLUMNS
from serendipeak.persistence.models import (
    MountainCountryRecord,
    MountainImageRecord,
    MountainRecord,
    MountainRegionRecord,
    MountainRegionTranslationRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)
from tests.support.regions import region_path
from tests.support.translated_catalog import (
    english_mountain,
    load,
    publish_translation,
    save_draft,
    set_english,
    state_of,
)
from tests.support.worksheets import cells, edited, records, written

pytestmark = pytest.mark.django_db


def run(command, *arguments):
    stdout, stderr = io.StringIO(), io.StringIO()
    call_command(command, *arguments, stdout=stdout, stderr=stderr)

    return stdout.getvalue(), stderr.getvalue()


def failure(command, *arguments):
    stdout, stderr = io.StringIO(), io.StringIO()
    with pytest.raises(CommandError) as raised:
        call_command(command, *arguments, stdout=stdout, stderr=stderr)

    return str(raised.value), stdout.getvalue(), stderr.getvalue()


def export(tmp_path, *arguments, name="worksheet.csv"):
    path = tmp_path / name
    run("export_translation_worksheet", "--output", str(path), *arguments)

    return path


def import_(path, *arguments):
    return run("import_translation_drafts", "--input", str(path), *arguments)


def import_fails(path, *arguments):
    return failure("import_translation_drafts", "--input", str(path), *arguments)


def database_state():
    """Everything an import could write, in a comparable form."""
    return (
        list(MountainRecord.objects.order_by("slug").values()),
        list(MountainTranslationRecord.objects.order_by("mountain_id", "locale").values()),
        list(MountainTranslationDraftRecord.objects.order_by("mountain_id", "locale").values()),
        list(MountainRegionTranslationRecord.objects.order_by("region_id", "locale").values()),
    )


def three_mountains():
    load(
        english_mountain("peak-a"),
        english_mountain("peak-b"),
        english_mountain("peak-c"),
    )


def translated(path, edits=None, clears=(), **columns):
    path.write_text(
        edited(path.read_text(encoding="utf-8"), edits, clears, **columns), encoding="utf-8"
    )

    return path


class TestExport:
    def test_it_lists_the_published_mountains_by_slug_with_their_fields(self, tmp_path):
        load(
            english_mountain("b-peak"),
            english_mountain("a-peak"),
            english_mountain("unlisted", status=MountainStatus.INACTIVE),
            english_mountain("draft-peak", status=MountainStatus.DRAFT),
        )

        stdout, _ = run("export_translation_worksheet", "--output", str(tmp_path / "w.csv"))

        rows = records((tmp_path / "w.csv").read_text(encoding="utf-8"))
        assert [(row["slug"], row["field"]) for row in rows] == [
            (slug, field)
            for slug in ("a-peak", "b-peak")
            for field in ("name", "summary", "description")
        ]
        assert "2 mountains, 6 rows" in stdout
        assert "status active" in stdout

    @pytest.mark.parametrize(
        ("statuses", "slugs"),
        [
            (["all"], ["a-peak", "draft-peak", "unlisted"]),
            (["inactive"], ["unlisted"]),
            (["draft", "inactive"], ["draft-peak", "unlisted"]),
        ],
    )
    def test_other_statuses_are_asked_for_explicitly(self, tmp_path, statuses, slugs):
        load(
            english_mountain("a-peak"),
            english_mountain("unlisted", status=MountainStatus.INACTIVE),
            english_mountain("draft-peak", status=MountainStatus.DRAFT),
        )
        arguments = [argument for status in statuses for argument in ("--status", status)]

        path = export(tmp_path, *arguments)

        found = sorted({row["slug"] for row in records(path.read_text(encoding="utf-8"))})
        assert found == slugs

    def test_a_batch_is_chosen_by_slug_and_every_slug_must_be_in_scope(self, tmp_path):
        load(english_mountain("a-peak"), english_mountain("b-peak"), english_mountain("c-peak"))

        path = export(tmp_path, "--slug", "c-peak", "--slug", "a-peak")

        assert {row["slug"] for row in records(path.read_text(encoding="utf-8"))} == {
            "a-peak",
            "c-peak",
        }
        message, _, _ = failure(
            "export_translation_worksheet",
            "--output",
            str(tmp_path / "other.csv"),
            "--slug",
            "missing",
        )
        assert "missing" in message
        assert not (tmp_path / "other.csv").exists()

    def test_a_slug_outside_the_selected_statuses_is_refused(self, tmp_path):
        load(english_mountain("draft-peak", status=MountainStatus.DRAFT))

        message, _, _ = failure(
            "export_translation_worksheet",
            "--output",
            str(tmp_path / "w.csv"),
            "--slug",
            "draft-peak",
        )

        assert "draft-peak" in message and "active" in message

    def test_it_carries_the_english_the_stored_translations_and_their_versions(self, tmp_path):
        three_mountains()
        publish_translation("peak-c")
        save_draft("peak-b")
        state = state_of("peak-b")

        path = export(tmp_path)

        text = path.read_text(encoding="utf-8")
        row = cells(text, "peak-b", "summary")
        assert row["english"] == "A tall peak."
        assert row["draft"] == "Un pico alto."
        assert row["draft_review"] == "current"
        assert row["draft_source"] == "A tall peak."
        assert row["published"] == ""
        assert row["draft_updated_at"] == state.draft.updated_at.isoformat()
        assert row["mountain_id"] == str(state.mountain_id)
        published = cells(text, "peak-c", "description")
        assert published["published"] == "Primer párrafo.\n\nSegundo párrafo."
        assert published["published_at"] != ""

    def test_it_keeps_accents_paragraphs_quotes_and_delimiters(self, tmp_path):
        load(
            english_mountain(
                "tricky",
                name='Pico "Ñandú", café',
                summary="Una cumbre; ¿cuál? — ñandú.",
                description='Uno, dos.\n\nTres "cuatro"\n\n=SUM(1)',
            )
        )

        path = export(tmp_path)

        text = path.read_text(encoding="utf-8")
        assert cells(text, "tricky", "name")["english"] == 'Pico "Ñandú", café'
        assert cells(text, "tricky", "description")["english"] == (
            'Uno, dos.\n\nTres "cuatro"\n\n=SUM(1)'
        )

    def test_the_same_catalog_gives_the_same_file(self, tmp_path):
        three_mountains()
        publish_translation("peak-c")

        first = export(tmp_path, name="one.csv").read_bytes()
        second = export(tmp_path, name="two.csv").read_bytes()

        assert first == second

    def test_an_empty_catalog_gives_the_header_alone(self, tmp_path):
        stdout, _ = run("export_translation_worksheet", "--output", str(tmp_path / "w.csv"))

        assert (tmp_path / "w.csv").read_text(encoding="utf-8") == ",".join(MOUNTAIN_COLUMNS) + "\n"
        assert "0 mountains, 0 rows" in stdout

    def test_it_writes_nothing_to_the_database(self, tmp_path):
        three_mountains()
        publish_translation("peak-c")
        before = database_state()

        export(tmp_path)

        assert database_state() == before

    def test_the_file_is_private_and_never_replaces_another(self, tmp_path):
        three_mountains()
        path = export(tmp_path)

        assert stat.S_IMODE(path.stat().st_mode) == 0o600
        before = path.read_bytes()
        message, _, _ = failure("export_translation_worksheet", "--output", str(path))
        assert "already exists" in message
        assert path.read_bytes() == before

    def test_a_path_inside_the_repository_is_refused(self):
        inside = composition.SERVICE_ROOT / "worksheet.csv"

        message, _, _ = failure("export_translation_worksheet", "--output", str(inside))

        assert "inside the repository" in message
        assert not inside.exists()

    def test_only_editorial_locales_are_offered(self, tmp_path):
        message, _, _ = failure(
            "export_translation_worksheet", "--output", str(tmp_path / "w.csv"), "--locale", "pt"
        )

        assert "'pt'" in message
        assert not (tmp_path / "w.csv").exists()

    @pytest.mark.parametrize("count", [2, 8])
    def test_the_read_takes_one_query_however_many_mountains(self, count):
        load(*(english_mountain(f"peak-{n}") for n in range(count)))
        export_mountains = composition.build_export_mountain_worksheet()

        with CaptureQueriesContext(connection) as queries:
            export_mountains.execute("es", statuses=(MountainStatus.ACTIVE,))

        assert len(queries) == 1


class TestRegionExport:
    def test_it_lists_every_region_with_its_path_and_name(self, tmp_path):
        load(
            english_mountain(
                "peak", region=region_path("World", LocalizedText(en="Andes", es="Andes"))
            )
        )
        MountainRegionRecord.objects.filter(slug="andes").update(name_es="Andes")

        path = export(tmp_path, "--entities", "regions")

        rows = {row["slug"]: row for row in records(path.read_text(encoding="utf-8"))}
        assert rows["andes"]["path"] == "World > Andes"
        assert rows["andes"]["required"] == "yes"
        assert rows["world"]["path"] == "World"

    def test_it_cannot_be_imported(self, tmp_path):
        load(english_mountain("peak", region=region_path("World", LocalizedText(en="Andes"))))
        path = export(tmp_path, "--entities", "regions")

        message, _, _ = import_fails(path)

        assert "region worksheet" in message

    def test_mountain_filters_do_not_apply_to_it(self, tmp_path):
        message, _, _ = failure(
            "export_translation_worksheet",
            "--output",
            str(tmp_path / "w.csv"),
            "--entities",
            "regions",
            "--status",
            "all",
        )

        assert "not regions" in message


class TestDryRun:
    def worksheet(self, tmp_path):
        three_mountains()
        publish_translation("peak-c")
        save_draft("peak-b")
        path = export(tmp_path)

        return translated(
            path,
            {
                ("peak-a", "name"): "Pico A",
                ("peak-a", "summary"): "Un pico para A.",
                ("peak-b", "summary"): "Un pico para B.",
                ("peak-c", "description"): "Otro párrafo.",
            },
        )

    def test_it_is_the_default_and_changes_nothing(self, tmp_path):
        path = self.worksheet(tmp_path)
        before = database_state()

        stdout, stderr = import_(path)

        assert database_state() == before
        assert "Dry run: nothing was written" in stdout
        assert "Drafts to write: 2 created, 1 updated" in stdout
        assert "Rows: 4 set, 0 cleared" in stdout
        assert stderr == ""

    def test_it_reports_the_checksum_a_later_apply_can_require(self, tmp_path):
        path = self.worksheet(tmp_path)

        stdout, _ = import_(path)

        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert f"Worksheet sha256: {digest}" in stdout

    def test_it_lists_the_drafts_that_still_cannot_be_published(self, tmp_path):
        path = self.worksheet(tmp_path)

        stdout, _ = import_(path)

        assert "(editorial work, not errors): 1." in stdout
        assert "peak-a: description missing" in stdout
        assert "peak-b:" not in stdout

    def test_it_never_prints_the_translated_text(self, tmp_path):
        path = self.worksheet(tmp_path)

        stdout, stderr = import_(path)

        assert "Un pico para A." not in stdout + stderr

    def test_a_worksheet_that_cannot_be_imported_fails_with_every_problem(self, tmp_path):
        path = self.worksheet(tmp_path)
        text = path.read_text(encoding="utf-8")
        rows = records(path.read_text(encoding="utf-8"))
        rows[0]["clear"] = "maybe"
        rows[1]["mountain_id"] = "nope"
        path.write_text(written(rows), encoding="utf-8")
        assert text != path.read_text(encoding="utf-8")

        message, _, stderr = import_fails(path)

        assert "cannot be imported" in message
        assert "row 2 peak-a name: invalid-clear" in stderr
        assert "row 3 peak-a summary: invalid-mountain-id" in stderr


class TestApply:
    def prepared(self, tmp_path):
        three_mountains()
        publish_translation("peak-c")
        save_draft("peak-b")
        path = export(tmp_path)
        translated(
            path,
            {
                ("peak-a", "name"): "Pico A",
                ("peak-a", "summary"): "Un pico para A.",
                ("peak-b", "summary"): "Un pico para B.",
                ("peak-c", "description"): "Otro párrafo.",
            },
        )

        return path

    def test_it_writes_working_drafts_and_nothing_else(self, tmp_path):
        path = self.prepared(tmp_path)
        published_before = list(MountainTranslationRecord.objects.order_by("pk").values())
        english_before = list(
            MountainRecord.objects.order_by("slug").values(
                "slug", "name_en", "summary_en", "description_en", "status"
            )
        )

        stdout, _ = import_(path, "--apply")

        assert "Drafts written: 2 created, 1 updated" in stdout
        assert state_of("peak-a").draft.text.name == "Pico A"
        assert state_of("peak-b").draft.text.summary == "Un pico para B."
        assert state_of("peak-b").draft.text.name == "Pico Alto"
        copied = state_of("peak-c")
        assert copied.draft.text.description == "Otro párrafo."
        assert copied.draft.text.name == "Pico Alto"
        assert list(MountainTranslationRecord.objects.order_by("pk").values()) == published_before
        assert (
            list(
                MountainRecord.objects.order_by("slug").values(
                    "slug", "name_en", "summary_en", "description_en", "status"
                )
            )
            == english_before
        )

    def test_the_published_translation_keeps_the_columns_and_the_draft_alone_changes_them(
        self, tmp_path
    ):
        path = self.prepared(tmp_path)

        import_(path, "--apply")

        published = MountainRecord.objects.get(slug="peak-c")
        assert published.description_es == "Primer párrafo.\n\nSegundo párrafo."
        drafted = MountainRecord.objects.get(slug="peak-a")
        assert (drafted.name_es, drafted.summary_es) == ("Pico A", "Un pico para A.")

    def test_the_audit_accepts_what_it_wrote(self, tmp_path):
        path = self.prepared(tmp_path)
        import_(path, "--apply")

        stdout, _ = run("check_translations")

        assert "The stored translation data is consistent." in stdout

    def test_english_that_changed_after_the_export_leaves_the_text_needing_review(self, tmp_path):
        path = self.prepared(tmp_path)
        set_english("peak-a", summary_en="A very tall peak.")

        stdout, _ = import_(path)

        assert "changed since the worksheet: 1" in stdout
        assert "row 3 peak-a summary" in stdout

        import_(path, "--apply")

        state = state_of("peak-a")
        assert state.draft.text.summary_source == "A tall peak."
        assert [field.value for field in state.draft_fields_needing_review] == [
            "summary",
            "description",
        ]
        audit, _ = run("check_translations")
        assert "peak-a [es] draft-needs-review: summary" in audit

    def test_importing_the_same_worksheet_again_changes_nothing(self, tmp_path):
        path = self.prepared(tmp_path)
        import_(path, "--apply")
        after_first = database_state()

        stdout, _ = import_(path, "--apply")

        assert database_state() == after_first
        assert "Drafts written: 0 created, 0 updated; 3 unchanged" in stdout

    def test_a_draft_edited_after_the_export_stops_the_whole_import(self, tmp_path):
        path = self.prepared(tmp_path)
        save_draft("peak-b", TranslationTexts(name="Pico Otro", summary="Un pico otro."))
        before = database_state()

        message, stdout, stderr = import_fails(path, "--apply")

        assert "nothing was written" in message
        assert "CONFLICT row 6 peak-b summary: conflict: the draft was edited" in stderr
        assert database_state() == before

    def test_a_translation_published_after_the_export_is_not_replaced_or_copied(self, tmp_path):
        path = self.prepared(tmp_path)
        publish_translation("peak-b")
        before = database_state()

        message, _, stderr = import_fails(path, "--apply")

        assert "a translation was published" in stderr
        assert database_state() == before

    def test_the_other_locale_is_left_alone(self, tmp_path):
        three_mountains()
        MountainTranslationDraftRecord.objects.create(
            mountain=MountainRecord.objects.get(slug="peak-a"), locale="pt", name="Pico PT"
        )
        path = export(tmp_path)
        translated(path, {("peak-a", "name"): "Pico A"})
        portuguese = list(MountainTranslationDraftRecord.objects.filter(locale="pt").values())

        import_(path, "--apply")

        assert list(MountainTranslationDraftRecord.objects.filter(locale="pt").values()) == (
            portuguese
        )

    def test_a_checksum_other_than_the_file_s_is_refused_before_anything_is_read(self, tmp_path):
        path = self.prepared(tmp_path)
        before = database_state()

        message, stdout, _ = import_fails(path, "--apply", "--sha256", "0" * 64)

        assert "not the file reviewed" in message
        assert database_state() == before

    def test_the_checksum_of_the_reviewed_file_lets_it_through(self, tmp_path):
        path = self.prepared(tmp_path)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()

        import_(path, "--apply", "--sha256", digest.upper())

        assert state_of("peak-a").draft is not None

    def test_a_mountain_deleted_after_the_export_stops_the_import(self, tmp_path):
        path = self.prepared(tmp_path)
        MountainImageRecord.objects.filter(mountain__slug="peak-a").delete()
        MountainCountryRecord.objects.filter(mountain__slug="peak-a").delete()
        MountainRecord.objects.filter(slug="peak-a").delete()
        before = database_state()

        _, _, stderr = import_fails(path, "--apply")

        assert "row 2 peak-a name: unknown-mountain" in stderr
        assert database_state() == before

    def test_a_slug_changed_after_the_export_is_only_noted(self, tmp_path):
        path = self.prepared(tmp_path)
        MountainRecord.objects.filter(slug="peak-a").update(slug="renamed-a")

        stdout, _ = import_(path, "--apply")

        assert "NOTE row 2 renamed-a name: slug-changed" in stdout
        assert MountainTranslationDraftRecord.objects.filter(mountain__slug="renamed-a").exists()


class TestFiles:
    def test_a_missing_file(self, tmp_path):
        message, _, _ = import_fails(tmp_path / "missing.csv")

        assert "cannot read" in message

    def test_a_file_that_is_not_utf8(self, tmp_path):
        path = tmp_path / "w.csv"
        path.write_bytes(",".join(MOUNTAIN_COLUMNS).encode() + b"\n\xff\xfe\n")

        message, _, _ = import_fails(path)

        assert "not valid UTF-8" in message

    def test_a_file_over_the_size_limit(self, tmp_path):
        path = tmp_path / "w.csv"
        path.write_bytes(b"x" * (MAX_WORKSHEET_BYTES + 1))

        message, _, _ = import_fails(path)

        assert "larger than" in message

    def test_another_schema_version(self, tmp_path):
        three_mountains()
        path = export(tmp_path)
        translated(path, schema="serendipeak/mountain-translation-worksheet/2")

        message, _, _ = import_fails(path)

        assert "unsupported worksheet schema" in message

    def test_portuguese_is_not_imported(self, tmp_path):
        three_mountains()
        path = export(tmp_path)
        translated(path, {("peak-a", "name"): "Pico"}, locale="pt")

        message, _, _ = import_fails(path, "--apply")

        assert "'pt'" in message
        assert not MountainTranslationDraftRecord.objects.exists()

    def test_a_byte_order_mark_from_a_spreadsheet_is_accepted(self, tmp_path):
        three_mountains()
        path = export(tmp_path)
        translated(path, {("peak-a", "name"): "Pico A"})
        path.write_bytes(b"\xef\xbb\xbf" + path.read_bytes())

        import_(path, "--apply")

        assert state_of("peak-a").draft.text.name == "Pico A"

    def test_a_worksheet_of_nothing_is_a_valid_no_op(self, tmp_path):
        path = tmp_path / "w.csv"
        path.write_text(",".join(MOUNTAIN_COLUMNS) + "\n", encoding="utf-8")

        stdout, _ = import_(path, "--apply")

        assert "0 rows" in stdout


class TestEndToEnd:
    def test_a_catalog_translated_by_worksheet_survives_a_snapshot_round_trip(self, tmp_path):
        three_mountains()
        publish_translation("peak-c")
        path = export(tmp_path)
        translated(
            path,
            {("peak-a", "name"): "Pico A", ("peak-c", "summary"): "Un pico nuevo."},
            clears=[],
        )
        import_(path, "--apply")
        snapshot = tmp_path / "snapshot.json"
        stdout, _ = run("export_catalog_snapshot", "--output", str(snapshot))
        checksum = stdout.split("content_sha256: ")[1].strip()
        before = database_state()

        _empty()
        run("load_catalog_snapshot", "--input", str(snapshot), "--sha256", checksum)

        restored = database_state()
        assert [row["slug"] for row in restored[0]] == [row["slug"] for row in before[0]]
        assert [row["name"] for row in restored[2]] == [row["name"] for row in before[2]]
        assert state_of("peak-c").published.text.summary == "Un pico alto."
        assert state_of("peak-c").draft.text.summary == "Un pico nuevo."
        verified, _ = run("verify_catalog_snapshot", "--input", str(snapshot), "--sha256", checksum)
        assert verified


def _empty():
    MountainImageRecord.objects.all().delete()
    MountainCountryRecord.objects.all().delete()
    MountainTranslationRecord.objects.all().delete()
    MountainTranslationDraftRecord.objects.all().delete()
    MountainRecord.objects.all().delete()
    MountainRegionTranslationRecord.objects.all().delete()
    MountainRegionRecord.objects.filter(parent__isnull=False).delete()
    MountainRegionRecord.objects.all().delete()
