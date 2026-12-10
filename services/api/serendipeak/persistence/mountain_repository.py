from collections.abc import Sequence

from django.db.models.functions import Collate

from serendipeak.catalog.entities import (
    PUBLIC_STATUSES,
    CandidateMountain,
    Mountain,
    MountainIndexEntry,
    MountainStatus,
)
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    load_region_paths,
    to_mountain,
    to_mountain_index_entry,
    with_geography,
    with_published_translation,
)
from serendipeak.persistence.models import MountainRecord

_PUBLIC_STATUS_VALUES = sorted(status.value for status in PUBLIC_STATUSES)


def _public_mountains(locale: str):
    return with_published_translation(
        with_geography(MountainRecord.objects.select_related("image")), locale
    )


class DjangoMountainRepository:
    def find_public_by_slug(self, slug: str, locale: str) -> Mountain | None:
        with translate_database_errors():
            record = (
                _public_mountains(locale)
                .filter(slug=slug, status__in=_PUBLIC_STATUS_VALUES)
                .first()
            )
            mountain = None if record is None else to_mountain(record, locale=locale)

        return mountain

    def find_public_by_former_slug(self, slug: str, locale: str) -> Mountain | None:
        with translate_database_errors():
            record = (
                _public_mountains(locale)
                .filter(former_slugs__slug=slug, status__in=_PUBLIC_STATUS_VALUES)
                .first()
            )
            mountain = None if record is None else to_mountain(record, locale=locale)

        return mountain

    def list_active_candidates(self) -> Sequence[CandidateMountain]:
        with translate_database_errors():
            # Code point order, so the order does not depend on the database collation.
            rows = list(
                MountainRecord.objects.filter(status=MountainStatus.ACTIVE.value)
                .order_by(Collate("slug", "C"))
                .values_list("id", "slug")
            )

        return tuple(CandidateMountain(id=mountain_id, slug=slug) for mountain_id, slug in rows)

    def list_active_index(self, locale: str) -> Sequence[MountainIndexEntry]:
        with translate_database_errors():
            records = list(
                with_published_translation(
                    with_geography(
                        MountainRecord.objects.filter(status=MountainStatus.ACTIVE.value)
                    ),
                    locale,
                )
                # Only the columns an entry maps: editorial texts and camera are never read here,
                # and neither are the per-language columns, which may hold a working draft.
                .only(
                    "slug",
                    "name_en",
                    "location",
                    "elevation_meters",
                    "region_id",
                    "continent",
                )
                .order_by(Collate("slug", "C"))
            )
            paths = load_region_paths(records, locale)

        return tuple(to_mountain_index_entry(record, paths, locale) for record in records)
