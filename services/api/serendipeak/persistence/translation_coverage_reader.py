from collections.abc import Sequence

from django.db.models import Count, FilteredRelation, Q

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.translation_coverage import (
    MountainTranslationCoverage,
    RegionTranslationCoverage,
)
from serendipeak.catalog.translations import MountainRegionTranslation, RegionTranslationState
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    TRANSLATION_STATE_FIELDS,
    to_translation_state,
    with_translation_relations,
)
from serendipeak.persistence.models import MountainRecord, MountainRegionRecord


class DjangoTranslationCoverageReader:
    def read_mountains(self, locale: str) -> Sequence[MountainTranslationCoverage]:
        with translate_database_errors():
            # One statement for every mountain, so no translation is fetched per mountain.
            rows = list(
                with_translation_relations(MountainRecord.objects.all(), locale)
                .values("id", "slug", "status", *TRANSLATION_STATE_FIELDS)
                .order_by("slug")
            )

        return tuple(
            MountainTranslationCoverage(
                slug=row["slug"],
                mountain_status=MountainStatus(row["status"]),
                state=to_translation_state(row["id"], locale, row),
            )
            for row in rows
        )

    def read_regions(self, locale: str) -> Sequence[RegionTranslationCoverage]:
        with translate_database_errors():
            # The translation joins by primary key, so it adds no rows to the count of mountains.
            rows = list(
                MountainRegionRecord.objects.annotate(
                    stored=FilteredRelation(
                        "translations", condition=Q(translations__locale=locale)
                    )
                )
                .values(
                    "id",
                    "slug",
                    "parent_id",
                    "name_en",
                    "stored__name",
                    "stored__name_source",
                    "stored__article",
                )
                .annotate(
                    public_mountains=Count(
                        "mountains", filter=Q(mountains__status=MountainStatus.ACTIVE.value)
                    )
                )
                .order_by("slug")
            )

        return tuple(
            RegionTranslationCoverage(
                slug=row["slug"],
                parent_id=row["parent_id"],
                public_mountains=row["public_mountains"],
                state=RegionTranslationState(
                    region_id=row["id"],
                    locale=locale,
                    english_name=row["name_en"],
                    translation=None
                    if row["stored__name"] is None
                    else MountainRegionTranslation(
                        locale=locale,
                        name=row["stored__name"],
                        name_source=row["stored__name_source"],
                        article=row["stored__article"],
                    ),
                ),
            )
            for row in rows
        )
