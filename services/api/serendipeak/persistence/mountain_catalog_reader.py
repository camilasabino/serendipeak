from collections.abc import Sequence
from uuid import UUID

from serendipeak.catalog.entities import Mountain
from serendipeak.catalog.localization import SOURCE_LOCALE
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    load_region_paths,
    to_mountain,
    with_geography,
    with_published_translation,
)
from serendipeak.persistence.models import MountainRecord


class DjangoMountainCatalogReader:
    def list_all(self) -> Sequence[Mountain]:
        with translate_database_errors():
            records = list(with_geography(MountainRecord.objects.select_related("image")))
            paths = load_region_paths(records)

        return tuple(to_mountain(record, paths) for record in records)

    def find_by_slug(self, slug: str) -> Mountain | None:
        with translate_database_errors():
            record = (
                with_geography(MountainRecord.objects.select_related("image"))
                .filter(slug=slug)
                .first()
            )

        return None if record is None else to_mountain(record)

    def find_by_id(self, mountain_id: UUID) -> Mountain | None:
        with translate_database_errors():
            record = (
                with_geography(MountainRecord.objects.select_related("image"))
                .filter(id=mountain_id)
                .first()
            )

        return None if record is None else to_mountain(record)

    def find_by_id_in_locale(self, mountain_id: UUID, locale: str) -> Mountain | None:
        with translate_database_errors():
            record = (
                with_published_translation(
                    with_geography(MountainRecord.objects.select_related("image")), SOURCE_LOCALE
                )
                .filter(id=mountain_id)
                .first()
            )
            if record is None:
                return None

            # Region names only come in a locale through the path, which a public read builds in
            # one query; the texts are then read as English, which never touches a translation.
            paths = load_region_paths([record], locale)

        return to_mountain(record, paths, locale=SOURCE_LOCALE)
