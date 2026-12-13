import csv
import io
from dataclasses import replace
from datetime import UTC, datetime, timedelta, timezone

import pytest

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.translation_coverage import RegionTranslationCoverage
from serendipeak.catalog.translation_worksheet import (
    MAX_WORKSHEET_ROWS,
    MOUNTAIN_COLUMNS,
    MOUNTAIN_WORKSHEET_SCHEMA,
    REGION_COLUMNS,
    REGION_WORKSHEET_SCHEMA,
    InvalidWorksheet,
    IssueKind,
    from_cell,
    parse_mountain_worksheet,
    render_region_worksheet,
    to_cell,
)
from serendipeak.catalog.translations import (
    MountainRegionTranslation,
    MountainTranslationText,
    RegionTranslationState,
    SourceText,
    TranslatedField,
    TranslationVersion,
    UnsupportedEditorialLocale,
)
from tests.support.coverage import (
    ENGLISH,
    draft,
    mountain_coverage,
    mountain_id,
    published,
    reviewed_text,
)
from tests.support.worksheets import cells, edited, records, rendered, written

PEAK = mountain_coverage("tall-peak")
FIELDS = ("name", "summary", "description")


def parsed(text):
    return parse_mountain_worksheet(text)


def codes(worksheet):
    return [(issue.row, issue.code) for issue in worksheet.issues]


class TestCells:
    @pytest.mark.parametrize(
        "text",
        [
            "Pico Alto",
            "=SUM(A1)",
            "+34 600",
            "-5 grados",
            "@usuario",
            "\tindentado",
            "'ya citado",
            "''dos",
            "'",
            "Línea\ncon salto",
            'con "comillas", comas; y tabs\t',
            "Ñandú — café ☃ 日本",
        ],
    )
    def test_a_text_survives_the_cell_exactly(self, text):
        assert from_cell(to_cell(text)) == text

    def test_a_text_a_spreadsheet_would_run_is_written_with_an_apostrophe(self):
        assert to_cell("=1+1") == "'=1+1"
        assert to_cell("'x") == "''x"
        assert to_cell("plain") == "plain"

    def test_an_empty_cell_is_no_text_and_absence_is_an_empty_cell(self):
        assert from_cell("") is None
        assert to_cell(None) == ""


