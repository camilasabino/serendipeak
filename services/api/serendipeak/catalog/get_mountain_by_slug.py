from serendipeak.catalog.entities import Mountain
from serendipeak.catalog.errors import MountainNotFound
from serendipeak.catalog.localization import SOURCE_LOCALE, require_public_locale
from serendipeak.catalog.ports import MountainRepository
from serendipeak.catalog.slug import is_valid_slug


class GetMountainBySlug:
    def __init__(self, mountains: MountainRepository):
        self._mountains = mountains

    def execute(self, slug: str, locale: str = SOURCE_LOCALE) -> Mountain:
        """Return the public mountain that has the slug now or had it before, read for locale.

        A former slug answers with the mountain as it is today, so its slug differs from the one
        asked for; that difference is how a caller knows the address has moved. A current slug
        is looked up first, so the lookup never follows more than one hop.

        Raises UnsupportedLocale before anything is read, and MountainNotFound.
        """
        require_public_locale(locale)

        # No stored slug can break the slug rule (database CHECK), so a malformed one is unknown
        # without a query; this also keeps NUL characters, which PostgreSQL rejects, off the wire.
        if not is_valid_slug(slug):
            raise MountainNotFound(slug)

        mountain = self._mountains.find_public_by_slug(slug, locale)
        if mountain is None:
            mountain = self._mountains.find_public_by_former_slug(slug, locale)
        if mountain is None:
            raise MountainNotFound(slug)

        return mountain
