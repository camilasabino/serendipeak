from serendipeak.catalog.entities import MountainIndexEntry
from serendipeak.catalog.localization import SOURCE_LOCALE, require_public_locale
from serendipeak.catalog.ports import MountainRepository


class GetMountainIndex:
    def __init__(self, mountains: MountainRepository):
        self._mountains = mountains

    def execute(self, locale: str = SOURCE_LOCALE) -> tuple[MountainIndexEntry, ...]:
        """Raises UnsupportedLocale."""
        require_public_locale(locale)

        return tuple(self._mountains.list_active_index(locale))