class TestRendering:
    def test_a_mountain_has_a_row_per_field_that_has_english_or_a_translation(self):
        text = rendered(mountain_coverage("peak", source=SourceText("Peak", None, None)))

        assert [row["field"] for row in records(text)] == ["name"]

    def test_a_retained_translation_of_removed_english_keeps_its_row(self):
        source = SourceText(name="Peak", summary=None, description=None)
        text = rendered(
            mountain_coverage(
                "peak",
                source=source,
                draft=draft(MountainTranslationText(name="Pico", summary="Un pico.")),
            )
        )

        row = cells(text, "peak", "summary")

        assert row["english"] == ""
        assert row["draft"] == "Un pico."
        assert row["draft_review"] == "without-english"

    def test_the_header_is_the_schema_columns_and_the_rows_carry_identity_and_versions(self):
        coverage = mountain_coverage("peak", published=published(), draft=draft())
        text = rendered(coverage)

        assert next(csv.reader(io.StringIO(text))) == list(MOUNTAIN_COLUMNS)
        row = cells(text, "peak", "name")
        assert row["mountain_id"] == str(mountain_id("peak"))
        assert row["schema"] == MOUNTAIN_WORKSHEET_SCHEMA
        assert row["locale"] == "es"
        assert row["mountain_status"] == "active"
        assert row["draft_updated_at"] == coverage.state.draft.updated_at.isoformat()
        assert row["published_at"] == coverage.state.published.published_at.isoformat()
        assert row["translation"] == "" and row["clear"] == ""

    def test_the_review_columns_say_current_or_needs_review(self):
        stale = reviewed_text(summary_source="An older summary.")
        text = rendered(mountain_coverage(published=published(), draft=draft(stale)))

        assert cells(text, "tall-peak", "summary")["draft_review"] == "needs-review"
        assert cells(text, "tall-peak", "summary")["published_review"] == "current"
        assert cells(text, "tall-peak", "name")["draft_review"] == "current"
        assert cells(text, "tall-peak", "summary")["draft_source"] == "An older summary."

    def test_a_mountain_without_translations_has_empty_translation_columns(self):
        row = cells(rendered(PEAK), "tall-peak", "description")

        assert row["draft"] == row["published"] == ""
        assert row["draft_review"] == row["published_review"] == ""
        assert row["draft_updated_at"] == row["published_at"] == ""

    def test_the_output_is_deterministic_and_keeps_the_order_given(self):
        coverages = [mountain_coverage("b-peak"), mountain_coverage("a-peak")]

        assert rendered(*coverages) == rendered(*coverages)
        assert [row["slug"] for row in records(rendered(*coverages))][::3] == ["b-peak", "a-peak"]

    def test_an_empty_catalog_is_the_header_alone(self):
        text = rendered()

        assert text == ",".join(MOUNTAIN_COLUMNS) + "\n"
        assert parsed(text).rows == ()

    def test_unicode_quotes_delimiters_and_paragraphs_survive_a_round_trip(self):
        source = SourceText(
            name='Cerro "Fitz Roy", Chaltén',
            summary="Una cumbre; ¿cuál? — ñandú.",
            description='Primer párrafo, con coma.\n\nSegundo "párrafo"; café ☃.',
        )
        text = rendered(mountain_coverage("fitz-roy", source=source))

        by_field = {row["field"]: row for row in records(text)}

        assert by_field["name"]["english"] == source.name
        assert by_field["description"]["english"] == source.description
        assert [row.english for row in parsed(text).rows] == [
            source.name,
            source.summary,
            source.description,
        ]

    def test_a_formula_in_the_english_is_defused_for_the_spreadsheet_and_read_back_exactly(self):
        source = SourceText(name="=HYPERLINK(1)", summary="-5 degrees.", description=None)
        text = rendered(mountain_coverage("odd", source=source))

        assert cells(text, "odd", "name")["english"] == "'=HYPERLINK(1)"
        assert [row.english for row in parsed(text).rows] == ["=HYPERLINK(1)", "-5 degrees."]

    def test_timestamps_are_utc_whatever_the_zone_of_the_record(self):
        zone = timezone(timedelta(hours=-3))
        moment = datetime(2026, 12, 1, 9, 0, 0, 123456, tzinfo=zone)
        coverage = mountain_coverage(
            published=replace(published(), published_at=moment), draft=draft()
        )

        row = cells(rendered(coverage), "tall-peak", "name")

        assert row["published_at"] == "2026-12-01T12:00:00.123456+00:00"
        assert parsed(rendered(coverage)).rows[0].version.published_at == moment.astimezone(UTC)


class TestRegionWorksheet:
    def region(self, slug, parent=None, name=None, translation=None, mountains=0):
        return RegionTranslationCoverage(
            slug=slug,
            parent_id=None if parent is None else parent.region_id,
            public_mountains=mountains,
            state=RegionTranslationState(
                region_id=mountain_id(slug),
                locale="es",
                english_name=name or slug.title(),
                translation=translation,
            ),
        )

    def test_it_lists_the_hierarchy_the_article_and_the_review_state(self):
        world = self.region("world", name="World")
        alps = self.region(
            "alps",
            world,
            "Alps",
            MountainRegionTranslation("es", "Alpes", "Alps", article="los"),
            mountains=2,
        )
        arid = self.region("arid", alps, "Dry", MountainRegionTranslation("es", "Seco", "Old name"))

        text, rows = render_region_worksheet(
            [world, alps, arid], "es", frozenset({alps.region_id, world.region_id})
        )
        by_slug = {row["slug"]: row for row in csv.DictReader(io.StringIO(text))}

        assert rows == 3
        assert list(by_slug["alps"]) == list(REGION_COLUMNS)
        assert by_slug["alps"]["path"] == "World > Alps"
        assert by_slug["alps"]["translation"] == "Alpes"
        assert by_slug["alps"]["article"] == "los"
        assert by_slug["alps"]["review"] == "current"
        assert by_slug["alps"]["required"] == "yes"
        assert by_slug["arid"]["path"] == "World > Alps > Dry"
        assert by_slug["arid"]["review"] == "needs-review"
        assert by_slug["arid"]["article"] == ""
        assert by_slug["arid"]["required"] == ""
        assert by_slug["world"]["translation"] == by_slug["world"]["review"] == ""
        assert by_slug["alps"]["schema"] == REGION_WORKSHEET_SCHEMA

    def test_a_region_worksheet_cannot_be_imported(self):
        text, _ = render_region_worksheet([self.region("world")], "es", frozenset())

        with pytest.raises(InvalidWorksheet, match="region worksheet"):
            parsed(text)


