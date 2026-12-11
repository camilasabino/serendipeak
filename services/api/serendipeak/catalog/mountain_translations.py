"""The editorial workflow of a mountain's translation.

Every operation raises UnsupportedEditorialLocale before touching the store and UnknownMountain
for a mountain that does not exist. A change names the version its author was looking at, and is
refused with TranslationChanged when the records moved since. Nothing is written by a refusal.
"""

from collections.abc import Collection
from uuid import UUID

from serendipeak.catalog.ports import Clock, MountainTranslationStore
from serendipeak.catalog.translation_changes import (
    TranslationTexts,
    require_source,
    require_version,
    reviewed_draft,
    saved_draft,
    with_draft_discarded,
    with_draft_published,
    with_working_copy,
    withdrawn,
)
from serendipeak.catalog.translations import (
    MountainTranslationState,
    TranslatedField,
    TranslationVersion,
    require_editorial_locale,
)


class GetMountainTranslation:
    def __init__(self, translations: MountainTranslationStore):
        self._translations = translations

    def execute(self, mountain_id: UUID, locale: str) -> MountainTranslationState:
        require_editorial_locale(locale)

        return self._translations.read(mountain_id, locale)


class SaveTranslationDraft:
    def __init__(self, translations: MountainTranslationStore, clock: Clock):
        self._translations = translations
        self._clock = clock

    def execute(
        self,
        mountain_id: UUID,
        locale: str,
        texts: TranslationTexts,
        *,
        seen_version: TranslationVersion,
        seen_source: str,
    ) -> MountainTranslationState:
        """Create or edit the draft (saved_draft). The published translation does not change.

        Raises EnglishSourceChanged when seen_source is not the revision of the current English,
        InvalidTranslation and EmptyTranslationDraft.
        """
        require_editorial_locale(locale)

        def change(state):
            require_version(state, seen_version)
            require_source(state, seen_source)

            return saved_draft(state, texts, self._clock.now())

        return self._translations.change(mountain_id, locale, change)


class ReviewTranslationDraft:
    def __init__(self, translations: MountainTranslationStore, clock: Clock):
        self._translations = translations
        self._clock = clock

    def execute(
        self,
        mountain_id: UUID,
        locale: str,
        fields: Collection[TranslatedField],
        *,
        seen_version: TranslationVersion,
        seen_source: str,
    ) -> MountainTranslationState:
        """Record the current English as what the draft's fields were reviewed against, without
        changing their text. A published translation is reviewed through a working copy.

        Raises EnglishSourceChanged, NoTranslationDraft and TranslationNotReviewable.
        """
        require_editorial_locale(locale)

        def change(state):
            require_version(state, seen_version)
            require_source(state, seen_source)

            return reviewed_draft(state, fields, self._clock.now())

        return self._translations.change(mountain_id, locale, change)


class StartTranslationWorkingCopy:
    def __init__(self, translations: MountainTranslationStore, clock: Clock):
        self._translations = translations
        self._clock = clock

    def execute(
        self, mountain_id: UUID, locale: str, *, seen_version: TranslationVersion
    ) -> MountainTranslationState:
        """Copy the published translation, with its review sources, into a new draft.

        Raises TranslationDraftExists and NoPublishedTranslation.
        """
        require_editorial_locale(locale)

        def change(state):
            require_version(state, seen_version)

            return with_working_copy(state, self._clock.now())

        return self._translations.change(mountain_id, locale, change)


class PublishTranslation:
    def __init__(self, translations: MountainTranslationStore, clock: Clock):
        self._translations = translations
        self._clock = clock

    def execute(
        self, mountain_id: UUID, locale: str, *, seen_version: TranslationVersion
    ) -> MountainTranslationState:
        """Replace the published translation with the draft and remove the draft. It is public
        while the mountain is.

        Raises NoTranslationDraft, and TranslationNotPublishable when the draft does not match the
        English stored at this moment.
        """
        require_editorial_locale(locale)

        def change(state):
            require_version(state, seen_version)

            return with_draft_published(state, self._clock.now())

        return self._translations.change(mountain_id, locale, change)


class DiscardTranslationDraft:
    def __init__(self, translations: MountainTranslationStore):
        self._translations = translations

    def execute(
        self,
        mountain_id: UUID,
        locale: str,
        *,
        seen_version: TranslationVersion,
        loss_confirmed: bool = False,
    ) -> MountainTranslationState:
        """Delete the draft for good. The published translation does not change.

        The confirmation holds for the version the editor saw: a draft changed since is refused
        as TranslationChanged, so it never authorizes discarding newer text.

        Raises NoTranslationDraft, and DiscardLosesOnlyCopy when no published translation holds
        the text (see discard_loses_only_copy of the state) and loss_confirmed is not set.
        """
        require_editorial_locale(locale)

        def change(state):
            require_version(state, seen_version)

            return with_draft_discarded(state, loss_confirmed=loss_confirmed)

        return self._translations.change(mountain_id, locale, change)


class WithdrawTranslation:
    def __init__(self, translations: MountainTranslationStore, clock: Clock):
        self._translations = translations
        self._clock = clock

    def execute(
        self,
        mountain_id: UUID,
        locale: str,
        *,
        seen_version: TranslationVersion,
        loss_confirmed: bool = False,
    ) -> MountainTranslationState:
        """Remove the published translation. Without a draft its text becomes the draft; a draft
        is kept as it is and the published text is then gone.

        Raises NoPublishedTranslation, and WithdrawalLosesPublishedText when text would be lost
        and loss_confirmed is not set (see withdrawal_loses_published_text of the state).
        """
        require_editorial_locale(locale)

        def change(state):
            require_version(state, seen_version)

            return withdrawn(state, self._clock.now(), loss_confirmed=loss_confirmed)

        return self._translations.change(mountain_id, locale, change)
