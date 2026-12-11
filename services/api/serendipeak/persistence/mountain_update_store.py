from uuid import UUID

from django.db import IntegrityError, connection, transaction
from django.db.models.functions import Now

from serendipeak.catalog.entities import Mountain, PrimaryImage
from serendipeak.catalog.errors import (
    InvalidMountain,
    MountainHasNoPhotograph,
    PublicationRejected,
    SlugTaken,
    UnknownContinent,
    UnknownCountries,
    UnknownMountain,
)
from serendipeak.catalog.mountain_update import MountainUpdate
from serendipeak.catalog.new_mountain import NewMountainViolation, PhotographCredit
from serendipeak.catalog.regions import UnknownRegion
from serendipeak.catalog.status_transitions import Gate
from serendipeak.catalog.summary import SummaryViolation, summary_violations
from serendipeak.catalog.translations import mirrored_texts
from serendipeak.errors import ApplicationError
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    image_columns,
    mountain_mirror_columns,
    to_mountain,
    to_mountain_translation,
    to_translation_draft,
    with_geography,
)
from serendipeak.persistence.models import (
    ContinentRecord,
    CountryRecord,
    MountainCountryRecord,
    MountainImageRecord,
    MountainRecord,
    MountainRegionRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)
from serendipeak.persistence.mountain_slugs import slug_is_unavailable


class DjangoMountainUpdateStore:
    def update(
        self,
        mountain_id: UUID,
        update: MountainUpdate,
        gate: Gate,
        image: PrimaryImage | None = None,
    ) -> Mountain:
        # The translation encloses atomic() because deferred constraints fail when it commits.
        with translate_database_errors(), transaction.atomic():
            # The first lock of every writer of the mountain row: the Admin, the status, camera
            # and location stores. The image is not joined here: it is read after the lock is
            # held, so the gate never judges a photograph from before the wait.
            record = (
                MountainRecord.objects.select_for_update(of=("self",), no_key=True)
                .filter(pk=mountain_id)
                .first()
            )
            if record is None:
                raise UnknownMountain(mountain_id)
            _judge_summary_against(record, update)

            try:
                # A savepoint, so the references can be read after a failure; the outer block
                # is then rolled back by the application error.
                with transaction.atomic():
                    changed = _write_columns(record, update)
                    changed |= _write_country_links(mountain_id, update)
                    if image is not None:
                        changed |= _write_image(mountain_id, image)
                    elif update.credit is not None:
                        changed |= _write_credit(mountain_id, update.credit)
                    elif update.remove_photograph:
                        changed |= _remove_image(mountain_id)
                    if changed:
                        MountainRecord.objects.filter(pk=mountain_id).update(updated_at=Now())
                    # The foreign keys are deferred. Checking them here, while the savepoint is
                    # open, turns an unknown continent, region or country into an error that
                    # can be explained, and the checks lock the referenced rows, so a region
                    # deleted concurrently either fails here or waits for the commit.
                    connection.check_constraints()
            except IntegrityError as error:
                refusal = _refusal(mountain_id, update)
                if refusal is None:
                    raise
                raise refusal from error

            stored = to_mountain(
                with_geography(MountainRecord.objects.select_related("image")).get(pk=mountain_id)
            )
            # Judged on what was written, still under the lock; raising rolls the write back.
            violations = tuple(gate(stored))
            if violations:
                raise PublicationRejected(violations)

            return stored


def _judge_summary_against(record: MountainRecord, update: MountainUpdate) -> None:
    """The length exemption is the persisted summary's, not the caller's claim, so a forged or
    outdated update.stored_summary cannot let a new long text through."""
    if update.summary is not None and SummaryViolation.TOO_LONG in summary_violations(
        update.summary, stored=record.summary_en
    ):
        raise InvalidMountain((NewMountainViolation.SUMMARY_INVALID,))


def _column_values(update: MountainUpdate) -> dict[str, object]:
    return {
        "slug": update.slug,
        "name_en": update.name,
        "elevation_meters": update.elevation_meters,
        "continent_id": update.continent_code,
        "region_id": update.region_id,
        "summary_en": update.summary,
        "description_en": update.description,
        "osm_node_id": update.osm_node_id,
        "wikidata_id": update.wikidata_id,
    }


