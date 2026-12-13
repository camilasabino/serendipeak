from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.translations import EDITORIAL_LOCALES
from serendipeak.cli.errors import command_error
from serendipeak.cli.private_file import private_output_path, write_new_private_file
from serendipeak.errors import ApplicationError, InfrastructureError

_ALL = "all"
_DEFAULT_STATUSES = (MountainStatus.ACTIVE,)


class Command(BaseCommand):
    help = (
        "Write a translation worksheet: a UTF-8 CSV that lays the English of the mountains of a"
        " locale beside their draft and published translations, for editing in a spreadsheet and"
        " reading back with import_translation_drafts. Read-only on the database. By default it"
        " lists the published mountains (status active) in slug order. The file is a private"
        " editorial artifact: it is created with owner-only permissions, never replaces an"
        " existing file and is refused inside the repository."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--output", type=Path, required=True, help="a new file outside the repository"
        )
        parser.add_argument(
            "--locale",
            default=EDITORIAL_LOCALES[0],
            help=f"The locale ({', '.join(EDITORIAL_LOCALES)}); default %(default)s.",
        )
        parser.add_argument(
            "--entities",
            choices=("mountains", "regions"),
            default="mountains",
            help=(
                "mountains: the worksheet to translate (default). regions: a read-only reference"
                " of region names with their path in the taxonomy; it cannot be imported."
            ),
        )
        parser.add_argument(
            "--status",
            action="append",
            choices=[status.value for status in MountainStatus] + [_ALL],
            help=(
                "mountains of this status (repeatable): active (published), inactive (unlisted),"
                f" draft, or {_ALL}. Default: active."
            ),
        )
        parser.add_argument(
            "--slug",
            action="append",
            default=[],
            metavar="SLUG",
            help=(
                "only this mountain (repeatable), which must be of the selected statuses; a"
                " way to export a batch"
            ),
        )

    def handle(self, *args, output, locale, entities, status, slug, **options):
        from config import composition

        path = private_output_path(output, "worksheet")
        if entities == "regions" and (status or slug):
            raise CommandError("--status and --slug choose mountains, not regions")

        self.stdout.write(f"Source: {composition.describe_database()}.")
        try:
            if entities == "regions":
                export = composition.build_export_region_worksheet().execute(locale)
                scope = "every region"
            else:
                statuses = _statuses(status)
                export = composition.build_export_mountain_worksheet().execute(
                    locale, statuses=statuses, slugs=slug
                )
                scope = "status " + ", ".join(sorted(s.value for s in statuses))
                if slug:
                    scope += f", {len(set(slug))} named"
        except (ApplicationError, InfrastructureError) as error:
            raise command_error(error) from error

        write_new_private_file(path, export.text)

        self.stdout.write(f"Locale {locale}; {entities}: {scope}.")
        self.stdout.write(f"{export.entities} {entities}, {export.rows} rows.")
        self.stdout.write(f"Wrote {path}")
        self.stdout.write("The worksheet is private: do not commit it or share it.")


def _statuses(chosen: list[str] | None) -> tuple[MountainStatus, ...]:
    if not chosen:
        return _DEFAULT_STATUSES
    if _ALL in chosen:
        return tuple(MountainStatus)

    return tuple(dict.fromkeys(MountainStatus(value) for value in chosen))
