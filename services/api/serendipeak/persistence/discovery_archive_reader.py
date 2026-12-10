from collections.abc import Sequence
from datetime import date

from serendipeak.discovery.entities import ArchivedDiscovery
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    to_archived_discovery,
    with_geography,
    with_published_translation,
)
from serendipeak.persistence.models import DailyDiscoveryRecord

# The columns the archive shows; the mountain's texts, camera and location are never read.
_COLUMNS = (
    "date",
    "mountain__slug",
    "mountain__name_en",
    "mountain__status",
    "mountain__continent__code",
    "mountain__continent__name_en",
    "mountain__continent__name_es",
    "mountain__continent__name_pt",
)


class DjangoDiscoveryArchiveReader:
    def list_before(self, before: date, limit: int, locale: str) -> Sequence[ArchivedDiscovery]:
        # A backward range scan of the date primary key joined to the mountain, its continent and,
        # in another locale, its published translation, plus one query for the countries of the
        # whole page: two queries whatever the limit or the locale.
        queryset = with_published_translation(
            with_geography(
                DailyDiscoveryRecord.objects.filter(date__lt=before).order_by("-date"),
                through="mountain",
            ),
            locale,
            through="mountain",
        ).only(*_COLUMNS)

        with translate_database_errors():
            records = list(queryset[:limit])

        return tuple(to_archived_discovery(record, locale) for record in records)
