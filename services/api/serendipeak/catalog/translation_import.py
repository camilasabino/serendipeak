"""What reading a worksheet back into working drafts would do, as a pure judgement.

The same judgement serves the dry run and the write: it takes the worksheet and the stored state of
each mountain and says, row by row and mountain by mountain, what would change and what stops it.
Nothing here publishes, withdraws, discards or touches a published translation: the only thing it
produces is a new working draft state.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from serendipeak.catalog.translation_changes import (
    EmptyTranslationDraft,
    InvalidTranslation,
    imported_draft,
    working_text,
)
from serendipeak.catalog.translation_coverage import text_needing_review
from serendipeak.catalog.translation_worksheet import (
    IssueKind,
    MountainWorksheet,
    WorksheetIssue,
    WorksheetRow,
)
from serendipeak.catalog.translations import (
    MountainTranslationState,
    SourceText,
    TranslatedField,
    TranslationVersion,
    TranslationViolation,
    TranslationViolationKind,
)


class RowOutcome(StrEnum):
    # Nothing was asked for.
    SKIPPED = "skipped"
    # What was asked for is already what the draft holds.
    UNCHANGED = "unchanged"
    SET = "set"
    CLEARED = "cleared"
    INVALID = "invalid"
    CONFLICT = "conflict"


class MountainOutcome(StrEnum):
    CREATED = "created"
    UPDATED = "updated"
    UNCHANGED = "unchanged"
    SKIPPED = "skipped"
    INVALID = "invalid"
    CONFLICT = "conflict"


@dataclass(frozen=True, slots=True)
class RowResult:
    row: int
    field: TranslatedField
    outcome: RowOutcome
    # The text was written against English that is not the English stored now, so it needs
    # review. Only meaningful for SET.
    source_changed: bool = False


@dataclass(frozen=True, slots=True)
class MountainResult:
    mountain_id: UUID
    slug: str
    outcome: MountainOutcome
    rows: tuple[RowResult, ...]
    # The mountain's state once the draft is written; only for CREATED and UPDATED.
    after: MountainTranslationState | None = None
    # What keeps the resulting draft from being published: editorial work left, not a failure.
    gaps: tuple[TranslationViolation, ...] = ()
    needing_review: tuple[TranslatedField, ...] = ()


@dataclass(frozen=True, slots=True)
class ImportPlan:
    locale: str | None
    total_rows: int
    mountains: tuple[MountainResult, ...]
    issues: tuple[WorksheetIssue, ...]

    @property
    def blocked(self) -> bool:
        """Whether anything stops the import. A blocked import writes nothing."""
        return any(issue.kind is not IssueKind.NOTE for issue in self.issues)

    @property
    def changes(self) -> dict[UUID, MountainTranslationState]:
        return {
            mountain.mountain_id: mountain.after
            for mountain in self.mountains
            if mountain.after is not None
        }

    def mountains_with(self, outcome: MountainOutcome) -> tuple[MountainResult, ...]:
        return tuple(mountain for mountain in self.mountains if mountain.outcome is outcome)

    def rows_with(self, outcome: RowOutcome) -> int:
        return sum(
            1 for mountain in self.mountains for row in mountain.rows if row.outcome is outcome
        )

    def issue_rows(self, kind: IssueKind) -> int:
        """How many rows have an issue of the kind; an issue of the mountain counts its rows."""
        return len({issue.row for issue in self.issues if issue.kind is kind})

    @property
    def source_changes(self) -> tuple[tuple[MountainResult, RowResult], ...]:
        return tuple(
            (mountain, row)
            for mountain in self.mountains
            for row in mountain.rows
            if row.source_changed
        )


def plan_import(
    worksheet: MountainWorksheet,
    states: Mapping[UUID, MountainTranslationState],
    slugs: Mapping[UUID, str],
    now: datetime,
) -> ImportPlan:
    """Judge a worksheet against the stored states, which must be of one instant (a write takes
    them under the mountains' locks).

    Mountains are judged in slug order. A mountain that is not in states was deleted, or never
    existed. A mountain whose rows ask for nothing is skipped without being looked at, so a state
    that moved does not matter for it.
    """
    by_mountain: dict[UUID, list[WorksheetRow]] = {}
    for row in worksheet.rows:
        by_mountain.setdefault(row.mountain_id, []).append(row)

    issues = list(worksheet.issues)
    mountains = []
    for mountain_id, rows in sorted(
        by_mountain.items(), key=lambda item: (slugs.get(item[0], item[1][0].slug), item[0])
    ):
        slug = slugs.get(mountain_id) or rows[0].slug
        result, found = _plan_mountain(mountain_id, slug, rows, states.get(mountain_id), now)
        mountains.append(result)
        issues.extend(found)

    return ImportPlan(
        locale=worksheet.locale,
        total_rows=worksheet.total_rows,
        mountains=tuple(mountains),
        issues=tuple(sorted(issues, key=lambda issue: (issue.row or 0, issue.code))),
    )


def _plan_mountain(
    mountain_id: UUID,
    slug: str,
    rows: list[WorksheetRow],
    state: MountainTranslationState | None,
    now: datetime,
) -> tuple[MountainResult, list[WorksheetIssue]]:
    edits = [row for row in rows if row.has_edit]
    if not edits:
        return _result(mountain_id, slug, MountainOutcome.SKIPPED, rows, {}), []

    notes: list[WorksheetIssue] = []

    def finished(outcome, outcomes, found=(), **after_state):
        result = _result(mountain_id, slug, outcome, rows, outcomes, **after_state)

        return result, notes + list(found)

    def refused(outcome, found):
        return finished(outcome, _refused(edits, found), found)

    if state is None:
        return refused(
            MountainOutcome.INVALID,
            [
                _issue(
                    IssueKind.INVALID,
                    "unknown-mountain",
                    "the mountain no longer exists",
                    row,
                    slug,
                )
                for row in edits
            ],
        )

    if rows[0].slug and rows[0].slug != slug:
        notes.append(
            _issue(
                IssueKind.NOTE,
                "slug-changed",
                f"the worksheet calls it {rows[0].slug!r}; the mountain is now {slug!r}",
                rows[0],
                slug,
            )
        )

    before = working_text(state)
    wanted = {row.field: None if row.clear else row.translation for row in edits}
    changed = {field for field, text in wanted.items() if text != getattr(before, field.value)}
    if not changed:
        return finished(
            MountainOutcome.UNCHANGED, {row.number: RowOutcome.UNCHANGED for row in edits}
        )

    # A state that moved since the export holds records the editor never saw, and this write
    # would change what they have. The English moving is not that: it is judged below as review.
    exported = rows[0].version
    if state.version != exported:
        detail = describe_version_change(exported, state.version)
        conflicting = [row for row in edits if row.field in changed]
        outcomes = {
            row.number: RowOutcome.CONFLICT if row.field in changed else RowOutcome.UNCHANGED
            for row in edits
        }

        return finished(
            MountainOutcome.CONFLICT,
            outcomes,
            [_issue(IssueKind.CONFLICT, "conflict", detail, row, slug) for row in conflicting],
        )

    unwritable = _unwritable(edits, changed, slug)
    if unwritable:
        return refused(MountainOutcome.INVALID, unwritable)

    try:
        after = imported_draft(state, wanted, _seen_english(rows, state.source), now)
    except InvalidTranslation as error:
        return refused(
            MountainOutcome.INVALID,
            [
                _issue(
                    IssueKind.INVALID,
                    violation.kind.value,
                    ", ".join(violation.rules) or violation.kind.value,
                    _row_of(edits, violation.field),
                    slug,
                )
                for violation in error.violations
            ],
        )
    except EmptyTranslationDraft:
        return refused(
            MountainOutcome.INVALID,
            [
                _issue(
                    IssueKind.INVALID,
                    "empty-draft",
                    "clearing these fields would leave the draft empty: discard the draft in"
                    " the Studio instead",
                    row,
                    slug,
                )
                for row in edits
                if row.clear
            ],
        )

    outcomes = {
        row.number: (
            RowOutcome.UNCHANGED
            if row.field not in changed
            else RowOutcome.CLEARED
            if row.clear
            else RowOutcome.SET
        )
        for row in edits
    }
    outcome = MountainOutcome.UPDATED if state.draft is not None else MountainOutcome.CREATED

    return finished(outcome, outcomes, state=state, after=after)


def describe_version_change(exported: TranslationVersion, current: TranslationVersion) -> str:
    """What happened to the records of a mountain since a worksheet was written, for the editor."""
    changes = []
    if exported.draft_updated_at != current.draft_updated_at:
        if exported.draft_updated_at is None:
            changes.append("a draft was created")
        elif current.draft_updated_at is None:
            changes.append("the draft was discarded or published")
        else:
            changes.append("the draft was edited")
    if exported.published_at != current.published_at:
        if exported.published_at is None:
            changes.append("a translation was published")
        elif current.published_at is None:
            changes.append("the published translation was withdrawn")
        else:
            changes.append("the published translation was replaced")

    return f"{' and '.join(changes)} after the worksheet was written"


def _unwritable(
    edits: Iterable[WorksheetRow], changed: set[TranslatedField], slug: str
) -> list[WorksheetIssue]:
    """A text can only be written against English the worksheet had: without it there was nothing
    to translate, and nothing to record the text as reviewed against."""
    return [
        _issue(
            IssueKind.INVALID,
            TranslationViolationKind.WITHOUT_ENGLISH.value,
            "the worksheet has no English for this field, so there is nothing to translate",
            row,
            slug,
        )
        for row in edits
        if row.field in changed and row.translation is not None and row.english is None
    ]


def _seen_english(rows: Iterable[WorksheetRow], stored: SourceText) -> SourceText:
    """The English the worksheet showed, for the fields it has rows for; the stored English for
    the others, whose text is never written."""
    shown = {row.field: row.english for row in rows}

    return replace(
        stored,
        name=shown.get(TranslatedField.NAME) or stored.name,
        **{
            field.value: shown[field]
            for field in (TranslatedField.SUMMARY, TranslatedField.DESCRIPTION)
            if field in shown
        },
    )


def _result(
    mountain_id: UUID,
    slug: str,
    outcome: MountainOutcome,
    rows: list[WorksheetRow],
    outcomes: Mapping[int, RowOutcome],
    *,
    state: MountainTranslationState | None = None,
    after: MountainTranslationState | None = None,
) -> MountainResult:
    results = tuple(
        RowResult(
            row=row.number,
            field=row.field,
            outcome=outcomes.get(row.number, RowOutcome.SKIPPED),
            source_changed=(
                state is not None
                and outcomes.get(row.number) is RowOutcome.SET
                and row.english != getattr(state.source, row.field.value)
            ),
        )
        for row in rows
    )
    if after is None or state is None:
        return MountainResult(mountain_id, slug, outcome, results)

    draft = after.draft
    return MountainResult(
        mountain_id=mountain_id,
        slug=slug,
        outcome=outcome,
        rows=results,
        after=after,
        gaps=after.draft_publication_violations,
        needing_review=() if draft is None else text_needing_review(draft.text, after.source),
    )


def _refused(
    edits: Iterable[WorksheetRow], found: Iterable[WorksheetIssue]
) -> dict[int, RowOutcome]:
    """The rows a refused mountain's issues name are invalid. Its other edits are written nowhere,
    like the whole import, and are not counted as anything."""
    named = {issue.row for issue in found}

    return {
        row.number: RowOutcome.INVALID if row.number in named else RowOutcome.SKIPPED
        for row in edits
    }


def _row_of(edits: Iterable[WorksheetRow], field: TranslatedField) -> WorksheetRow:
    return next(row for row in edits if row.field is field)


def _issue(kind: IssueKind, code: str, detail: str, row: WorksheetRow, slug: str) -> WorksheetIssue:
    return WorksheetIssue(kind, code, detail, row.number, slug, row.field)