class TestReading:
    def test_an_untouched_worksheet_asks_for_nothing(self):
        worksheet = parsed(rendered(mountain_coverage(published=published(), draft=draft())))

        assert worksheet.issues == ()
        assert worksheet.locale == "es"
        assert worksheet.total_rows == 3
        assert not any(row.has_edit for row in worksheet.rows)

    def test_blank_cells_mean_no_change_never_a_removal(self):
        worksheet = parsed(rendered(mountain_coverage(draft=draft())))

        assert all(row.translation is None and not row.clear for row in worksheet.rows)

    def test_a_translation_a_clear_and_the_seen_english_are_read(self):
        text = edited(
            rendered(PEAK),
            {("tall-peak", "name"): "Pico Alto"},
            clears=[("tall-peak", "summary")],
        )
        rows = {row.field: row for row in parsed(text).rows}

        assert rows[TranslatedField.NAME].translation == "Pico Alto"
        assert rows[TranslatedField.NAME].english == ENGLISH.name
        assert rows[TranslatedField.SUMMARY].clear
        assert rows[TranslatedField.SUMMARY].translation is None
        assert not rows[TranslatedField.DESCRIPTION].has_edit

    def test_the_version_is_the_one_the_rows_were_written_with(self):
        coverage = mountain_coverage(published=published(), draft=draft())
        row = parsed(rendered(coverage)).rows[0]

        assert row.version == coverage.state.version
        assert parsed(rendered(PEAK)).rows[0].version == TranslationVersion()

    def test_a_name_and_a_summary_are_trimmed_and_a_description_normalized_like_the_studio(self):
        text = edited(
            rendered(PEAK),
            {
                ("tall-peak", "name"): "  Pico Alto ",
                ("tall-peak", "summary"): " Un pico. ",
                ("tall-peak", "description"): "Uno.  \r\n\r\n\r\n\r\nDos.\r\n",
            },
        )
        rows = {row.field: row.translation for row in parsed(text).rows}

        assert rows == {
            TranslatedField.NAME: "Pico Alto",
            TranslatedField.SUMMARY: "Un pico.",
            TranslatedField.DESCRIPTION: "Uno.\n\nDos.",
        }

    def test_a_translation_with_a_leading_apostrophe_loses_exactly_one(self):
        text = edited(rendered(PEAK), {("tall-peak", "name"): "=Pico"})

        assert parsed(text).rows[0].translation == "=Pico"

    def test_a_byte_order_mark_and_blank_lines_are_tolerated(self):
        text = "﻿" + rendered(PEAK) + "\n,,,,,,,,,,,,,,,,\n"

        worksheet = parsed(text)

        assert worksheet.issues == ()
        assert worksheet.total_rows == 3

    def test_windows_line_endings_and_a_reordered_header_are_read(self):
        columns = list(reversed(MOUNTAIN_COLUMNS))
        text = written(records(rendered(PEAK)), columns).replace("\n", "\r\n")

        assert parsed(text).issues == ()
        assert len(parsed(text).rows) == 3

    def test_an_empty_worksheet_is_valid_and_has_no_locale(self):
        worksheet = parsed(",".join(MOUNTAIN_COLUMNS) + "\n")

        assert worksheet.locale is None
        assert worksheet.rows == () == worksheet.issues


