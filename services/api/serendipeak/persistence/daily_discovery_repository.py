from collections.abc import Sequence
from datetime import date
from uuid import UUID

from serendipeak.discovery.entities import DailyMountain, RecentDiscovery
from serendipeak.errors import InfrastructureError
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    to_daily_mountain,
    with_geography,
    with_published_translation,
)
from serendipeak.persistence.models import DailyDiscoveryRecord


class DjangoDailyDiscoveryRepository:
    def find_by_date(self, day: date, locale: str) -> DailyMountain | None:
        with translate_database_errors():
            record = _with_mountain(locale).filter(date=day).first()
            daily = None if record is None else to_daily_mountain(record, locale)

        return daily

    def list_recent(self, first: date, last: date) -> Sequence[RecentDiscovery]:
        with translate_database_errors():
            rows = list(
                DailyDiscoveryRecord.objects.filter(date__range=(first, last))
                .order_by("date")
                .values_list("date", "mountain__slug")
            )

        return tuple(RecentDiscovery(date=day, slug=slug) for day, slug in rows)

    def insert_or_get(self, day: date, mountain_id: UUID, locale: str) -> DailyMountain:
        # ON CONFLICT DO NOTHING: a concurrent insert of the same date waits for the first one
        # to finish and then inserts nothing, so the re-read sees the committed winner.
        # Foreign keys are deferred, so a missing mountain fails when bulk_create's own
        # transaction commits: the translation has to enclose the call, not sit inside it.
        with translate_database_errors():
            DailyDiscoveryRecord.objects.bulk_create(
                [DailyDiscoveryRecord(date=day, mountain_id=mountain_id)],
                ignore_conflicts=True,
            )

        persisted = self.find_by_date(day, locale)
        if persisted is None:
            raise InfrastructureError(f"the discovery of {day.isoformat()} is missing after insert")

        return persisted


def _with_mountain(locale: str):
    return with_published_translation(
        with_geography(
            DailyDiscoveryRecord.objects.select_related("mountain", "mountain__image"),
            through="mountain",
        ),
        locale,
        through="mountain",
    )
