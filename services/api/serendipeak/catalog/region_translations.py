"""The editorial operations of a region's translated name. A region name has no draft and no
publication: what is saved is what a reader of that locale gets.

Every operation raises UnsupportedEditorialLocale before touching the store and UnknownRegion for
a region that does not exist. A change names the revision its author was looking at, and is refused
with TranslationChanged when the translation moved since. Nothing is written by a refusal.
"""

from uuid import UUID

from serendipeak.catalog.plain_text import trim
from serendipeak.catalog.ports import RegionTranslationStore
from serendipeak.catalog.translation_changes import (
    require_english_name,
    require_region_revision,
    require_valid_region_translation,
    with_region_name,
    with_region_name_reviewed,
    without_region_translation,
)
from serendipeak.catalog.translations import RegionTranslationState, require_editorial_locale


class GetRegionTranslation:
    def __init__(self, translations: RegionTranslationStore):
        self._translations = translations

    def execute(self, region_id: UUID, locale: str) -> RegionTranslationState:
        require_editorial_locale(locale)

        return self._translations.read_translation(region_id, locale)


class SaveRegionTranslation:
    def __init__(self, translations: RegionTranslationStore):
        self._translations = translations

    def execute(
        self,
        region_id: UUID,
        locale: str,
        name: str,
        *,
        article: str | None,
        seen_revision: str,
        seen_english_name: str,
    ) -> RegionTranslationState:
        """Save the name, trimmed, and its article (with_region_name).

        Raises InvalidRegionTranslation, EnglishSourceChanged and RegionNameTaken.
        """
        require_editorial_locale(locale)
        trimmed = trim(name)
        require_valid_region_translation(trimmed, article)

        def change(state):
            require_region_revision(state, seen_revision)
            require_english_name(state, seen_english_name)

            return with_region_name(state, trimmed, article)

        return self._translations.change_translation(region_id, locale, change)


class ReviewRegionTranslation:
    def __init__(self, translations: RegionTranslationStore):
        self._translations = translations

    def execute(
        self, region_id: UUID, locale: str, *, seen_revision: str, seen_english_name: str
    ) -> RegionTranslationState:
        """Record the current English name as what the translation was reviewed against.

        Raises NoRegionTranslation and EnglishSourceChanged.
        """
        require_editorial_locale(locale)

        def change(state):
            require_region_revision(state, seen_revision)
            require_english_name(state, seen_english_name)

            return with_region_name_reviewed(state)

        return self._translations.change_translation(region_id, locale, change)


class RemoveRegionTranslation:
    def __init__(self, translations: RegionTranslationStore):
        self._translations = translations

    def execute(
        self, region_id: UUID, locale: str, *, seen_revision: str
    ) -> RegionTranslationState:
        """Delete the name and its article; readers of the locale then get the English name.

        Raises NoRegionTranslation.
        """
        require_editorial_locale(locale)

        def change(state):
            require_region_revision(state, seen_revision)

            return without_region_translation(state)

        return self._translations.change_translation(region_id, locale, change)
