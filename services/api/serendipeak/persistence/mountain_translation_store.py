from collections.abc import Callable, Collection, Mapping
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

            _store(record, locale, before, after)

            return after

    def change_many(
        self,
        locale: str,
        mountain_ids: Collection[UUID],
        change: Callable[
            [Mapping[UUID, MountainTranslationState]], Mapping[UUID, MountainTranslationState]
        ],
    ) -> Mapping[UUID, MountainTranslationState]:
        with translate_database_errors(), transaction.atomic():
            # One statement, in primary key order: every caller takes the rows in that order, so
            # none waits for a row held by one that waits for a row of its own.
            records = {
                record.pk: record
                for record in MountainRecord.objects.select_for_update(of=("self",), no_key=True)
                .filter(pk__in=mountain_ids)
                .order_by("pk")
            }
            before = _states(list(records), locale)
            changed = change(before)

            after = dict(before)
            for mountain_id, state in changed.items():
                if mountain_id not in records:
                    raise ValueError(f"{mountain_id} is not a mountain that was read")
                after[mountain_id] = state
            for mountain_id, state in after.items():
                if state != before[mountain_id]:
                    _store(records[mountain_id], locale, before[mountain_id], state)

            return after


def _store(
    record: MountainRecord,
    locale: str,
    before: MountainTranslationState,
    after: MountainTranslationState,
) -> None:
    _write_draft(record.pk, locale, before.draft, after.draft)
    _write_published(record.pk, locale, before.published, after.published)
    _write_mirror(record, after)


def _states(mountain_ids: Collection[UUID], locale: str) -> dict[UUID, MountainTranslationState]:
    """One statement, so the English and the records of every mountain are of the same instant."""
    rows = with_translation_relations(
        MountainRecord.objects.filter(pk__in=mountain_ids), locale
    ).values("id", *TRANSLATION_STATE_FIELDS)

    return {row["id"]: to_translation_state(row["id"], locale, row) for row in rows}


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
