"""Reading a translation worksheet back into working drafts.

It only ever writes working drafts, of mountains, in an editorial locale. It never publishes,
withdraws or discards, never touches a published translation, English, a mountain's status or a
region, and refuses what could overwrite newer work. See translation_import for the judgement.
"""

from serendipeak.catalog.ports import Clock, MountainTranslationStore, TranslationCoverageReader
from serendipeak.catalog.translation_import import ImportPlan, plan_import
from serendipeak.catalog.translation_worksheet import MountainWorksheet


class ImportTranslationDrafts:
    def __init__(
        self,
        coverage: TranslationCoverageReader,
        translations: MountainTranslationStore,
        clock: Clock,
    ):
        self._coverage = coverage
        self._translations = translations
        self._clock = clock

    def dry_run(self, worksheet: MountainWorksheet) -> ImportPlan:
        """What apply would do now, judged by the same rules over one read, writing nothing. It is
        no promise: the records may move before apply."""
        if worksheet.locale is None:
            return plan_import(worksheet, {}, {}, self._clock.now())
        mountains = self._coverage.read_mountains(worksheet.locale)

        return plan_import(
            worksheet,
            {item.mountain_id: item.state for item in mountains},
            {item.mountain_id: item.slug for item in mountains},
            self._clock.now(),
        )

    def apply(self, worksheet: MountainWorksheet) -> ImportPlan:
        """Write the drafts, all or none. The worksheet is judged again under the locks of the
        mountains it changes, against what is stored then; if anything blocks it, nothing is
        written and the plan says what.

        Raises InfrastructureError when a write fails, after which nothing is written either.
        """
        if worksheet.locale is None:
            return self.dry_run(worksheet)

        locale = worksheet.locale
        slugs = {item.mountain_id: item.slug for item in self._coverage.read_mountains(locale)}
        plans: list[ImportPlan] = []

        def change(states):
            plan = plan_import(worksheet, states, slugs, self._clock.now())
            plans.append(plan)

            return {} if plan.blocked else plan.changes

        editing = {row.mountain_id for row in worksheet.rows if row.has_edit}
        self._translations.change_many(locale, editing, change)

        return plans[-1]
