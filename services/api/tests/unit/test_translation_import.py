from dataclasses import replace
from datetime import timedelta

from serendipeak.catalog.translation_import import (
    MountainOutcome,
    RowOutcome,
    describe_version_change,
    plan_import,
)
from serendipeak.catalog.translation_worksheet import (
    IssueKind,
    parse_mountain_worksheet,
)
from serendipeak.catalog.translations import (
    MountainTranslationText,
    TranslatedField,
    TranslationVersion,
    TranslationViolationKind,
)
from tests.support.coverage import ENGLISH, draft, mountain_coverage, published, reviewed_text
from tests.support.translations import START
from tests.support.worksheets import edited, records, rendered, written

NOW = START + timedelta(days=1)
SLUG = "tall-peak"
NAME = TranslatedField.NAME
SUMMARY = TranslatedField.SUMMARY
DESCRIPTION = TranslatedField.DESCRIPTION


def plan(text, *coverages, now=NOW):
    coverages = coverages or (mountain_coverage(SLUG),)

    return plan_import(
        parse_mountain_worksheet(text),
        {item.mountain_id: item.state for item in coverages},
        {item.mountain_id: item.slug for item in coverages},
        now,
    )


def only(result):
    (mountain,) = result.mountains

    return mountain


def written_text(*, coverage=None, **by_field):
    """The worksheet of coverage with Spanish texts written for the named fields."""
    coverage = coverage or mountain_coverage(SLUG)

    return edited(
        rendered(coverage), {(coverage.slug, field): text for field, text in by_field.items()}
    )


def codes(result):
    return sorted((issue.kind.value, issue.code) for issue in result.issues)


class TestNothingAsked:
    def test_a_worksheet_that_asks_for_nothing_changes_nothing_whatever_the_records_hold(self):
        coverage = mountain_coverage(SLUG, published=published(), draft=draft())
        exported = rendered(coverage)
        moved = mountain_coverage(
            SLUG, published=published(), draft=draft(reviewed_text(name="Otro"))
        )

        result = plan(exported, moved)

        assert only(result).outcome is MountainOutcome.SKIPPED
        assert result.rows_with(RowOutcome.SKIPPED) == 3
        assert result.changes == {}
        assert not result.blocked

    def test_a_blank_cell_never_removes_a_stored_text(self):
        coverage = mountain_coverage(SLUG, draft=draft())

        result = plan(rendered(coverage), coverage)

        assert result.changes == {}


class TestNewTranslations:
    def test_it_creates_a_draft_reviewed_against_the_english_of_the_worksheet(self):
        result = plan(written_text(name="Pico Alto"))
        mountain = only(result)

        assert mountain.outcome is MountainOutcome.CREATED
        assert mountain.rows[0].outcome is RowOutcome.SET
        text = mountain.after.draft.text
        assert (text.name, text.name_source) == ("Pico Alto", ENGLISH.name)
        assert (text.summary, text.description) == (None, None)
        assert (mountain.after.draft.created_at, mountain.after.draft.updated_at) == (NOW, NOW)
        assert mountain.after.published is None
        assert result.changes == {mountain.mountain_id: mountain.after}

    def test_a_partial_draft_is_valid_and_reports_what_it_still_lacks(self):
        mountain = only(plan(written_text(name="Pico Alto")))

        assert {(gap.field, gap.kind) for gap in mountain.gaps} == {
            (SUMMARY, TranslationViolationKind.MISSING),
            (DESCRIPTION, TranslationViolationKind.MISSING),
        }

    def test_a_complete_draft_has_no_gaps(self):
        text = written_text(name="Pico Alto", summary="Un pico alto.", description="Uno.\n\nDos.")

        assert only(plan(text)).gaps == ()

    def test_it_does_not_touch_the_published_translation_it_started_from(self):
        coverage = mountain_coverage(SLUG, published=published())
        text = written_text(coverage=coverage, summary="Un pico altísimo.")

        mountain = only(plan(text, coverage))

        assert mountain.outcome is MountainOutcome.CREATED
        assert mountain.after.published == coverage.state.published
        assert mountain.after.draft.text.name == "Pico Alto"
        assert mountain.after.draft.text.summary == "Un pico altísimo."
        assert mountain.after.draft.text.description == coverage.state.published.text.description

    def test_it_updates_the_draft_and_moves_its_version_on(self):
        coverage = mountain_coverage(SLUG, draft=draft())
        text = written_text(coverage=coverage, summary="Un pico muy alto.")

        mountain = only(plan(text, coverage))

        assert mountain.outcome is MountainOutcome.UPDATED
        assert mountain.after.draft.updated_at == NOW
        assert mountain.after.draft.created_at == coverage.state.draft.created_at
        assert mountain.after.draft.text.name == "Pico Alto"
        assert mountain.after.draft.text.summary == "Un pico muy alto."