class TestFileLevelRefusals:
    def refused(self, text, match):
        with pytest.raises(InvalidWorksheet, match=match):
            parsed(text)

    def test_an_empty_file(self):
        self.refused("", "header row is missing")

    def test_a_missing_column(self):
        columns = [column for column in MOUNTAIN_COLUMNS if column != "mountain_id"]
        text = written(records(rendered(PEAK)), columns)

        self.refused(text, "missing mountain_id")

    def test_an_unknown_column(self):
        rows = [{**row, "notes": "x"} for row in records(rendered(PEAK))]
        text = written(rows, (*MOUNTAIN_COLUMNS, "notes"))

        self.refused(text, "unknown notes")

    def test_a_repeated_column(self):
        header = ",".join((*MOUNTAIN_COLUMNS, "slug"))

        self.refused(header + "\n", "repeats a column")

    def test_an_unsupported_schema_version(self):
        self.refused(
            edited(rendered(PEAK), schema="serendipeak/mountain-translation-worksheet/2"),
            "unsupported worksheet schema",
        )

    def test_several_locales(self):
        rows = records(rendered(PEAK))
        rows[0]["locale"] = "pt"

        self.refused(written(rows), "several locales")

    def test_portuguese_is_not_an_editorial_locale(self):
        with pytest.raises(UnsupportedEditorialLocale):
            parsed(edited(rendered(PEAK), locale="pt"))

    def test_malformed_csv(self):
        self.refused('slug,field\n"unterminated\n', "not valid CSV")

    def test_a_cell_over_the_csv_field_limit(self):
        rows = records(rendered(PEAK))
        rows[0]["translation"] = "x" * 200_000

        self.refused(written(rows), "not valid CSV")

    def test_too_many_rows(self):
        header = ",".join(MOUNTAIN_COLUMNS)
        self.refused(header + "\n" + "\n" * 0 + "x\n" * (MAX_WORKSHEET_ROWS + 1), "more than")


class TestRowIssues:
    def one(self, **columns):
        worksheet = parsed(edited(rendered(PEAK), **columns))

        return worksheet

    def test_an_invalid_mountain_id(self):
        worksheet = self.one(mountain_id="not-a-uuid")

        assert {code for _, code in codes(worksheet)} == {"invalid-mountain-id"}
        assert worksheet.rows == ()
        assert worksheet.issues[0].kind is IssueKind.INVALID
        assert worksheet.issues[0].slug == "tall-peak"

    def test_an_unknown_field(self):
        assert codes(self.one(field="elevation"))[0][1] == "unknown-field"

    def test_a_clear_mark_must_be_exactly_yes(self):
        assert codes(self.one(clear="x"))[0][1] == "invalid-clear"
        assert parsed(edited(rendered(PEAK), clear="YES")).rows[0].clear

    def test_a_translation_and_a_clear_together(self):
        worksheet = self.one(translation="Pico", clear="yes")

        assert {code for _, code in codes(worksheet)} == {"edit-and-clear"}

    def test_a_translation_of_only_spacing_is_an_error_not_a_blank(self):
        worksheet = self.one(translation="   ")

        assert {code for _, code in codes(worksheet)} == {"blank-translation"}

    @pytest.mark.parametrize("value", ["yesterday", "2026-12-01T10:00:00"])
    def test_a_version_must_be_a_timestamp_with_an_offset(self, value):
        assert codes(self.one(published_at=value))[0][1] == "invalid-version"

    def test_a_field_twice_is_refused_on_the_second_row(self):
        rows = records(rendered(PEAK))
        worksheet = parsed(written([*rows, rows[0]]))

        assert codes(worksheet) == [(5, "duplicate-row")]
        assert "row 2" in worksheet.issues[0].detail

    def test_rows_of_one_mountain_with_different_versions_are_refused(self):
        rows = records(rendered(mountain_coverage(draft=draft())))
        rows[1]["draft_updated_at"] = "2020-01-01T00:00:00+00:00"
        worksheet = parsed(written(rows))

        assert codes(worksheet) == [(3, "inconsistent-version")]

    def test_a_row_with_the_wrong_number_of_cells(self):
        text = rendered(PEAK) + "a,b\n"
        worksheet = parsed(text)

        assert codes(worksheet) == [(5, "malformed-row")]
        assert worksheet.total_rows == 4

    def test_every_problem_is_reported_in_row_order(self):
        rows = records(rendered(PEAK))
        rows[0]["mountain_id"] = "x"
        rows[2]["field"] = "y"
        worksheet = parsed(written(rows))

        assert codes(worksheet) == [(2, "invalid-mountain-id"), (4, "unknown-field")]

    def test_the_issue_names_the_row_as_a_spreadsheet_numbers_it(self):
        rows = records(rendered(PEAK))
        rows[1]["clear"] = "maybe"
        issue = parsed(written(rows)).issues[0]

        assert (issue.row, issue.slug, issue.field) == (3, "tall-peak", TranslatedField.SUMMARY)

    def test_a_mountain_status_that_changed_is_only_informational(self):
        worksheet = parsed(edited(rendered(PEAK), mountain_status=MountainStatus.DRAFT.value))

        assert worksheet.issues == ()
