from serendipeak.catalog.errors import (
    InvalidPreviewToken,
    PreviewUnavailable,
    TranslationPreviewUnavailable,
    UnknownMountain,
)
from serendipeak.catalog.ports import (
    Clock,
    MountainCatalogReader,
    MountainTranslationStore,
    PreviewTokens,
)
from serendipeak.catalog.preview_claims import TranslationPreviewClaims
from serendipeak.catalog.translation_preview import TranslationPreview, translation_preview


class GetTranslationPreview:
    """The mountain as its page would read with the saved translation draft laid over it.

    Only the claims of a translation token open this: a token for the English draft is refused as
    any forged one is. What is read comes from those signed claims alone.

    The grant is a short-lived bearer credential for the saved draft of one mountain and locale as
    it is at each read, not for a fixed revision: editing the draft changes what the grant shows,
    and a draft saved again before the grant expires is shown through it.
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

    def execute(self, token: str) -> TranslationPreview:
        """Raises InvalidPreviewToken, PreviewUnavailable (the mountain is gone) and
        TranslationPreviewUnavailable (its draft is)."""
        claims = self._tokens.verify(token, self._clock.now())
        if not isinstance(claims, TranslationPreviewClaims):
            raise InvalidPreviewToken

        mountain = self._reader.find_by_id_in_locale(claims.mountain_id, claims.locale)
        if mountain is None:
            raise PreviewUnavailable(claims.mountain_id)

        try:
            state = self._translations.read(claims.mountain_id, claims.locale)
        except UnknownMountain:
            # Deleted between the two reads, which are separate statements: the same answer as a
            # mountain that was already gone.
            raise PreviewUnavailable(claims.mountain_id) from None
        # A published translation is not a stand-in: the grant was for the draft, and a draft that
        # was published over or discarded since is no longer there to review.
        if state.draft is None:
            raise TranslationPreviewUnavailable(claims.mountain_id, claims.locale)

        return translation_preview(mountain, state)