class TestSourceTracking:
    def stale_world(self):
        """The English changed after the worksheet was written."""
        coverage = mountain_coverage(SLUG)
        exported = written_text(coverage=coverage, summary="Un pico alto.")
        changed = mountain_coverage(SLUG, source=replace(ENGLISH, summary="A very tall peak."))

        return exported, changed

    def test_text_written_against_older_english_keeps_that_english_as_its_source(self):
        exported, changed = self.stale_world()

        result = plan(exported, changed)
        mountain = only(result)

        assert mountain.after.draft.text.summary_source == ENGLISH.summary
        assert mountain.needing_review == (SUMMARY,)
        assert [(m.slug, r.field) for m, r in result.source_changes] == [(SLUG, SUMMARY)]
        assert not result.blocked

    def test_the_english_moving_alone_does_not_conflict_with_anything(self):
        exported, changed = self.stale_world()

        assert plan(exported, changed).issues == ()

    def test_text_written_against_current_english_is_reviewed(self):
        result = plan(written_text(summary="Un pico alto."))

        assert only(result).needing_review == ()
        assert result.source_changes == ()

    def test_unchanged_fields_keep_their_own_source(self):
        old = reviewed_text(summary_source="An older summary.")
        coverage = mountain_coverage(SLUG, draft=draft(old))
        text = written_text(coverage=coverage, description="Un párrafo.")

        after = only(plan(text, coverage)).after.draft.text

        assert after.summary_source == "An older summary."
        assert after.name_source == ENGLISH.name
        assert after.description_source == ENGLISH.description

    def test_a_stale_published_translation_copied_into_a_draft_is_not_reviewed_by_it(self):
        stale = reviewed_text(summary_source="An older summary.")
        coverage = mountain_coverage(SLUG, published=published(stale))
        text = written_text(coverage=coverage, name="Pico Altísimo")

        mountain = only(plan(text, coverage))

        assert mountain.after.draft.text.summary_source == "An older summary."
        assert mountain.needing_review == (SUMMARY,)
        assert mountain.after.published.text.summary_source == "An older summary."

    def test_writing_the_text_already_stored_does_not_approve_it(self):
        old = reviewed_text(summary_source="An older summary.")
        coverage = mountain_coverage(SLUG, draft=draft(old))
        text = written_text(coverage=coverage, summary=old.summary)

        result = plan(text, coverage)

        assert only(result).outcome is MountainOutcome.UNCHANGED
        assert result.changes == {}

    def test_text_written_for_english_that_was_removed_since_is_kept_and_needs_review(self):
        exported = written_text(summary="Un pico alto.")
        removed = mountain_coverage(SLUG, source=replace(ENGLISH, summary=None))

        mountain = only(plan(exported, removed))

        assert mountain.after.draft.text.summary == "Un pico alto."
        assert mountain.after.draft.text.summary_source == ENGLISH.summary
        assert any(gap.kind is TranslationViolationKind.WITHOUT_ENGLISH for gap in mountain.gaps)

    def test_a_retained_translation_of_removed_english_stays_unless_explicitly_cleared(self):
        source = replace(ENGLISH, summary=None)
        retained = reviewed_text(source, summary="Un pico alto.", summary_source="A tall peak.")
        coverage = mountain_coverage(SLUG, source=source, draft=draft(retained))

        assert plan(rendered(coverage), coverage).changes == {}

        cleared = edited(rendered(coverage), clears=[(SLUG, "summary")])
        after = only(plan(cleared, coverage)).after.draft.text
        assert (after.summary, after.summary_source) == (None, None)

    def test_a_text_cannot_be_written_for_a_field_the_worksheet_had_no_english_for(self):
        source = replace(ENGLISH, summary=None)
        coverage = mountain_coverage(SLUG, source=source)
        rows = records(rendered(coverage))
        rows.append({**rows[0], "field": "summary", "english": "", "translation": "Un pico."})

        result = plan(written(rows), coverage)

        assert codes(result) == [("invalid", "without_english")]
        assert only(result).outcome is MountainOutcome.INVALID


