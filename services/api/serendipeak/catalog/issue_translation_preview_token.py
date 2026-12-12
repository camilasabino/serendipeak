from dataclasses import dataclass

from serendipeak.catalog.errors import MountainSlugNotFound
from serendipeak.catalog.ports import (
    Clock,
    MountainCatalogReader,
    MountainTranslationStore,
    PreviewTokens,
)
from serendipeak.catalog.slug import is_valid_slug
from serendipeak.catalog.translation_changes import NoTranslationDraft
from serendipeak.catalog.translations import require_editorial_locale


@dataclass(frozen=True, slots=True)
class TranslationPreviewGrant:
    slug: str
    locale: str
    token: str


class IssueTranslationPreviewToken:
    """A token to read the saved translation draft of one mountain in one locale.

    The mountain may be in any status: a translation is previewed beside a mountain that is public
    or not, and previewing changes nothing about either.
    """

    def __init__(
        self,
        reader: MountainCatalogReader,
        translations: MountainTranslationStore,
        tokens: PreviewTokens,
        clock: Clock,
    ):
        self._reader = reader
        self._translations = translations
        self._tokens = tokens
        self._clock = clock

    def execute(self, slug: str, locale: str) -> TranslationPreviewGrant:
        """Raises UnsupportedEditorialLocale, MountainSlugNotFound and NoTranslationDraft."""
        require_editorial_locale(locale)
        # No stored slug breaks the slug rule, so a malformed one is unknown without a query.
        if not is_valid_slug(slug):
            raise MountainSlugNotFound(slug)

        mountain = self._reader.find_by_slug(slug)
        if mountain is None:
            raise MountainSlugNotFound(slug)
        if self._translations.read(mountain.id, locale).draft is None:
            raise NoTranslationDraft(locale)

        return TranslationPreviewGrant(
            slug=mountain.slug,
            locale=locale,
            token=self._tokens.issue_translation(mountain.id, locale, self._clock.now()),
        )
