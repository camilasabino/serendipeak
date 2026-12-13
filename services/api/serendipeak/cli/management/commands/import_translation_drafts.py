import hashlib
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from serendipeak.catalog.translation_import import ImportPlan, MountainOutcome, RowOutcome
from serendipeak.catalog.translation_worksheet import (
    MAX_WORKSHEET_BYTES,
    IssueKind,
    parse_mountain_worksheet,
)
from serendipeak.cli.errors import command_error
from serendipeak.errors import ApplicationError, InfrastructureError


class Command(BaseCommand):
    help = (
        "Read an edited translation worksheet back into working drafts. It is a dry run unless"
        " --apply is given: it judges the worksheet exactly as the write would and reports what"
        " would change. It writes working drafts only: it never publishes, withdraws or discards"
        " a translation, never changes a published translation, English, a mountain's status or"
        " a region, and refuses a row whose mountain's translation records changed after the"
        " worksheet was written. All rows are judged first and a single problem writes nothing."
        " Exit status 0 when the worksheet is valid and, with --apply, written; 1 otherwise."
    )

    def add_arguments(self, parser):
        parser.add_argument("--input", type=Path, required=True, help="the edited worksheet")
        parser.add_argument(
            "--apply",
            action="store_true",
            help="write the drafts (otherwise nothing is written)",
        )
        parser.add_argument(
            "--sha256",
            help=(
                "refuse the file unless it has this checksum: the one a dry run printed, so that"
                " what is written is what was reviewed"
            ),
        )

    def handle(self, *args, input, apply, sha256, **options):
        from config import composition

        data = _read_bytes(input)
        digest = hashlib.sha256(data).hexdigest()
        if sha256 is not None and sha256.lower() != digest:
            raise CommandError(
                f"{input} has sha256 {digest}, not {sha256.lower()}: it is not the file reviewed"
            )
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            raise CommandError(f"{input} is not valid UTF-8: {error}") from error

        self.stdout.write(f"Target: {composition.describe_database()}.")
        self.stdout.write(f"Worksheet sha256: {digest}")
        use_case = composition.build_import_translation_drafts()
        try:
            worksheet = parse_mountain_worksheet(text)
            plan = use_case.apply(worksheet) if apply else use_case.dry_run(worksheet)
        except (ApplicationError, InfrastructureError) as error:
            raise command_error(error) from error

        self._report(plan, apply=apply)
        if plan.blocked:
            raise CommandError(
                "nothing was written: fix the problems above and run the import again"
                if apply
                else "the worksheet cannot be imported as it is: fix the problems above"
            )
        if not apply:
            self.stdout.write("Dry run: nothing was written. Run again with --apply to write.")

    def _report(self, plan: ImportPlan, *, apply: bool) -> None:
        write = self.stdout.write
        by = plan.mountains_with
        applied = apply and not plan.blocked
        verb = "written" if applied else "to write"
        write(
            f"Locale {plan.locale or '-'}: {plan.total_rows} rows, {len(plan.mountains)} mountains."
        )
        write(
            f"Rows: {plan.rows_with(RowOutcome.SET)} set, {plan.rows_with(RowOutcome.CLEARED)}"
            f" cleared, {plan.rows_with(RowOutcome.UNCHANGED)} already as asked,"
            f" {plan.rows_with(RowOutcome.SKIPPED)} left alone,"
            f" {plan.issue_rows(IssueKind.INVALID)} invalid,"
            f" {plan.issue_rows(IssueKind.CONFLICT)} conflicting."
        )
        write(
            f"Drafts {verb}: {len(by(MountainOutcome.CREATED))} created,"
            f" {len(by(MountainOutcome.UPDATED))} updated;"
            f" {len(by(MountainOutcome.UNCHANGED))} unchanged,"
            f" {len(by(MountainOutcome.SKIPPED))} skipped (nothing asked)."
        )

        changed = by(MountainOutcome.CREATED) + by(MountainOutcome.UPDATED)
        stale = plan.source_changes
        write(
            f"Written against English that changed since the worksheet: {len(stale)}"
            " (the new text needs review)."
        )
        for mountain, row in stale:
            write(f"  row {row.row} {mountain.slug} {row.field.value}")
        incomplete = [mountain for mountain in changed if mountain.gaps]
        write(
            f"Drafts that cannot be published yet (editorial work, not errors): {len(incomplete)}."
        )
        for mountain in incomplete:
            gaps = ", ".join(f"{gap.field.value} {gap.kind.value}" for gap in mountain.gaps)
            write(f"  {mountain.slug}: {gaps}")

        for issue in plan.issues:
            stream = self.stdout if issue.kind is IssueKind.NOTE else self.stderr
            stream.write(_describe(issue))


def _describe(issue) -> str:
    where = " ".join(
        part
        for part in (
            None if issue.row is None else f"row {issue.row}",
            issue.slug,
            None if issue.field is None else issue.field.value,
        )
        if part
    )

    return f"{issue.kind.value.upper()} {where}: {issue.code}: {issue.detail}"


def _read_bytes(path: Path) -> bytes:
    try:
        with path.open("rb") as file:
            data = file.read(MAX_WORKSHEET_BYTES + 1)
    except OSError as error:
        raise CommandError(f"cannot read {path}: {error}") from error
    if len(data) > MAX_WORKSHEET_BYTES:
        raise CommandError(f"{path} is larger than {MAX_WORKSHEET_BYTES} bytes")

    return data