class TestClearing:
    def test_an_explicit_clear_removes_the_text_and_its_source(self):
        coverage = mountain_coverage(SLUG, draft=draft())
        text = edited(rendered(coverage), clears=[(SLUG, "summary")])

        mountain = only(plan(text, coverage))

        assert mountain.rows[1].outcome is RowOutcome.CLEARED
        assert (mountain.after.draft.text.summary, mountain.after.draft.text.summary_source) == (
            None,
            None,
        )
        assert mountain.after.draft.text.name == "Pico Alto"

    def test_clearing_what_is_already_absent_changes_nothing(self):
        coverage = mountain_coverage(SLUG, draft=draft(MountainTranslationText(name="Pico")))
        text = edited(rendered(coverage), clears=[(SLUG, "summary")])

        result = plan(text, coverage)

        assert only(result).outcome is MountainOutcome.UNCHANGED
        assert result.rows_with(RowOutcome.UNCHANGED) == 1

    def test_clearing_every_text_would_leave_an_empty_draft_and_is_refused(self):
        coverage = mountain_coverage(
            SLUG, draft=draft(MountainTranslationText(name="Pico", name_source="Tall Peak"))
        )
        text = edited(rendered(coverage), clears=[(SLUG, "name")])

        result = plan(text, coverage)

        assert codes(result) == [("invalid", "empty-draft")]
        assert "discard the draft" in result.issues[0].detail
        assert result.changes == {}

    def test_clearing_a_published_only_field_makes_a_draft_without_it(self):
        coverage = mountain_coverage(SLUG, published=published())
        text = edited(rendered(coverage), clears=[(SLUG, "description")])

        mountain = only(plan(text, coverage))

        assert mountain.outcome is MountainOutcome.CREATED
        assert mountain.after.draft.text.description is None
        assert mountain.after.published.text.description is not None


class TestInvalidText:
    def test_a_text_that_breaks_the_editorial_rules_is_refused_with_its_rules(self):
        long = "Un pico. " * 20
        result = plan(written_text(summary=long.strip()))

        issue = result.issues[0]
        assert (issue.kind, issue.code, issue.row, issue.slug, issue.field) == (
            IssueKind.INVALID,
            "invalid",
            3,
            SLUG,
            SUMMARY,
        )
        assert "too_long" in issue.detail
        assert result.changes == {}
        assert result.blocked

    def test_the_other_rows_of_the_worksheet_are_still_judged(self):
        a = mountain_coverage("a-peak")
        b = mountain_coverage("b-peak")
        text = edited(
            rendered(a, b),
            {("a-peak", "summary"): "no final period", ("b-peak", "name"): "Pico B"},
        )

        result = plan(text, a, b)

        assert [m.outcome for m in result.mountains] == [
            MountainOutcome.INVALID,
            MountainOutcome.CREATED,
        ]
        assert result.blocked

    def test_a_row_for_a_mountain_that_is_gone_is_invalid_but_only_when_it_asks_for_something(self):
        text = written_text(name="Pico")
        result = plan_import(parse_mountain_worksheet(text), {}, {}, NOW)

        assert codes(result) == [("invalid", "unknown-mountain")]
        assert result.mountains[0].outcome is MountainOutcome.INVALID

        quiet = plan_import(
            parse_mountain_worksheet(rendered(mountain_coverage(SLUG))), {}, {}, NOW
        )
        assert quiet.issues == ()
        assert quiet.mountains[0].outcome is MountainOutcome.SKIPPED

    def test_parse_issues_block_the_plan(self):
        result = plan(edited(written_text(name="Pico"), clear="maybe"))

        assert result.blocked
        assert {code for _, code in codes(result)} >= {"invalid-clear"}


