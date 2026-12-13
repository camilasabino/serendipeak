from collections.abc import Callable
from uuid import UUID

from django.db import transaction

from serendipeak.catalog.errors import UnknownMountain
from serendipeak.catalog.translations import (
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationState,
    mirrored_texts,
)
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    TRANSLATION_STATE_FIELDS,
    mountain_mirror_columns,
    mountain_translation_record,
    to_translation_state,
    translation_draft_record,
    with_translation_relations,
)
from serendipeak.persistence.models import (
    MountainRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)


class DjangoMountainTranslationStore:
    def read(self, mountain_id: UUID, locale: str) -> MountainTranslationState:
        with translate_database_errors():
            return _state(mountain_id, locale)

    def change(
        self,
        mountain_id: UUID,
        locale: str,
        change: Callable[[MountainTranslationState], MountainTranslationState],
    ) -> MountainTranslationState:
        # The translation encloses atomic() because deferred constraints fail when it commits.
        with translate_database_errors(), transaction.atomic():
            # The mountain row comes first, as for every writer of it: its mode conflicts with
            # the English, status and deletion locks. A foreign key check alone would not.
            record = (
                MountainRecord.objects.select_for_update(of=("self",), no_key=True)
                .filter(pk=mountain_id)
                .first()
            )
            if record is None:
                raise UnknownMountain(mountain_id)

            # Read after the lock, by a later statement, so it includes whatever the previous
            # holder committed.
            before = _state(mountain_id, locale)
            after = change(before)
            if after == before:
                return before

            _write_draft(mountain_id, locale, before.draft, after.draft)
            _write_published(mountain_id, locale, before.published, after.published)
            _write_mirror(record, after)

            return after


def _state(mountain_id: UUID, locale: str) -> MountainTranslationState:
    """One statement, so the English and both records are of the same instant."""
    row = (
        with_translation_relations(MountainRecord.objects.filter(pk=mountain_id), locale)
        .values(*TRANSLATION_STATE_FIELDS)
        .first()
    )
    if row is None:
        raise UnknownMountain(mountain_id)

    return to_translation_state(mountain_id, locale, row)


def _write_draft(
    mountain_id: UUID,
    locale: str,
    before: MountainTranslationDraft | None,
    after: MountainTranslationDraft | None,
) -> None:
    if after == before:
        return
    if before is not None:
        MountainTranslationDraftRecord.objects.filter(
            mountain_id=mountain_id, locale=locale
        ).delete()
    if after is not None:
        translation_draft_record(mountain_id, after).save(force_insert=True)


def _write_published(
    mountain_id: UUID,
    locale: str,
    before: MountainTranslation | None,
    after: MountainTranslation | None,
) -> None:
    if after == before:
        return
    if before is not None:
        MountainTranslationRecord.objects.filter(mountain_id=mountain_id, locale=locale).delete()
    if after is not None:
        mountain_translation_record(mountain_id, after).save(force_insert=True)


def _write_mirror(record: MountainRecord, state: MountainTranslationState) -> None:
    """The columns of the locale follow the published translation, or the draft without one. The
    mountain's updated_at stays: its own content did not change."""
    texts = mirrored_texts(
        () if state.published is None else (state.published,),
        () if state.draft is None else (state.draft,),
    )
    wanted = mountain_mirror_columns(
        texts,
        summary_en=state.source.summary,
        description_en=state.source.description,
        locales=(state.locale,),
    )
    differing = {
        column: value for column, value in wanted.items() if getattr(record, column) != value
    }
    if differing:
        MountainRecord.objects.filter(pk=record.pk).update(**differing)