def _write_columns(record: MountainRecord, update: MountainUpdate) -> bool:
    """Write the columns that differ in one statement; whether any did."""
    differing = {
        column: value
        for column, value in _column_values(update).items()
        if getattr(record, column) != value
    }
    if not differing:
        return False

    # In the same statement: the CHECKs refuse a translated column whose English is gone.
    MountainRecord.objects.filter(pk=record.pk).update(
        **differing, **_mirror_changes(record, update)
    )

    return True


def _mirror_changes(record: MountainRecord, update: MountainUpdate) -> dict[str, str | None]:
    """The per-language columns that follow an English summary or description appearing or
    disappearing. The translations themselves are not touched, so their text returns to the
    columns with the English."""
    summary_toggled = (record.summary_en is None) != (update.summary is None)
    description_toggled = (record.description_en is None) != (update.description is None)
    if not summary_toggled and not description_toggled:
        return {}

    texts = mirrored_texts(
        [
            to_mountain_translation(row)
            for row in MountainTranslationRecord.objects.filter(mountain_id=record.pk)
        ],
        [
            to_translation_draft(row)
            for row in MountainTranslationDraftRecord.objects.filter(mountain_id=record.pk)
        ],
    )
    wanted = mountain_mirror_columns(
        texts, summary_en=update.summary, description_en=update.description
    )
    toggled = tuple(
        f"{field}_"
        for field, changed in (
            ("summary", summary_toggled),
            ("description", description_toggled),
        )
        if changed
    )

    return {
        column: value
        for column, value in wanted.items()
        if column.startswith(toggled) and getattr(record, column) != value
    }


def _write_country_links(mountain_id: UUID, update: MountainUpdate) -> bool:
    """Write only the links that differ; whether any did."""
    wanted = set(update.country_codes)
    held = set(
        MountainCountryRecord.objects.filter(mountain_id=mountain_id).values_list(
            "country_id", flat=True
        )
    )
    removed = held - wanted
    added = wanted - held

    if removed:
        MountainCountryRecord.objects.filter(
            mountain_id=mountain_id, country_id__in=removed
        ).delete()
    if added:
        MountainCountryRecord.objects.bulk_create(
            MountainCountryRecord(mountain_id=mountain_id, country_id=code)
            for code in sorted(added)
        )

    return bool(removed or added)


def _write_image(mountain_id: UUID, image: PrimaryImage) -> bool:
    """Replace the photograph record, creating it when the mountain has none; whether it changed.

    The mountain row is locked, which is how every writer of the image row is serialized.
    """
    wanted = image_columns(image)
    record = MountainImageRecord.objects.filter(pk=mountain_id).first()
    if record is None:
        MountainImageRecord.objects.create(mountain_id=mountain_id, **wanted)

        return True

    differing = {
        column: value for column, value in wanted.items() if getattr(record, column) != value
    }
    if not differing:
        return False

    MountainImageRecord.objects.filter(pk=mountain_id).update(**differing)

    return True


def _write_credit(mountain_id: UUID, credit: PhotographCredit) -> bool:
    """Change the credit columns of the stored photograph and leave its file alone; whether
    any differed."""
    record = MountainImageRecord.objects.filter(pk=mountain_id).first()
    if record is None:
        raise MountainHasNoPhotograph(mountain_id)

    wanted = {
        "author": credit.author,
        "license_name": credit.license_name,
        "license_url": credit.license_url,
        "source_page_url": credit.source_page_url,
    }
    differing = {
        column: value for column, value in wanted.items() if getattr(record, column) != value
    }
    if not differing:
        return False

    MountainImageRecord.objects.filter(pk=mountain_id).update(**differing)

    return True


def _remove_image(mountain_id: UUID) -> bool:
    """Delete the photograph record; whether there was one. The stored objects stay."""
    deleted, _ = MountainImageRecord.objects.filter(pk=mountain_id).delete()

    return deleted > 0


def _refusal(mountain_id: UUID, update: MountainUpdate) -> ApplicationError | None:
    """The reason an update was refused, in the order the port promises, or None when the
    integrity error has another cause."""
    if slug_is_unavailable(update.slug, mountain_id):
        return SlugTaken(update.slug)

    if not ContinentRecord.objects.filter(pk=update.continent_code).exists():
        return UnknownContinent(update.continent_code)

    region_id = update.region_id
    if region_id is not None and not MountainRegionRecord.objects.filter(pk=region_id).exists():
        return UnknownRegion(region_id)

    wanted = set(update.country_codes)
    known = set(CountryRecord.objects.filter(pk__in=wanted).values_list("pk", flat=True))
    if wanted - known:
        return UnknownCountries(tuple(sorted(wanted - known)))

    return None