class TestConflicts:
    def exported(self, coverage, **by_field):
        return written_text(coverage=coverage, **by_field)

    def conflict(self, before, after, **by_field):
        text = self.exported(before, **by_field)
        result = plan(text, after)

        assert only(result).outcome is MountainOutcome.CONFLICT
        assert result.blocked
        assert result.changes == {}
        assert {issue.kind for issue in result.issues} == {IssueKind.CONFLICT}

        return result

    def test_a_draft_created_after_the_export(self):
        result = self.conflict(
            mountain_coverage(SLUG), mountain_coverage(SLUG, draft=draft()), name="Pico"
        )

        assert "a draft was created" in result.issues[0].detail

    def test_a_draft_edited_after_the_export(self):
        before = mountain_coverage(SLUG, draft=draft())
        moved = draft()
        moved = replace(moved, updated_at=moved.updated_at + timedelta(minutes=5))

        result = self.conflict(before, mountain_coverage(SLUG, draft=moved), name="Otro")

        assert "the draft was edited" in result.issues[0].detail

    def test_a_draft_discarded_after_the_export(self):
        result = self.conflict(
            mountain_coverage(SLUG, draft=draft()), mountain_coverage(SLUG), name="Otro"
        )

        assert "discarded or published" in result.issues[0].detail

    def test_a_draft_published_after_the_export(self):
        before = mountain_coverage(SLUG, draft=draft())
        after = mountain_coverage(SLUG, published=published())

        result = self.conflict(before, after, name="Otro")

        assert "a translation was published" in result.issues[0].detail

    def test_a_published_translation_withdrawn_after_the_export(self):
        before = mountain_coverage(SLUG, published=published())
        after = mountain_coverage(SLUG, draft=draft())

        result = self.conflict(before, after, name="Otro")

        assert "the published translation was withdrawn" in result.issues[0].detail

    def test_a_published_translation_replaced_after_the_export(self):
        before = mountain_coverage(SLUG, published=published())
        replaced = published()
        replaced = replace(replaced, published_at=replaced.published_at + timedelta(days=1))

        self.conflict(before, mountain_coverage(SLUG, published=replaced), name="Otro")

    def test_a_conflict_names_the_rows_it_would_have_written(self):
        before = mountain_coverage(SLUG)
        text = self.exported(before, name="Pico", summary="Un pico enorme.")

        result = plan(text, mountain_coverage(SLUG, draft=draft()))

        assert [(issue.row, issue.field) for issue in result.issues] == [
            (2, NAME),
            (3, SUMMARY),
        ]

    def test_a_change_that_is_already_there_is_not_a_conflict(self):
        before = mountain_coverage(SLUG)
        text = self.exported(before, name="Pico Alto")
        after = mountain_coverage(SLUG, draft=draft())

        result = plan(text, after)

        assert only(result).outcome is MountainOutcome.UNCHANGED
        assert result.issues == ()

    def test_one_conflicting_mountain_blocks_the_others_from_being_written(self):
        a, b = mountain_coverage("a-peak"), mountain_coverage("b-peak")
        text = edited(rendered(a, b), {("a-peak", "name"): "Pico A", ("b-peak", "name"): "Pico B"})

        result = plan(text, a, mountain_coverage("b-peak", draft=draft()))

        assert [m.outcome for m in result.mountains] == [
            MountainOutcome.CREATED,
            MountainOutcome.CONFLICT,
        ]
        assert result.blocked


class TestRepetition:
    def test_importing_the_same_worksheet_again_after_it_was_applied_changes_nothing(self):
        coverage = mountain_coverage(SLUG)
        text = written_text(coverage=coverage, name="Pico Alto", summary="Un pico alto.")
        first = only(plan(text, coverage))

        applied = mountain_coverage(SLUG, draft=first.after.draft)
        second = plan(text, applied)

        assert only(second).outcome is MountainOutcome.UNCHANGED
        assert second.changes == {}
        assert second.issues == ()

    def test_repeating_it_after_the_draft_was_published_changes_nothing_either(self):
        coverage = mountain_coverage(SLUG)
        text = written_text(coverage=coverage, name="Pico Alto")
        published_after = mountain_coverage(SLUG, published=published())

        result = plan(text, published_after)

        assert only(result).outcome is MountainOutcome.UNCHANGED
        assert not result.blocked


class TestIdentity:
    def test_a_mountain_is_found_by_its_id_whatever_its_slug_is_now(self):
        exported = written_text(name="Pico Alto")
        renamed = replace(mountain_coverage(SLUG), slug="renamed-peak")

        result = plan(exported, renamed)

        assert only(result).slug == "renamed-peak"
        assert only(result).outcome is MountainOutcome.CREATED
        assert [(issue.kind, issue.code) for issue in result.issues] == [
            (IssueKind.NOTE, "slug-changed")
        ]
        assert not result.blocked

    def test_mountains_are_judged_in_slug_order(self):
        coverages = [mountain_coverage(slug) for slug in ("c-peak", "a-peak", "b-peak")]

        result = plan(rendered(*coverages), *coverages)

        assert [m.slug for m in result.mountains] == ["a-peak", "b-peak", "c-peak"]

    def test_a_status_other_than_published_is_imported_like_any_other(self):
        from serendipeak.catalog.entities import MountainStatus

        coverage = mountain_coverage(SLUG, MountainStatus.DRAFT)

        assert only(plan(written_text(coverage=coverage, name="Pico"), coverage)).after is not None


class TestDescribingVersions:
    def test_it_says_what_happened(self):
        a, b = START, START + timedelta(minutes=1)

        assert describe_version_change(TranslationVersion(), TranslationVersion(a)) == (
            "a draft was created after the worksheet was written"
        )
        assert "the draft was edited" in describe_version_change(
            TranslationVersion(a), TranslationVersion(b)
        )
        assert describe_version_change(TranslationVersion(a, a), TranslationVersion(None, b)) == (
            "the draft was discarded or published and the published translation was replaced"
            " after the worksheet was written"
        )
