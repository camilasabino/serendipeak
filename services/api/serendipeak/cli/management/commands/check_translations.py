from django.core.management.base import BaseCommand, CommandError

from serendipeak.catalog.translation_coverage import percentage
from serendipeak.catalog.translations import EDITORIAL_LOCALES
from serendipeak.cli.errors import command_error
from serendipeak.errors import ApplicationError, InfrastructureError


def _share(part: int, whole: int) -> str:
    share = percentage(part, whole)

    return f"{part} of {whole}" + ("" if share is None else f" ({share:.1f}%)")


class Command(BaseCommand):
    help = (
        "Report how far the translations of a locale reach and whether the stored translation"
        " data is consistent. Read-only and safe to run at any time. Missing, stale or"
        " unpublished translations are editorial findings and never fail the command; only data"
        " that contradicts itself does, and, with --require-complete, a catalog that is not ready"
        " to launch in the locale."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--locale",
            default=EDITORIAL_LOCALES[0],
            help=f"The locale to report ({', '.join(EDITORIAL_LOCALES)}); default %(default)s.",
        )
        parser.add_argument(
            "--require-complete",
            action="store_true",
            help=(
                "Also fail unless every published mountain has a complete, valid and current"
                " published translation, every region its published mountains show has a name,"
                " and no two sibling regions are served under one name."
            ),
        )

    def handle(self, *args, locale, require_complete, **options):
        from config import composition

        try:
            report = composition.build_check_translations().execute(locale)
        except (ApplicationError, InfrastructureError) as error:
            raise command_error(error) from error

        self._print_coverage(report)
        self._print_findings("Editorial findings", report.editorial, stream=self.stdout)
        if require_complete:
            self._print_findings("Launch gaps", report.launch_gaps, stream=self.stdout)
        self._print_findings("Integrity failures", report.integrity, stream=self.stderr)

        if report.integrity:
            raise CommandError(
                f"{len(report.integrity)} integrity failure(s) in the {locale} translations"
            )
        if require_complete and report.launch_gaps:
            raise CommandError(
                f"the catalog is not ready to launch in {locale}: "
                f"{len(report.launch_gaps)} gap(s) remain"
            )

        self.stdout.write("The stored translation data is consistent.")

    def _print_coverage(self, report):
        m, r = report.mountains, report.regions
        write = self.stdout.write
        write(f"Translation audit for {report.locale}")
        write("")
        write(f"Launch coverage, over the {m.public_total} published mountains")
        write(f"  with a published translation: {_share(m.public_published, m.public_total)}")
        write(
            "  with a complete, valid and current one: "
            f"{_share(m.public_published_current, m.public_total)}"
        )
        write(f"  without a published translation: {m.public_not_published}")
        write("")
        write(f"Editorial work, over all {m.total} mountains of any status")
        write(
            f"  not translated {m.not_translated}, draft only {m.draft_only}, published "
            f"{m.published}, published with a working draft {m.published_with_draft}"
        )
        write(
            f"  drafts {m.with_drafts}: ready to publish {m.drafts_ready}, "
            f"blocked {m.drafts_blocked}"
        )
        write(
            f"  needing review (overlaps the states): published text {m.published_needing_review}, "
            f"draft text {m.drafts_needing_review}, either {m.needing_review}"
        )
        write("")
        write("Regions")
        write(
            f"  all {r.total} regions: named {r.translated}, missing {r.missing}, "
            f"needing review {r.needing_review}"
        )
        write(
            f"  the {r.required_total} shown by published mountains, with their ancestors: named "
            f"{r.required_translated}, missing {r.required_missing}, needing review "
            f"{r.required_needing_review}"
        )
        write("")

    def _print_findings(self, title, findings, *, stream):
        stream.write(f"{title}: {len(findings)}")
        for finding in findings:
            detail = f": {finding.detail}" if finding.detail else ""
            stream.write(
                f"  {finding.subject} {finding.slug} [{finding.locale}] {finding.code}{detail}"
            )
        stream.write("")
