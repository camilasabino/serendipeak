from collections.abc import Sequence
from datetime import date

from serendipeak.discovery.entities import ArchivedDiscovery
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import to_archived_discovery, with_geography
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
    def list_before(self, before: date, limit: int) -> Sequence[ArchivedDiscovery]:
        # A backward range scan of the date primary key joined to the mountain and continent, plus
        # one query for the countries of the whole page: two queries whatever the limit.
        queryset = with_geography(
            DailyDiscoveryRecord.objects.filter(date__lt=before).order_by("-date"),
            through="mountain",
        ).only(*_COLUMNS)

        with translate_database_errors():
            records = list(queryset[:limit])

        return tuple(to_archived_discovery(record) for record in records)
